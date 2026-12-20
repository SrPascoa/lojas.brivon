-- =============================================================================
-- Conversão: carrinho abandonado, "avise-me quando houver stock", portes grátis,
-- descadastro de e-mails e limite de pedidos (contra abuso de e-mail).
-- Os e-mails saem do servidor (rota /api/cron/tarefas); aqui só se escolhe a quem enviar,
-- marcando antes de devolver, para dois agendamentos em simultâneo não enviarem duas vezes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Descadastro (por loja): quem pediu para não receber lembretes não os volta a receber.
-- -----------------------------------------------------------------------------
create table public.email_suppressions (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id),
  email       text not null check (email = lower(email)),
  reason      text not null default 'unsubscribe',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (store_id, email)
);

-- -----------------------------------------------------------------------------
-- Carrinho abandonado
-- -----------------------------------------------------------------------------
alter table public.carts add column recovery_token uuid not null default gen_random_uuid();

-- O checkout guarda o e-mail assim que o cliente o escreve (para o lembrete, se não terminar).
create or replace function public.cart_set_email(p_store_id uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if auth.uid() is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then return; end if;
  update public.carts set email = v_email
   where store_id = p_store_id and user_id = auth.uid() and status = 'active' and deleted_at is null;
end $$;

-- Escolhe os carrinhos a lembrar e marca-os. 1.º lembrete 1 h depois da última atividade,
-- 2.º às 24 h; nada depois de 7 dias. Ignora carrinhos de quem já encomendou entretanto.
create or replace function public.abandoned_carts_claim(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_result jsonb;
begin
  with due as (
    select c.id, case when c.recovery_email_1h_sent_at is null then '1h' else '24h' end as stage
    from public.carts c
    join public.stores s on s.id = c.store_id and s.status = 'active' and s.deleted_at is null
    where c.status = 'active' and c.deleted_at is null and c.email is not null
      and c.last_activity_at between now() - interval '7 days' and now() - interval '1 hour'
      and (c.recovery_email_1h_sent_at is null
           or (c.recovery_email_24h_sent_at is null and c.last_activity_at < now() - interval '24 hours'
               and c.recovery_email_1h_sent_at < now() - interval '12 hours'))
      and exists (select 1 from public.cart_items i where i.cart_id = c.id and i.deleted_at is null)
      and not exists (select 1 from public.email_suppressions x where x.store_id = c.store_id and x.email = c.email and x.deleted_at is null)
      and not exists (select 1 from public.orders o where o.store_id = c.store_id and o.email = c.email
                        and o.placed_at > c.last_activity_at - interval '1 hour' and o.deleted_at is null)
    order by c.last_activity_at
    limit greatest(1, least(p_limit, 200))
    for update of c skip locked
  ), marked as (
    update public.carts c set
      recovery_email_1h_sent_at = case when d.stage = '1h' then now() else c.recovery_email_1h_sent_at end,
      recovery_email_24h_sent_at = case when d.stage = '24h' then now() else c.recovery_email_24h_sent_at end
    from due d where d.id = c.id
    returning c.id, c.store_id, c.email, c.recovery_token, d.stage
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'cart_id', m.id, 'store_id', m.store_id, 'email', m.email, 'token', m.recovery_token, 'stage', m.stage,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'quantity', i.quantity, 'price_cents', v.price_cents,
                'label', nullif((select string_agg(value, ' · ') from jsonb_each_text(v.options)), ''),
                'image', (select im.storage_path from public.product_images im where im.product_id = p.id and im.deleted_at is null
                           order by im.position limit 1)) order by i.created_at), '[]')
              from public.cart_items i join public.product_variants v on v.id = i.variant_id join public.products p on p.id = v.product_id
              where i.cart_id = m.id and i.deleted_at is null)
  )), '[]') into v_result
  from marked m;
  return v_result;
end $$;

