-- =============================================================================
-- Descontos automáticos (sem código) e cartões-oferta.
--   * Descontos automáticos: linhas em public.coupons com is_automatic = true. Quando o cliente
--     não indica um cupão manual, o checkout escolhe automaticamente a promoção ativa mais
--     vantajosa para o cesto.
--   * Cartões-oferta: vale de finalidade múltipla (meio de pagamento, não reduz a base de IVA).
--     O saldo é reservado ao criar a encomenda, reposto se esta expirar/cancelar, e pode cobrir
--     a encomenda parcial ou totalmente (0 € a pagar no fornecedor externo).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Descontos automáticos em public.coupons
-- -----------------------------------------------------------------------------
alter table public.coupons
  add column is_automatic boolean not null default false,
  add column title        text check (length(title) <= 120);

grant update (is_automatic, title) on public.coupons to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Cartões-oferta
-- -----------------------------------------------------------------------------
create table public.gift_cards (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores (id),
  code             text not null check (code = upper(code) and code ~ '^[A-Z0-9-]{6,32}$'),
  initial_cents    integer not null check (initial_cents between 100 and 500000),
  balance_cents    integer not null check (balance_cents >= 0),
  recipient_email  text check (recipient_email is null or recipient_email = lower(recipient_email)),
  recipient_name   text check (length(recipient_name) <= 120),
  note             text check (length(note) <= 500),
  expires_at       timestamptz,
  is_active        boolean not null default true,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (store_id, id),
  check (balance_cents <= initial_cents)
);
create unique index gift_cards_code_key on public.gift_cards (store_id, code) where deleted_at is null;
create index gift_cards_store_idx on public.gift_cards (store_id, created_at desc) where deleted_at is null;

create table public.gift_card_transactions (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references public.stores (id),
  gift_card_id  uuid not null,
  order_id      uuid,
  refund_id     uuid references public.refunds (id),
  amount_cents  integer not null check (amount_cents <> 0),   -- positivo = emissão/reembolso, negativo = utilização
  note          text check (length(note) <= 300),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  foreign key (store_id, gift_card_id) references public.gift_cards (store_id, id),
  foreign key (store_id, order_id) references public.orders (store_id, id)
);
create index gift_card_tx_card_idx on public.gift_card_transactions (gift_card_id, created_at desc);

alter table public.orders
  add column gift_card_id     uuid,
  add column gift_card_cents  integer not null default 0 check (gift_card_cents >= 0),
  add foreign key (store_id, gift_card_id) references public.gift_cards (store_id, id),
  add constraint orders_gift_card_le_total check (gift_card_cents <= total_cents);

-- SELECT em orders é por coluna desde a migration 0015.
grant select (gift_card_id, gift_card_cents) on public.orders to anon, authenticated;

-- Reembolsos podem devolver saldo ao cartão-oferta (com ou sem pagamento externo).
alter table public.refunds
  alter column payment_id drop not null,
  add column gift_card_cents integer not null default 0 check (gift_card_cents >= 0);

-- Endurecimento e RLS
create trigger set_updated_at before update on public.gift_cards for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.gift_cards for each row execute function private.prevent_hard_delete();
create trigger set_updated_at before update on public.gift_card_transactions for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.gift_card_transactions for each row execute function private.prevent_hard_delete();
create trigger prevent_update before update on public.gift_card_transactions for each row execute function private.prevent_update();

alter table public.gift_cards enable row level security;
alter table public.gift_card_transactions enable row level security;

-- Nunca listáveis publicamente (impede enumeração de códigos).
create policy "equipa vê cartões-oferta" on public.gift_cards
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "equipa vê movimentos de cartões-oferta" on public.gift_card_transactions
  for select to authenticated using (private.can_manage_orders(store_id));

revoke insert, update, delete on public.gift_cards, public.gift_card_transactions from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Emissão e gestão de cartões-oferta pela equipa (owner/admin)
-- -----------------------------------------------------------------------------
create or replace function private.random_gift_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_out text := '';
  i integer;
begin
  for i in 0..11 loop
    if i in (4, 8) then v_out := v_out || '-'; end if;
    v_out := v_out || substr(v_chars, (get_byte(v_bytes, i) % length(v_chars)) + 1, 1);
  end loop;
  return v_out;
end $$;

create or replace function public.gift_card_issue(
  p_store_id uuid, p_amount_cents integer, p_recipient_email text default null,
  p_recipient_name text default null, p_note text default null, p_expires_at timestamptz default null,
  p_custom_code text default null
) returns public.gift_cards
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(btrim(coalesce(p_custom_code, '')), '\s+', '', 'g'));
  v_email text := nullif(lower(btrim(coalesce(p_recipient_email, ''))), '');
  v_card public.gift_cards;
  v_tries integer := 0;
