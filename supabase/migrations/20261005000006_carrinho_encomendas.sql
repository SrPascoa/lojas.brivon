-- =============================================================================
-- Carrinho, cupões e encomendas.
--   * Carrinho anónimo: o visitante usa "anonymous sign-in" do Supabase (tem user_id);
--     ao criar conta a identidade é ligada e o carrinho mantém-se.
--   * Escrita no carrinho e criação de encomendas: só por RPC/Edge Function (Fase 2).
--   * Encomenda = snapshot imutável de preços, IVA, portes e moradas.
-- =============================================================================

create table public.coupons (
  id                     uuid primary key default gen_random_uuid(),
  store_id               uuid not null references public.stores (id),
  code                   text not null check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,32}$'),
  type                   public.coupon_type not null,
  value                  integer not null default 0,   -- percent: basis points; fixed: cêntimos
  min_subtotal_cents     integer not null default 0 check (min_subtotal_cents >= 0),
  starts_at              timestamptz,
  ends_at                timestamptz,
  max_uses               integer check (max_uses > 0),
  max_uses_per_customer  integer check (max_uses_per_customer > 0),
  uses_count             integer not null default 0 check (uses_count >= 0),
  is_active              boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  deleted_at             timestamptz,
  unique (store_id, id),
  check ((type = 'percent' and value between 1 and 10000)
      or (type = 'fixed' and value > 0)
      or (type = 'free_shipping' and value = 0)),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (max_uses is null or uses_count <= max_uses)
);
create unique index coupons_code_key on public.coupons (store_id, code) where deleted_at is null;

create table public.carts (
  id                          uuid primary key default gen_random_uuid(),
  store_id                    uuid not null references public.stores (id),
  user_id                     uuid not null references auth.users (id),
  customer_id                 uuid,
  status                      public.cart_status not null default 'active',
  email                       text check (email = lower(email)),
  coupon_id                   uuid,
  utm                         jsonb not null default '{}',
  last_activity_at            timestamptz not null default now(),
  recovery_email_1h_sent_at   timestamptz,
  recovery_email_24h_sent_at  timestamptz,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  deleted_at                  timestamptz,
  unique (store_id, id),
  foreign key (store_id, customer_id) references public.customers (store_id, id),
  foreign key (store_id, coupon_id) references public.coupons (store_id, id)
);
create unique index carts_active_key on public.carts (store_id, user_id)
  where status = 'active' and deleted_at is null;
create index carts_abandoned_idx on public.carts (last_activity_at)
  where status = 'active' and deleted_at is null;

create table public.cart_items (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores (id),
  cart_id     uuid not null,
  variant_id  uuid not null,
  quantity    integer not null check (quantity between 1 and 99),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  foreign key (store_id, cart_id) references public.carts (store_id, id),
  foreign key (store_id, variant_id) references public.product_variants (store_id, id)
);
create unique index cart_items_cart_variant_key on public.cart_items (cart_id, variant_id) where deleted_at is null;

