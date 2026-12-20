-- =============================================================================
-- Devoluções e reembolsos.
--   Devolução: cliente pede (até N dias após a entrega) → equipa aprova ou recusa →
--              equipa recebe os artigos (repõe o stock) → reembolso.
--   Reembolso: a equipa pede (refund_begin, valida o valor e reserva-o), o servidor devolve o
--              dinheiro no fornecedor (Stripe / ifthenpay) ou a equipa marca-o como feito à mão
--              (transferência), e o servidor fecha-o (refund_finish): atualiza o pagamento,
--              a encomenda (reembolsada se for total), a devolução e o stock.
-- Os valores nunca vêm do cliente: tudo é validado aqui, numa transação.
-- =============================================================================

create type public.return_status as enum ('requested', 'approved', 'rejected', 'received', 'refunded', 'cancelled');

create table public.return_requests (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  order_id       uuid not null,
  customer_id    uuid not null,
  status         public.return_status not null default 'requested',
  reason         text not null check (reason in ('desistencia', 'tamanho', 'defeito', 'errado', 'outro')),
  customer_note  text check (length(customer_note) <= 1000),
  staff_reply    text check (length(staff_reply) <= 1000),     -- visível para o cliente (instruções, motivo da recusa)
  refund_id      uuid,
  decided_at     timestamptz,
  received_at    timestamptz,
  restocked      boolean not null default false,
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (store_id, id),
  foreign key (store_id, order_id) references public.orders (store_id, id),
  foreign key (store_id, customer_id) references public.customers (store_id, id)
);
create index return_requests_store_idx on public.return_requests (store_id, status, created_at desc) where deleted_at is null;
create index return_requests_order_idx on public.return_requests (order_id);
-- Um pedido em curso de cada vez por encomenda.
create unique index return_requests_open_key on public.return_requests (order_id)
  where status in ('requested', 'approved', 'received') and deleted_at is null;

create table public.return_items (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id),
  return_id      uuid not null,
  order_item_id  uuid not null references public.order_items (id),
  quantity       integer not null check (quantity > 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  foreign key (store_id, return_id) references public.return_requests (store_id, id),
  unique (return_id, order_item_id)
);

alter table public.refunds
  add column return_id      uuid,
  add column manual         boolean not null default false,   -- devolvido fora do fornecedor (ex.: transferência)
  add column restock        boolean not null default false,   -- repor o stock de todos os artigos ao concluir
  add column error          text,
  add column completed_at   timestamptz,
  add foreign key (store_id, return_id) references public.return_requests (store_id, id);
create unique index refunds_provider_ref_key on public.refunds (provider_refund_id) where provider_refund_id is not null;
alter table public.return_requests add foreign key (refund_id) references public.refunds (id);

-- Endurecimento (igual à 0008).
create trigger set_updated_at before update on public.return_requests for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.return_requests for each row execute function private.prevent_hard_delete();
create trigger set_updated_at before update on public.return_items for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.return_items for each row execute function private.prevent_hard_delete();

alter table public.return_requests enable row level security;
alter table public.return_items enable row level security;
create policy "cliente vê as suas devoluções" on public.return_requests
  for select to authenticated using (customer_id = any (private.my_customer_ids()));
create policy "equipa vê devoluções" on public.return_requests
  for select to authenticated using (private.can_manage_orders(store_id));
create policy "cliente vê artigos das suas devoluções" on public.return_items
  for select to authenticated using (exists (select 1 from public.return_requests r
    where r.id = return_id and r.customer_id = any (private.my_customer_ids())));
create policy "equipa vê artigos de devoluções" on public.return_items
  for select to authenticated using (private.can_manage_orders(store_id));
