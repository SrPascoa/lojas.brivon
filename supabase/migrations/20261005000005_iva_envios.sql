-- =============================================================================
-- IVA e portes. Cobre Continente, Açores, Madeira, UE (OSS) e resto do mundo (exportação).
--
-- Regra aplicada no checkout (Fase 2):
--   destino PT (qualquer região)        → tax_mode 'domestic', taxa da região de EXPEDIÇÃO (stores.tax_region)
--   destino UE  e loja com OSS ativo    → tax_mode 'oss',      taxa do país de destino
--   destino UE  e loja sem OSS          → tax_mode 'domestic', taxa da região de expedição (abaixo de 10 000 €/ano)
--   destino fora da UE                  → tax_mode 'export',   0 % (isenção art. 14.º CIVA)
-- =============================================================================

-- store_id null = taxa de referência da plataforma; uma linha da loja sobrepõe-se.
create table public.tax_rates (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid references public.stores (id),
  region      text not null check (region ~ '^[A-Z]{2}(-[0-9]{2})?$'),   -- PT, PT-20, PT-30, DE, FR…
  tax_class   public.tax_class not null,
  rate_bp     integer not null check (rate_bp between 0 and 10000),
  valid_from  date not null default current_date,
  valid_to    date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  check (valid_to is null or valid_to > valid_from)
);
create unique index tax_rates_key on public.tax_rates
  (coalesce(store_id, '00000000-0000-0000-0000-000000000000'::uuid), region, tax_class, valid_from)
  where deleted_at is null;

-- Taxa em vigor numa data: prefere a linha da loja, senão a da plataforma.
create function public.resolve_tax_rate(
  p_store_id uuid, p_region text, p_class public.tax_class, p_at date default current_date
) returns integer
language sql stable set search_path = '' as $$
  select t.rate_bp
  from public.tax_rates t
  where (t.store_id = p_store_id or t.store_id is null)
    and t.region = p_region and t.tax_class = p_class and t.deleted_at is null
    and t.valid_from <= p_at and (t.valid_to is null or t.valid_to > p_at)
  order by t.store_id nulls last, t.valid_from desc
  limit 1
$$;

create table public.shipping_zones (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id),
  name        text not null,
  regions     text[] not null check (cardinality(regions) > 0),   -- {PT}, {PT-30}, {DE,FR…}, {*} = resto do mundo
  position    integer not null default 0,                          -- prioridade (menor ganha)
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (store_id, id)
);
create index shipping_zones_store_idx on public.shipping_zones (store_id, position) where deleted_at is null;

create table public.shipping_rates (
  id                uuid primary key default gen_random_uuid(),
  store_id          uuid not null references public.stores (id),
  zone_id           uuid not null,
  carrier           text not null check (carrier in ('ctt', 'dpd', 'gls', 'pickup', 'other')),
  service           text not null,                  -- ex.: expresso_24h, locky, standard
  name              text not null,                  -- texto mostrado ao cliente
  is_pickup         boolean not null default false, -- Ponto CTT / cacifo / levantamento em loja
  min_weight_g      integer not null default 0 check (min_weight_g >= 0),
  max_weight_g      integer check (max_weight_g is null or max_weight_g > min_weight_g),
  price_cents       integer not null check (price_cents >= 0),
  free_over_cents   integer check (free_over_cents is null or free_over_cents >= 0),
  min_days          smallint,
  max_days          smallint,
  position          integer not null default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  unique (store_id, id),
  foreign key (store_id, zone_id) references public.shipping_zones (store_id, id),
  check (max_days is null or min_days is null or max_days >= min_days)
);
create index shipping_rates_zone_idx on public.shipping_rates (zone_id) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.tax_rates      enable row level security;
alter table public.shipping_zones enable row level security;
alter table public.shipping_rates enable row level security;

create policy "taxas de IVA são públicas" on public.tax_rates
  for select to anon, authenticated using (deleted_at is null);
create policy "equipa vê taxas da loja" on public.tax_rates
  for select to authenticated using (private.is_staff(store_id));
create policy "owner/admin criam taxas da loja" on public.tax_rates
  for insert to authenticated with check (store_id is not null and private.can_manage_store(store_id));
create policy "owner/admin editam taxas da loja" on public.tax_rates
  for update to authenticated using (store_id is not null and private.can_manage_store(store_id))
  with check (store_id is not null and private.can_manage_store(store_id));

create policy "zonas ativas são públicas" on public.shipping_zones
  for select to anon, authenticated using (is_active and deleted_at is null);
create policy "tarifas ativas são públicas" on public.shipping_rates
  for select to anon, authenticated using (is_active and deleted_at is null);