create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  store_id                uuid not null references public.stores (id),
  number                  integer not null,                 -- sequencial por loja (trigger)
  customer_id             uuid not null,
  user_id                 uuid references auth.users (id),
  cart_id                 uuid,
  email                   text not null check (email = lower(email)),
  status                  public.order_status not null default 'pending',
  currency                char(3) not null default 'EUR',
  -- Todos os valores com IVA incluído (B2C); tax_cents = IVA contido no total.
  subtotal_cents          integer not null check (subtotal_cents >= 0),
  discount_cents          integer not null default 0 check (discount_cents >= 0),
  shipping_cents          integer not null default 0 check (shipping_cents >= 0),
  tax_cents               integer not null check (tax_cents >= 0),
  total_cents             integer not null check (total_cents >= 0),
  tax_mode                public.tax_mode not null,
  tax_region              text not null,                    -- região cuja taxa foi aplicada
  coupon_id               uuid,
  coupon_code             text,
  shipping_rate_id        uuid,
  shipping_snapshot       jsonb not null,                   -- transportadora, serviço, prazo, nome
  shipping_address        jsonb not null,
  billing_address         jsonb not null,
  nif                     text,
  utm                     jsonb not null default '{}',
  customer_note           text,
  staff_note              text,
  reservation_expires_at  timestamptz,
  placed_at               timestamptz not null default now(),
  paid_at                 timestamptz,
  cancelled_at            timestamptz,
  invoice_provider        text,
  invoice_external_id     text,
  invoice_number          text,
  invoice_pdf_path        text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  deleted_at              timestamptz,
  unique (store_id, id),
  unique (store_id, number),
  foreign key (store_id, customer_id) references public.customers (store_id, id),
  foreign key (store_id, cart_id) references public.carts (store_id, id),
  foreign key (store_id, coupon_id) references public.coupons (store_id, id),
  foreign key (store_id, shipping_rate_id) references public.shipping_rates (store_id, id),
  constraint orders_total_matches check (total_cents = subtotal_cents - discount_cents + shipping_cents),
  constraint orders_tax_le_total check (tax_cents <= total_cents)
);
create index orders_store_status_idx on public.orders (store_id, status, placed_at desc) where deleted_at is null;
create index orders_customer_idx on public.orders (customer_id, placed_at desc);
create index orders_pending_expiry_idx on public.orders (reservation_expires_at)
  where status = 'pending' and deleted_at is null;

