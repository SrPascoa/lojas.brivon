-- =============================================================================
-- Fase 2: carrinho, checkout, pagamentos e stock.
-- Regra de ouro: o cliente só escolhe O QUÊ (variante, quantidade, morada, portes, cupão);
-- Código de erro das regras de negócio mostradas ao cliente: PT001 (P0004 é o assert_failure do Postgres).
-- preços, IVA, portes, descontos e totais são SEMPRE calculados aqui, numa transação.
-- =============================================================================

alter table public.orders
  add column if not exists access_token uuid not null default gen_random_uuid(),   -- link da página de confirmação
  add column if not exists stock_reserved boolean not null default false;           -- tem reservas ativas (checkout)

-- Região fiscal/logística a partir do país e código postal (igual à coluna gerada de addresses).
create or replace function private.region_of(p_country text, p_postal text) returns text
language sql immutable set search_path = '' as $$
  select case
    when upper(p_country) = 'PT' and p_postal ~ '^9[0-4]' then 'PT-30'
    when upper(p_country) = 'PT' and p_postal ~ '^9[5-9]' then 'PT-20'
    else upper(p_country)
  end
$$;

-- -----------------------------------------------------------------------------
-- Carrinho (um por utilizador e loja; visitantes usam sessão anónima do Supabase)
-- -----------------------------------------------------------------------------
create or replace function private.active_cart(p_store_id uuid, p_create boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_cart uuid;
begin
  if v_uid is null then
    raise exception 'Sessão necessária' using errcode = '42501';
  end if;
  select id into v_cart from public.carts
   where store_id = p_store_id and user_id = v_uid and status = 'active' and deleted_at is null
   for update;
  if v_cart is null and p_create then
    if not exists (select 1 from public.stores where id = p_store_id and status = 'active' and deleted_at is null) then
      raise exception 'Loja indisponível' using errcode = 'PT001';
    end if;
    insert into public.carts (store_id, user_id) values (p_store_id, v_uid) returning id into v_cart;
  end if;
  return v_cart;
end $$;

create or replace function public.cart_get(p_store_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_cart uuid;
  v_items jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('items', '[]'::jsonb, 'count', 0, 'subtotal_cents', 0, 'weight_g', 0);
  end if;
  select id into v_cart from public.carts
   where store_id = p_store_id and user_id = auth.uid() and status = 'active' and deleted_at is null;

  select coalesce(jsonb_agg(x order by x.added_at), '[]') into v_items from (
    select ci.id as item_id, ci.created_at as added_at, ci.quantity, v.id as variant_id, v.sku, v.options, v.weight_g,
           v.price_cents as unit_price_cents, v.compare_at_price_cents, p.id as product_id, p.slug, p.name,
           v.price_cents * ci.quantity as line_total_cents,
           case when v.is_active and v.deleted_at is null and p.status = 'active' and p.deleted_at is null
                then greatest(0, v.stock_on_hand - v.stock_reserved) else 0 end as available,
           (select im.storage_path from public.product_images im
             where im.product_id = p.id and im.deleted_at is null order by im.position limit 1) as image
    from public.cart_items ci
    join public.product_variants v on v.id = ci.variant_id
    join public.products p on p.id = v.product_id
    where ci.cart_id = v_cart and ci.deleted_at is null
  ) x;

  return jsonb_build_object(
    'cart_id', v_cart,
    'items', v_items,
    'count', coalesce((select sum((i ->> 'quantity')::int) from jsonb_array_elements(v_items) i), 0),
    'subtotal_cents', coalesce((select sum((i ->> 'line_total_cents')::int) from jsonb_array_elements(v_items) i), 0),
    'weight_g', coalesce((select sum((i ->> 'weight_g')::int * (i ->> 'quantity')::int) from jsonb_array_elements(v_items) i), 0)
  );
end $$;

-- p_mode 'add' soma à quantidade atual; 'set' define-a (0 remove).
create or replace function public.cart_set_item(p_store_id uuid, p_variant_id uuid, p_quantity integer, p_mode text default 'set')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cart uuid;
  v_available integer;
  v_current integer;
  v_item uuid;
  v_qty integer;
begin
  select greatest(0, v.stock_on_hand - v.stock_reserved) into v_available
  from public.product_variants v join public.products p on p.id = v.product_id
  where v.id = p_variant_id and v.store_id = p_store_id and v.is_active and v.deleted_at is null
    and p.status = 'active' and p.deleted_at is null;
  if v_available is null then
    raise exception 'Produto indisponível' using errcode = 'PT001';
  end if;

  v_cart := private.active_cart(p_store_id, true);
  select id, quantity into v_item, v_current from public.cart_items
   where cart_id = v_cart and variant_id = p_variant_id and deleted_at is null;

  v_qty := case when p_mode = 'add' then coalesce(v_current, 0) + coalesce(p_quantity, 1) else coalesce(p_quantity, 0) end;
  v_qty := least(greatest(v_qty, 0), 99, v_available);

  if v_qty = 0 then
    update public.cart_items set deleted_at = now() where id = v_item;
  elsif v_item is null then
    insert into public.cart_items (store_id, cart_id, variant_id, quantity) values (p_store_id, v_cart, p_variant_id, v_qty);
  else
    update public.cart_items set quantity = v_qty where id = v_item;
  end if;
  update public.carts set last_activity_at = now() where id = v_cart;
  return public.cart_get(p_store_id);
end $$;

-- -----------------------------------------------------------------------------
-- Cálculo do checkout (usado no orçamento e na criação da encomenda)
-- -----------------------------------------------------------------------------
create or replace function private.checkout_compute(
  p_store_id uuid, p_country text, p_postal_code text, p_shipping_rate_id uuid, p_coupon_code text, p_email text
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
  v_errors text[] := '{}';
begin
  select * into v_store from public.stores where id = p_store_id and status = 'active' and deleted_at is null;
  if not found then raise exception 'Loja indisponível' using errcode = 'PT001'; end if;

  -- Modo de IVA (ver migration 0005)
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

  -- Cupão
  if nullif(btrim(p_coupon_code), '') is not null then
    select * into v_coupon from public.coupons
     where store_id = p_store_id and code = upper(btrim(p_coupon_code)) and deleted_at is null and is_active;
    if not found then v_coupon_msg := 'Cupão inválido.';
    elsif v_coupon.starts_at is not null and v_coupon.starts_at > now() then v_coupon_msg := 'Este cupão ainda não está ativo.';
    elsif v_coupon.ends_at is not null and v_coupon.ends_at < now() then v_coupon_msg := 'Este cupão expirou.';
    elsif v_coupon.max_uses is not null and v_coupon.uses_count >= v_coupon.max_uses then v_coupon_msg := 'Este cupão já foi totalmente utilizado.';
    elsif v_subtotal < v_coupon.min_subtotal_cents then
      v_coupon_msg := 'Compra mínima de ' || to_char(v_coupon.min_subtotal_cents / 100.0, 'FM999990D00') || ' € para este cupão.';
    elsif v_coupon.max_uses_per_customer is not null and p_email is not null and (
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
  end if;

  -- Zona de envio: a primeira (por prioridade) que inclua a região/país; senão "resto do mundo".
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

  -- Linhas: desconto repartido proporcionalmente (para o IVA ficar certo em cada taxa).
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

  -- IVA dos portes: taxa normal da região aplicada (0 na exportação).
  v_ship_rate_bp := case when v_mode = 'export' then 0 else coalesce(public.resolve_tax_rate(p_store_id, v_tax_region, 'normal'), 0) end;
  v_tax := v_tax + round(v_shipping::numeric * v_ship_rate_bp / (10000 + v_ship_rate_bp))::int;

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal_cents', v_subtotal,
    'discount_cents', v_discount,
    'shipping_cents', v_shipping,
    'tax_cents', v_tax,
    'total_cents', v_subtotal - v_discount + v_shipping,
    'tax_mode', v_mode,
    'tax_region', v_tax_region,
    'region', v_region,
    'shipping_options', v_options,
    'shipping_rate', v_rate,
    'coupon', case when nullif(btrim(p_coupon_code), '') is null then null
                   else jsonb_build_object('code', upper(btrim(p_coupon_code)), 'valid', v_coupon_msg is null,
                                           'message', coalesce(v_coupon_msg, 'Cupão aplicado.'),
                                           'id', v_coupon.id, 'free_shipping', v_free_shipping) end,
    'errors', to_jsonb(v_errors)
  );
end $$;

create or replace function public.checkout_quote(
  p_store_id uuid, p_country text, p_postal_code text, p_shipping_rate_id uuid default null,
  p_coupon_code text default null, p_email text default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.checkout_compute(p_store_id, p_country, p_postal_code, p_shipping_rate_id, p_coupon_code, p_email)
$$;

-- -----------------------------------------------------------------------------
-- Criar encomenda: valida tudo, reserva stock e cria o pagamento pendente.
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
begin
  if v_uid is null then raise exception 'Sessão necessária' using errcode = '42501'; end if;

  -- Validações de dados (mensagens mostradas ao cliente)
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
  begin
    v_method := (p_payload ->> 'payment_method')::public.payment_method;
  exception when others then
    raise exception 'Método de pagamento inválido.' using errcode = 'PT001';
  end;
  if v_method = 'mbway' and v_mbway !~ '^(351)?9[1236]\d{7}$' then
    raise exception 'Número MB WAY inválido (telemóvel português).' using errcode = 'PT001';
  end if;

  -- Proteção contra reservas abusivas de stock.
  if (select count(*) from public.orders where user_id = v_uid and status = 'pending'
        and placed_at > now() - interval '1 hour') >= 3 then
    raise exception 'Tem demasiadas encomendas por pagar. Conclua ou aguarde alguns minutos.' using errcode = 'PT001';
  end if;

  perform private.active_cart(p_store_id, false);   -- bloqueia o carrinho até ao fim da transação
  v_quote := private.checkout_compute(p_store_id, v_ship ->> 'country', v_ship ->> 'postal_code',
                                      nullif(p_payload ->> 'shipping_rate_id', '')::uuid, p_payload ->> 'coupon_code', v_email);
  if jsonb_array_length(v_quote -> 'errors') > 0 then
    raise exception '%', v_quote -> 'errors' ->> 0 using errcode = 'PT001';
  end if;
  if (v_quote -> 'coupon') is not null and not (v_quote -> 'coupon' ->> 'valid')::boolean then
    raise exception '%', v_quote -> 'coupon' ->> 'message' using errcode = 'PT001';
  end if;

  -- Cliente (um por e-mail e loja)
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

  v_expires := now() + case v_method when 'multibanco' then interval '3 days' when 'mbway' then interval '15 minutes' else interval '40 minutes' end;

  insert into public.orders (store_id, customer_id, user_id, cart_id, email, status, subtotal_cents, discount_cents,
                             shipping_cents, tax_cents, total_cents, tax_mode, tax_region, coupon_id, coupon_code,
                             shipping_rate_id, shipping_snapshot, shipping_address, billing_address, nif, utm,
                             customer_note, reservation_expires_at, stock_reserved)
  values (p_store_id, v_customer, v_uid, (select id from public.carts where store_id = p_store_id and user_id = v_uid and status = 'active' and deleted_at is null),
          v_email, 'pending', (v_quote ->> 'subtotal_cents')::int, (v_quote ->> 'discount_cents')::int,
          (v_quote ->> 'shipping_cents')::int, (v_quote ->> 'tax_cents')::int, (v_quote ->> 'total_cents')::int,
          (v_quote ->> 'tax_mode')::public.tax_mode, v_quote ->> 'tax_region',
          nullif(v_quote -> 'coupon' ->> 'id', '')::uuid, v_quote -> 'coupon' ->> 'code',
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

  insert into public.payments (store_id, order_id, provider, method, amount_cents, mbway_phone, expires_at)
  values (p_store_id, v_order.id,
          case when v_method in ('mbway', 'multibanco') then 'ifthenpay' else 'stripe' end::public.payment_provider,
          v_method, v_order.total_cents, nullif(right(v_mbway, 9), ''), v_expires)
  returning id into v_payment;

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
                            'total_cents', v_order.total_cents, 'payment_id', v_payment, 'payment_method', v_method);
end $$;

-- -----------------------------------------------------------------------------
-- Stock acompanha o estado: pending → paid converte reservas em venda; pending → cancelled liberta-as.
-- Também conta o cupão quando a encomenda é paga.
-- -----------------------------------------------------------------------------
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
  end if;
  return new;
end $$;
drop trigger if exists orders_stock_sync on public.orders; create trigger orders_stock_sync before update of status on public.orders
  for each row execute function private.order_stock_sync();

-- -----------------------------------------------------------------------------
-- Pagamentos (só o servidor: webhooks e verificação de estado)
-- -----------------------------------------------------------------------------
create or replace function public.payment_confirm(p_payment_id uuid, p_amount_cents integer, p_provider_ref text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.payments;
  v_order public.orders;
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'Pagamento desconhecido' using errcode = 'PT001'; end if;
  if v_pay.status = 'succeeded' then
    return jsonb_build_object('order_id', v_pay.order_id, 'already', true);
  end if;
  if p_amount_cents is not null and p_amount_cents <> v_pay.amount_cents then
    raise exception 'Valor pago (%) diferente do esperado (%)', p_amount_cents, v_pay.amount_cents using errcode = 'PT001';
  end if;

  update public.payments set status = 'succeeded', paid_at = now(),
         provider_payment_id = coalesce(p_provider_ref, provider_payment_id)
   where id = v_pay.id;

  select * into v_order from public.orders where id = v_pay.order_id for update;
  if v_order.status = 'pending' then
    update public.orders set status = 'paid' where id = v_order.id;
  elsif v_order.status = 'cancelled' then
    -- Pagamento depois da expiração (ex.: referência MB paga tarde): fica para a equipa decidir.
    update public.orders set staff_note = concat_ws(E'\n', staff_note,
      to_char(now() at time zone 'Europe/Lisbon', 'DD/MM HH24:MI') || ' — Pagamento recebido depois de a encomenda expirar. Reembolsar ou contactar o cliente.')
     where id = v_order.id;
  end if;
  return jsonb_build_object('order_id', v_order.id, 'already', false);
end $$;

create or replace function public.payment_fail(p_payment_id uuid, p_reason text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'failed', failure_reason = left(p_reason, 300)
   where id = p_payment_id and status = 'pending'
$$;

-- Liberta o stock das encomendas não pagas a tempo (pg_cron a cada 5 minutos).
create or replace function public.expire_pending_orders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.payments p set status = 'expired'
    from public.orders o
   where o.id = p.order_id and p.status = 'pending' and o.status = 'pending'
     and o.reservation_expires_at < now() and o.deleted_at is null;
  update public.orders set status = 'cancelled',
         staff_note = concat_ws(E'\n', staff_note, 'Expirada automaticamente: pagamento não recebido a tempo.')
   where status = 'pending' and reservation_expires_at < now() and deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Novo pagamento para uma encomenda pendente (ex.: MB WAY recusado → tentar outra vez).
create or replace function public.order_new_payment(p_order_id uuid, p_token uuid, p_method public.payment_method, p_mbway_phone text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_payment uuid;
  v_phone text := regexp_replace(coalesce(p_mbway_phone, ''), '\D', '', 'g');
begin
  select * into v_order from public.orders where id = p_order_id and access_token = p_token and deleted_at is null for update;
  if not found or v_order.status <> 'pending' or v_order.reservation_expires_at < now() then
    raise exception 'Esta encomenda já não aceita pagamentos.' using errcode = 'PT001';
  end if;
  if p_method = 'mbway' and v_phone !~ '^(351)?9[1236]\d{7}$' then
    raise exception 'Número MB WAY inválido.' using errcode = 'PT001';
  end if;
  update public.payments set status = 'cancelled' where order_id = p_order_id and status in ('pending', 'failed');
  insert into public.payments (store_id, order_id, provider, method, amount_cents, mbway_phone, expires_at)
  values (v_order.store_id, v_order.id,
          case when p_method in ('mbway', 'multibanco') then 'ifthenpay' else 'stripe' end::public.payment_provider,
          p_method, v_order.total_cents, nullif(right(v_phone, 9), ''),
          least(v_order.reservation_expires_at, now() + case when p_method = 'mbway' then interval '15 minutes' else interval '3 days' end))
  returning id into v_payment;
  return v_payment;
end $$;

-- Página pública de confirmação (link com token, sem precisar de conta).
create or replace function public.order_public(p_order_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'placed_at', o.placed_at, 'email', o.email,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'shipping_cents', o.shipping_cents,
    'tax_cents', o.tax_cents, 'total_cents', o.total_cents, 'coupon_code', o.coupon_code,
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

-- -----------------------------------------------------------------------------
-- Permissões das funções
-- -----------------------------------------------------------------------------
revoke execute on function public.cart_get(uuid), public.cart_set_item(uuid, uuid, integer, text),
  public.checkout_quote(uuid, text, text, uuid, text, text), public.checkout_place_order(uuid, jsonb)
  from public, anon;
grant execute on function public.cart_get(uuid), public.cart_set_item(uuid, uuid, integer, text),
  public.checkout_quote(uuid, text, text, uuid, text, text), public.checkout_place_order(uuid, jsonb)
  to authenticated;

revoke execute on function public.order_public(uuid, uuid), public.order_new_payment(uuid, uuid, public.payment_method, text) from public;
grant execute on function public.order_public(uuid, uuid), public.order_new_payment(uuid, uuid, public.payment_method, text) to anon, authenticated;

revoke execute on function public.payment_confirm(uuid, integer, text), public.payment_fail(uuid, text),
  public.expire_pending_orders() from public, anon, authenticated;
grant execute on function public.payment_confirm(uuid, integer, text), public.payment_fail(uuid, text),
  public.expire_pending_orders() to service_role;

-- pg_cron (disponível no Supabase; ausente nos testes locais).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expirar-encomendas', '*/5 * * * *', 'select public.expire_pending_orders()');
  end if;
end $$;