-- Link do e-mail: junta os artigos do carrinho lembrado ao carrinho da sessão atual
-- (pode ser outro dispositivo ou navegador). Devolve o n.º de artigos copiados.
create or replace function public.cart_recover(p_cart_id uuid, p_token uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_src public.carts;
  v_item record;
  v_n integer := 0;
begin
  if auth.uid() is null then raise exception 'Sessão necessária' using errcode = '42501'; end if;
  select * into v_src from public.carts where id = p_cart_id and recovery_token = p_token and deleted_at is null;
  if not found then raise exception 'Este link já não é válido.' using errcode = 'PT001'; end if;
  if v_src.user_id = auth.uid() and v_src.status = 'active' then return 0; end if;
  for v_item in select i.variant_id, i.quantity from public.cart_items i where i.cart_id = v_src.id and i.deleted_at is null loop
    begin
      perform public.cart_set_item(v_src.store_id, v_item.variant_id, v_item.quantity, 'add');
      v_n := v_n + 1;
    exception when sqlstate 'PT001' then null;  -- produto já indisponível: ignora
    end;
  end loop;
  return v_n;
end $$;

-- Descadastro a partir do link de um lembrete.
create or replace function public.cart_unsubscribe(p_cart_id uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_cart public.carts;
begin
  select * into v_cart from public.carts where id = p_cart_id and recovery_token = p_token;
  if not found or v_cart.email is null then return false; end if;
  insert into public.email_suppressions (store_id, email) values (v_cart.store_id, v_cart.email)
  on conflict (store_id, email) do update set deleted_at = null;
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- Avise-me quando voltar a haver stock
-- -----------------------------------------------------------------------------
create table public.stock_alerts (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id),
  variant_id   uuid not null,
  email        text not null check (email = lower(email)),
  token        uuid not null default gen_random_uuid(),
  notified_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  foreign key (store_id, variant_id) references public.product_variants (store_id, id)
);
create unique index stock_alerts_open_key on public.stock_alerts (variant_id, email) where notified_at is null and deleted_at is null;
create index stock_alerts_pending_idx on public.stock_alerts (variant_id) where notified_at is null and deleted_at is null;

create or replace function public.stock_alert_subscribe(p_store_id uuid, p_variant_id uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'E-mail inválido.' using errcode = 'PT001';
  end if;
  if not exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id
                  join public.stores s on s.id = v.store_id
                 where v.id = p_variant_id and v.store_id = p_store_id and v.is_active and v.deleted_at is null
                   and p.status = 'active' and p.deleted_at is null and s.status = 'active') then
    raise exception 'Produto indisponível.' using errcode = 'PT001';
  end if;
  -- Contra abuso: no máximo 20 avisos por e-mail e loja, e 200 por loja por hora.
  if (select count(*) from public.stock_alerts where store_id = p_store_id and email = v_email
        and notified_at is null and deleted_at is null) >= 20
     or (select count(*) from public.stock_alerts where store_id = p_store_id and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Demasiados pedidos. Tente mais tarde.' using errcode = 'PT001';
  end if;
  insert into public.stock_alerts (store_id, variant_id, email) values (p_store_id, p_variant_id, v_email)
  on conflict (variant_id, email) where notified_at is null and deleted_at is null do nothing;
end $$;

-- Avisos cujo artigo voltou a ter stock (e marca-os como enviados).
create or replace function public.stock_alerts_claim(p_limit integer default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_result jsonb;
begin
  with due as (
    select a.id from public.stock_alerts a
    join public.product_variants v on v.id = a.variant_id
    join public.products p on p.id = v.product_id
    join public.stores s on s.id = a.store_id
    where a.notified_at is null and a.deleted_at is null
      and v.is_active and v.deleted_at is null and v.stock_on_hand - v.stock_reserved > 0
      and p.status = 'active' and p.deleted_at is null and s.status = 'active' and s.deleted_at is null
      and not exists (select 1 from public.email_suppressions x where x.store_id = a.store_id and x.email = a.email and x.deleted_at is null)
    order by a.created_at
    limit greatest(1, least(p_limit, 500))
    for update of a skip locked
  ), marked as (
    update public.stock_alerts a set notified_at = now() from due where due.id = a.id
    returning a.id, a.store_id, a.variant_id, a.email, a.token
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'store_id', m.store_id, 'email', m.email, 'token', m.token,
    'product', p.name, 'slug', p.slug, 'price_cents', v.price_cents,
    'label', nullif((select string_agg(value, ' · ') from jsonb_each_text(v.options)), ''),
    'image', (select im.storage_path from public.product_images im where im.product_id = p.id and im.deleted_at is null order by im.position limit 1)
  )), '[]') into v_result
  from marked m join public.product_variants v on v.id = m.variant_id join public.products p on p.id = v.product_id;
  return v_result;
end $$;

create or replace function public.stock_alert_cancel(p_alert_id uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_alert public.stock_alerts;
begin
  select * into v_alert from public.stock_alerts where id = p_alert_id and token = p_token;
  if not found then return false; end if;
  update public.stock_alerts set deleted_at = coalesce(deleted_at, now()) where store_id = v_alert.store_id and email = v_alert.email and notified_at is null;
  insert into public.email_suppressions (store_id, email) values (v_alert.store_id, v_alert.email)
  on conflict (store_id, email) do update set deleted_at = null;
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- "Faltam X € para portes grátis": o limiar mais baixo das tarifas da zona do Continente
-- (ou da região indicada). null se a loja não tiver portes grátis.
-- -----------------------------------------------------------------------------
create or replace function public.free_shipping_threshold(p_store_id uuid, p_region text default 'PT') returns integer
language sql stable security definer set search_path = '' as $$
  select min(r.free_over_cents) from public.shipping_rates r
  join public.shipping_zones z on z.id = r.zone_id
  where z.store_id = p_store_id and z.is_active and z.deleted_at is null and z.regions @> array[upper(coalesce(p_region, 'PT'))]
    and r.is_active and r.deleted_at is null and r.free_over_cents is not null and not r.is_pickup
$$;

-- -----------------------------------------------------------------------------
-- Limite de pedidos (registo, recuperação de palavra-passe…): janela fixa por chave.
-- -----------------------------------------------------------------------------
create table private.rate_limits (
  key           text primary key,
  window_start  timestamptz not null default now(),
  hits          integer not null default 0
);

-- true = permitido (e conta o pedido); false = limite atingido nesta janela.
create or replace function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  insert into private.rate_limits as r (key, window_start, hits) values (left(p_key, 200), now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- -----------------------------------------------------------------------------
-- Endurecimento, RLS e permissões
-- -----------------------------------------------------------------------------
create trigger set_updated_at before update on public.email_suppressions for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.email_suppressions for each row execute function private.prevent_hard_delete();
create trigger set_updated_at before update on public.stock_alerts for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.stock_alerts for each row execute function private.prevent_hard_delete();

alter table public.email_suppressions enable row level security;
alter table public.stock_alerts enable row level security;
create policy "equipa vê descadastros" on public.email_suppressions
  for select to authenticated using (private.can_manage_store(store_id));
create policy "equipa vê avisos de stock" on public.stock_alerts
  for select to authenticated using (private.is_staff(store_id));
revoke insert, update, delete on public.email_suppressions, public.stock_alerts from anon, authenticated;
-- O token do aviso não sai pela API (só no e-mail).
revoke select on public.stock_alerts from anon, authenticated;
grant select (id, store_id, variant_id, email, notified_at, created_at, deleted_at) on public.stock_alerts to authenticated;

revoke execute on function public.cart_set_email(uuid, text), public.cart_recover(uuid, uuid) from public, anon;
grant execute on function public.cart_set_email(uuid, text), public.cart_recover(uuid, uuid) to authenticated;
revoke execute on function public.cart_unsubscribe(uuid, uuid), public.stock_alert_subscribe(uuid, uuid, text),
  public.stock_alert_cancel(uuid, uuid), public.free_shipping_threshold(uuid, text) from public;
grant execute on function public.cart_unsubscribe(uuid, uuid), public.stock_alert_subscribe(uuid, uuid, text),
  public.stock_alert_cancel(uuid, uuid), public.free_shipping_threshold(uuid, text) to anon, authenticated;
revoke execute on function public.abandoned_carts_claim(integer), public.stock_alerts_claim(integer),
  public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.abandoned_carts_claim(integer), public.stock_alerts_claim(integer),
  public.rate_limit_hit(text, integer, integer) to service_role;
