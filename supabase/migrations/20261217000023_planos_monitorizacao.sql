-- =============================================================================
-- Modelo de negócio da plataforma Brivon (planos, limites e faturação mensal às empresas)
-- e registo centralizado de erros para monitorização pela equipa Brivon.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Planos da plataforma
-- -----------------------------------------------------------------------------
create table public.platform_plans (
  code           text primary key check (code ~ '^[a-z0-9_-]{2,32}$'),
  name           text not null,
  monthly_cents  integer not null check (monthly_cents >= 0),           -- mensalidade sem IVA
  commission_bp  integer not null check (commission_bp between 0 and 5000), -- comissão sobre vendas líquidas (100 = 1,00%)
  max_products   integer check (max_products > 0),                      -- null = ilimitado
  max_members    integer check (max_members > 0),                       -- null = ilimitado
  position       integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

insert into public.platform_plans (code, name, monthly_cents, commission_bp, max_products, max_members, position)
values
  ('essencial',    'Essencial',    2900,  200, 100,  2,  10),
  ('crescimento',  'Crescimento',  7900,  100, 1000, 5,  20),
  ('profissional', 'Profissional', 19900, 50,  null, null, 30)
on conflict (code) do nothing;

alter table public.stores
  add column plan_code              text not null default 'crescimento' references public.platform_plans (code),
  add column billing_status         text not null default 'active' check (billing_status in ('trial', 'active', 'past_due', 'cancelled')),
  add column trial_ends_at          timestamptz,
  add column custom_monthly_cents   integer check (custom_monthly_cents >= 0),
  add column custom_commission_bp   integer check (custom_commission_bp between 0 and 5000);

-- Limites de catálogo e equipa por plano
create or replace function private.enforce_plan_product_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
  v_plan_name text;
  v_count integer;
begin
  select p.max_products, p.name into v_max, v_plan_name
    from public.stores s join public.platform_plans p on p.code = s.plan_code
   where s.id = new.store_id;
  if v_max is not null then
    select count(*) into v_count from public.products where store_id = new.store_id and deleted_at is null;
    if v_count >= v_max then
      raise exception 'Atingiu o limite de % produtos do plano %. Contacte a Brivon para subir de plano.', v_max, v_plan_name
        using errcode = 'PT001';
    end if;
  end if;
  return new;
end $$;
create trigger products_enforce_plan_limit before insert on public.products
  for each row execute function private.enforce_plan_product_limit();

create or replace function private.enforce_plan_member_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
  v_plan_name text;
  v_count integer;
begin
  select p.max_members, p.name into v_max, v_plan_name
    from public.stores s join public.platform_plans p on p.code = s.plan_code
   where s.id = new.store_id;
  if v_max is not null then
    select count(*) into v_count from public.store_members where store_id = new.store_id and deleted_at is null;
    if v_count >= v_max then
      raise exception 'Atingiu o limite de % membros de equipa do plano %. Contacte a Brivon para subir de plano.', v_max, v_plan_name
        using errcode = 'PT001';
    end if;
  end if;
  return new;
end $$;
create trigger store_members_enforce_plan_limit before insert on public.store_members
  for each row execute function private.enforce_plan_member_limit();

-- -----------------------------------------------------------------------------
-- 2. Faturas da plataforma Brivon às empresas
-- -----------------------------------------------------------------------------
create sequence private.platform_invoice_seq start 1;

create table public.platform_invoices (
  id                  uuid primary key default gen_random_uuid(),
  invoice_code        text not null unique,
  store_id            uuid not null references public.stores (id),
  period_month        text not null check (period_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  plan_code           text not null references public.platform_plans (code),
  orders_count        integer not null default 0 check (orders_count >= 0),
  net_sales_cents     integer not null default 0 check (net_sales_cents >= 0),
  subscription_cents  integer not null default 0 check (subscription_cents >= 0),
  commission_bp       integer not null default 0 check (commission_bp between 0 and 5000),
  commission_cents    integer not null default 0 check (commission_cents >= 0),
  subtotal_cents      integer not null check (subtotal_cents >= 0),
  tax_cents           integer not null check (tax_cents >= 0),
  total_cents         integer not null check (total_cents >= 0),
  status              text not null default 'issued' check (status in ('issued', 'paid', 'void')),
  due_at              timestamptz not null,
  paid_at             timestamptz,
  payment_ref         text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  unique (store_id, period_month),
  check (subtotal_cents = subscription_cents + commission_cents),
  check (total_cents = subtotal_cents + tax_cents)
);
create index platform_invoices_store_idx on public.platform_invoices (store_id, period_month desc);

-- Alteração de plano e condições comerciais (só admins da plataforma Brivon)
create or replace function public.platform_set_store_plan(
  p_store_id uuid, p_plan_code text, p_billing_status text default 'active',
  p_custom_monthly_cents integer default null, p_custom_commission_bp integer default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.platform_plans where code = p_plan_code and deleted_at is null) then
    raise exception 'Plano desconhecido.' using errcode = 'PT001';
  end if;
  if p_billing_status not in ('trial', 'active', 'past_due', 'cancelled') then
    raise exception 'Estado de faturação inválido.' using errcode = 'PT001';
  end if;
  update public.stores
     set plan_code = p_plan_code,
         billing_status = p_billing_status,
         trial_ends_at = case when p_billing_status = 'trial' then coalesce(trial_ends_at, now() + interval '14 days') else null end,
         custom_monthly_cents = p_custom_monthly_cents,
         custom_commission_bp = p_custom_commission_bp
   where id = p_store_id and deleted_at is null;
end $$;

-- Emite (de forma idempotente) as faturas mensais da Brivon para um mês AAAA-MM.
create or replace function public.platform_generate_invoices(p_month text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_row record;
  v_orders integer;
  v_gross integer;
  v_refunded integer;
  v_net integer;
  v_sub integer;
  v_comm integer;
  v_subtotal integer;
  v_tax integer;
  v_code text;
  v_created integer := 0;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Indique o mês no formato AAAA-MM.' using errcode = 'PT001';
  end if;

  v_start := ((p_month || '-01')::date::timestamp at time zone 'Europe/Lisbon');
  v_end := (((p_month || '-01')::date + interval '1 month')::timestamp at time zone 'Europe/Lisbon');

  for v_row in
    select s.id as store_id, s.plan_code, s.billing_status, s.trial_ends_at,
           coalesce(s.custom_monthly_cents, p.monthly_cents) as monthly_cents,
           coalesce(s.custom_commission_bp, p.commission_bp) as commission_bp
      from public.stores s
      join public.platform_plans p on p.code = s.plan_code
     where s.deleted_at is null and s.status in ('active', 'suspended')
       and s.billing_status in ('active', 'past_due', 'trial')
  loop
    if exists (select 1 from public.platform_invoices where store_id = v_row.store_id and period_month = p_month and deleted_at is null) then
      continue;
    end if;

    select count(*)::int, coalesce(sum(o.total_cents), 0)::int
      into v_orders, v_gross
      from public.orders o
     where o.store_id = v_row.store_id and o.deleted_at is null
       and o.status in ('paid', 'processing', 'shipped', 'delivered', 'refunded')
       and o.paid_at >= v_start and o.paid_at < v_end;

    select coalesce(sum(r.amount_cents), 0)::int into v_refunded
      from public.refunds r
     where r.store_id = v_row.store_id and r.deleted_at is null and r.status = 'succeeded'
       and r.completed_at >= v_start and r.completed_at < v_end;

    v_net := greatest(0, v_gross - v_refunded);
    -- Em período experimental ativo, a mensalidade é 0 € (só cobra se já terminou).
    v_sub := case when v_row.billing_status = 'trial' and (v_row.trial_ends_at is null or v_row.trial_ends_at >= v_end)
                  then 0 else v_row.monthly_cents end;
    v_comm := round(v_net::numeric * v_row.commission_bp / 10000)::int;
    v_subtotal := v_sub + v_comm;
    if v_subtotal = 0 and v_orders = 0 then continue; end if;

    v_tax := round(v_subtotal::numeric * 0.23)::int; -- IVA 23% (serviço B2B em Portugal)
    v_code := 'BRV-' || replace(p_month, '-', '') || '-' || lpad(nextval('private.platform_invoice_seq')::text, 4, '0');

    insert into public.platform_invoices (
      invoice_code, store_id, period_month, plan_code, orders_count, net_sales_cents,
      subscription_cents, commission_bp, commission_cents, subtotal_cents, tax_cents, total_cents, due_at
    ) values (
      v_code, v_row.store_id, p_month, v_row.plan_code, v_orders, v_net,
      v_sub, v_row.commission_bp, v_comm, v_subtotal, v_tax, v_subtotal + v_tax, now() + interval '15 days'
    );
    v_created := v_created + 1;
  end loop;
  return v_created;
end $$;

create or replace function public.platform_mark_invoice_paid(p_invoice_id uuid, p_payment_ref text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.platform_invoices
     set status = 'paid', paid_at = coalesce(paid_at, now()),
         payment_ref = coalesce(nullif(btrim(p_payment_ref), ''), payment_ref)
   where id = p_invoice_id and status = 'issued' and deleted_at is null;
end $$;

-- Resumo do plano, utilização e estimativa do mês em curso (para o owner/admin da empresa).
create or replace function public.store_plan_summary(p_store_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_store public.stores;
  v_plan public.platform_plans;
  v_month_start timestamptz := date_trunc('month', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon';
  v_monthly integer;
  v_bp integer;
  v_gross integer;
  v_refunded integer;
  v_net integer;
  v_orders integer;
  v_comm integer;
begin
  if not (private.can_manage_store(p_store_id) or private.is_platform_admin()) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_store from public.stores where id = p_store_id and deleted_at is null;
  if not found then return null; end if;
  select * into v_plan from public.platform_plans where code = v_store.plan_code;

  v_monthly := coalesce(v_store.custom_monthly_cents, v_plan.monthly_cents);
  v_bp := coalesce(v_store.custom_commission_bp, v_plan.commission_bp);

  select count(*)::int, coalesce(sum(total_cents), 0)::int into v_orders, v_gross
    from public.orders
   where store_id = p_store_id and deleted_at is null
     and status in ('paid', 'processing', 'shipped', 'delivered', 'refunded')
     and paid_at >= v_month_start;

  select coalesce(sum(amount_cents), 0)::int into v_refunded
    from public.refunds
   where store_id = p_store_id and deleted_at is null and status = 'succeeded'
     and completed_at >= v_month_start;

  v_net := greatest(0, v_gross - v_refunded);
  v_comm := round(v_net::numeric * v_bp / 10000)::int;

  return jsonb_build_object(
    'plan_code', v_plan.code,
    'plan_name', v_plan.name,
    'billing_status', v_store.billing_status,
    'trial_ends_at', v_store.trial_ends_at,
    'monthly_cents', v_monthly,
    'commission_bp', v_bp,
    'max_products', v_plan.max_products,
    'max_members', v_plan.max_members,
    'products_used', (select count(*)::int from public.products where store_id = p_store_id and deleted_at is null),
    'members_used', (select count(*)::int from public.store_members where store_id = p_store_id and deleted_at is null),
    'current_month', jsonb_build_object(
      'orders', v_orders,
      'net_sales_cents', v_net,
      'commission_cents', v_comm,
      'estimated_subtotal_cents', (case when v_store.billing_status = 'trial' then 0 else v_monthly end) + v_comm
    )
  );
end $$;

-- -----------------------------------------------------------------------------
-- 3. Registo de erros para monitorização (só admins da plataforma)
-- -----------------------------------------------------------------------------
create table public.error_logs (
  id           uuid primary key default gen_random_uuid(),
  level        text not null default 'error' check (level in ('warn', 'error', 'fatal')),
  source       text not null check (source in ('server', 'client', 'cron', 'webhook')),
  route        text,
  message      text not null check (length(message) <= 2000),
  stack        text check (length(stack) <= 8000),
  context      jsonb not null default '{}',
  resolved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create index error_logs_open_idx on public.error_logs (created_at desc) where resolved_at is null and deleted_at is null;

create or replace function public.platform_resolve_error(p_error_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.error_logs set resolved_at = now() where id = p_error_id and deleted_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- Endurecimento, RLS e permissões
-- -----------------------------------------------------------------------------
create trigger set_updated_at before update on public.platform_plans for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_plans for each row execute function private.prevent_hard_delete();
create trigger set_updated_at before update on public.platform_invoices for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_invoices for each row execute function private.prevent_hard_delete();
create trigger set_updated_at before update on public.error_logs for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.error_logs for each row execute function private.prevent_hard_delete();

alter table public.platform_plans enable row level security;
alter table public.platform_invoices enable row level security;
alter table public.error_logs enable row level security;

create policy "planos visíveis a utilizadores autenticados" on public.platform_plans
  for select to authenticated using (deleted_at is null);

create policy "owner/admin da loja e plataforma veem faturas Brivon" on public.platform_invoices
  for select to authenticated using (private.can_manage_store(store_id) or private.is_platform_admin());

create policy "só admins da plataforma veem erros" on public.error_logs
  for select to authenticated using (private.is_platform_admin());

revoke insert, update, delete on public.platform_plans, public.platform_invoices, public.error_logs from anon, authenticated;

revoke execute on function public.platform_set_store_plan(uuid, text, text, integer, integer),
  public.platform_generate_invoices(text),
  public.platform_mark_invoice_paid(uuid, text),
  public.store_plan_summary(uuid),
  public.platform_resolve_error(uuid) from public, anon;

grant execute on function public.platform_set_store_plan(uuid, text, text, integer, integer),
  public.platform_generate_invoices(text),
  public.platform_mark_invoice_paid(uuid, text),
  public.store_plan_summary(uuid),
  public.platform_resolve_error(uuid) to authenticated, service_role;
