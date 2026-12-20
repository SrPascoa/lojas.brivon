-- =============================================================================
-- Subscrição dos planos Brivon pelas próprias empresas.
--   * Registo autónomo: a empresa cria conta, cria a loja e tem 14 dias de experiência grátis.
--   * Cobrança automática pela Stripe da Brivon (cartão ou débito direto SEPA); só mensalidade,
--     sem comissão sobre vendas (a comissão negociada continua possível em acordos manuais).
--   * Funcionalidades por plano (platform_plans.features) e loja bloqueada sem pagamento.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Planos: funcionalidades, texto comercial e preço na Stripe
-- -----------------------------------------------------------------------------
alter table public.platform_plans
  add column features           text[] not null default '{}',
  add column tagline            text,
  add column stripe_product_id  text,
  add column stripe_price_id    text,
  add column stripe_price_cents integer;   -- valor do preço criado na Stripe (se a mensalidade mudar, cria-se outro)

update public.platform_plans set commission_bp = 0, tagline = 'Para começar a vender online',
  features = '{}' where code = 'essencial';
update public.platform_plans set commission_bp = 0, tagline = 'Para lojas que querem crescer',
  features = array['custom_domain', 'invoicing', 'ctt', 'abandoned_cart', 'gift_cards', 'marketing_pixels']
  where code = 'crescimento';
update public.platform_plans set commission_bp = 0, tagline = 'Para operações sem limites',
  features = array['custom_domain', 'invoicing', 'ctt', 'abandoned_cart', 'gift_cards', 'marketing_pixels', 'csv_export', 'priority_support']
  where code = 'profissional';

-- A página pública de preços lê os planos sem sessão.
create policy "planos são públicos (página de preços)" on public.platform_plans
  for select to anon using (deleted_at is null);

-- -----------------------------------------------------------------------------
-- 2. Lojas novas começam em período experimental de 14 dias
--    (as lojas já existentes mantêm o estado que têm).
-- -----------------------------------------------------------------------------
alter table public.stores
  alter column billing_status set default 'trial',
  alter column trial_ends_at set default (now() + interval '14 days');

-- Novos caminhos públicos da plataforma não podem ser links de lojas (só valida lojas novas).
alter table public.stores drop constraint stores_slug_reserved;
alter table public.stores add constraint stores_slug_reserved check (lower(slug) <> all (array[
  'admin', 'api', 'auth', 'login', 'logout', 'registo', 'conta', 'checkout', 'carrinho',
  'www', 'static', 'assets', 'public', 'plataforma', 'brivon', 'sitemap', 'robots',
  'planos', 'precos', 'criar-loja', 'painel', 'entrar', 'nova-palavra-passe', 'recuperar-palavra-passe'
])) not valid;

-- -----------------------------------------------------------------------------
-- 3. Subscrição Stripe de cada loja (só o servidor escreve, a partir do webhook)
-- -----------------------------------------------------------------------------
create table public.platform_subscriptions (
  store_id                uuid primary key references public.stores (id),
  stripe_customer_id      text unique,
  stripe_subscription_id  text unique,
  stripe_status           text,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  deleted_at              timestamptz
);
create trigger set_updated_at before update on public.platform_subscriptions for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_subscriptions for each row execute function private.prevent_hard_delete();
alter table public.platform_subscriptions enable row level security;
create policy "owner/admin e plataforma veem a subscrição" on public.platform_subscriptions
  for select to authenticated using (private.can_manage_store(store_id) or private.is_platform_admin());
revoke insert, update, delete on public.platform_subscriptions from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Acesso: loja aberta (pagamento em dia ou experiência a decorrer) e funcionalidades
-- -----------------------------------------------------------------------------
-- past_due continua aberta enquanto a Stripe tenta cobrar de novo; quando desiste, o webhook passa a 'cancelled'.
create function private.store_is_open(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case s.billing_status
             when 'active' then true
             when 'past_due' then true
             when 'trial' then s.trial_ends_at is null or s.trial_ends_at > now()
             else false
           end
      from public.stores s where s.id = p_store_id and s.deleted_at is null
  ), false)
$$;

create function private.store_has_feature(p_store_id uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.stores s join public.platform_plans p on p.code = s.plan_code
     where s.id = p_store_id and p_feature = any (p.features)
  )
$$;

grant execute on function private.store_is_open(uuid), private.store_has_feature(uuid, text) to anon, authenticated, service_role;

-- Estado público (montra, proxy e painel): aberta?, plano e funcionalidades. Nada de valores comerciais.
create function public.store_access(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'open', private.store_is_open(s.id),
    'plan_code', s.plan_code,
    'plan_name', p.name,
    'features', to_jsonb(p.features)
  )
  from public.stores s join public.platform_plans p on p.code = s.plan_code
  where s.id = p_store_id and s.deleted_at is null
