-- =============================================================================
-- Multi-tenancy: plataforma (Brivon), lojas, domínios, equipas e integrações.
--   URL por omissão:  loja.brivon.pt/<slug>   (ex.: loja.brivon.pt/AgroPascoa)
--   Domínio próprio:  store_domains (só conta depois de verificado pelo servidor)
-- =============================================================================

create table public.platform_admins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index platform_admins_user_key on public.platform_admins (user_id) where deleted_at is null;

create table public.stores (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null,
  name               text not null check (length(btrim(name)) between 1 and 120),
  logo_path          text,                      -- caminho no bucket store-assets: <store_id>/...
  legal_name         text,
  nif                text check (nif ~ '^[0-9]{9}$'),
  email              text check (email = lower(email)),
  phone              text,
  address            jsonb not null default '{}',
  -- Região de onde a mercadoria é expedida: define a taxa de IVA nas vendas nacionais
  -- (PT = Continente, PT-20 = Açores, PT-30 = Madeira).
  tax_region         text not null default 'PT' check (tax_region in ('PT', 'PT-20', 'PT-30')),
  oss_enabled        boolean not null default false,   -- IVA do país de destino nas vendas à UE
  currency           char(3) not null default 'EUR',
  status             public.store_status not null default 'draft',
  next_order_number  integer not null default 1,
  settings           jsonb not null default '{}',      -- cores, textos legais, IDs de pixel/GA4…
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint stores_slug_format check (slug ~ '^[A-Za-z0-9][A-Za-z0-9-]{1,61}[A-Za-z0-9]$'),
  constraint stores_slug_reserved check (lower(slug) <> all (array[
    'admin', 'api', 'auth', 'login', 'logout', 'registo', 'conta', 'checkout', 'carrinho',
    'www', 'static', 'assets', 'public', 'plataforma', 'brivon', 'sitemap', 'robots'
  ]))
);
-- Único sem distinguir maiúsculas e incluindo lojas apagadas (um link antigo nunca muda de dono).
create unique index stores_slug_key on public.stores (lower(slug));

create table public.store_domains (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id),
  hostname     text not null check (
                 hostname = lower(hostname)
                 and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$'),
  is_primary   boolean not null default false,
  verified_at  timestamptz,          -- preenchido apenas pelo servidor após verificação DNS
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);
create unique index store_domains_hostname_key on public.store_domains (hostname) where deleted_at is null;
create unique index store_domains_primary_key on public.store_domains (store_id)
  where is_primary and deleted_at is null;

create table public.store_members (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id),
  user_id     uuid not null references auth.users (id),
  role        public.store_role not null,
  invited_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index store_members_store_user_key on public.store_members (store_id, user_id)
  where deleted_at is null;
create index store_members_user_idx on public.store_members (user_id) where deleted_at is null;

-- Ligações de cada empresa (Stripe Connect, ifthenpay, Moloni, CTT, Resend…).
-- "config" guarda só dados não secretos; o segredo vive no Supabase Vault (secret_id).
create table public.store_integrations (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  provider       public.integration_provider not null,
  mode           public.integration_mode not null default 'test',
  is_active      boolean not null default false,
  config         jsonb not null default '{}',
  secret_id      uuid,
  connected_at   timestamptz,
  last_error     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create unique index store_integrations_key on public.store_integrations (store_id, provider, mode)
  where deleted_at is null;
-- Webhook Stripe Connect: o evento traz "account" → resolve a loja.
create unique index store_integrations_stripe_account_key
  on public.store_integrations ((config ->> 'account_id'))
  where provider = 'stripe' and deleted_at is null and config ? 'account_id';

-- -----------------------------------------------------------------------------
-- Funções de autorização (security definer: leem store_members sem recursão de RLS)
-- -----------------------------------------------------------------------------
create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins
    where user_id = (select auth.uid()) and deleted_at is null
  )
$$;

create function private.has_store_role(p_store_id uuid, p_roles public.store_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id
      and m.user_id = (select auth.uid())
      and m.deleted_at is null
      and m.role = any (p_roles)
  )
$$;

