-- Numeração, máquina de estados, coerência de totais e idempotência de webhooks.

select tests.superuser();
select tests.eq((select array_agg(number order by number) from public.orders where store_id = tests.id('store_a')),
  array[1, 2], 'loja A numera as encomendas 1, 2');
select tests.eq((select array_agg(number) from public.orders where store_id = tests.id('store_b')),
  array[1], 'loja B tem numeração própria (começa em 1)');
insert into tests.ids (name, id) values
  ('order_4', tests.make_order(tests.id('store_a'), tests.id('c1'), tests.id('var_a')));
select tests.eq((select number from public.orders where id = tests.id('order_4')), 3, 'próxima encomenda da loja A é a nº 3');

-- Máquina de estados
select tests.throws($$update public.orders set status = 'shipped' where id = tests.id('order_4')$$,
  'pending → shipped é inválido', 'P0003');
select tests.lives($$update public.orders set status = 'paid' where id = tests.id('order_4')$$, 'pending → paid');
select tests.ok((select paid_at is not null from public.orders where id = tests.id('order_4')), 'paid_at preenchido');
select tests.throws($$update public.orders set status = 'cancelled' where id = tests.id('order_4')$$,
  'paid → cancelled é inválido (tem de ser reembolso)', 'P0003');
select tests.lives($$update public.orders set status = 'processing' where id = tests.id('order_4')$$, 'paid → processing');
select tests.lives($$update public.orders set status = 'shipped' where id = tests.id('order_4')$$, 'processing → shipped');
select tests.lives($$update public.orders set status = 'delivered' where id = tests.id('order_4')$$, 'shipped → delivered');
select tests.throws($$update public.orders set status = 'pending' where id = tests.id('order_4')$$,
  'não se volta atrás no estado', 'P0003');
select tests.eq(tests.count($$select 1 from public.order_status_history where order_id = tests.id('order_4')$$), 5::bigint,
  'histórico tem as 5 etapas');
select tests.lives($$update public.orders set status = 'cancelled' where id = tests.id('order_2')$$, 'pending → cancelled');
select tests.throws($$update public.orders set status = 'paid' where id = tests.id('order_2')$$,
  'cancelada é estado final', 'P0003');

-- Totais
select tests.throws($$insert into public.orders (store_id, customer_id, email, subtotal_cents, discount_cents, shipping_cents,
  tax_cents, total_cents, tax_mode, tax_region, shipping_snapshot, shipping_address, billing_address)
  values (tests.id('store_a'), tests.id('c1'), 'cust_1@teste.pt', 10000, 1000, 590, 1700, 9999, 'domestic', 'PT', '{}', '{}', '{}')$$,
  'total incoerente (≠ subtotal − desconto + portes) é rejeitado', '23514');
select tests.throws($$insert into public.orders (store_id, customer_id, email, subtotal_cents, tax_cents, total_cents,
  tax_mode, tax_region, shipping_snapshot, shipping_address, billing_address)
  values (tests.id('store_b'), tests.id('c1'), 'cust_1@teste.pt', 100, 0, 100, 'domestic', 'PT', '{}', '{}', '{}')$$,
  'encomenda na loja B com cliente da loja A é rejeitada (FK composta)', '23503');

-- Webhooks idempotentes
select tests.service();
insert into public.payment_events (provider, event_id, event_type, payload)
  values ('stripe', 'evt_123', 'payment_intent.succeeded', '{}') on conflict (provider, event_id) do nothing;
insert into public.payment_events (provider, event_id, event_type, payload)
  values ('stripe', 'evt_123', 'payment_intent.succeeded', '{}') on conflict (provider, event_id) do nothing;
select tests.eq(tests.count($$select 1 from public.payment_events where event_id = 'evt_123'$$), 1::bigint,
  'webhook repetido fica registado uma única vez');
select tests.throws($$insert into public.payment_events (provider, event_id, payload) values ('stripe', 'evt_123', '{}')$$,
  'insert duplicado sem ON CONFLICT rebenta (nunca processa duas vezes)', '23505');
select tests.lives($$insert into public.payment_events (provider, event_id, payload) values ('ifthenpay', 'evt_123', '{}')$$,
  'o mesmo id noutro fornecedor é outro evento');
update public.payments set provider_payment_id = 'pi_1' where order_id = tests.id('order_1');
select tests.throws($$update public.payments set provider_payment_id = 'pi_1' where order_id = tests.id('order_3')$$,
  'o mesmo pagamento do fornecedor não liga a duas encomendas', '23505');
select tests.throws($$update public.payments set refunded_cents = amount_cents + 1 where order_id = tests.id('order_1')$$,
  'reembolso nunca excede o valor pago', '23514');
