-- =============================================================================
-- Controlo da plataforma Brivon sobre as empresas:
--   1. Modo suporte: um admin da plataforma abre o painel de uma loja SÓ PARA LEITURA,
--      com motivo obrigatório, prazo de 60 minutos e registo visível para o owner da loja.
--   2. Ficha da empresa: resumo agregado (vendas, catálogo, equipa, integrações) sem abrir dados pessoais.
--   3. Troca de owner de uma loja pela Brivon.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Sessões de suporte (são o próprio registo de auditoria: nunca se apagam)
-- -----------------------------------------------------------------------------
create table public.platform_support_sessions (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  admin_user_id  uuid not null references auth.users (id),
  reason         text not null check (length(reason) between 5 and 500),
  started_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  ended_at       timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create index platform_support_sessions_open_idx on public.platform_support_sessions (admin_user_id, store_id)
  where ended_at is null and deleted_at is null;
create index platform_support_sessions_store_idx on public.platform_support_sessions (store_id, started_at desc);

create trigger set_updated_at before update on public.platform_support_sessions
  for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_support_sessions
  for each row execute function private.prevent_hard_delete();

alter table public.platform_support_sessions enable row level security;
create policy "plataforma e owner/admin da loja veem acessos de suporte" on public.platform_support_sessions
  for select to authenticated using (private.is_platform_admin() or private.can_manage_store(store_id));
revoke insert, update, delete on public.platform_support_sessions from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Papel na loja: membro da equipa OU sessão de suporte ativa, esta só em transações READ ONLY.
--    O PostgREST corre GET/HEAD e funções STABLE em transações só de leitura, onde o Postgres
--    recusa qualquer escrita: o suporte lê tudo o que um owner lê e não consegue alterar nada
--    (as escritas e RPCs voláteis correm em transações de escrita, onde o suporte não conta).
-- -----------------------------------------------------------------------------
create or replace function private.has_store_role(p_store_id uuid, p_roles public.store_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id
      and m.user_id = (select auth.uid())
      and m.deleted_at is null
      and m.role = any (p_roles)
  )
  or (
    current_setting('transaction_read_only', true) = 'on'
    and exists (
      select 1
      from public.platform_support_sessions s
      join public.platform_admins a on a.user_id = s.admin_user_id and a.deleted_at is null
      where s.store_id = p_store_id
        and s.admin_user_id = (select auth.uid())
        and s.ended_at is null
        and s.expires_at > now()
        and s.deleted_at is null
    )
  )
$$;

-- Inicia (ou renova) o acesso de suporte a uma loja. Fecha outras sessões abertas do mesmo admin.
create or replace function public.platform_support_start(p_store_id uuid, p_reason text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_reason  text := btrim(coalesce(p_reason, ''));
  v_expires timestamptz := now() + interval '60 minutes';
begin
  if not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Indique o motivo do acesso (5 a 500 caracteres).' using errcode = 'PT001';
  end if;
  if not exists (select 1 from public.stores where id = p_store_id and deleted_at is null) then
    raise exception 'Loja inexistente.' using errcode = 'PT001';
  end if;

  update public.platform_support_sessions set ended_at = now()
   where admin_user_id = (select auth.uid()) and ended_at is null and deleted_at is null;
  insert into public.platform_support_sessions (store_id, admin_user_id, reason, expires_at)
  values (p_store_id, (select auth.uid()), v_reason, v_expires);
  return v_expires;
end $$;

create or replace function public.platform_support_end() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.platform_support_sessions set ended_at = now()
   where admin_user_id = (select auth.uid()) and ended_at is null and deleted_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Ficha da empresa (só admins da plataforma): números agregados, sem dados de clientes.
-- -----------------------------------------------------------------------------
create or replace function public.platform_store_overview(p_store_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month timestamptz := date_trunc('month', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon';
  v_prev  timestamptz := (date_trunc('month', now() at time zone 'Europe/Lisbon') - interval '1 month') at time zone 'Europe/Lisbon';
begin
  if not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stores where id = p_store_id) then return null; end if;

  return jsonb_build_object(
    'sales', (
      select jsonb_build_object(
        'month_cents',       coalesce(sum(o.total_cents) filter (where o.placed_at >= v_month), 0),
        'month_orders',      count(*) filter (where o.placed_at >= v_month),
        'prev_month_cents',  coalesce(sum(o.total_cents) filter (where o.placed_at >= v_prev and o.placed_at < v_month), 0),
        'prev_month_orders', count(*) filter (where o.placed_at >= v_prev and o.placed_at < v_month),
        'total_cents',       coalesce(sum(o.total_cents), 0),
        'total_orders',      count(*),
        'last_order_at',     max(o.placed_at))
      from public.orders o
      where o.store_id = p_store_id and o.deleted_at is null and private.is_sale(o.status)),
    'products_total',  (select count(*) from public.products where store_id = p_store_id and deleted_at is null),
    'products_active', (select count(*) from public.products where store_id = p_store_id and deleted_at is null and status = 'active'),
    'customers',       (select count(*) from public.customers where store_id = p_store_id and deleted_at is null),
    'open_returns',    (select count(*) from public.return_requests
                         where store_id = p_store_id and deleted_at is null and status in ('requested', 'received')),
    'team', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'member_id', m.id, 'user_id', m.user_id, 'email', u.email, 'role', m.role, 'created_at', m.created_at,
        'last_sign_in_at', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null
      ) order by m.role, m.created_at), '[]')
      from public.store_members m join auth.users u on u.id = m.user_id
      where m.store_id = p_store_id and m.deleted_at is null),
    'integrations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'provider', i.provider, 'mode', i.mode, 'is_active', i.is_active, 'has_secret', i.secret_id is not null,
        'connected_at', i.connected_at, 'last_error', i.last_error
      ) order by i.provider, i.mode), '[]')
      from public.store_integrations i
      where i.store_id = p_store_id and i.deleted_at is null),
    'domains', (
      select coalesce(jsonb_agg(jsonb_build_object('hostname', d.hostname, 'verified', d.verified_at is not null, 'primary', d.is_primary)
        order by d.is_primary desc, d.hostname), '[]')
      from public.store_domains d
      where d.store_id = p_store_id and d.deleted_at is null),
    'support_sessions', (
      select coalesce(jsonb_agg(x.j order by x.started_at desc), '[]')
      from (
        select s.started_at, jsonb_build_object(
          'id', s.id, 'admin_email', u.email, 'reason', s.reason, 'started_at', s.started_at,
          'expires_at', s.expires_at, 'ended_at', s.ended_at,
          'active', s.ended_at is null and s.expires_at > now()) as j
        from public.platform_support_sessions s join auth.users u on u.id = s.admin_user_id
        where s.store_id = p_store_id and s.deleted_at is null
        order by s.started_at desc
        limit 20
      ) x)
  );
end $$;

-- -----------------------------------------------------------------------------
-- 4. Troca de owner pela Brivon: o novo owner fica owner e os anteriores passam a administradores.
-- -----------------------------------------------------------------------------
create or replace function public.platform_set_store_owner(p_store_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stores where id = p_store_id and deleted_at is null) then
    raise exception 'Loja inexistente.' using errcode = 'PT001';
  end if;

  -- Primeiro o novo owner (o trigger keep_one_owner exige sempre um owner).
  update public.store_members set role = 'owner'
   where store_id = p_store_id and user_id = p_user_id and deleted_at is null;
  if not found then
    insert into public.store_members (store_id, user_id, role, invited_by)
    values (p_store_id, p_user_id, 'owner', (select auth.uid()));
  end if;
  update public.store_members set role = 'admin'
   where store_id = p_store_id and role = 'owner' and user_id <> p_user_id and deleted_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke execute on function public.platform_support_start(uuid, text), public.platform_support_end(),
  public.platform_store_overview(uuid), public.platform_set_store_owner(uuid, uuid) from public, anon;
grant execute on function public.platform_support_start(uuid, text), public.platform_support_end(),
  public.platform_store_overview(uuid), public.platform_set_store_owner(uuid, uuid) to authenticated;
