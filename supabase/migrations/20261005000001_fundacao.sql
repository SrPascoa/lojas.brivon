-- =============================================================================
-- Fundação: extensões, schema privado, enums e triggers genéricos.
-- Convenções (aplicam-se a TODAS as tabelas):
--   * id uuid, created_at, updated_at, deleted_at (+ store_id quando é dado de loja)
--   * valores monetários em cêntimos (integer); percentagens em basis points (2300 = 23%)
--   * soft-delete: nunca DELETE físico (bloqueado por trigger + privilégios, ver 0009)
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Funções auxiliares que não devem ser expostas pela API REST (só public é exposto).
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.store_role        as enum ('owner', 'admin', 'orders_manager', 'catalog_manager');
create type public.store_status      as enum ('draft', 'active', 'suspended');
create type public.integration_provider as enum
  ('stripe', 'ifthenpay', 'easypay', 'moloni', 'invoicexpress', 'ctt', 'dpd', 'gls', 'resend');
create type public.integration_mode  as enum ('test', 'live');
create type public.product_status    as enum ('draft', 'active', 'archived');
create type public.tax_class         as enum ('normal', 'intermediate', 'reduced', 'exempt');
create type public.inventory_reason  as enum ('restock', 'adjustment', 'return', 'reserve', 'release', 'sale');
create type public.review_status     as enum ('pending', 'approved', 'rejected');
create type public.consent_type      as enum
  ('cookies_analytics', 'cookies_marketing', 'newsletter', 'terms', 'privacy');
create type public.cart_status       as enum ('active', 'converted', 'abandoned');
create type public.order_status      as enum
  ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded');
create type public.tax_mode          as enum ('domestic', 'oss', 'export');
create type public.coupon_type       as enum ('percent', 'fixed', 'free_shipping');
create type public.payment_provider  as enum ('stripe', 'ifthenpay', 'easypay');
create type public.payment_method    as enum ('card', 'apple_pay', 'google_pay', 'mbway', 'multibanco');
create type public.payment_status    as enum
  ('pending', 'succeeded', 'failed', 'expired', 'cancelled', 'refunded', 'partially_refunded');
create type public.refund_status     as enum ('pending', 'succeeded', 'failed');
create type public.shipment_status   as enum
  ('pending', 'label_created', 'in_transit', 'delivered', 'returned', 'failed');

-- -----------------------------------------------------------------------------
-- Triggers genéricos (ligados a todas as tabelas em 0009_endurecimento.sql)
-- -----------------------------------------------------------------------------
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function private.prevent_hard_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'DELETE físico proibido em %.% — usar deleted_at', tg_table_schema, tg_table_name
    using errcode = 'P0001';
end $$;

create function private.prevent_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'A tabela %.% só aceita inserções', tg_table_schema, tg_table_name
    using errcode = 'P0001';
end $$;

-- Converte texto em uuid sem rebentar (usado nas policies do Storage).
create function private.try_uuid(p text) returns uuid
language sql immutable set search_path = '' as $$
  select case
    when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid
  end
$$;

-- Estados-membro da UE exceto Portugal (zonas de envio e OSS).
create function private.eu_countries() returns text[]
language sql immutable set search_path = '' as $$
  select array['AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU',
               'IE','IT','LT','LU','LV','MT','NL','PL','RO','SE','SI','SK']
$$;
