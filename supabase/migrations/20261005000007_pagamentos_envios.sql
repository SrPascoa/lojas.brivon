-- =============================================================================
-- Pagamentos (Stripe Connect + ifthenpay), eventos de webhook, reembolsos, envios e auditoria.
-- Idempotência: payment_events tem UNIQUE (provider, event_id) → um webhook repetido
-- faz "insert … on conflict do nothing" e não é processado duas vezes.
-- =============================================================================

create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  store_id             uuid not null references public.stores (id),
  order_id             uuid not null,
  provider             public.payment_provider not null,
  method               public.payment_method not null,
  status               public.payment_status not null default 'pending',
  amount_cents         integer not null check (amount_cents > 0),
  refunded_cents       integer not null default 0 check (refunded_cents >= 0),
  provider_payment_id  text,                 -- PaymentIntent (Stripe) / RequestId (ifthenpay)
  mb_entity            text,
  mb_reference         text,
  mbway_phone          text,
  expires_at           timestamptz,
  paid_at              timestamptz,
  failure_reason       text,
  metadata             jsonb not null default '{}',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  unique (store_id, id),
  foreign key (store_id, order_id) references public.orders (store_id, id),
  check (refunded_cents <= amount_cents)
);
create unique index payments_provider_ref_key on public.payments (provider, provider_payment_id)
  where provider_payment_id is not null;
create index payments_order_idx on public.payments (order_id);
create index payments_pending_expiry_idx on public.payments (expires_at) where status = 'pending';

create table public.payment_events (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid references public.stores (id),   -- pode ser desconhecida no momento da receção
  provider      public.payment_provider not null,
  event_id      text not null,
  event_type    text,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  attempts      integer not null default 0,
  error         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (provider, event_id)
);
create index payment_events_unprocessed_idx on public.payment_events (received_at) where processed_at is null;

create table public.refunds (
  id                       uuid primary key default gen_random_uuid(),
  store_id                 uuid not null references public.stores (id),
  order_id                 uuid not null,
  payment_id               uuid not null,
  amount_cents             integer not null check (amount_cents > 0),
  reason                   text,
  status                   public.refund_status not null default 'pending',
  provider_refund_id       text,
  credit_note_external_id  text,          -- nota de crédito no Moloni/InvoiceXpress
  created_by               uuid,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  deleted_at               timestamptz,
  foreign key (store_id, order_id) references public.orders (store_id, id),
  foreign key (store_id, payment_id) references public.payments (store_id, id)
);
create index refunds_order_idx on public.refunds (order_id);

create table public.shipments (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.stores (id),
  order_id         uuid not null,
  carrier          text not null check (carrier in ('ctt', 'dpd', 'gls', 'pickup', 'other')),
  service          text,
  tracking_number  text,
  tracking_url     text,
  status           public.shipment_status not null default 'pending',
  weight_g         integer check (weight_g >= 0),
  label_path       text,
  shipped_at       timestamptz,
  delivered_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  foreign key (store_id, order_id) references public.orders (store_id, id)
);
create index shipments_order_idx on public.shipments (order_id);

-- Auditoria (só inserções). Os triggers que a preenchem chegam na Fase 3.
create table public.audit_log (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid references public.stores (id),
  actor_id    uuid,
  table_name  text not null,
  record_id   uuid,
  action      text not null check (action in ('insert', 'update', 'soft_delete', 'restore', 'rpc')),
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index audit_log_store_idx on public.audit_log (store_id, created_at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id);

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.payments       enable row level security;
alter table public.payment_events enable row level security;
alter table public.refunds        enable row level security;
alter table public.shipments      enable row level security;
alter table public.audit_log      enable row level security;

create policy "cliente vê pagamentos das suas encomendas" on public.payments
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.customer_id = any (private.my_customer_ids())));
create policy "equipa vê pagamentos" on public.payments
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "owner/admin veem eventos de pagamento" on public.payment_events
  for select to authenticated using (private.can_manage_store(store_id));

create policy "cliente vê reembolsos das suas encomendas" on public.refunds
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.customer_id = any (private.my_customer_ids())));
create policy "equipa vê reembolsos" on public.refunds
  for select to authenticated using (private.can_manage_orders(store_id));

create policy "cliente vê envios das suas encomendas" on public.shipments
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.customer_id = any (private.my_customer_ids())));
create policy "equipa vê envios" on public.shipments
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "equipa cria envios" on public.shipments
  for insert to authenticated with check (private.can_manage_orders(store_id));
create policy "equipa edita envios" on public.shipments
  for update to authenticated using (private.can_manage_orders(store_id)) with check (private.can_manage_orders(store_id));

create policy "owner/admin veem auditoria" on public.audit_log
  for select to authenticated using (private.can_manage_store(store_id));

-- Pagamentos, eventos, reembolsos e auditoria: escrita exclusiva do servidor (service_role).
revoke insert, update on public.payments, public.payment_events, public.refunds, public.audit_log
  from anon, authenticated;