create function private.is_staff(p_store_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.has_store_role(p_store_id, array['owner','admin','orders_manager','catalog_manager']::public.store_role[])
$$;
create function private.can_manage_store(p_store_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.has_store_role(p_store_id, array['owner','admin']::public.store_role[])
$$;
create function private.can_manage_catalog(p_store_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.has_store_role(p_store_id, array['owner','admin','catalog_manager']::public.store_role[])
$$;
create function private.can_manage_orders(p_store_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.has_store_role(p_store_id, array['owner','admin','orders_manager']::public.store_role[])
$$;
create function private.is_store_owner(p_store_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select private.has_store_role(p_store_id, array['owner']::public.store_role[])
$$;

-- -----------------------------------------------------------------------------
-- Uma loja nunca pode ficar sem owner.
-- -----------------------------------------------------------------------------
create function private.keep_one_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and old.deleted_at is null
     and (new.role <> 'owner' or new.deleted_at is not null)
     and not exists (
       select 1 from public.store_members
       where store_id = old.store_id and role = 'owner' and deleted_at is null and id <> old.id)
  then
    raise exception 'A loja tem de manter pelo menos um owner' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger store_members_keep_one_owner before update on public.store_members
  for each row execute function private.keep_one_owner();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.platform_admins   enable row level security;
alter table public.stores            enable row level security;
alter table public.store_domains     enable row level security;
alter table public.store_members     enable row level security;
alter table public.store_integrations enable row level security;

create policy "admin da plataforma vê a lista de admins" on public.platform_admins
  for select to authenticated using (private.is_platform_admin());

create policy "lojas ativas são públicas" on public.stores
  for select to anon, authenticated using (status = 'active' and deleted_at is null);
create policy "equipa e plataforma veem a loja" on public.stores
  for select to authenticated using (private.is_staff(id) or private.is_platform_admin());
create policy "owner/admin editam a loja" on public.stores
  for update to authenticated using (private.can_manage_store(id)) with check (private.can_manage_store(id));

-- Colunas que a equipa pode editar (nome, logotipo, link…). Estado e contador ficam de fora.
revoke insert, update on public.stores from anon, authenticated;
grant update (slug, name, logo_path, legal_name, nif, email, phone, address, tax_region, oss_enabled, settings)
  on public.stores to authenticated;

create policy "domínios verificados são públicos (middleware)" on public.store_domains
  for select to anon, authenticated using (verified_at is not null and deleted_at is null);
create policy "equipa vê os domínios" on public.store_domains
  for select to authenticated using (private.is_staff(store_id));
create policy "owner/admin adicionam domínios" on public.store_domains
  for insert to authenticated with check (private.can_manage_store(store_id));
create policy "owner/admin editam domínios" on public.store_domains
  for update to authenticated using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));
revoke insert, update on public.store_domains from anon, authenticated;
grant insert (store_id, hostname, is_primary) on public.store_domains to authenticated;
grant update (is_primary, deleted_at) on public.store_domains to authenticated;

create policy "cada um vê as suas lojas; equipa vê colegas" on public.store_members
  for select to authenticated using (user_id = (select auth.uid()) or private.is_staff(store_id));
create policy "owner gere a equipa" on public.store_members
  for insert to authenticated with check (private.is_store_owner(store_id));
create policy "owner edita a equipa" on public.store_members
  for update to authenticated using (private.is_store_owner(store_id)) with check (private.is_store_owner(store_id));
revoke update on public.store_members from anon, authenticated;
grant update (role, deleted_at) on public.store_members to authenticated;

create policy "owner/admin veem integrações" on public.store_integrations
  for select to authenticated using (private.can_manage_store(store_id));
create policy "owner/admin criam integrações" on public.store_integrations
  for insert to authenticated with check (private.can_manage_store(store_id));
create policy "owner/admin editam integrações" on public.store_integrations
  for update to authenticated using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));
revoke insert, update on public.store_integrations from anon, authenticated;
grant insert (store_id, provider, mode, is_active, config) on public.store_integrations to authenticated;
grant update (mode, is_active, config, deleted_at) on public.store_integrations to authenticated;

-- -----------------------------------------------------------------------------
-- Segredos das integrações (Vault). Escrever: owner/admin. Ler: só service_role.
-- -----------------------------------------------------------------------------
create function public.set_store_integration_secret(p_integration_id uuid, p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.store_integrations;
begin
  select * into v from public.store_integrations where id = p_integration_id and deleted_at is null;
  if not found or not private.can_manage_store(v.store_id) then
    raise exception 'Sem permissão para esta integração' using errcode = '42501';
  end if;
  if coalesce(btrim(p_secret), '') = '' then
    raise exception 'Segredo vazio' using errcode = '22023';
  end if;

  if v.secret_id is null then
    update public.store_integrations
       set secret_id = vault.create_secret(p_secret, 'integration:' || v.id::text,
                                           v.provider::text || ' (' || v.mode::text || ')'),
           connected_at = now(), last_error = null
     where id = v.id;
  else
    perform vault.update_secret(v.secret_id, p_secret);
    update public.store_integrations set connected_at = now(), last_error = null where id = v.id;
  end if;
end $$;
revoke execute on function public.set_store_integration_secret(uuid, text) from public, anon;
grant execute on function public.set_store_integration_secret(uuid, text) to authenticated;

create function public.get_store_integration_secret(
  p_store_id uuid, p_provider public.integration_provider, p_mode public.integration_mode
) returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret
  from public.store_integrations i
  join vault.decrypted_secrets s on s.id = i.secret_id
  where i.store_id = p_store_id and i.provider = p_provider and i.mode = p_mode
    and i.deleted_at is null
$$;
revoke execute on function public.get_store_integration_secret(uuid, public.integration_provider, public.integration_mode)
  from public, anon, authenticated;
grant execute on function public.get_store_integration_secret(uuid, public.integration_provider, public.integration_mode)
  to service_role;