begin
  if not private.can_manage_store(p_store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_amount_cents is null or p_amount_cents < 100 or p_amount_cents > 500000 then
    raise exception 'O valor do cartão-oferta tem de ser entre 1,00 € e 5 000,00 €.' using errcode = 'PT001';
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'E-mail do destinatário inválido.' using errcode = 'PT001';
  end if;
  if v_code <> '' and v_code !~ '^[A-Z0-9-]{6,32}$' then
    raise exception 'O código tem de ter 6 a 32 letras, números ou hífens.' using errcode = 'PT001';
  end if;

  loop
    v_tries := v_tries + 1;
    if v_code = '' then v_code := private.random_gift_code(); end if;
    begin
      insert into public.gift_cards (store_id, code, initial_cents, balance_cents, recipient_email, recipient_name, note, expires_at, created_by)
      values (p_store_id, v_code, p_amount_cents, p_amount_cents, v_email,
              nullif(left(btrim(coalesce(p_recipient_name, '')), 120), ''),
              nullif(left(btrim(coalesce(p_note, '')), 500), ''), p_expires_at, auth.uid())
      returning * into v_card;
      exit;
    exception when unique_violation then
      if p_custom_code is not null and btrim(p_custom_code) <> '' then
        raise exception 'Já existe um cartão-oferta com esse código.' using errcode = 'PT001';
      end if;
      if v_tries >= 5 then raise; end if;
      v_code := '';
    end;
  end loop;

  insert into public.gift_card_transactions (store_id, gift_card_id, amount_cents, note, created_by)
  values (p_store_id, v_card.id, p_amount_cents, 'Emissão do cartão-oferta', auth.uid());
  return v_card;
end $$;

create or replace function public.gift_card_toggle(p_card_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_store uuid;
begin
  select store_id into v_store from public.gift_cards where id = p_card_id and deleted_at is null;
  if v_store is null or not private.can_manage_store(v_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.gift_cards set is_active = coalesce(p_active, false) where id = p_card_id;
end $$;

-- -----------------------------------------------------------------------------
-- Checkout: descontos automáticos + cartões-oferta
-- -----------------------------------------------------------------------------
drop function if exists private.checkout_compute(uuid, text, text, uuid, text, text);
create or replace function private.checkout_compute(
  p_store_id uuid, p_country text, p_postal_code text, p_shipping_rate_id uuid,
  p_coupon_code text, p_email text, p_gift_card_code text default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_store public.stores;
  v_cart jsonb := public.cart_get(p_store_id);
  v_country text := upper(coalesce(nullif(btrim(p_country), ''), 'PT'));
  v_region text := private.region_of(v_country, coalesce(p_postal_code, ''));
  v_mode public.tax_mode;
  v_tax_region text;
  v_subtotal integer := (v_cart ->> 'subtotal_cents')::int;
  v_weight integer := (v_cart ->> 'weight_g')::int;
  v_discount integer := 0;
  v_free_shipping boolean := false;
  v_coupon public.coupons;
  v_coupon_msg text;
  v_auto public.coupons;
  v_auto_saving integer := -1;
  v_cand public.coupons;
  v_cand_saving integer;
  v_zone uuid;
  v_options jsonb := '[]';
  v_rate jsonb;
  v_shipping integer := 0;
  v_ship_rate_bp integer;
  v_lines jsonb := '[]';
  v_line jsonb;
  v_left integer;
  v_n integer;
  v_i integer := 0;
  v_line_discount integer;
  v_rate_bp integer;
  v_tax integer := 0;
  v_total integer := 0;
  v_gc_code text := nullif(upper(regexp_replace(btrim(coalesce(p_gift_card_code, '')), '\s+', '', 'g')), '');
  v_gc public.gift_cards;
  v_gc_msg text;
  v_gc_used integer := 0;
  v_errors text[] := '{}';
begin
  select * into v_store from public.stores where id = p_store_id and status = 'active' and deleted_at is null;
  if not found then raise exception 'Loja indisponível' using errcode = 'PT001'; end if;

  if v_country = 'PT' then
    v_mode := 'domestic'; v_tax_region := v_store.tax_region;
  elsif v_country = any (private.eu_countries()) then
    if v_store.oss_enabled then v_mode := 'oss'; v_tax_region := v_country;
    else v_mode := 'domestic'; v_tax_region := v_store.tax_region; end if;
  else
    v_mode := 'export'; v_tax_region := v_country;
  end if;

  if jsonb_array_length(v_cart -> 'items') = 0 then v_errors := array_append(v_errors, 'O carrinho está vazio.'); end if;
  if exists (select 1 from jsonb_array_elements(v_cart -> 'items') i where (i ->> 'quantity')::int > (i ->> 'available')::int) then
    v_errors := array_append(v_errors, 'Alguns artigos já não têm stock suficiente. Reveja o carrinho.');
  end if;

  -- Cupão manual (quando o cliente escreve um código)
  if nullif(btrim(p_coupon_code), '') is not null then
    select * into v_coupon from public.coupons
     where store_id = p_store_id and code = upper(btrim(p_coupon_code)) and not is_automatic and deleted_at is null and is_active;
    if not found then v_coupon_msg := 'Cupão inválido.';
    elsif v_coupon.starts_at is not null and v_coupon.starts_at > now() then v_coupon_msg := 'Este cupão ainda não está ativo.';
    elsif v_coupon.ends_at is not null and v_coupon.ends_at < now() then v_coupon_msg := 'Este cupão expirou.';
    elsif v_coupon.max_uses is not null and v_coupon.uses_count >= v_coupon.max_uses then v_coupon_msg := 'Este cupão já foi totalmente utilizado.';
    elsif v_subtotal < v_coupon.min_subtotal_cents then
      v_coupon_msg := 'Compra mínima de ' || to_char(v_coupon.min_subtotal_cents / 100.0, 'FM999990D00') || ' € para este cupão.';
    elsif v_coupon.max_uses_per_customer is not null and nullif(btrim(p_email), '') is not null and (
      select count(*) from public.coupon_redemptions r join public.customers c on c.id = r.customer_id
      where r.coupon_id = v_coupon.id and c.email = lower(btrim(p_email))
    ) >= v_coupon.max_uses_per_customer then v_coupon_msg := 'Já utilizou este cupão.';
    else
      v_discount := case v_coupon.type
        when 'percent' then floor(v_subtotal::numeric * v_coupon.value / 10000)::int
        when 'fixed' then least(v_coupon.value, v_subtotal)
        else 0 end;
      v_free_shipping := v_coupon.type = 'free_shipping';
    end if;
    if v_coupon_msg is not null then v_coupon := null; end if;
  elsif v_subtotal > 0 then
    -- Sem código manual: escolhe o desconto automático ativo mais vantajoso.
    for v_cand in
      select * from public.coupons
       where store_id = p_store_id and is_automatic and is_active and deleted_at is null
         and (starts_at is null or starts_at <= now())
         and (ends_at is null or ends_at >= now())
         and (max_uses is null or uses_count < max_uses)
         and v_subtotal >= min_subtotal_cents
    loop
      if v_cand.max_uses_per_customer is not null and nullif(btrim(p_email), '') is not null and (
        select count(*) from public.coupon_redemptions r join public.customers c on c.id = r.customer_id
        where r.coupon_id = v_cand.id and c.email = lower(btrim(p_email))
      ) >= v_cand.max_uses_per_customer then
        continue;
      end if;
      v_cand_saving := case v_cand.type
        when 'percent' then floor(v_subtotal::numeric * v_cand.value / 10000)::int
        when 'fixed' then least(v_cand.value, v_subtotal)
        else 1 end; -- free_shipping: elegível quando não há desconto direto maior
      if v_cand_saving > v_auto_saving then
        v_auto := v_cand;
        v_auto_saving := v_cand_saving;
      end if;
    end loop;
    if v_auto.id is not null then
      v_discount := case v_auto.type
        when 'percent' then floor(v_subtotal::numeric * v_auto.value / 10000)::int
        when 'fixed' then least(v_auto.value, v_subtotal)
        else 0 end;
      v_free_shipping := v_auto.type = 'free_shipping';
    end if;
  end if;

  -- Zona de envio
  select id into v_zone from public.shipping_zones
   where store_id = p_store_id and is_active and deleted_at is null and regions @> array[v_region]
   order by position limit 1;
  if v_zone is null and v_country <> 'PT' then
    select id into v_zone from public.shipping_zones
     where store_id = p_store_id and is_active and deleted_at is null and regions @> array['*']
     order by position limit 1;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'name', r.name, 'carrier', r.carrier, 'is_pickup', r.is_pickup,
           'min_days', r.min_days, 'max_days', r.max_days,
           'price_cents', case when v_free_shipping or (r.free_over_cents is not null and v_subtotal - v_discount >= r.free_over_cents)
                               then 0 else r.price_cents end,
           'original_cents', r.price_cents
         ) order by r.position, r.price_cents), '[]')
    into v_options
  from public.shipping_rates r
  where r.zone_id = v_zone and r.is_active and r.deleted_at is null
    and v_weight >= r.min_weight_g and (r.max_weight_g is null or v_weight <= r.max_weight_g);
  if jsonb_array_length(v_options) = 0 then
    v_errors := array_append(v_errors, 'Ainda não enviamos para esta morada.');
  else
    select o into v_rate from jsonb_array_elements(v_options) o where (o ->> 'id')::uuid = p_shipping_rate_id;
    v_rate := coalesce(v_rate, v_options -> 0);
    v_shipping := (v_rate ->> 'price_cents')::int;
  end if;

  -- Linhas e IVA
  v_left := v_discount;
  v_n := jsonb_array_length(v_cart -> 'items');
  for v_line in select value from jsonb_array_elements(v_cart -> 'items') loop
    v_i := v_i + 1;
    v_line_discount := case when v_i = v_n then v_left
                            when v_subtotal = 0 then 0
                            else floor(v_discount::numeric * (v_line ->> 'line_total_cents')::int / v_subtotal)::int end;
    v_left := v_left - v_line_discount;
    v_rate_bp := case when v_mode = 'export' then 0 else coalesce(public.resolve_tax_rate(p_store_id, v_tax_region,
                   (select p.tax_class from public.products p where p.id = (v_line ->> 'product_id')::uuid)), 0) end;
    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_line ->> 'variant_id', 'product_id', v_line ->> 'product_id', 'sku', v_line ->> 'sku',
      'name', v_line ->> 'name', 'options', v_line -> 'options', 'image', v_line ->> 'image',
      'quantity', (v_line ->> 'quantity')::int, 'unit_price_cents', (v_line ->> 'unit_price_cents')::int,
      'discount_cents', v_line_discount, 'total_cents', (v_line ->> 'line_total_cents')::int - v_line_discount,
      'tax_class', (select p.tax_class from public.products p where p.id = (v_line ->> 'product_id')::uuid),
      'tax_rate_bp', v_rate_bp,
      'tax_cents', round(((v_line ->> 'line_total_cents')::int - v_line_discount)::numeric * v_rate_bp / (10000 + v_rate_bp))::int
    );
    v_tax := v_tax + round(((v_line ->> 'line_total_cents')::int - v_line_discount)::numeric * v_rate_bp / (10000 + v_rate_bp))::int;
  end loop;

  v_ship_rate_bp := case when v_mode = 'export' then 0 else coalesce(public.resolve_tax_rate(p_store_id, v_tax_region, 'normal'), 0) end;
  v_tax := v_tax + round(v_shipping::numeric * v_ship_rate_bp / (10000 + v_ship_rate_bp))::int;
  v_total := v_subtotal - v_discount + v_shipping;

  -- Cartão-oferta (meio de pagamento aplicado após o total com IVA)
  if v_gc_code is not null then
    select * into v_gc from public.gift_cards
     where store_id = p_store_id and code = v_gc_code and deleted_at is null;
    if not found then v_gc_msg := 'Cartão-oferta inválido.';
    elsif not v_gc.is_active then v_gc_msg := 'Este cartão-oferta está desativado.';
    elsif v_gc.expires_at is not null and v_gc.expires_at < now() then v_gc_msg := 'Este cartão-oferta expirou.';
    elsif v_gc.balance_cents <= 0 then v_gc_msg := 'Este cartão-oferta já não tem saldo.';
    else v_gc_used := least(v_gc.balance_cents, v_total);
    end if;
    if v_gc_msg is not null then v_gc := null; end if;
  end if;

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal_cents', v_subtotal,
    'discount_cents', v_discount,
    'shipping_cents', v_shipping,
    'tax_cents', v_tax,
    'total_cents', v_total,
    'gift_card_cents', v_gc_used,
    'payable_cents', v_total - v_gc_used,
    'tax_mode', v_mode,
    'tax_region', v_tax_region,
    'region', v_region,
    'shipping_options', v_options,
    'shipping_rate', v_rate,
    'coupon', case when nullif(btrim(p_coupon_code), '') is null then null
                   else jsonb_build_object('code', upper(btrim(p_coupon_code)), 'valid', v_coupon_msg is null,
                                           'message', coalesce(v_coupon_msg, 'Cupão aplicado.'),
                                           'id', v_coupon.id, 'free_shipping', v_free_shipping) end,
    'auto_discount', case when v_auto.id is null then null
                          else jsonb_build_object('id', v_auto.id, 'code', v_auto.code,
                                                  'title', coalesce(v_auto.title, v_auto.code),
                                                  'discount_cents', v_discount, 'free_shipping', v_free_shipping) end,
    'gift_card', case when v_gc_code is null then null
                      else jsonb_build_object('id', v_gc.id, 'code', v_gc_code, 'valid', v_gc_msg is null,
                                              'message', coalesce(v_gc_msg, 'Cartão-oferta aplicado.'),
                                              'applied_cents', v_gc_used,
                                              'remaining_cents', greatest(0, coalesce(v_gc.balance_cents, 0) - v_gc_used)) end,
    'errors', to_jsonb(v_errors)
  );
