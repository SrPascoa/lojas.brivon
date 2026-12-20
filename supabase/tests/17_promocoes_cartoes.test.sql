-- Descontos automáticos (sem código) e cartões-oferta.

select tests.superuser();
insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents)
select tests.id('store_a'), z.id, 'ctt', 'expresso_24h', 'CTT Expresso', 590, 20000
from public.shipping_zones z where z.store_id = tests.id('store_a') and z.regions @> array['PT']
on conflict do nothing;

insert into tests.ids (name) values ('gc_buyer');
insert into auth.users (id, email, is_anonymous) select id, null, true from tests.ids where name = 'gc_buyer';

-- 1. Descontos automáticos ------------------------------------------------------------------------
select tests.login('owner_a');
insert into public.coupons (store_id, code, title, type, value, min_subtotal_cents, is_automatic)
values
  (tests.id('store_a'), 'AUTO-5', 'Campanha Primavera 5%', 'percent', 500, 0, true),
  (tests.id('store_a'), 'AUTO-20EUR', 'Menos 20 € acima de 200 €', 'fixed', 2000, 20000, true),
  (tests.id('store_a'), 'MANUAL25', null, 'percent', 2500, 0, false);

select tests.login('gc_buyer');
-- 1 unidade de 149 €: só AUTO-5 (5% = 7,45 €) é elegível (AUTO-20EUR exige 200 €)
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001') ->> 'discount_cents')::int, 745,
  'desconto automático de 5% aplicado sem código (7,45 €)');
select tests.eq(public.checkout_quote(tests.id('store_a'), 'PT', '1000-001') -> 'auto_discount' ->> 'title',
  'Campanha Primavera 5%', 'título da promoção automática devolvido no orçamento');

-- 2 unidades = 298 €: AUTO-5 dá 14,90 €, AUTO-20EUR dá 20,00 € → escolhe o melhor (20,00 €)
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 2);
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001') ->> 'discount_cents')::int, 2000,
  'escolhe automaticamente a promoção mais vantajosa (20 € > 14,90 €)');

-- Código interno de uma promoção automática não funciona como cupão manual
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, 'AUTO-20EUR') -> 'coupon' ->> 'valid')::boolean,
  false, 'promoção automática não é aceite como código manual');

-- Cupão manual válido substitui a promoção automática
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, 'MANUAL25') ->> 'discount_cents')::int, 7450,
  'cupão manual de 25% substitui o desconto automático');

-- 2. Cartões-oferta: permissões e isolamento ------------------------------------------------------
select tests.anon();
select tests.eq((select count(*)::int from public.gift_cards), 0, 'visitante não lista cartões-oferta');
select tests.login('cust_1');
select tests.eq((select count(*)::int from public.gift_cards), 0, 'cliente não lista cartões-oferta');
select tests.throws($$select public.gift_card_issue(tests.id('store_a'), 5000)$$, 'cliente não emite cartões-oferta', '42501');
select tests.login('orders_a');
select tests.throws($$select public.gift_card_issue(tests.id('store_a'), 5000)$$, 'gestor de encomendas não emite cartões-oferta', '42501');
select tests.login('owner_b');
select tests.throws($$select public.gift_card_issue(tests.id('store_a'), 5000)$$, 'outra loja não emite cartões-oferta na loja A', '42501');

select tests.login('owner_a');
insert into tests.ids (name, id)
  select 'gc_50', (public.gift_card_issue(tests.id('store_a'), 5000, 'ana@exemplo.pt', 'Ana', 'Parabéns!', null, 'VALE-50EUR')).id;
insert into tests.ids (name, id)
  select 'gc_500', (public.gift_card_issue(tests.id('store_a'), 50000, null, null, null, null, 'VALE-500EUR')).id;

select tests.eq((select balance_cents from public.gift_cards where id = tests.id('gc_50')), 5000, 'cartão emitido com 50 € de saldo');
select tests.throws($$select public.gift_card_issue(tests.id('store_a'), 5000, null, null, null, null, 'VALE-50EUR')$$,
  'código duplicado na mesma loja é recusado', 'PT001');

