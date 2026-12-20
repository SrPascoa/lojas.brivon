-- Carrinho abandonado, avisos de stock, portes grátis e limite de pedidos.

-- Carrinho abandonado -------------------------------------------------------------------------
select tests.login('cust_1');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
select public.cart_set_email(tests.id('store_a'), '  Ana@Teste.PT ');
select public.cart_set_email(tests.id('store_a'), 'não é e-mail');
select tests.superuser();
insert into tests.ids (name, id) select 'cart_1', id from public.carts where user_id = tests.id('cust_1') and status = 'active';
insert into tests.ids (name, id) select 'cart_tok', recovery_token from public.carts where id = tests.id('cart_1');
select tests.eq((select email from public.carts where id = tests.id('cart_1')), 'ana@teste.pt', 'e-mail guardado no carrinho (e-mail inválido ignorado)');

select tests.service();
select tests.eq(jsonb_array_length(public.abandoned_carts_claim()), 0, 'carrinho recente não é lembrado');
select tests.superuser();
update public.carts set last_activity_at = now() - interval '2 hours' where id = tests.id('cart_1');
select tests.service();
select tests.eq(public.abandoned_carts_claim() -> 0 ->> 'stage', '1h', '1.º lembrete depois de 1 hora');
select tests.eq(jsonb_array_length(public.abandoned_carts_claim()), 0, 'não repete o mesmo lembrete');
select tests.superuser();
update public.carts set last_activity_at = now() - interval '25 hours', recovery_email_1h_sent_at = now() - interval '24 hours'
 where id = tests.id('cart_1');
select tests.service();
select tests.eq(public.abandoned_carts_claim() -> 0 ->> 'stage', '24h', '2.º lembrete às 24 horas');
select tests.eq(jsonb_array_length(public.abandoned_carts_claim()), 0, 'e não há 3.º');

select tests.superuser();
update public.carts set recovery_email_1h_sent_at = null, recovery_email_24h_sent_at = null where id = tests.id('cart_1');
select tests.anon();
select tests.eq(public.cart_unsubscribe(tests.id('cart_1'), gen_random_uuid()), false, 'descadastro exige o token');
select tests.eq(public.cart_unsubscribe(tests.id('cart_1'), tests.id('cart_tok')), true, 'descadastro pelo link do e-mail');
select tests.service();
select tests.eq(jsonb_array_length(public.abandoned_carts_claim()), 0, 'quem se descadastrou não recebe lembretes');

select tests.anon();
select tests.throws($$select public.abandoned_carts_claim()$$, 'visitantes não listam carrinhos', '42501');

select tests.login('cust_2');
select tests.throws($$select public.cart_recover(tests.id('cart_1'), gen_random_uuid())$$, 'recuperar exige o token', 'PT001');
select tests.eq(public.cart_recover(tests.id('cart_1'), tests.id('cart_tok')), 1, 'o link do e-mail repõe o cesto noutro dispositivo');
select tests.eq((public.cart_get(tests.id('store_a')) ->> 'count')::int, 1, 'artigo no cesto da sessão atual');

-- Avisos de stock -----------------------------------------------------------------------------
select tests.superuser();
insert into public.inventory_movements (store_id, variant_id, reason, quantity)
select tests.id('store_a'), tests.id('var_a'), 'adjustment', -(stock_on_hand - stock_reserved) from public.product_variants where id = tests.id('var_a');
select tests.anon();
select tests.lives($$select public.stock_alert_subscribe(tests.id('store_a'), tests.id('var_a'), 'Rui@Teste.pt')$$, 'visitante pede aviso');
select tests.lives($$select public.stock_alert_subscribe(tests.id('store_a'), tests.id('var_a'), 'rui@teste.pt')$$, 'pedido repetido não dá erro');
select tests.throws($$select public.stock_alert_subscribe(tests.id('store_a'), tests.id('var_b'), 'rui@teste.pt')$$, 'variante de outra loja', 'PT001');
select tests.throws($$select public.stock_alert_subscribe(tests.id('store_a'), tests.id('var_a_draft'), 'rui@teste.pt')$$, 'produto em rascunho', 'PT001');
select tests.throws($$select public.stock_alert_subscribe(tests.id('store_a'), tests.id('var_a'), 'rui')$$, 'e-mail inválido', 'PT001');
select tests.throws($$select * from public.stock_alerts$$, 'visitantes não leem avisos', '42501');
select tests.superuser();
select tests.eq((select count(*) from public.stock_alerts where variant_id = tests.id('var_a')), 1::bigint, 'um aviso por e-mail');

select tests.login('cust_1');
select tests.eq(tests.count('select id from public.stock_alerts'), 0::bigint, 'clientes não veem avisos de outros');
select tests.login('orders_a');
select tests.eq(tests.count('select id, email from public.stock_alerts'), 1::bigint, 'a equipa vê quem está à espera');
select tests.throws($$select token from public.stock_alerts$$, 'mas não o token do e-mail', '42501');

select tests.service();
select tests.eq(jsonb_array_length(public.stock_alerts_claim()), 0, 'sem stock, ninguém é avisado');
select tests.superuser();
insert into public.inventory_movements (store_id, variant_id, reason, quantity) values (tests.id('store_a'), tests.id('var_a'), 'restock', 5);
select tests.service();
select tests.eq(public.stock_alerts_claim() -> 0 ->> 'email', 'rui@teste.pt', 'voltou o stock: avisa');
select tests.eq(jsonb_array_length(public.stock_alerts_claim()), 0, 'avisa uma só vez');

-- Portes grátis -------------------------------------------------------------------------------
select tests.superuser();
insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents)
select tests.id('store_a'), z.id, 'ctt', 'expresso_24h', 'CTT', 590, 5000
from public.shipping_zones z where z.store_id = tests.id('store_a') and z.regions @> array['PT'];
select tests.anon();
select tests.eq(public.free_shipping_threshold(tests.id('store_a')), 5000, 'limiar de portes grátis do Continente');
select tests.eq(public.free_shipping_threshold(tests.id('store_b')), null::integer, 'loja sem portes grátis');

-- Limite de pedidos ---------------------------------------------------------------------------
select tests.service();
select tests.eq(public.rate_limit_hit('registo:1.2.3.4', 2, 3600), true, '1.º pedido');
select tests.eq(public.rate_limit_hit('registo:1.2.3.4', 2, 3600), true, '2.º pedido');
select tests.eq(public.rate_limit_hit('registo:1.2.3.4', 2, 3600), false, '3.º pedido bloqueado');
select tests.eq(public.rate_limit_hit('registo:5.6.7.8', 2, 3600), true, 'outra chave não é afetada');
select tests.anon();
select tests.throws($$select public.rate_limit_hit('x', 1, 1)$$, 'visitantes não mexem nos limites', '42501');
