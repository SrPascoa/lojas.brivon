-- =============================================================================
-- Notas de crédito automáticas (Moloni / InvoiceXpress) associadas aos reembolsos.
-- =============================================================================

alter table public.refunds
  add column credit_note_number        text,
  add column credit_note_status        text check (credit_note_status in ('pending', 'issued', 'failed')),
  add column credit_note_error         text,
  add column credit_note_attempted_at  timestamptz;

-- Reserva a emissão da nota de crédito (idempotente, só quando a fatura original foi emitida).
create or replace function public.credit_note_claim(p_refund_id uuid, p_retry boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.refunds r
     set credit_note_status = 'pending', credit_note_error = null, credit_note_attempted_at = now()
    from public.orders o
   where r.id = p_refund_id
     and o.id = r.order_id
     and r.deleted_at is null
     and r.status = 'succeeded'
     and o.invoice_status = 'issued'
     and o.invoice_external_id is not null
     and (r.credit_note_status is null
          or (p_retry and r.credit_note_status = 'failed')
          or (r.credit_note_status = 'pending' and r.credit_note_attempted_at < now() - interval '10 minutes'));
  return found;
end $$;

revoke execute on function public.credit_note_claim(uuid, boolean) from public, anon, authenticated;
grant execute on function public.credit_note_claim(uuid, boolean) to service_role;

-- Atualiza order_returns para expor o estado e número da nota de crédito (erro técnico só para a equipa).
create or replace function public.order_returns(p_order_id uuid, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_staff boolean;
begin
  select * into v_order from public.orders where id = p_order_id and deleted_at is null;
  if not found then return null; end if;
  v_staff := private.can_manage_orders(v_order.store_id);
  if not (v_order.access_token = p_token or v_staff or v_order.customer_id = any (private.my_customer_ids())) then
    return null;
  end if;
  return jsonb_build_object(
    'return_days', private.store_return_days(v_order.store_id),
    'delivered_at', private.order_delivered_at(v_order.id),
    'status', v_order.status,
    'gift_card_cents', v_order.gift_card_cents,
    'invoice_issued', v_order.invoice_status = 'issued',
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.product_name, 'label', i.variant_label,
                'quantity', i.quantity, 'returnable', private.returnable_qty(i.id)) order by i.created_at), '[]')
              from public.order_items i where i.order_id = v_order.id and i.deleted_at is null),
    'returns', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'status', r.status, 'reason', r.reason, 'customer_note', r.customer_note, 'staff_reply', r.staff_reply,
        'created_at', r.created_at, 'decided_at', r.decided_at, 'received_at', r.received_at, 'restocked', r.restocked,
        'refund_id', r.refund_id,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('order_item_id', ri.order_item_id, 'quantity', ri.quantity,
                    'name', i.product_name, 'label', i.variant_label, 'unit_cents', i.total_cents / i.quantity)), '[]')
                  from public.return_items ri join public.order_items i on i.id = ri.order_item_id
                  where ri.return_id = r.id and ri.deleted_at is null)
      ) order by r.created_at desc), '[]')
      from public.return_requests r where r.order_id = v_order.id and r.deleted_at is null),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'amount_cents', f.amount_cents, 'gift_card_cents', f.gift_card_cents,
        'status', f.status, 'reason', f.reason, 'manual', f.manual,
        'created_at', f.created_at, 'completed_at', f.completed_at, 'return_id', f.return_id,
        'credit_note_number', f.credit_note_number, 'credit_note_status', f.credit_note_status,
        'credit_note_error', case when v_staff then f.credit_note_error end,
        'error', case when v_staff then f.error end
      ) order by f.created_at desc), '[]')
      from public.refunds f where f.order_id = v_order.id and f.deleted_at is null)
  );
end $$;