create table public.order_items (
  id                uuid primary key default gen_random_uuid(),
  store_id          uuid not null references public.stores (id),
  order_id          uuid not null,
  product_id        uuid not null,
  variant_id        uuid not null,
  sku               text not null,
  product_name      text not null,
  variant_label     text,
  quantity          integer not null check (quantity > 0),
  unit_price_cents  integer not null check (unit_price_cents >= 0),
  discount_cents    integer not null default 0 check (discount_cents >= 0),
  total_cents       integer not null,
  tax_class         public.tax_class not null,
  tax_rate_bp       integer not null check (tax_rate_bp between 0 and 10000),
  tax_cents         integer not null check (tax_cents >= 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  foreign key (store_id, order_id) references public.orders (store_id, id),
  foreign key (store_id, product_id) references public.products (store_id, id),
  foreign key (store_id, variant_id) references public.product_variants (store_id, id),
  constraint order_items_total_matches check (total_cents = unit_price_cents * quantity - discount_cents),
  constraint order_items_total_nonneg check (total_cents >= 0)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id),
  order_id     uuid not null,
  from_status  public.order_status,
  to_status    public.order_status not null,
  actor_id     uuid,
  note         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  foreign key (store_id, order_id) references public.orders (store_id, id)
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create table public.coupon_redemptions (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references public.stores (id),
  coupon_id       uuid not null,
  order_id        uuid not null,
  customer_id     uuid not null,
  discount_cents  integer not null check (discount_cents >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  foreign key (store_id, coupon_id) references public.coupons (store_id, id),
  foreign key (store_id, order_id) references public.orders (store_id, id),
  foreign key (store_id, customer_id) references public.customers (store_id, id),
  unique (coupon_id, order_id)
);
create index coupon_redemptions_customer_idx on public.coupon_redemptions (coupon_id, customer_id);

-- FKs adiadas de migrations anteriores.
alter table public.inventory_movements
  add foreign key (store_id, order_id) references public.orders (store_id, id);
alter table public.reviews
  add foreign key (store_id, order_id) references public.orders (store_id, id);

-- -----------------------------------------------------------------------------
-- Numeração sequencial por loja (o UPDATE bloqueia a linha da loja → sem duplicados).
-- -----------------------------------------------------------------------------
create function private.assign_order_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.stores set next_order_number = next_order_number + 1
   where id = new.store_id
  returning next_order_number - 1 into new.number;
  return new;
end $$;
create trigger orders_assign_number before insert on public.orders
  for each row execute function private.assign_order_number();

-- -----------------------------------------------------------------------------
-- Máquina de estados + histórico.
--   pending → paid | cancelled
--   paid → processing | refunded
--   processing → shipped | refunded
--   shipped → delivered | refunded
--   delivered → refunded
--   cancelled, refunded: finais (reembolsos parciais não mudam o estado)
-- -----------------------------------------------------------------------------
create function private.order_status_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if not (old.status, new.status) in (
    ('pending', 'paid'), ('pending', 'cancelled'),
    ('paid', 'processing'), ('paid', 'refunded'),
    ('processing', 'shipped'), ('processing', 'refunded'),
    ('shipped', 'delivered'), ('shipped', 'refunded'),
    ('delivered', 'refunded'))
  then
    raise exception 'Transição de estado inválida: % → %', old.status, new.status using errcode = 'P0003';
  end if;
  if new.status = 'paid' then new.paid_at := coalesce(new.paid_at, now()); end if;
  if new.status = 'cancelled' then new.cancelled_at := coalesce(new.cancelled_at, now()); end if;
  return new;
end $$;
create trigger orders_status_guard before update of status on public.orders
  for each row execute function private.order_status_guard();

create function private.log_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (store_id, order_id, from_status, to_status, actor_id)
    values (new.store_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger orders_log_status after insert or update of status on public.orders
  for each row execute function private.log_order_status();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.coupons              enable row level security;
alter table public.carts                enable row level security;
alter table public.cart_items           enable row level security;
alter table public.orders               enable row level security;
alter table public.order_items          enable row level security;
alter table public.order_status_history enable row level security;
alter table public.coupon_redemptions   enable row level security;

-- Cupões não são listáveis publicamente (evita enumeração); validação por RPC na Fase 2.
create policy "equipa vê cupões" on public.coupons
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "owner/admin criam cupões" on public.coupons
  for insert to authenticated with check (private.can_manage_store(store_id));
create policy "owner/admin editam cupões" on public.coupons
  for update to authenticated using (private.can_manage_store(store_id)) with check (private.can_manage_store(store_id));
revoke update on public.coupons from anon, authenticated;
grant update (type, value, min_subtotal_cents, starts_at, ends_at, max_uses, max_uses_per_customer,
              is_active, deleted_at) on public.coupons to authenticated;

create policy "cliente vê o seu carrinho" on public.carts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "equipa vê carrinhos" on public.carts
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "cliente vê itens do seu carrinho" on public.cart_items
  for select to authenticated using (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())));
create policy "equipa vê itens de carrinhos" on public.cart_items
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "cliente vê as suas encomendas" on public.orders
  for select to authenticated using (customer_id = any (private.my_customer_ids()));
create policy "equipa de encomendas vê encomendas" on public.orders
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "equipa de encomendas atualiza estado" on public.orders
  for update to authenticated using (private.can_manage_orders(store_id))
  with check (private.can_manage_orders(store_id));
revoke insert, update on public.orders from anon, authenticated;
grant update (status, staff_note) on public.orders to authenticated;

create policy "cliente vê linhas das suas encomendas" on public.order_items
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.customer_id = any (private.my_customer_ids())));
create policy "equipa vê linhas de encomendas" on public.order_items
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "cliente vê histórico das suas encomendas" on public.order_status_history
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.customer_id = any (private.my_customer_ids())));
create policy "equipa vê histórico" on public.order_status_history
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "equipa vê utilizações de cupões" on public.coupon_redemptions
  for select to authenticated using (private.can_manage_orders(store_id));

-- Sem policies de escrita: carts, cart_items, order_items, order_status_history e
-- coupon_redemptions só são escritos por funções do servidor.
revoke insert, update on public.carts, public.cart_items, public.order_items,
  public.order_status_history, public.coupon_redemptions from anon, authenticated;
