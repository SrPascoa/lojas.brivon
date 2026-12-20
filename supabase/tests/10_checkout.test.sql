-- Fase 2: carrinho, checkout, reservas de stock, pagamentos e expiração.

select tests.superuser();
insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents)
select tests.id('store_a'), z.id, 'ctt', 'expresso_24h', 'CTT Expresso', 590, 20000
from public.shipping_zones z where z.store_id = tests.id('store_a') and z.regions @> array['PT'];
insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents)
select tests.id('store_a'), z.id, 'ctt', 'ems', 'CTT Internacional', 2490
from public.shipping_zones z where z.store_id = tests.id('store_a') and z.regions @> array['*'];
insert into public.coupons (store_id, code, type, value, max_uses_per_customer) values (tests.id('store_a'), 'DEZ', 'percent', 1000, 1);
insert into tests.ids (name) values ('buyer'), ('buyer2');
insert into auth.users (id, email, is_anonymous) select id, null, true from tests.ids where name in ('buyer', 'buyer2');

create function tests.payload(p_method text, p_email text default 'comprador@teste.pt', p_coupon text default null, p_country text default 'PT', p_postal text default '1000-001')
returns jsonb language sql as $$
  select jsonb_build_object(
    'email', p_email, 'phone', '912345678', 'accept_terms', true, 'payment_method', p_method, 'mbway_phone', '912345678',
    'coupon_code', p_coupon,
    'shipping_address', jsonb_build_object('first_name', 'Ana', 'last_name', 'Teste', 'line1', 'Rua 1', 'postal_code', p_postal,
                                           'city', 'Lisboa', 'country', p_country))
$$;
grant execute on function tests.payload(text, text, text, text, text) to authenticated, anon;

-- Carrinho ----------------------------------------------------------------------------------------
select tests.anon();
select tests.throws($$select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1)$$, 'sem sessão não há carrinho', '42501');

select tests.login('buyer');
select tests.eq((public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 2, 'add') ->> 'count')::int, 2, 'adiciona 2 unidades');
select tests.eq((public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1, 'add') ->> 'count')::int, 3, 'soma mais 1');
select tests.eq((public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 500) ->> 'count')::int, 10,
  'quantidade limitada ao stock disponível (10)');
select tests.eq((public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 2) ->> 'subtotal_cents')::int, 29800, 'subtotal 2 × 149 €');
select tests.throws($$select public.cart_set_item(tests.id('store_a'), tests.id('var_a_draft'), 1)$$, 'produto em rascunho não entra no carrinho', 'PT001');
select tests.throws($$select public.cart_set_item(tests.id('store_a'), tests.id('var_b'), 1)$$, 'variante de outra loja não entra', 'PT001');
select tests.throws($$insert into public.cart_items (store_id, cart_id, variant_id, quantity)
  select store_id, id, tests.id('var_a'), 1 from public.carts limit 1$$, 'escrita direta no carrinho é proibida', '42501');

-- Orçamento -------------------------------------------------------------------------------------
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001') ->> 'total_cents')::int, 29800,
  'portes grátis acima de 200 € (29 800 + 0)');
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001') ->> 'tax_cents')::int, 5572,
  'IVA 23% contido: 29 800 × 23/123 = 5 572');
select tests.eq(public.checkout_quote(tests.id('store_a'), 'PT', '9500-001') ->> 'region', 'PT-20', 'código 9500 → Açores');
select tests.eq(public.checkout_quote(tests.id('store_a'), 'PT', '9500-001') -> 'errors' ->> 0, 'Ainda não enviamos para esta morada.',
  'zona sem tarifas bloqueia o checkout');
select tests.eq(public.checkout_quote(tests.id('store_a'), 'US', '10001') ->> 'tax_mode', 'export', 'EUA → exportação');
select tests.eq((public.checkout_quote(tests.id('store_a'), 'US', '10001') ->> 'tax_cents')::int, 0, 'exportação sem IVA');
select tests.eq((public.checkout_quote(tests.id('store_a'), 'US', '10001') ->> 'shipping_cents')::int, 2490, 'resto do mundo: tarifa internacional');
select tests.eq((public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, 'dez') ->> 'discount_cents')::int, 2980,
  'cupão DEZ (10%) aplicado sem distinguir maiúsculas');
select tests.eq(public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, 'NAOEXISTE') -> 'coupon' ->> 'message', 'Cupão inválido.',
  'cupão inexistente é recusado');

-- Encomenda --------------------------------------------------------------------------------------
select tests.throws($$select public.checkout_place_order(tests.id('store_a'), tests.payload('mbway') - 'accept_terms')$$,
  'sem aceitar os termos não há encomenda', 'PT001');
select tests.throws($$select public.checkout_place_order(tests.id('store_a'), tests.payload('mbway', 'x', null))$$, 'e-mail inválido', 'PT001');
select tests.throws($$select public.checkout_place_order(tests.id('store_a'), tests.payload('bitcoin'))$$, 'método de pagamento inválido', 'PT001');
insert into tests.ids (name, id)
  select 'order_mb', (public.checkout_place_order(tests.id('store_a'), tests.payload('multibanco', 'comprador@teste.pt', 'DEZ')) ->> 'order_id')::uuid;

