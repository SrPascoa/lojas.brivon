-- =============================================================================
-- Clientes: um registo por (loja, utilizador). A mesma conta pode comprar em várias lojas,
-- mas cada loja só vê os seus clientes.
-- =============================================================================

create table public.customers (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  user_id        uuid references auth.users (id),            -- null = compra como convidado
  email          text not null check (email = lower(email) and position('@' in email) > 1),
  first_name     text,
  last_name      text,
  phone          text,
  nif            text check (length(nif) <= 20),              -- NIF PT ou VAT ID UE
  anonymized_at  timestamptz,                                 -- RGPD: dados apagados, encomendas mantidas
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (store_id, id)
);
create unique index customers_store_user_key on public.customers (store_id, user_id)
  where user_id is not null and deleted_at is null;
create unique index customers_store_email_key on public.customers (store_id, email) where deleted_at is null;

create table public.addresses (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null references public.stores (id),
  customer_id          uuid not null,
  label                text,
  first_name           text not null,
  last_name            text not null,
  company              text,
  line1                text not null,
  line2                text,
  postal_code          text not null,
  city                 text not null,
  district             text,
  country_code         char(2) not null default 'PT' check (country_code ~ '^[A-Z]{2}$'),
  -- Zona fiscal/logística: Madeira (9000–9499), Açores (9500–9999), Continente ou país.
  region               text generated always as (
                         case
                           when country_code = 'PT' and postal_code ~ '^9[0-4]' then 'PT-30'
                           when country_code = 'PT' and postal_code ~ '^9[5-9]' then 'PT-20'
                           else country_code::text
                         end) stored,
  phone                text,
  is_default_shipping  boolean not null default false,
  is_default_billing   boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  foreign key (store_id, customer_id) references public.customers (store_id, id),
  constraint addresses_pt_postal_code check (country_code <> 'PT' or postal_code ~ '^[0-9]{4}-[0-9]{3}$')
);
create index addresses_customer_idx on public.addresses (customer_id) where deleted_at is null;

create table public.wishlists (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id),
  customer_id  uuid not null,
  product_id   uuid not null,
  variant_id   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  foreign key (store_id, customer_id) references public.customers (store_id, id),
  foreign key (store_id, product_id) references public.products (store_id, id),
  foreign key (store_id, variant_id) references public.product_variants (store_id, id)
);
create unique index wishlists_customer_product_key on public.wishlists (customer_id, product_id)
  where deleted_at is null;

create table public.reviews (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  product_id     uuid not null,
  customer_id    uuid not null,
  order_id       uuid,                      -- "compra verificada"; preenchido só pelo servidor (FK em 0006)
  rating         smallint not null check (rating between 1 and 5),
  title          text,
  body           text,
  status         public.review_status not null default 'pending',
  moderated_by   uuid references auth.users (id),
  moderated_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  foreign key (store_id, product_id) references public.products (store_id, id),
  foreign key (store_id, customer_id) references public.customers (store_id, id)
);
create unique index reviews_customer_product_key on public.reviews (customer_id, product_id) where deleted_at is null;
create index reviews_product_idx on public.reviews (product_id) where status = 'approved' and deleted_at is null;

-- Registo de consentimentos (só inserções: cada alteração é uma nova linha com a versão da política).
create table public.consents (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references public.stores (id),
  user_id         uuid references auth.users (id),
  anonymous_id    text,                      -- id do cookie para visitantes sem sessão
  type            public.consent_type not null,
  granted         boolean not null,
  policy_version  text not null,
  source          text,                      -- banner, checkout, conta, newsletter…
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  check (user_id is not null or anonymous_id is not null)
);
create index consents_user_idx on public.consents (store_id, user_id, type, created_at desc);

-- Ids de cliente do utilizador autenticado (todas as lojas).
create function private.my_customer_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}')
  from public.customers
  where user_id = (select auth.uid()) and user_id is not null and deleted_at is null
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.addresses enable row level security;
alter table public.wishlists enable row level security;
alter table public.reviews   enable row level security;
alter table public.consents  enable row level security;

create policy "cliente vê o próprio registo" on public.customers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "cliente cria o próprio registo" on public.customers
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and email = lower((select auth.jwt()) ->> 'email')     -- só com o e-mail da própria conta
    and exists (select 1 from public.stores s where s.id = store_id and s.status = 'active' and s.deleted_at is null));
create policy "cliente edita o próprio registo" on public.customers
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "equipa de encomendas vê clientes" on public.customers
  for select to authenticated using (private.can_manage_orders(store_id));
revoke insert, update on public.customers from anon, authenticated;
grant insert (store_id, user_id, email, first_name, last_name, phone, nif) on public.customers to authenticated;
grant update (first_name, last_name, phone, nif) on public.customers to authenticated;

create policy "cliente gere as suas moradas (ler)" on public.addresses
  for select to authenticated using (customer_id = any (private.my_customer_ids()));
create policy "cliente gere as suas moradas (criar)" on public.addresses
  for insert to authenticated with check (customer_id = any (private.my_customer_ids()));
create policy "cliente gere as suas moradas (editar)" on public.addresses
  for update to authenticated using (customer_id = any (private.my_customer_ids()))
  with check (customer_id = any (private.my_customer_ids()));
create policy "equipa de encomendas vê moradas" on public.addresses
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "cliente gere a wishlist (ler)" on public.wishlists
  for select to authenticated using (customer_id = any (private.my_customer_ids()));
create policy "cliente gere a wishlist (criar)" on public.wishlists
  for insert to authenticated with check (customer_id = any (private.my_customer_ids()));
create policy "cliente gere a wishlist (editar)" on public.wishlists
  for update to authenticated using (customer_id = any (private.my_customer_ids()))
  with check (customer_id = any (private.my_customer_ids()));

create policy "avaliações aprovadas são públicas" on public.reviews
  for select to anon, authenticated using (status = 'approved' and deleted_at is null);
create policy "cliente vê as suas avaliações" on public.reviews
  for select to authenticated using (customer_id = any (private.my_customer_ids()));
create policy "cliente escreve avaliação (fica pendente)" on public.reviews
  for insert to authenticated with check (
    customer_id = any (private.my_customer_ids())
    and status = 'pending' and moderated_by is null and moderated_at is null and order_id is null);
create policy "equipa modera avaliações" on public.reviews
  for select to authenticated using (private.can_manage_catalog(store_id));
create policy "equipa modera avaliações (editar)" on public.reviews
  for update to authenticated using (private.can_manage_catalog(store_id))
  with check (private.can_manage_catalog(store_id));
revoke update on public.reviews from anon, authenticated;
grant update (status, moderated_by, moderated_at, deleted_at) on public.reviews to authenticated;

create policy "qualquer visitante regista consentimento" on public.consents
  for insert to anon, authenticated with check (
    (user_id is null or user_id = (select auth.uid()))
    and exists (select 1 from public.stores s where s.id = store_id and s.status = 'active' and s.deleted_at is null));
create policy "cliente vê os seus consentimentos" on public.consents
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owner/admin veem consentimentos" on public.consents
  for select to authenticated using (private.can_manage_store(store_id));
