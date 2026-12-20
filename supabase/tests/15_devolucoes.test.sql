-- Devoluções e reembolsos.

select tests.superuser();
-- order_1 (cliente 1, loja A, 149 €): paga e entregue.
update public.payments set status = 'succeeded', paid_at = now() where order_id = tests.id('order_1');
update public.orders set status = 'paid' where id = tests.id('order_1');
update public.orders set status = 'processing' where id = tests.id('order_1');
update public.orders set status = 'shipped' where id = tests.id('order_1');
update public.orders set status = 'delivered' where id = tests.id('order_1');
insert into tests.ids (name, id) select 'tok_1', access_token from public.orders where id = tests.id('order_1');
insert into tests.ids (name, id) select 'item_1', id from public.order_items where order_id = tests.id('order_1');
create function tests.stock_a() returns integer language sql as $$ select stock_on_hand from public.product_variants where id = tests.id('var_a') $$;
grant execute on function tests.stock_a() to anon, authenticated, service_role;
create table tests.vals (name text primary key, v integer);
grant all on tests.vals to anon, authenticated, service_role;
insert into tests.vals values ('stock_before', tests.stock_a());

-- Pedido (cliente, pelo token) ----------------------------------------------------------------
select tests.anon();
select tests.throws($$select public.return_request(tests.id('order_1'), gen_random_uuid(),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_1'), 'quantity', 1)), 'desistencia')$$,
  'token errado não pede devolução', 'PT001');
select tests.throws($$select public.return_request(tests.id('order_1'), tests.id('tok_1'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_1'), 'quantity', 2)), 'desistencia')$$,
  'não devolve mais do que comprou', 'PT001');
select tests.throws($$select public.return_request(tests.id('order_1'), tests.id('tok_1'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_1'), 'quantity', 1)), 'porque-sim')$$,
  'motivo inválido', 'PT001');
select tests.throws($$select public.return_request(tests.id('order_1'), tests.id('tok_1'), '[]', 'desistencia')$$,
  'sem artigos', 'PT001');
insert into tests.ids (name, id) select 'ret_1', public.return_request(tests.id('order_1'), tests.id('tok_1'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_1'), 'quantity', 1)), 'tamanho', 'Ficou grande');
select tests.ok(tests.id('ret_1') is not null, 'convidado pede a devolução com o link da encomenda');
select tests.throws($$select public.return_request(tests.id('order_1'), tests.id('tok_1'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_1'), 'quantity', 1)), 'desistencia')$$,
  'só um pedido em curso por encomenda', 'PT001');
select tests.eq((public.order_returns(tests.id('order_1'), tests.id('tok_1')) -> 'returns' -> 0 ->> 'status'), 'requested',
  'o cliente vê o estado do pedido');
select tests.eq(public.order_returns(tests.id('order_1'), gen_random_uuid()), null::jsonb, 'sem token não vê nada');

-- Visibilidade ------------------------------------------------------------------------------------
select tests.login('cust_1');
select tests.eq(tests.count('select * from public.return_requests'), 1::bigint, 'o cliente vê a sua devolução');
select tests.eq(tests.count('select * from public.return_items'), 1::bigint, '… e os artigos');
select tests.throws($$insert into public.return_requests (store_id, order_id, customer_id, reason)
  values (tests.id('store_a'), tests.id('order_1'), tests.id('c1'), 'outro')$$, 'escrita direta proibida', '42501');
select tests.throws($$select public.return_decide(tests.id('ret_1'), true)$$, 'o cliente não aprova a própria devolução', '42501');
select tests.login('cust_2');
select tests.eq(tests.count('select * from public.return_requests'), 0::bigint, 'outro cliente não vê');
select tests.login('owner_b');
select tests.eq(tests.count('select * from public.return_requests'), 0::bigint, 'outra loja não vê');
select tests.throws($$select public.return_decide(tests.id('ret_1'), true)$$, 'outra loja não decide', '42501');
select tests.throws($$select public.refund_begin(tests.id('order_1'), 100, 'x')$$, 'outra loja não reembolsa', '42501');
select tests.login('catalog_a');
select tests.throws($$select public.return_decide(tests.id('ret_1'), true)$$, 'gestor de catálogo não decide', '42501');

-- Decisão e receção -------------------------------------------------------------------------------
select tests.login('orders_a');
select tests.eq(tests.count('select * from public.return_requests'), 1::bigint, 'a equipa de encomendas vê o pedido');
select tests.throws($$select public.return_decide(tests.id('ret_1'), false)$$, 'recusar exige explicação', 'PT001');
select tests.lives($$select public.return_decide(tests.id('ret_1'), true, 'Envie para a nossa morada.')$$, 'aprova');
select tests.throws($$select public.return_decide(tests.id('ret_1'), false, 'não')$$, 'não decide duas vezes', 'PT001');
select tests.eq(public.return_refund_suggestion(tests.id('ret_1')), 14900, 'valor sugerido = artigos (+ portes, se devolve tudo)');
select tests.lives($$select public.return_receive(tests.id('ret_1'), true)$$, 'recebe e repõe o stock');
select tests.eq(tests.stock_a(), (select v from tests.vals where name = 'stock_before') + 1, 'stock reposto (+1)');
select tests.throws($$select public.return_receive(tests.id('ret_1'), true)$$, 'não repõe o stock duas vezes', 'PT001');

-- Reembolso ---------------------------------------------------------------------------------------
select tests.throws($$select public.refund_begin(tests.id('order_1'), 20000, 'x', tests.id('ret_1'))$$, 'não reembolsa mais do que foi pago', 'PT001');
select tests.throws($$select public.refund_begin(tests.id('order_1'), 100, 'x', null, true)$$,
  'encomenda enviada: o stock repõe-se na devolução, não no reembolso', 'PT001');
insert into tests.ids (name, id) select 'ref_1', (public.refund_begin(tests.id('order_1'), 14900, 'Devolução', tests.id('ret_1')) ->> 'refund_id')::uuid;
select tests.throws($$select public.refund_begin(tests.id('order_1'), 1, 'x')$$, 'o valor pendente fica reservado (sem reembolso a dobrar)', 'PT001');
select tests.throws($$select public.refund_finish(tests.id('ref_1'), true)$$, 'só o servidor fecha reembolsos', '42501');

select tests.service();
select tests.eq(public.refund_finish(tests.id('ref_1'), true, 're_123') ->> 'status', 'succeeded', 'reembolso concluído');
select tests.eq(public.refund_finish(tests.id('ref_1'), true, 're_123') ->> 'already', 'true', 'idempotente');
select tests.eq((select status::text from public.orders where id = tests.id('order_1')), 'refunded', 'encomenda reembolsada (total)');
select tests.eq((select status::text || ' ' || refunded_cents from public.payments where order_id = tests.id('order_1')), 'refunded 14900', 'pagamento reembolsado');
select tests.eq((select status::text from public.return_requests where id = tests.id('ret_1')), 'refunded', 'devolução fechada');

-- Parcial + cancelar antes do envio (repõe o stock) ---------------------------------------------
select tests.superuser();
update public.payments set status = 'succeeded', paid_at = now() where order_id = tests.id('order_2');
update public.orders set status = 'paid' where id = tests.id('order_2');
update tests.vals set v = tests.stock_a() where name = 'stock_before';
select tests.login('orders_a');
insert into tests.ids (name, id) select 'ref_2', (public.refund_begin(tests.id('order_2'), 5000, 'Desconto por atraso') ->> 'refund_id')::uuid;
select tests.service();
select public.refund_finish(tests.id('ref_2'), true, 're_2');
select tests.eq((select status::text from public.orders where id = tests.id('order_2')), 'paid', 'reembolso parcial não muda o estado');
select tests.eq((select status::text from public.payments where order_id = tests.id('order_2')), 'partially_refunded', 'pagamento parcialmente reembolsado');

select tests.login('orders_a');
insert into tests.ids (name, id) select 'ref_3', (public.refund_begin(tests.id('order_2'), 9900, 'Cancelada', null, true) ->> 'refund_id')::uuid;
select tests.service();
select public.refund_finish(tests.id('ref_3'), false, null, 'Saldo insuficiente na Stripe');
select tests.eq((select status::text || ' ' || error from public.refunds where id = tests.id('ref_3')), 'failed Saldo insuficiente na Stripe', 'falha registada');
select tests.eq(tests.stock_a(), (select v from tests.vals where name = 'stock_before'), 'falha não mexe no stock');
select tests.login('orders_a');
insert into tests.ids (name, id) select 'ref_4', (public.refund_begin(tests.id('order_2'), 9900, 'Cancelada', null, true) ->> 'refund_id')::uuid;
select tests.ok(tests.id('ref_4') is not null, 'depois de uma falha, pode tentar outra vez');
select tests.service();
select public.refund_finish(tests.id('ref_4'), true, 're_4');
select tests.eq((select status::text from public.orders where id = tests.id('order_2')), 'refunded', 'parcial + resto = reembolsada');
select tests.eq(tests.stock_a(), (select v from tests.vals where name = 'stock_before') + 1, 'cancelada antes do envio: stock reposto');

-- Prazo e reembolsos feitos no fornecedor ------------------------------------------------------
select tests.superuser();
update public.payments set status = 'succeeded', paid_at = now() where order_id = tests.id('order_3');
update public.orders set status = 'paid' where id = tests.id('order_3');
update public.orders set status = 'processing' where id = tests.id('order_3');
update public.orders set status = 'shipped' where id = tests.id('order_3');
update public.orders set status = 'delivered' where id = tests.id('order_3');
insert into public.shipments (store_id, order_id, carrier, status, shipped_at, delivered_at)
values (tests.id('store_b'), tests.id('order_3'), 'ctt', 'delivered', now() - interval '25 days', now() - interval '20 days');
insert into tests.ids (name, id) select 'tok_3', access_token from public.orders where id = tests.id('order_3');
insert into tests.ids (name, id) select 'item_3', id from public.order_items where order_id = tests.id('order_3');
select tests.anon();
select tests.throws($$select public.return_request(tests.id('order_3'), tests.id('tok_3'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_3'), 'quantity', 1)), 'desistencia')$$,
  'entregue há 20 dias: fora do prazo de 14', 'PT001');
select tests.superuser();
update public.stores set settings = settings || '{"return_days": "30"}' where id = tests.id('store_b');
select tests.anon();
select tests.lives($$select public.return_request(tests.id('order_3'), tests.id('tok_3'),
  jsonb_build_array(jsonb_build_object('order_item_id', tests.id('item_3'), 'quantity', 1)), 'desistencia')$$,
  'loja com prazo de 30 dias aceita');

select tests.service();
select tests.eq(public.refund_sync_external((select id from public.payments where order_id = tests.id('order_3')), 1000, 're_ext') ->> 'status',
  'succeeded', 'reembolso feito no painel da Stripe fica registado');
select tests.eq(public.refund_sync_external((select id from public.payments where order_id = tests.id('order_3')), 1000, 're_ext') ->> 'already',
  'true', '… uma só vez');
select tests.eq((select refunded_cents from public.payments where order_id = tests.id('order_3')), 1000, 'valor reembolsado atualizado');
