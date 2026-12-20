-- =============================================================================
-- Catálogo: categorias, produtos, variantes, imagens e movimentos de stock.
-- Integridade multi-loja: FKs compostas (store_id, id) impedem ligar dados de lojas diferentes.
-- =============================================================================

create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores (id),
  parent_id        uuid,
  slug             text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name             text not null,
  description      text,
  position         integer not null default 0,
  is_active        boolean not null default true,
  seo_title        text,
  seo_description  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (store_id, id),
  foreign key (store_id, parent_id) references public.categories (store_id, id)
);
create unique index categories_slug_key on public.categories (store_id, slug) where deleted_at is null;

create table public.products (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores (id),
  category_id      uuid,
  slug             text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name             text not null,
  brand            text,
  description      text,
  tax_class        public.tax_class not null default 'normal',
  status           public.product_status not null default 'draft',
  attributes       jsonb not null default '{}',      -- ficha técnica (material, origem…)
  seo_title        text,
  seo_description  text,
  published_at     timestamptz,
  search_vector    tsvector generated always as (
                     setweight(to_tsvector('portuguese'::regconfig, coalesce(name, '')), 'A') ||
                     setweight(to_tsvector('portuguese'::regconfig, coalesce(brand, '')), 'B') ||
                     setweight(to_tsvector('portuguese'::regconfig, coalesce(description, '')), 'C')
                   ) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (store_id, id),
  foreign key (store_id, category_id) references public.categories (store_id, id)
);
create unique index products_slug_key on public.products (store_id, slug) where deleted_at is null;
create index products_store_status_idx on public.products (store_id, status) where deleted_at is null;
create index products_category_idx on public.products (category_id) where deleted_at is null;
create index products_search_idx on public.products using gin (search_vector);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);

create table public.product_variants (
  id                      uuid primary key default gen_random_uuid(),
  store_id                uuid not null references public.stores (id),
  product_id              uuid not null,
  sku                     text not null,
  options                 jsonb not null default '{}',     -- {"Tamanho": "M", "Cor": "Azul Noite"}
  price_cents             integer not null check (price_cents >= 0),   -- PVP com IVA
  compare_at_price_cents  integer,
  weight_g                integer not null default 0 check (weight_g >= 0),
  stock_on_hand           integer not null default 0,
  stock_reserved          integer not null default 0,
  low_stock_threshold     integer not null default 3 check (low_stock_threshold >= 0),
  is_active               boolean not null default true,
  position                integer not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  deleted_at              timestamptz,
  unique (store_id, id),
  foreign key (store_id, product_id) references public.products (store_id, id),
  -- Estas três regras garantem que o stock nunca fica negativo, mesmo com compras concorrentes:
  -- cada movimento faz UPDATE à linha (lock) e a constraint é reavaliada.
  constraint variants_stock_on_hand_nonneg check (stock_on_hand >= 0),
  constraint variants_stock_reserved_nonneg check (stock_reserved >= 0),
  constraint variants_stock_reserved_le_on_hand check (stock_reserved <= stock_on_hand),
  constraint variants_compare_at_gt_price check (compare_at_price_cents is null or compare_at_price_cents > price_cents)
);
create unique index product_variants_sku_key on public.product_variants (store_id, sku) where deleted_at is null;
create index product_variants_product_idx on public.product_variants (product_id) where deleted_at is null;

create table public.product_images (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references public.stores (id),
  product_id    uuid not null,
  variant_id    uuid,
  storage_path  text not null,      -- <store_id>/products/... no bucket store-assets, ou URL https
  alt           text not null default '',
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  foreign key (store_id, product_id) references public.products (store_id, id),
  foreign key (store_id, variant_id) references public.product_variants (store_id, id)
);
create index product_images_product_idx on public.product_images (product_id, position) where deleted_at is null;

-- Livro-razão de stock (só inserções). O trigger aplica o movimento à variante.
--   restock / return       → stock_on_hand  += quantity
--   adjustment (±)          → stock_on_hand  += quantity
--   reserve                 → stock_reserved += quantity
--   release                 → stock_reserved -= quantity
--   sale (de uma reserva)   → stock_on_hand  -= quantity, stock_reserved -= quantity
create table public.inventory_movements (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id),
  variant_id  uuid not null,
  reason      public.inventory_reason not null,
  quantity    integer not null check (quantity <> 0),
  order_id    uuid,                                   -- FK criada em 0006
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  foreign key (store_id, variant_id) references public.product_variants (store_id, id),
  constraint inventory_movements_sign check (reason = 'adjustment' or quantity > 0)
);
create index inventory_movements_variant_idx on public.inventory_movements (variant_id, created_at);

