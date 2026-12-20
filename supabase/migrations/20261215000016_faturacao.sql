-- =============================================================================
-- Faturação por API (Moloni / InvoiceXpress): estado da fatura de cada encomenda.
-- A fatura é emitida no programa certificado da própria empresa; aqui só guardamos
-- a referência (fornecedor, id externo, número) e o estado da emissão.
-- =============================================================================

alter table public.orders
  add column invoice_status       text check (invoice_status in ('pending', 'issued', 'failed')),
  add column invoice_error        text,
  add column invoice_attempted_at timestamptz,
  add column invoice_issued_at    timestamptz;

-- Desde a 0015 o SELECT em orders é por coluna: as novas têm de ser concedidas.
-- invoice_error fica de fora (mensagens técnicas do fornecedor: só a equipa, pelo servidor).
grant select (invoice_status, invoice_attempted_at, invoice_issued_at) on public.orders to anon, authenticated;

create index orders_invoice_failed_idx on public.orders (store_id) where invoice_status = 'failed' and deleted_at is null;

-- Reserva a emissão da fatura (evita duas faturas para a mesma encomenda quando o webhook
-- e a página de confirmação chegam ao mesmo tempo). Devolve true se este pedido ficou com ela.
-- p_retry: a equipa pede de novo depois de uma falha. Uma reserva com mais de 10 min é
-- considerada perdida (o servidor caiu a meio) e pode ser retomada.
create or replace function public.invoice_claim(p_order_id uuid, p_retry boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders
     set invoice_status = 'pending', invoice_error = null, invoice_attempted_at = now()
   where id = p_order_id
     and deleted_at is null
     and status in ('paid', 'processing', 'shipped', 'delivered')
     and (invoice_status is null
          or (p_retry and invoice_status = 'failed')
          or (invoice_status = 'pending' and invoice_attempted_at < now() - interval '10 minutes'));
  return found;
end $$;
revoke execute on function public.invoice_claim(uuid, boolean) from public, anon, authenticated;
grant execute on function public.invoice_claim(uuid, boolean) to service_role;