-- Escrita só pelas funções abaixo.
revoke insert, update, delete on public.return_requests, public.return_items from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Prazo de devolução: settings.return_days da loja (por omissão 14 dias, o mínimo legal).
-- Data de entrega: o envio entregue, senão a passagem a "entregue" no histórico.
-- -----------------------------------------------------------------------------
create or replace function private.order_delivered_at(p_order_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select max(s.delivered_at) from public.shipments s where s.order_id = p_order_id and s.deleted_at is null),
    (select max(h.created_at) from public.order_status_history h where h.order_id = p_order_id and h.to_status = 'delivered'))
$$;

create or replace function private.store_return_days(p_store_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(14, coalesce(case when s.settings ->> 'return_days' ~ '^\d{1,3}$' then (s.settings ->> 'return_days')::int end, 14))
  from public.stores s where s.id = p_store_id
$$;

-- Quantidade de cada linha que ainda pode ser devolvida (descontando pedidos não recusados).
create or replace function private.returnable_qty(p_order_item_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select i.quantity - coalesce((select sum(ri.quantity) from public.return_items ri
                                 join public.return_requests r on r.id = ri.return_id
                                where ri.order_item_id = i.id and ri.deleted_at is null
                                  and r.status not in ('rejected', 'cancelled') and r.deleted_at is null), 0)::int
  from public.order_items i where i.id = p_order_item_id
$$;

-- -----------------------------------------------------------------------------
-- Cliente: pedido de devolução. Autorizado pelo token da encomenda (o mesmo da página de
-- confirmação), por isso funciona para convidados e para clientes com conta.
-- p_items: [{"order_item_id": "...", "quantity": 1}, ...]
-- -----------------------------------------------------------------------------
create or replace function public.return_request(p_order_id uuid, p_token uuid, p_items jsonb, p_reason text, p_note text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_delivered timestamptz;
  v_return uuid;
  v_item jsonb;
  v_qty integer;
  v_line public.order_items;
  v_count integer := 0;
begin
  select * into v_order from public.orders where id = p_order_id and access_token = p_token and deleted_at is null for update;
  if not found then raise exception 'Encomenda não encontrada.' using errcode = 'PT001'; end if;
  if v_order.status <> 'delivered' then
    raise exception 'Só é possível pedir a devolução depois de receber a encomenda.' using errcode = 'PT001';
  end if;
  v_delivered := private.order_delivered_at(v_order.id);
  if v_delivered is null or v_delivered < now() - make_interval(days => private.store_return_days(v_order.store_id)) then
    raise exception 'O prazo de devolução desta encomenda terminou.' using errcode = 'PT001';
  end if;
  if p_reason is null or p_reason not in ('desistencia', 'tamanho', 'defeito', 'errado', 'outro') then
    raise exception 'Escolha o motivo da devolução.' using errcode = 'PT001';
  end if;
  if exists (select 1 from public.return_requests where order_id = v_order.id and deleted_at is null
               and status in ('requested', 'approved', 'received')) then
    raise exception 'Já há um pedido de devolução em curso para esta encomenda.' using errcode = 'PT001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Escolha os artigos a devolver.' using errcode = 'PT001';
  end if;

  insert into public.return_requests (store_id, order_id, customer_id, reason, customer_note)
  values (v_order.store_id, v_order.id, v_order.customer_id, p_reason, nullif(left(btrim(coalesce(p_note, '')), 1000), ''))
  returning id into v_return;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := case when (v_item ->> 'quantity') ~ '^\d{1,3}$' then (v_item ->> 'quantity')::int else 0 end;
    continue when v_qty = 0;
    select * into v_line from public.order_items
     where id = private.try_uuid(v_item ->> 'order_item_id') and order_id = v_order.id and deleted_at is null;
    if not found then raise exception 'Artigo inválido.' using errcode = 'PT001'; end if;
    if v_qty > private.returnable_qty(v_line.id) then
      raise exception 'Quantidade a devolver de "%" superior à comprada.', v_line.product_name using errcode = 'PT001';
    end if;
    insert into public.return_items (store_id, return_id, order_item_id, quantity) values (v_order.store_id, v_return, v_line.id, v_qty);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then raise exception 'Escolha os artigos a devolver.' using errcode = 'PT001'; end if;
  return v_return;
end $$;

-- Devoluções e reembolsos de uma encomenda, para o cliente (por token) ou para a equipa.
create or replace function public.order_returns(p_order_id uuid, p_token uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id and deleted_at is null;
  if not found or not (v_order.access_token = p_token or private.can_manage_orders(v_order.store_id)
                       or v_order.customer_id = any (private.my_customer_ids())) then
    return null;
  end if;
  return jsonb_build_object(
    'return_days', private.store_return_days(v_order.store_id),
    'delivered_at', private.order_delivered_at(v_order.id),
    'status', v_order.status,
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
        'id', f.id, 'amount_cents', f.amount_cents, 'status', f.status, 'reason', f.reason, 'manual', f.manual,
        'created_at', f.created_at, 'completed_at', f.completed_at, 'return_id', f.return_id,
        'error', case when private.can_manage_orders(v_order.store_id) then f.error end
      ) order by f.created_at desc), '[]')
      from public.refunds f where f.order_id = v_order.id and f.deleted_at is null)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Equipa: decidir e receber devoluções.
-- -----------------------------------------------------------------------------
create or replace function public.return_decide(p_return_id uuid, p_approve boolean, p_reply text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ret public.return_requests;
begin
  select * into v_ret from public.return_requests where id = p_return_id and deleted_at is null for update;
  if not found or not private.can_manage_orders(v_ret.store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if v_ret.status <> 'requested' then raise exception 'Este pedido já foi decidido.' using errcode = 'PT001'; end if;
  if not p_approve and nullif(btrim(coalesce(p_reply, '')), '') is null then
    raise exception 'Explique ao cliente o motivo da recusa.' using errcode = 'PT001';
  end if;
  update public.return_requests
     set status = case when p_approve then 'approved' else 'rejected' end::public.return_status,
         staff_reply = nullif(left(btrim(coalesce(p_reply, '')), 1000), ''), decided_at = now()
   where id = v_ret.id;
end $$;

-- Artigos chegaram à loja. p_restock: repõe o stock (artigos em condições de revenda).
create or replace function public.return_receive(p_return_id uuid, p_restock boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ret public.return_requests;
  v_item record;
begin
  select * into v_ret from public.return_requests where id = p_return_id and deleted_at is null for update;
  if not found or not private.can_manage_orders(v_ret.store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if v_ret.status not in ('requested', 'approved') then raise exception 'Esta devolução não está à espera dos artigos.' using errcode = 'PT001'; end if;
  if p_restock then
    for v_item in select i.variant_id, ri.quantity from public.return_items ri join public.order_items i on i.id = ri.order_item_id
                   where ri.return_id = v_ret.id and ri.deleted_at is null loop
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, order_id, note, created_by)
      values (v_ret.store_id, v_item.variant_id, 'return', v_item.quantity, v_ret.order_id, 'Devolução de cliente', auth.uid());
    end loop;
  end if;
  update public.return_requests set status = 'received', received_at = now(), restocked = p_restock,
         decided_at = coalesce(decided_at, now())
   where id = v_ret.id;
end $$;

-- Valor sugerido para o reembolso de uma devolução: artigos (com o desconto já repartido) e,
-- se a encomenda for devolvida por inteiro, também os portes (art. 12.º do DL 24/2014).
create or replace function public.return_refund_suggestion(p_return_id uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ret public.return_requests;
  v_items integer;
  v_all boolean;
begin
  select * into v_ret from public.return_requests where id = p_return_id;
  if not found or not private.can_manage_orders(v_ret.store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select coalesce(sum(round(i.total_cents::numeric * ri.quantity / i.quantity)), 0)::int into v_items
    from public.return_items ri join public.order_items i on i.id = ri.order_item_id
   where ri.return_id = v_ret.id and ri.deleted_at is null;
  select not exists (select 1 from public.order_items i where i.order_id = v_ret.order_id and i.deleted_at is null
                       and private.returnable_qty(i.id) > 0) into v_all;
  return v_items + case when v_all then (select shipping_cents from public.orders where id = v_ret.order_id) else 0 end;
end $$;

-- -----------------------------------------------------------------------------
-- Reembolsos
-- -----------------------------------------------------------------------------
-- Pede um reembolso (equipa). Reserva o valor: os reembolsos pendentes contam para o limite,
-- por isso dois cliques seguidos não devolvem o dinheiro duas vezes.
create or replace function public.refund_begin(p_order_id uuid, p_amount_cents integer, p_reason text,
  p_return_id uuid default null, p_restock boolean default false, p_manual boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_pay public.payments;
  v_pending integer;
  v_refund uuid;
begin
  select * into v_order from public.orders where id = p_order_id and deleted_at is null for update;
  if not found or not private.can_manage_orders(v_order.store_id) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select * into v_pay from public.payments
   where order_id = v_order.id and status in ('succeeded', 'partially_refunded') and deleted_at is null
   order by paid_at desc nulls last limit 1 for update;
  if not found then raise exception 'Esta encomenda não tem nenhum pagamento recebido para reembolsar.' using errcode = 'PT001'; end if;
  select coalesce(sum(amount_cents), 0) into v_pending from public.refunds
   where payment_id = v_pay.id and status = 'pending' and deleted_at is null;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Indique o valor a reembolsar.' using errcode = 'PT001'; end if;
  if p_amount_cents > v_pay.amount_cents - v_pay.refunded_cents - v_pending then
    raise exception 'O valor máximo que pode reembolsar é % €.',
      to_char((v_pay.amount_cents - v_pay.refunded_cents - v_pending) / 100.0, 'FM999990D00') using errcode = 'PT001';
  end if;
  if p_restock and v_order.status not in ('paid', 'processing', 'cancelled') then
    raise exception 'A encomenda já foi enviada: reponha o stock ao receber a devolução.' using errcode = 'PT001';
  end if;
  if p_return_id is not null and not exists (select 1 from public.return_requests where id = p_return_id and order_id = v_order.id
                                                and status in ('approved', 'received', 'requested') and deleted_at is null) then
    raise exception 'Devolução inválida.' using errcode = 'PT001';
  end if;

  insert into public.refunds (store_id, order_id, payment_id, amount_cents, reason, created_by, return_id, restock, manual)
  values (v_order.store_id, v_order.id, v_pay.id, p_amount_cents, nullif(left(btrim(coalesce(p_reason, '')), 500), ''),
          auth.uid(), p_return_id, coalesce(p_restock, false), coalesce(p_manual, false))
  returning id into v_refund;
  return jsonb_build_object('refund_id', v_refund, 'payment_id', v_pay.id, 'provider', v_pay.provider, 'method', v_pay.method,
                            'provider_payment_id', v_pay.provider_payment_id, 'amount_cents', p_amount_cents,
                            'manual', coalesce(p_manual, false));
end $$;

-- Fecha um reembolso (servidor, depois de o fornecedor responder). Idempotente.
create or replace function public.refund_finish(p_refund_id uuid, p_ok boolean, p_provider_refund_id text default null, p_error text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ref public.refunds;
  v_pay public.payments;
  v_order public.orders;
  v_item record;
  v_full boolean;
begin
  select * into v_ref from public.refunds where id = p_refund_id for update;
  if not found then raise exception 'Reembolso desconhecido' using errcode = 'PT001'; end if;
  if v_ref.status <> 'pending' then return jsonb_build_object('order_id', v_ref.order_id, 'already', true, 'status', v_ref.status); end if;

  if not p_ok then
    update public.refunds set status = 'failed', error = left(p_error, 500), completed_at = now() where id = v_ref.id;
    return jsonb_build_object('order_id', v_ref.order_id, 'already', false, 'status', 'failed');
  end if;

  update public.refunds set status = 'succeeded', provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
         error = null, completed_at = now() where id = v_ref.id;
  update public.payments set refunded_cents = refunded_cents + v_ref.amount_cents,
         status = case when refunded_cents + v_ref.amount_cents >= amount_cents then 'refunded' else 'partially_refunded' end::public.payment_status
   where id = v_ref.payment_id returning * into v_pay;

  select * into v_order from public.orders where id = v_ref.order_id for update;
  -- Reembolso total de tudo o que foi pago: a encomenda passa a "Reembolsada".
  select coalesce(sum(refunded_cents), 0) >= v_order.total_cents into v_full
    from public.payments where order_id = v_order.id and status in ('refunded', 'partially_refunded');
  if v_full and v_order.status in ('paid', 'processing', 'shipped', 'delivered') then
    update public.orders set status = 'refunded' where id = v_order.id;
  end if;

  if v_ref.restock then
    for v_item in select variant_id, quantity from public.order_items where order_id = v_order.id and deleted_at is null loop
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, order_id, note, created_by)
      values (v_order.store_id, v_item.variant_id, 'return', v_item.quantity, v_order.id, 'Encomenda reembolsada antes do envio', v_ref.created_by);
    end loop;
  end if;
  if v_ref.return_id is not null then
    update public.return_requests set status = 'refunded', refund_id = v_ref.id where id = v_ref.return_id;
  end if;
  return jsonb_build_object('order_id', v_order.id, 'already', false, 'status', 'succeeded', 'order_refunded', v_full);
end $$;

-- Reembolso feito diretamente no fornecedor (ex.: painel da Stripe), recebido por webhook.
-- Regista a diferença entre o total reembolsado no fornecedor e o que já conhecemos.
create or replace function public.refund_sync_external(p_payment_id uuid, p_total_refunded_cents integer, p_provider_refund_id text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.payments;
  v_known integer;
  v_refund uuid;
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'Pagamento desconhecido' using errcode = 'PT001'; end if;
  if exists (select 1 from public.refunds where provider_refund_id = p_provider_refund_id) then
    return jsonb_build_object('already', true);
  end if;
  select coalesce(sum(amount_cents), 0) into v_known from public.refunds
   where payment_id = v_pay.id and status in ('succeeded', 'pending') and deleted_at is null;
  if p_total_refunded_cents <= v_known then return jsonb_build_object('already', true); end if;
  insert into public.refunds (store_id, order_id, payment_id, amount_cents, reason)
  values (v_pay.store_id, v_pay.order_id, v_pay.id, least(p_total_refunded_cents - v_known, v_pay.amount_cents - v_pay.refunded_cents),
          'Reembolso feito no painel do fornecedor')
  returning id into v_refund;
  return public.refund_finish(v_refund, true, p_provider_refund_id, null);
end $$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke execute on function private.order_delivered_at(uuid), private.store_return_days(uuid), private.returnable_qty(uuid)
  from public, anon, authenticated;

revoke execute on function public.return_request(uuid, uuid, jsonb, text, text), public.order_returns(uuid, uuid) from public;
grant execute on function public.return_request(uuid, uuid, jsonb, text, text), public.order_returns(uuid, uuid) to anon, authenticated;

revoke execute on function public.return_decide(uuid, boolean, text), public.return_receive(uuid, boolean),
  public.return_refund_suggestion(uuid), public.refund_begin(uuid, integer, text, uuid, boolean, boolean) from public, anon;
grant execute on function public.return_decide(uuid, boolean, text), public.return_receive(uuid, boolean),
  public.return_refund_suggestion(uuid), public.refund_begin(uuid, integer, text, uuid, boolean, boolean) to authenticated;

revoke execute on function public.refund_finish(uuid, boolean, text, text), public.refund_sync_external(uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.refund_finish(uuid, boolean, text, text), public.refund_sync_external(uuid, integer, text)
  to service_role;
