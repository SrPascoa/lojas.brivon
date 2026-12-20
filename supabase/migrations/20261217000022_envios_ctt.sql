-- =============================================================================
-- Envios CTT: etiquetas PDF privadas (só equipa de encomendas) e eventos de seguimento.
-- =============================================================================

alter table public.shipments
  add column tracking_events  jsonb not null default '[]',
  add column last_checked_at  timestamptz;

-- Etiquetas postais contêm morada e telefone do destinatário: ficam em schema privado,
-- nunca expostas pela API pública nem acessíveis ao cliente.
create table private.shipment_labels (
  shipment_id   uuid primary key references public.shipments (id),
  store_id      uuid not null references public.stores (id),
  content_type  text not null default 'application/pdf',
  data_b64      text not null,
  created_at    timestamptz not null default now()
);

create or replace function public.shipment_save_label(p_shipment_id uuid, p_store_id uuid, p_data_b64 text, p_content_type text default 'application/pdf')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.shipment_labels (shipment_id, store_id, content_type, data_b64)
  values (p_shipment_id, p_store_id, coalesce(p_content_type, 'application/pdf'), p_data_b64)
  on conflict (shipment_id) do update set data_b64 = excluded.data_b64, content_type = excluded.content_type;
  update public.shipments set label_path = 'db:' || p_shipment_id::text where id = p_shipment_id and store_id = p_store_id;
end $$;

create or replace function public.shipment_get_label(p_shipment_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_label private.shipment_labels;
begin
  select * into v_label from private.shipment_labels where shipment_id = p_shipment_id;
  if not found then return null; end if;
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.can_manage_orders(v_label.store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return jsonb_build_object('content_type', v_label.content_type, 'data_b64', v_label.data_b64);
end $$;

revoke execute on function public.shipment_save_label(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.shipment_save_label(uuid, uuid, text, text) to service_role;

revoke execute on function public.shipment_get_label(uuid) from public, anon;
grant execute on function public.shipment_get_label(uuid) to authenticated, service_role;