create policy "equipa vê zonas" on public.shipping_zones
  for select to authenticated using (private.is_staff(store_id));
create policy "equipa vê tarifas" on public.shipping_rates
  for select to authenticated using (private.is_staff(store_id));
create policy "owner/admin criam zonas" on public.shipping_zones
  for insert to authenticated with check (private.can_manage_store(store_id));
create policy "owner/admin editam zonas" on public.shipping_zones
  for update to authenticated using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));
create policy "owner/admin criam tarifas" on public.shipping_rates
  for insert to authenticated with check (private.can_manage_store(store_id));
create policy "owner/admin editam tarifas" on public.shipping_rates
  for update to authenticated using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));

-- -----------------------------------------------------------------------------
-- Criação de lojas (pela plataforma). Cria owner e as 5 zonas de envio por omissão;
-- o owner só tem de definir preços e ativar o que quiser vender.
-- -----------------------------------------------------------------------------
create function private.provision_store(p_name text, p_slug text, p_owner_user_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_store_id uuid;
begin
  insert into public.stores (name, slug) values (p_name, p_slug) returning id into v_store_id;
  insert into public.store_members (store_id, user_id, role) values (v_store_id, p_owner_user_id, 'owner');
  insert into public.shipping_zones (store_id, name, regions, position) values
    (v_store_id, 'Portugal Continental', array['PT'], 10),
    (v_store_id, 'Madeira',              array['PT-30'], 20),
    (v_store_id, 'Açores',               array['PT-20'], 30),
    (v_store_id, 'União Europeia',       private.eu_countries(), 40),
    (v_store_id, 'Resto do Mundo',       array['*'], 50);
  return v_store_id;
end $$;
revoke execute on function private.provision_store(text, text, uuid) from public, anon, authenticated;

create function public.create_store(p_name text, p_slug text, p_owner_user_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Só a plataforma pode criar lojas' using errcode = '42501';
  end if;
  return private.provision_store(p_name, p_slug, p_owner_user_id);
end $$;
revoke execute on function public.create_store(text, text, uuid) from public, anon;
grant execute on function public.create_store(text, text, uuid) to authenticated;

create function public.set_store_status(p_store_id uuid, p_status public.store_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Só a plataforma pode alterar o estado da loja' using errcode = '42501';
  end if;
  update public.stores set status = p_status where id = p_store_id;
end $$;
revoke execute on function public.set_store_status(uuid, public.store_status) from public, anon;
grant execute on function public.set_store_status(uuid, public.store_status) to authenticated;

-- -----------------------------------------------------------------------------
-- Taxas de referência (confirmar com o contabilista antes de produção).
-- Portugal: Continente 23/13/6, Madeira 22/12/4, Açores 16/9/4.
-- UE: só a taxa normal — taxas reduzidas por país devem ser criadas pela loja se vender
-- produtos dessas classes com OSS ativo.
-- -----------------------------------------------------------------------------
insert into public.tax_rates (region, tax_class, rate_bp, valid_from) values
  ('PT',    'normal', 2300, '2024-01-01'), ('PT',    'intermediate', 1300, '2024-01-01'),
  ('PT',    'reduced', 600, '2024-01-01'), ('PT',    'exempt', 0, '2024-01-01'),
  ('PT-30', 'normal', 2200, '2024-10-01'), ('PT-30', 'intermediate', 1200, '2024-01-01'),
  ('PT-30', 'reduced', 400, '2024-01-01'), ('PT-30', 'exempt', 0, '2024-01-01'),
  ('PT-20', 'normal', 1600, '2024-01-01'), ('PT-20', 'intermediate',  900, '2024-01-01'),
  ('PT-20', 'reduced', 400, '2024-01-01'), ('PT-20', 'exempt', 0, '2024-01-01');

insert into public.tax_rates (region, tax_class, rate_bp, valid_from)
select r.region, 'normal'::public.tax_class, r.rate_bp, date '2025-08-01'
from (values
  ('AT', 2000), ('BE', 2100), ('BG', 2000), ('CY', 1900), ('CZ', 2100), ('DE', 1900), ('DK', 2500),
  ('EE', 2400), ('ES', 2100), ('FI', 2550), ('FR', 2000), ('GR', 2400), ('HR', 2500), ('HU', 2700),
  ('IE', 2300), ('IT', 2200), ('LT', 2100), ('LU', 1700), ('LV', 2100), ('MT', 1800), ('NL', 2100),
  ('PL', 2300), ('RO', 2100), ('SE', 2500), ('SI', 2200), ('SK', 2300)
) as r (region, rate_bp)
union all
select c, 'exempt'::public.tax_class, 0, date '2025-08-01' from unnest(private.eu_countries()) as c;