select tests.superuser();
select tests.eq((select total_cents from public.orders where id = tests.id('order_mb')), 26820, 'total com 10% de desconto: 268,20 €');
select tests.eq((select status::text from public.orders where id = tests.id('order_mb')), 'pending', 'encomenda fica pendente');
select tests.eq((select stock_reserved from public.product_variants where id = tests.id('var_a')), 2, '2 unidades reservadas');
select tests.eq((select sum(discount_cents)::int from public.order_items where order_id = tests.id('order_mb')), 2980, 'desconto repartido pelas linhas');
select tests.eq((select status::text from public.carts where user_id = tests.id('buyer')), 'converted', 'carrinho convertido');
select tests.eq((select count(*)::int from public.payments where order_id = tests.id('order_mb') and status = 'pending' and method = 'multibanco'), 1,
  'pagamento Multibanco pendente criado');
select tests.ok((select reservation_expires_at > now() + interval '2 days' from public.orders where id = tests.id('order_mb')), 'Multibanco reserva 3 dias');

-- Página pública e pagamento --------------------------------------------------------------------
insert into tests.ids (name, id) select 'token_mb', access_token from public.orders where id = tests.id('order_mb');
select tests.anon();
select tests.eq(public.order_public(tests.id('order_mb'), gen_random_uuid()), null::jsonb, 'token errado não mostra a encomenda');
select tests.eq(public.order_public(tests.id('order_mb'), tests.id('token_mb')) ->> 'status',
  'pending', 'token certo mostra a encomenda (sem login)');
select tests.throws($$select public.payment_confirm((select id from public.payments where order_id = tests.id('order_mb')), null)$$,
  'cliente não confirma pagamentos', '42501');

select tests.service();
select tests.throws($$select public.payment_confirm((select id from public.payments where order_id = tests.id('order_mb')), 100)$$,
  'valor pago diferente é recusado', 'PT001');
select tests.eq((public.payment_confirm((select id from public.payments where order_id = tests.id('order_mb')), 26820, 'ref-1') ->> 'already')::boolean,
  false, 'pagamento confirmado');
select tests.eq((public.payment_confirm((select id from public.payments where order_id = tests.id('order_mb')), 26820, 'ref-1') ->> 'already')::boolean,
  true, 'confirmação repetida (webhook duplicado) não faz nada');

select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_mb')), 'paid', 'encomenda paga');
select tests.eq((select stock_on_hand || '/' || stock_reserved from public.product_variants where id = tests.id('var_a')), '8/0',
  'reserva convertida em venda: 8 em stock, 0 reservadas');
select tests.eq((select uses_count from public.coupons where code = 'DEZ'), 1, 'cupão contado uma vez');

select tests.login('buyer');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
select tests.eq(public.checkout_quote(tests.id('store_a'), 'PT', '1000-001', null, 'DEZ', 'comprador@teste.pt') -> 'coupon' ->> 'message',
  'Já utilizou este cupão.', 'cupão de uso único não volta a funcionar para o mesmo cliente');

-- Expiração ------------------------------------------------------------------------------------
insert into tests.ids (name, id)
  select 'order_exp', (public.checkout_place_order(tests.id('store_a'), tests.payload('card')) ->> 'order_id')::uuid;
select tests.superuser();
select tests.eq((select stock_reserved from public.product_variants where id = tests.id('var_a')), 1, 'nova reserva de 1 unidade');
update public.orders set reservation_expires_at = now() - interval '1 minute' where id = tests.id('order_exp');
select tests.service();
select tests.eq(public.expire_pending_orders(), 1, 'expira 1 encomenda');
select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_exp')), 'cancelled', 'encomenda expirada fica cancelada');
select tests.eq((select stock_reserved from public.product_variants where id = tests.id('var_a')), 0, 'stock libertado');
select tests.eq((select status::text from public.payments where order_id = tests.id('order_exp')), 'expired', 'pagamento expirado');

select tests.service();
select public.payment_confirm((select id from public.payments where order_id = tests.id('order_exp')), null);
select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_exp')), 'cancelled', 'pagamento tardio não reativa sozinho');
select tests.ok((select staff_note like '%depois de a encomenda expirar%' from public.orders where id = tests.id('order_exp')),
  'pagamento tardio fica assinalado para a equipa');

-- Stock esgota entre carrinho e checkout ------------------------------------------------------------
select tests.login('buyer2');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 8);
select tests.superuser();
insert into public.inventory_movements (store_id, variant_id, reason, quantity) values (tests.id('store_a'), tests.id('var_a'), 'adjustment', -5);
select tests.login('buyer2');
select tests.throws($$select public.checkout_place_order(tests.id('store_a'), tests.payload('card', 'outro@teste.pt'))$$,
  'sem stock suficiente o checkout é recusado', 'PT001');
select tests.superuser();
select tests.eq((select stock_on_hand || '/' || stock_reserved from public.product_variants where id = tests.id('var_a')), '3/0',
  'nada ficou reservado após a recusa');

-- Equipa marca como paga uma encomenda com reserva → venda; cancela → liberta
select tests.login('buyer2');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
insert into tests.ids (name, id)
  select 'order_staff', (public.checkout_place_order(tests.id('store_a'), tests.payload('multibanco', 'outro@teste.pt')) ->> 'order_id')::uuid;
select tests.login('orders_a');
update public.orders set status = 'cancelled' where id = tests.id('order_staff');
select tests.superuser();
select tests.eq((select stock_on_hand || '/' || stock_reserved from public.product_variants where id = tests.id('var_a')), '3/0',
  'cancelamento pela equipa liberta a reserva');
select tests.ok(not exists (select 1 from public.cart_items where deleted_at is null and cart_id in
  (select id from public.carts where user_id = tests.id('buyer2') and status = 'active')), 'carrinho fica vazio depois da encomenda');