end $$;

drop function if exists public.checkout_quote(uuid, text, text, uuid, text, text);
create or replace function public.checkout_quote(
  p_store_id uuid, p_country text, p_postal_code text, p_shipping_rate_id uuid default null,
  p_coupon_code text default null, p_email text default null, p_gift_card_code text default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.checkout_compute(p_store_id, p_country, p_postal_code, p_shipping_rate_id, p_coupon_code, p_email, p_gift_card_code)
$$;

-- -----------------------------------------------------------------------------
-- Criar encomenda (suporta desconto automático e pagamento total/parcial por cartão-oferta)
-- -----------------------------------------------------------------------------
create or replace function public.checkout_place_order(p_store_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(btrim(p_payload ->> 'email'));
  v_ship jsonb := p_payload -> 'shipping_address';
  v_bill jsonb := coalesce(nullif(p_payload -> 'billing_address', 'null'::jsonb), p_payload -> 'shipping_address');
  v_method public.payment_method;
  v_quote jsonb;
  v_customer uuid;
  v_customer_user uuid;
  v_order public.orders;
  v_line jsonb;
  v_payment uuid;
  v_expires timestamptz;
  v_mbway text := regexp_replace(coalesce(p_payload ->> 'mbway_phone', ''), '\D', '', 'g');
  v_anonymous boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
  v_field text;
  v_coupon_id uuid;
  v_coupon_code text;
  v_gc_id uuid;
  v_gc_cents integer := 0;
  v_gc public.gift_cards;
  v_payable integer;
begin
  if v_uid is null then raise exception 'Sessão necessária' using errcode = '42501'; end if;

  if coalesce((p_payload ->> 'accept_terms')::boolean, false) is not true then
    raise exception 'Tem de aceitar os Termos e Condições.' using errcode = 'PT001';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'E-mail inválido.' using errcode = 'PT001'; end if;
  foreach v_field in array array['first_name', 'last_name', 'line1', 'postal_code', 'city', 'country'] loop
    if coalesce(btrim(v_ship ->> v_field), '') = '' or coalesce(btrim(v_bill ->> v_field), '') = '' then
      raise exception 'Preencha a morada completa.' using errcode = 'PT001';
    end if;
  end loop;
  if upper(v_ship ->> 'country') = 'PT' and (v_ship ->> 'postal_code') !~ '^\d{4}-\d{3}$' then
    raise exception 'Código postal inválido (formato 1000-001).' using errcode = 'PT001';
  end if;
  if nullif(p_payload ->> 'nif', '') is not null and length(p_payload ->> 'nif') > 20 then
    raise exception 'NIF inválido.' using errcode = 'PT001';
  end if;

  if (select count(*) from public.orders where user_id = v_uid and status = 'pending'
        and placed_at > now() - interval '1 hour') >= 3 then
    raise exception 'Tem demasiadas encomendas por pagar. Conclua ou aguarde alguns minutos.' using errcode = 'PT001';
  end if;

  perform private.active_cart(p_store_id, false);
  v_quote := private.checkout_compute(
    p_store_id, v_ship ->> 'country', v_ship ->> 'postal_code',
    nullif(p_payload ->> 'shipping_rate_id', '')::uuid,
    p_payload ->> 'coupon_code', v_email, p_payload ->> 'gift_card_code'
  );
  if jsonb_array_length(v_quote -> 'errors') > 0 then
    raise exception '%', v_quote -> 'errors' ->> 0 using errcode = 'PT001';
  end if;
  if (v_quote -> 'coupon') is not null and not (v_quote -> 'coupon' ->> 'valid')::boolean then
    raise exception '%', v_quote -> 'coupon' ->> 'message' using errcode = 'PT001';
  end if;
  if (v_quote -> 'gift_card') is not null and not (v_quote -> 'gift_card' ->> 'valid')::boolean then
    raise exception '%', v_quote -> 'gift_card' ->> 'message' using errcode = 'PT001';
  end if;

  v_payable := (v_quote ->> 'payable_cents')::int;
  v_gc_cents := (v_quote ->> 'gift_card_cents')::int;
  v_gc_id := nullif(v_quote -> 'gift_card' ->> 'id', '')::uuid;

  if v_payable > 0 then
    begin
      v_method := (p_payload ->> 'payment_method')::public.payment_method;
    exception when others then
      raise exception 'Método de pagamento inválido.' using errcode = 'PT001';
    end;
    if v_method = 'mbway' and v_mbway !~ '^(351)?9[1236]\d{7}$' then
      raise exception 'Número MB WAY inválido (telemóvel português).' using errcode = 'PT001';
    end if;
  end if;

  if v_gc_id is not null and v_gc_cents > 0 then
    select * into v_gc from public.gift_cards where id = v_gc_id and store_id = p_store_id and deleted_at is null for update;
    if not found or not v_gc.is_active or (v_gc.expires_at is not null and v_gc.expires_at < now()) or v_gc.balance_cents < v_gc_cents then
      raise exception 'O saldo do cartão-oferta mudou entretanto. Reveja o resumo.' using errcode = 'PT001';
    end if;
  end if;

  v_coupon_id := coalesce(nullif(v_quote -> 'coupon' ->> 'id', '')::uuid, nullif(v_quote -> 'auto_discount' ->> 'id', '')::uuid);
  v_coupon_code := coalesce(v_quote -> 'coupon' ->> 'code', v_quote -> 'auto_discount' ->> 'title');

  -- Cliente
  select id, user_id into v_customer, v_customer_user from public.customers
   where store_id = p_store_id and email = v_email and deleted_at is null for update;
  if v_customer is null then
    insert into public.customers (store_id, user_id, email, first_name, last_name, phone, nif)
    values (p_store_id,
            case when exists (select 1 from public.customers where store_id = p_store_id and user_id = v_uid and deleted_at is null) then null else v_uid end,
            v_email, v_ship ->> 'first_name', v_ship ->> 'last_name', nullif(p_payload ->> 'phone', ''), nullif(p_payload ->> 'nif', ''))
    returning id, user_id into v_customer, v_customer_user;
  else
    update public.customers set first_name = v_ship ->> 'first_name', last_name = v_ship ->> 'last_name',
           phone = coalesce(nullif(p_payload ->> 'phone', ''), phone), nif = coalesce(nullif(p_payload ->> 'nif', ''), nif),
           user_id = case when user_id is null and not v_anonymous and lower(auth.jwt() ->> 'email') = v_email then v_uid else user_id end
     where id = v_customer;
  end if;

  v_expires := case when v_payable = 0 then null
    else now() + case v_method when 'multibanco' then interval '3 days' when 'mbway' then interval '15 minutes' else interval '40 minutes' end end;

  insert into public.orders (store_id, customer_id, user_id, cart_id, email, status, subtotal_cents, discount_cents,
                             shipping_cents, tax_cents, total_cents, tax_mode, tax_region, coupon_id, coupon_code,
                             gift_card_id, gift_card_cents,
                             shipping_rate_id, shipping_snapshot, shipping_address, billing_address, nif, utm,
                             customer_note, reservation_expires_at, stock_reserved)
  values (p_store_id, v_customer, v_uid, (select id from public.carts where store_id = p_store_id and user_id = v_uid and status = 'active' and deleted_at is null),
          v_email, 'pending', (v_quote ->> 'subtotal_cents')::int, (v_quote ->> 'discount_cents')::int,
          (v_quote ->> 'shipping_cents')::int, (v_quote ->> 'tax_cents')::int, (v_quote ->> 'total_cents')::int,
          (v_quote ->> 'tax_mode')::public.tax_mode, v_quote ->> 'tax_region',
          v_coupon_id, v_coupon_code, v_gc_id, v_gc_cents,
          (v_quote -> 'shipping_rate' ->> 'id')::uuid, v_quote -> 'shipping_rate',
          jsonb_build_object('name', concat_ws(' ', v_ship ->> 'first_name', v_ship ->> 'last_name'), 'line1', v_ship ->> 'line1',
                             'line2', v_ship ->> 'line2', 'postal_code', v_ship ->> 'postal_code', 'city', v_ship ->> 'city',
                             'country', upper(v_ship ->> 'country'), 'phone', p_payload ->> 'phone'),
          jsonb_build_object('name', concat_ws(' ', v_bill ->> 'first_name', v_bill ->> 'last_name'), 'line1', v_bill ->> 'line1',
                             'line2', v_bill ->> 'line2', 'postal_code', v_bill ->> 'postal_code', 'city', v_bill ->> 'city',
                             'country', upper(v_bill ->> 'country')),
          nullif(p_payload ->> 'nif', ''), coalesce(p_payload -> 'utm', '{}'), left(nullif(p_payload ->> 'customer_note', ''), 1000),
          v_expires, true)
  returning * into v_order;

  for v_line in select value from jsonb_array_elements(v_quote -> 'lines') loop
    insert into public.order_items (store_id, order_id, product_id, variant_id, sku, product_name, variant_label, quantity,
                                    unit_price_cents, discount_cents, total_cents, tax_class, tax_rate_bp, tax_cents)
    values (p_store_id, v_order.id, (v_line ->> 'product_id')::uuid, (v_line ->> 'variant_id')::uuid, v_line ->> 'sku',
            v_line ->> 'name', nullif((select string_agg(value, ' · ') from jsonb_each_text(v_line -> 'options')), ''),
            (v_line ->> 'quantity')::int, (v_line ->> 'unit_price_cents')::int, (v_line ->> 'discount_cents')::int,
            (v_line ->> 'total_cents')::int, (v_line ->> 'tax_class')::public.tax_class, (v_line ->> 'tax_rate_bp')::int,
            (v_line ->> 'tax_cents')::int);
    begin
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, order_id, created_by)
      values (p_store_id, (v_line ->> 'variant_id')::uuid, 'reserve', (v_line ->> 'quantity')::int, v_order.id, v_uid);
    exception when sqlstate 'P0002' then
      raise exception 'O artigo "%" esgotou entretanto.', v_line ->> 'name' using errcode = 'PT001';
    end;
  end loop;

  if v_gc_id is not null and v_gc_cents > 0 then
    update public.gift_cards set balance_cents = balance_cents - v_gc_cents where id = v_gc_id;
    insert into public.gift_card_transactions (store_id, gift_card_id, order_id, amount_cents, note, created_by)
    values (p_store_id, v_gc_id, v_order.id, -v_gc_cents, 'Utilizado na encomenda', v_uid);
  end if;

  if v_payable > 0 then
    insert into public.payments (store_id, order_id, provider, method, amount_cents, mbway_phone, expires_at)
    values (p_store_id, v_order.id,
            case when v_method in ('mbway', 'multibanco') then 'ifthenpay' else 'stripe' end::public.payment_provider,
            v_method, v_payable, nullif(right(v_mbway, 9), ''), v_expires)
    returning id into v_payment;
  else
    -- Coberta a 100% pelo cartão-oferta (ou promoção): passa imediatamente a paga.
    update public.orders set status = 'paid' where id = v_order.id;
  end if;

  insert into public.consents (store_id, user_id, type, granted, policy_version, source)
  values (p_store_id, v_uid, 'terms', true, coalesce(p_payload ->> 'policy_version', '1'), 'checkout');
  if coalesce((p_payload ->> 'newsletter')::boolean, false) then
    insert into public.consents (store_id, user_id, type, granted, policy_version, source)
    values (p_store_id, v_uid, 'newsletter', true, coalesce(p_payload ->> 'policy_version', '1'), 'checkout');
  end if;

  if v_customer_user = v_uid then
    insert into public.addresses (store_id, customer_id, first_name, last_name, line1, line2, postal_code, city, country_code, phone, is_default_shipping)
    select p_store_id, v_customer, v_ship ->> 'first_name', v_ship ->> 'last_name', v_ship ->> 'line1', nullif(v_ship ->> 'line2', ''),
           v_ship ->> 'postal_code', v_ship ->> 'city', upper(v_ship ->> 'country'), nullif(p_payload ->> 'phone', ''),
           not exists (select 1 from public.addresses where customer_id = v_customer and deleted_at is null)
    where not exists (select 1 from public.addresses where customer_id = v_customer and deleted_at is null
                        and line1 = v_ship ->> 'line1' and postal_code = v_ship ->> 'postal_code');
  end if;

  update public.carts set status = 'converted', customer_id = v_customer, email = v_email
   where store_id = p_store_id and user_id = v_uid and status = 'active' and deleted_at is null;

  return jsonb_build_object('order_id', v_order.id, 'number', v_order.number, 'access_token', v_order.access_token,
                            'total_cents', v_order.total_cents, 'payable_cents', v_payable,
                            'payment_id', v_payment, 'payment_method', v_method);
end $$;

-- Novo pagamento de encomenda pendente: cobra apenas o valor restante após cartão-oferta.
create or replace function public.order_new_payment(p_order_id uuid, p_token uuid, p_method public.payment_method, p_mbway_phone text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_payment uuid;
  v_phone text := regexp_replace(coalesce(p_mbway_phone, ''), '\D', '', 'g');
  v_payable integer;
begin
  select * into v_order from public.orders where id = p_order_id and access_token = p_token and deleted_at is null for update;
  v_payable := coalesce(v_order.total_cents - v_order.gift_card_cents, 0);
  if not found or v_order.status <> 'pending' or v_order.reservation_expires_at < now() or v_payable <= 0 then
    raise exception 'Esta encomenda já não aceita pagamentos.' using errcode = 'PT001';
  end if;
  if p_method = 'mbway' and v_phone !~ '^(351)?9[1236]\d{7}$' then
    raise exception 'Número MB WAY inválido.' using errcode = 'PT001';
  end if;
  update public.payments set status = 'cancelled' where order_id = p_order_id and status in ('pending', 'failed');
  insert into public.payments (store_id, order_id, provider, method, amount_cents, mbway_phone, expires_at)
  values (v_order.store_id, v_order.id,
          case when p_method in ('mbway', 'multibanco') then 'ifthenpay' else 'stripe' end::public.payment_provider,
          p_method, v_payable, nullif(right(v_phone, 9), ''),
          least(v_order.reservation_expires_at, now() + case when p_method = 'mbway' then interval '15 minutes' else interval '3 days' end))
  returning id into v_payment;
  return v_payment;
end $$;

-- Cancelar / expirar encomenda pendente repõe também o saldo do cartão-oferta.
create or replace function private.order_stock_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_item record;
begin
  if old.status = 'pending' and old.stock_reserved and new.status in ('paid', 'cancelled') then
    for v_item in select variant_id, quantity from public.order_items where order_id = new.id and deleted_at is null loop
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, order_id, created_by)
      values (new.store_id, v_item.variant_id, case when new.status = 'paid' then 'sale' else 'release' end::public.inventory_reason,
              v_item.quantity, new.id, auth.uid());
    end loop;
    new.stock_reserved := false;
  end if;

  if old.status = 'pending' and new.status = 'paid' and new.coupon_id is not null then
    update public.coupons set uses_count = uses_count + 1 where id = new.coupon_id;
    insert into public.coupon_redemptions (store_id, coupon_id, order_id, customer_id, discount_cents)
    values (new.store_id, new.coupon_id, new.id, new.customer_id, new.discount_cents)
    on conflict (coupon_id, order_id) do nothing;
  end if;

  if old.status = 'pending' and new.status = 'cancelled' then
    update public.payments set status = 'cancelled' where order_id = new.id and status = 'pending';
    if new.gift_card_id is not null and new.gift_card_cents > 0 then
      update public.gift_cards set balance_cents = balance_cents + new.gift_card_cents where id = new.gift_card_id;
      insert into public.gift_card_transactions (store_id, gift_card_id, order_id, amount_cents, note)
      values (new.store_id, new.gift_card_id, new.id, new.gift_card_cents, 'Saldo reposto: encomenda cancelada');
    end if;
  end if;
  return new;
end $$;

-- Reembolsos com suporte a encomendas pagas parcial ou totalmente com cartão-oferta.
create or replace function public.refund_begin(p_order_id uuid, p_amount_cents integer, p_reason text,
  p_return_id uuid default null, p_restock boolean default false, p_manual boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_pay public.payments;
  v_has_pay boolean;
  v_ext_avail integer := 0;
  v_gc_avail integer := 0;
  v_ext_part integer := 0;
  v_gc_part integer := 0;
  v_refund uuid;
begin
  select * into v_order from public.orders where id = p_order_id and deleted_at is null for update;
  if not found or not private.can_manage_orders(v_order.store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;

  select * into v_pay from public.payments
   where order_id = v_order.id and status in ('succeeded', 'partially_refunded') and deleted_at is null
   order by paid_at desc nulls last limit 1 for update;
  v_has_pay := found;

  if v_has_pay then
    v_ext_avail := v_pay.amount_cents - v_pay.refunded_cents - coalesce((
      select sum(amount_cents - gift_card_cents) from public.refunds
       where payment_id = v_pay.id and status = 'pending' and deleted_at is null
    ), 0)::int;
  end if;

  if v_order.gift_card_id is not null and v_order.gift_card_cents > 0 and v_order.status in ('paid', 'processing', 'shipped', 'delivered') then
    v_gc_avail := v_order.gift_card_cents - coalesce((
      select sum(gift_card_cents) from public.refunds
       where order_id = v_order.id and status in ('succeeded', 'pending') and deleted_at is null
    ), 0)::int;
  end if;

  if not v_has_pay and v_gc_avail <= 0 then
    raise exception 'Esta encomenda não tem nenhum pagamento recebido para reembolsar.' using errcode = 'PT001';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Indique o valor a reembolsar.' using errcode = 'PT001'; end if;
  if p_amount_cents > v_ext_avail + v_gc_avail then
    raise exception 'O valor máximo que pode reembolsar é % €.',
      to_char((v_ext_avail + v_gc_avail) / 100.0, 'FM999990D00') using errcode = 'PT001';
  end if;
  if p_restock and v_order.status not in ('paid', 'processing', 'cancelled') then
    raise exception 'A encomenda já foi enviada: reponha o stock ao receber a devolução.' using errcode = 'PT001';
  end if;
  if p_return_id is not null and not exists (select 1 from public.return_requests where id = p_return_id and order_id = v_order.id
                                                and status in ('approved', 'received', 'requested') and deleted_at is null) then
    raise exception 'Devolução inválida.' using errcode = 'PT001';
  end if;

  v_ext_part := least(p_amount_cents, greatest(0, v_ext_avail));
  v_gc_part := p_amount_cents - v_ext_part;

  insert into public.refunds (store_id, order_id, payment_id, amount_cents, gift_card_cents, reason, created_by, return_id, restock, manual)
  values (v_order.store_id, v_order.id, case when v_ext_part > 0 then v_pay.id end, p_amount_cents, v_gc_part,
          nullif(left(btrim(coalesce(p_reason, '')), 500), ''),
          auth.uid(), p_return_id, coalesce(p_restock, false), coalesce(p_manual, false) or v_ext_part = 0)
  returning id into v_refund;

  return jsonb_build_object(
    'refund_id', v_refund,
    'payment_id', case when v_ext_part > 0 then v_pay.id end,
    'provider', case when v_ext_part > 0 then v_pay.provider::text end,
    'method', case when v_ext_part > 0 then v_pay.method::text else 'gift_card' end,
    'provider_payment_id', case when v_ext_part > 0 then v_pay.provider_payment_id end,
    'amount_cents', v_ext_part,
    'total_refund_cents', p_amount_cents,
    'gift_card_cents', v_gc_part,
    'manual', coalesce(p_manual, false) or v_ext_part = 0
  );
end $$;

create or replace function public.refund_finish(p_refund_id uuid, p_ok boolean, p_provider_refund_id text default null, p_error text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ref public.refunds;
  v_pay public.payments;
  v_order public.orders;
  v_item record;
  v_ext_cents integer;
  v_total_refunded integer;
  v_full boolean;
begin
  select * into v_ref from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'Reembolso desconhecido' using errcode = 'PT001'; end if;
  if v_ref.status <> 'pending' then return jsonb_build_object('order_id', v_ref.order_id, 'already', true, 'status', v_ref.status); end if;

  if not p_ok then
    update public.refunds set status = 'failed', error = left(p_error, 500), completed_at = now() where id = v_ref.id;
    return jsonb_build_object('order_id', v_ref.order_id, 'already', false, 'status', 'failed');
  end if;

  update public.refunds set status = 'succeeded', provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
         error = null, completed_at = now() where id = v_ref.id;

  v_ext_cents := v_ref.amount_cents - v_ref.gift_card_cents;
  if v_ref.payment_id is not null and v_ext_cents > 0 then
    update public.payments set refunded_cents = refunded_cents + v_ext_cents,
           status = case when refunded_cents + v_ext_cents >= amount_cents then 'refunded' else 'partially_refunded' end::public.payment_status
     where id = v_ref.payment_id returning * into v_pay;
  end if;

  select * into v_order from public.orders where id = v_ref.order_id for update;
  if v_ref.gift_card_cents > 0 and v_order.gift_card_id is not null then
    update public.gift_cards set balance_cents = least(initial_cents, balance_cents + v_ref.gift_card_cents)
     where id = v_order.gift_card_id;
    insert into public.gift_card_transactions (store_id, gift_card_id, order_id, refund_id, amount_cents, note, created_by)
    values (v_order.store_id, v_order.gift_card_id, v_order.id, v_ref.id, v_ref.gift_card_cents, 'Reembolso em cartão-oferta', v_ref.created_by);
  end if;

  select coalesce(sum(amount_cents), 0) into v_total_refunded
    from public.refunds where order_id = v_order.id and status = 'succeeded' and deleted_at is null;
  v_full := v_total_refunded >= v_order.total_cents;
  if v_full and v_order.status in ('paid', 'processing', 'shipped', 'delivered') then
    update public.orders set status = 'refunded' where id = v_order.id;
  end if;

  if v_ref.restock then
    for v_item in select variant_id, quantity from public.order_items where order_id = v_order.id and deleted_at is null loop
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, order_id, note, created_by)
      values (v_order.store_id, v_item.variant_id, 'return', v_item.quantity, v_order.id, 'Encomenda reembolsada antes do envio', v_ref.created_by);
    end loop;
  end if;
  if v_ref.return_id is not null then
    update public.return_requests set status = 'refunded', refund_id = v_ref.id where id = v_ref.return_id;
  end if;
  return jsonb_build_object('order_id', v_order.id, 'already', false, 'status', 'succeeded', 'order_refunded', v_full);
end $$;

-- Página pública mostra também o valor pago com cartão-oferta.
create or replace function public.order_public(p_order_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'placed_at', o.placed_at, 'email', o.email,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'shipping_cents', o.shipping_cents,
    'tax_cents', o.tax_cents, 'total_cents', o.total_cents, 'gift_card_cents', o.gift_card_cents,
    'payable_cents', o.total_cents - o.gift_card_cents, 'coupon_code', o.coupon_code,
    'shipping', o.shipping_snapshot, 'address', o.shipping_address, 'expires_at', o.reservation_expires_at,
    'store_id', o.store_id,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'label', i.variant_label, 'quantity', i.quantity,
                                                           'total_cents', i.total_cents) order by i.created_at), '[]')
              from public.order_items i where i.order_id = o.id),
    'payment', (select jsonb_build_object('id', p.id, 'method', p.method, 'status', p.status, 'amount_cents', p.amount_cents,
                                          'mb_entity', p.mb_entity, 'mb_reference', p.mb_reference, 'expires_at', p.expires_at,
                                          'mbway_phone', case when p.mbway_phone is not null then '•••••' || right(p.mbway_phone, 4) end,
                                          'failure_reason', p.failure_reason, 'provider', p.provider,
                                          'sandbox', coalesce(p.provider_payment_id like 'sandbox\_%', false))
                from public.payments p where p.order_id = o.id order by p.created_at desc limit 1),
    'shipment', (select jsonb_build_object('carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url)
                 from public.shipments s where s.order_id = o.id and s.deleted_at is null order by s.created_at desc limit 1)
  )
  from public.orders o
  where o.id = p_order_id and o.access_token = p_token and o.deleted_at is null
$$;

-- Permissões
revoke execute on function private.random_gift_code() from public, anon, authenticated;
revoke execute on function public.gift_card_issue(uuid, integer, text, text, text, timestamptz, text),
  public.gift_card_toggle(uuid, boolean) from public, anon;
grant execute on function public.gift_card_issue(uuid, integer, text, text, text, timestamptz, text),
  public.gift_card_toggle(uuid, boolean) to authenticated;

revoke execute on function public.checkout_quote(uuid, text, text, uuid, text, text, text) from public, anon;
grant execute on function public.checkout_quote(uuid, text, text, uuid, text, text, text) to authenticated;