$$;
revoke execute on function public.store_access(uuid) from public;
grant execute on function public.store_access(uuid) to anon, authenticated, service_role;

-- Sem plano pago (experiência terminada ou subscrição cancelada) a loja não aceita encomendas.
create function private.enforce_store_open() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.store_is_open(new.store_id) then
    raise exception 'Esta loja não está a aceitar encomendas de momento.' using errcode = 'PT001';
  end if;
  return new;
end $$;
create trigger orders_enforce_store_open before insert on public.orders
  for each row execute function private.enforce_store_open();

-- Domínio próprio: só nos planos que o incluem (ao adicionar e no encaminhamento público).
create function private.enforce_custom_domain_feature() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.store_has_feature(new.store_id, 'custom_domain') then
    raise exception 'O domínio próprio está disponível a partir do plano Crescimento.' using errcode = 'PT001';
  end if;
  return new;
end $$;
create trigger store_domains_enforce_feature before insert on public.store_domains
  for each row execute function private.enforce_custom_domain_feature();

drop policy "domínios verificados são públicos (middleware)" on public.store_domains;
create policy "domínios verificados são públicos (middleware)" on public.store_domains
  for select to anon, authenticated
  using (verified_at is not null and deleted_at is null and private.store_has_feature(store_id, 'custom_domain'));

-- -----------------------------------------------------------------------------
-- 5. Registo autónomo: uma pessoa com e-mail confirmado cria a sua loja (até 3 como owner)
-- -----------------------------------------------------------------------------
create function public.self_service_create_store(p_name text, p_slug text, p_plan_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_store_id uuid;
begin
  if v_uid is null then
    raise exception 'Sem sessão' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'Confirme primeiro o seu e-mail.' using errcode = 'PT001';
  end if;
  if (select count(*) from public.store_members m join public.stores s on s.id = m.store_id
       where m.user_id = v_uid and m.role = 'owner' and m.deleted_at is null and s.deleted_at is null) >= 3 then
    raise exception 'Já é responsável por 3 lojas. Fale com a Brivon para abrir mais.' using errcode = 'PT001';
  end if;
  if not exists (select 1 from public.platform_plans where code = p_plan_code and deleted_at is null) then
    raise exception 'Plano desconhecido.' using errcode = 'PT001';
  end if;

  v_store_id := private.provision_store(btrim(p_name), btrim(p_slug), v_uid);
  update public.stores
     set plan_code = p_plan_code, billing_status = 'trial', trial_ends_at = now() + interval '14 days'
   where id = v_store_id;
  return v_store_id;
end $$;
revoke execute on function public.self_service_create_store(text, text, text) from public, anon;
grant execute on function public.self_service_create_store(text, text, text) to authenticated;

-- O owner publica ou volta a pôr em rascunho a sua loja (a suspensão continua a ser só da Brivon).
create function public.store_set_published(p_store_id uuid, p_published boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_store_owner(p_store_id) then
    raise exception 'Só o owner pode publicar a loja.' using errcode = '42501';
  end if;
  if exists (select 1 from public.stores where id = p_store_id and status = 'suspended') then
    raise exception 'A loja está suspensa pela Brivon. Contacte o suporte.' using errcode = 'PT001';
  end if;
  update public.stores set status = case when p_published then 'active' else 'draft' end::public.store_status
   where id = p_store_id and deleted_at is null;
end $$;
revoke execute on function public.store_set_published(uuid, boolean) from public, anon;
grant execute on function public.store_set_published(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Faturação manual da Brivon: só lojas ativas fora da Stripe (acordos negociados).
--    As lojas com subscrição Stripe recebem a fatura da própria Stripe; as em experiência não pagam.
-- -----------------------------------------------------------------------------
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
    select s.id as store_id, s.plan_code,
           coalesce(s.custom_monthly_cents, p.monthly_cents) as monthly_cents,
           coalesce(s.custom_commission_bp, p.commission_bp) as commission_bp
      from public.stores s
      join public.platform_plans p on p.code = s.plan_code
     where s.deleted_at is null and s.status in ('active', 'suspended')
       and s.billing_status in ('active', 'past_due')
       and not exists (select 1 from public.platform_subscriptions ps
                        where ps.store_id = s.id and ps.stripe_subscription_id is not null and ps.deleted_at is null)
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
    v_sub := v_row.monthly_cents;
    v_comm := round(v_net::numeric * v_row.commission_bp / 10000)::int;
    v_subtotal := v_sub + v_comm;
    if v_subtotal = 0 then continue; end if;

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