create function private.apply_inventory_movement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.product_variants v set
    stock_on_hand = v.stock_on_hand + case
      when new.reason in ('restock', 'return', 'adjustment') then new.quantity
      when new.reason = 'sale' then -new.quantity
      else 0 end,
    stock_reserved = v.stock_reserved + case
      when new.reason = 'reserve' then new.quantity
      when new.reason in ('release', 'sale') then -new.quantity
      else 0 end
  where v.id = new.variant_id;
  return new;
exception when check_violation then
  raise exception 'Stock insuficiente para a variante % (%: %)', new.variant_id, new.reason, new.quantity
    using errcode = 'P0002';
end $$;
create trigger inventory_movements_apply after insert on public.inventory_movements
  for each row execute function private.apply_inventory_movement();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.categories          enable row level security;
alter table public.products            enable row level security;
alter table public.product_variants    enable row level security;
alter table public.product_images      enable row level security;
alter table public.inventory_movements enable row level security;

-- Leitura pública: só o que está publicado, ativo e não apagado.
create policy "categorias ativas são públicas" on public.categories
  for select to anon, authenticated using (is_active and deleted_at is null);
create policy "produtos ativos são públicos" on public.products
  for select to anon, authenticated using (status = 'active' and deleted_at is null);
create policy "variantes de produtos ativos são públicas" on public.product_variants
  for select to anon, authenticated using (
    is_active and deleted_at is null
    and exists (select 1 from public.products p
                where p.id = product_id and p.status = 'active' and p.deleted_at is null));
create policy "imagens de produtos ativos são públicas" on public.product_images
  for select to anon, authenticated using (
    deleted_at is null
    and exists (select 1 from public.products p
                where p.id = product_id and p.status = 'active' and p.deleted_at is null));

-- Equipa: vê tudo da sua loja (incluindo rascunhos e apagados, para restauro e auditoria).
create policy "equipa vê categorias" on public.categories
  for select to authenticated using (private.is_staff(store_id));
create policy "equipa vê produtos" on public.products
  for select to authenticated using (private.is_staff(store_id));
create policy "equipa vê variantes" on public.product_variants
  for select to authenticated using (private.is_staff(store_id));
create policy "equipa vê imagens" on public.product_images
  for select to authenticated using (private.is_staff(store_id));
create policy "equipa vê movimentos de stock" on public.inventory_movements
  for select to authenticated using (private.is_staff(store_id));

-- Escrita: gestores de catálogo (owner, admin, catalog_manager).
create policy "catálogo cria categorias" on public.categories
  for insert to authenticated with check (private.can_manage_catalog(store_id));
create policy "catálogo edita categorias" on public.categories
  for update to authenticated using (private.can_manage_catalog(store_id)) with check (private.can_manage_catalog(store_id));
create policy "catálogo cria produtos" on public.products
  for insert to authenticated with check (private.can_manage_catalog(store_id));
create policy "catálogo edita produtos" on public.products
  for update to authenticated using (private.can_manage_catalog(store_id)) with check (private.can_manage_catalog(store_id));
create policy "catálogo cria variantes" on public.product_variants
  for insert to authenticated with check (private.can_manage_catalog(store_id));
create policy "catálogo edita variantes" on public.product_variants
  for update to authenticated using (private.can_manage_catalog(store_id)) with check (private.can_manage_catalog(store_id));
create policy "catálogo cria imagens" on public.product_images
  for insert to authenticated with check (private.can_manage_catalog(store_id));
create policy "catálogo edita imagens" on public.product_images
  for update to authenticated using (private.can_manage_catalog(store_id)) with check (private.can_manage_catalog(store_id));

-- Stock só muda por movimentos. Equipa regista entradas/acertos/devoluções;
-- reservas e vendas são exclusivas do servidor (checkout/webhooks).
revoke insert, update on public.product_variants from anon, authenticated;
grant insert (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g,
              low_stock_threshold, is_active, position)
  on public.product_variants to authenticated;
grant update (sku, options, price_cents, compare_at_price_cents, weight_g,
              low_stock_threshold, is_active, position, deleted_at)
  on public.product_variants to authenticated;

create policy "equipa regista movimentos manuais" on public.inventory_movements
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and ((reason in ('restock', 'adjustment') and private.can_manage_catalog(store_id))
         or (reason = 'return' and private.can_manage_orders(store_id))));