select tests.login('owner_b');
select tests.eq((select count(*)::int from public.gift_cards where store_id = tests.id('store_a')), 0, 'loja B não vê cartões da loja A');

-- 3. Pagamento parcial com cartão-oferta + expiração repõe saldo ----------------------------------
select tests.login('gc_buyer');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1); -- 149 € - 5% (7,45 €) + 5,90 € portes = 147,45 €
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, null, null, 'vale-50eur') ->> 'gift_card_cents')::int,
  5000, 'aplica 50 € do cartão-oferta');
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, null, null, 'vale-50eur') ->> 'payable_cents')::int,
  9745, 'resta pagar 97,45 € (IVA mantém-se sobre o total fiscal)');

insert into tests.ids (name, id)
  select 'order_gc_part', (public.checkout_place_order(tests.id('store_a'), jsonb_build_object(
    'email', 'gc@teste.pt', 'phone', '912345678', 'accept_terms', true, 'payment_method', 'multibanco',
    'gift_card_code', 'VALE-50EUR',
    'shipping_address', jsonb_build_object('first_name', 'Ana', 'last_name', 'Vale', 'line1', 'Rua 1', 'postal_code', '1000-001', 'city', 'Lisboa', 'country', 'PT')
  )) ->> 'order_id')::uuid;

select tests.superuser();
select tests.eq((select balance_cents from public.gift_cards where id = tests.id('gc_50')), 0, 'saldo do cartão reservado (0 €)');
select tests.eq((select amount_cents from public.payments where order_id = tests.id('order_gc_part')), 9745, 'pagamento Multibanco criado só pelo valor restante');

-- Expirar a encomenda pendente devolve os 50 € ao cartão-oferta
update public.orders set reservation_expires_at = now() - interval '1 minute' where id = tests.id('order_gc_part');
select tests.service();
select public.expire_pending_orders();
select tests.superuser();
select tests.eq((select balance_cents from public.gift_cards where id = tests.id('gc_50')), 5000, 'expiração repôs os 50 € no cartão-oferta');

-- 4. Encomenda paga a 100% com cartão-oferta + reembolso para o cartão ----------------------------
select tests.login('gc_buyer');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1); -- total 147,45 €
insert into tests.ids (name, id)
  select 'order_gc_full', (public.checkout_place_order(tests.id('store_a'), jsonb_build_object(
    'email', 'gc@teste.pt', 'phone', '912345678', 'accept_terms', true,
    'gift_card_code', 'VALE-500EUR',
    'shipping_address', jsonb_build_object('first_name', 'Ana', 'last_name', 'Vale', 'line1', 'Rua 1', 'postal_code', '1000-001', 'city', 'Lisboa', 'country', 'PT')
  )) ->> 'order_id')::uuid;

select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_gc_full')), 'paid',
  'encomenda coberta a 100% pelo cartão-oferta fica imediatamente paga');
select tests.eq((select count(*)::int from public.payments where order_id = tests.id('order_gc_full')), 0,
  'sem pagamento externo desnecessário');
select tests.eq((select balance_cents from public.gift_cards where id = tests.id('gc_500')), 35255,
  'saldo restante no cartão de 500 €: 352,55 €');

-- Reembolso devolve o saldo ao cartão-oferta
select tests.login('orders_a');
insert into tests.ids (name, id)
  select 'ref_gc_full', (public.refund_begin(tests.id('order_gc_full'), 14745, 'Cancelada a pedido do cliente', null, true) ->> 'refund_id')::uuid;
select tests.service();
select public.refund_finish(tests.id('ref_gc_full'), true);
select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_gc_full')), 'refunded', 'encomenda passou a reembolsada');
select tests.eq((select balance_cents from public.gift_cards where id = tests.id('gc_500')), 50000, 'saldo de 500 € reposto no cartão-oferta');
