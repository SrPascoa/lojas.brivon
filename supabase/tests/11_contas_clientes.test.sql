-- Contas de cliente: ligar compras de convidado à conta (só com e-mail confirmado) e juntar cestos.

select tests.superuser();
insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents)
select tests.id('store_a'), z.id, 'ctt', 'expresso_24h', 'CTT Expresso', 590
from public.shipping_zones z where z.store_id = tests.id('store_a') and z.regions @> array['PT'];
insert into tests.ids (name) values ('guest'), ('guest2'), ('ana'), ('rui'), ('falso'), ('nova');
insert into auth.users (id, email, is_anonymous) select id, null, true from tests.ids where name in ('guest', 'guest2');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  (tests.id('ana'),   'Ana@Cliente.pt',  null,  '{}'),                                  -- ainda não confirmou o e-mail
  (tests.id('rui'),   'rui@cliente.pt',  now(), '{}'),
  (tests.id('falso'), 'cust_2@teste.pt', now(), '{}'),                                  -- e-mail de uma ficha já com conta
  (tests.id('nova'),  'nova@cliente.pt', now(), '{"full_name": "Maria do Carmo Sousa"}'); -- Google

-- Convidado compra com o e-mail da Ana.
select tests.login('guest');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
insert into tests.ids (name, id)
select 'order_guest', (public.checkout_place_order(tests.id('store_a'), jsonb_build_object(
  'email', 'ana@cliente.pt', 'phone', '912345678', 'accept_terms', true, 'payment_method', 'multibanco',
  'shipping_address', jsonb_build_object('first_name', 'Ana', 'last_name', 'Lopes', 'line1', 'Rua 1',
                                         'postal_code', '1000-001', 'city', 'Lisboa', 'country', 'PT'))) ->> 'order_id')::uuid;

-- Ligação por e-mail -----------------------------------------------------------------------------
select tests.login('ana');
select tests.eq(public.customer_account_link(tests.id('store_a')), null::uuid, 'e-mail por confirmar não liga a ficha');
select tests.eq(jsonb_array_length(public.my_orders(tests.id('store_a'))), 0, 'sem e-mail confirmado não vê as encomendas do convidado');

select tests.superuser();
update auth.users set email_confirmed_at = now() where id = tests.id('ana');
insert into tests.ids (name, id) select 'cust_guest', customer_id from public.orders where id = tests.id('order_guest');
select tests.login('ana');
select tests.eq(public.customer_account_link(tests.id('store_a')), tests.id('cust_guest'), 'e-mail confirmado: a ficha do convidado passa para a conta');
select tests.eq(public.my_orders(tests.id('store_a')) -> 0 ->> 'id', tests.id('order_guest')::text, 'a conta vê a encomenda feita como convidado');
select tests.ok((public.my_orders(tests.id('store_a')) -> 0 ->> 'access_token') is not null, 'inclui o link da página da encomenda');
select tests.eq(tests.count('select 1 from public.orders'), 1::bigint, 'RLS: a conta lê só a sua encomenda');
select tests.eq(public.customer_account_link(tests.id('store_a')), tests.id('cust_guest'), 'chamar outra vez devolve a mesma ficha');
select tests.eq(jsonb_array_length(public.my_orders(tests.id('store_b'))), 0, 'noutra loja não aparece nada');

select tests.login('guest');
select tests.eq(tests.count('select 1 from public.orders'), 0::bigint, 'a sessão anónima deixa de ver a encomenda');
select tests.eq(public.customer_account_link(tests.id('store_a')), null::uuid, 'sessão anónima não liga fichas');

select tests.login('rui');
select tests.eq(jsonb_array_length(public.my_orders(tests.id('store_a'))), 0, 'outra conta não vê as encomendas da Ana');

select tests.login('falso');
select tests.eq(public.customer_account_link(tests.id('store_a')), null::uuid, 'ficha que já pertence a outra conta não é tomada');
select tests.eq(jsonb_array_length(public.my_orders(tests.id('store_a'))), 0, '… nem as suas encomendas');

-- Conta nova sem compras: cria a ficha com o nome do Google.
select tests.login('nova');
select tests.ok(public.customer_account_link(tests.id('store_a')) is not null, 'conta nova cria ficha de cliente');
select tests.eq((select first_name || '|' || last_name from public.customers where user_id = tests.id('nova')), 'Maria|do Carmo Sousa',
  'nome vem do perfil Google');
select tests.throws($$select public.customer_account_link(gen_random_uuid())$$, 'loja inexistente', 'PT001');

select tests.anon();
select tests.throws($$select public.my_orders(tests.id('store_a'))$$, 'visitante sem sessão não lista encomendas', '42501');

-- Cesto anónimo passa para a conta ----------------------------------------------------------------
select tests.login('guest2');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 3);
select tests.login('rui');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 1);
select tests.throws($$select public.cart_adopt(tests.id('guest2'), tests.id('rui'))$$, 'cliente não chama cart_adopt', '42501');

select tests.service();
select tests.eq(public.cart_adopt(tests.id('rui'), tests.id('nova')), 0, 'só se adota cesto de sessão anónima');
select tests.eq(public.cart_adopt(tests.id('guest2'), tests.id('rui')), 1, 'cesto anónimo junto ao da conta');
select tests.login('rui');
select tests.eq((public.cart_get(tests.id('store_a')) ->> 'count')::int, 3, 'mesma variante: fica a maior quantidade');
select tests.login('guest2');
select tests.eq((public.cart_get(tests.id('store_a')) ->> 'count')::int, 0, 'sessão anónima fica sem cesto');
select public.cart_set_item(tests.id('store_a'), tests.id('var_a'), 2);
select tests.service();
select tests.eq(public.cart_adopt(tests.id('guest2'), tests.id('ana')), 1, 'conta sem cesto recebe o cesto inteiro');
select tests.login('ana');
select tests.eq((public.cart_get(tests.id('store_a')) ->> 'count')::int, 2, 'cesto da Ana com 2 unidades');

-- Detalhe da encomenda ------------------------------------------------------------------------------
select tests.login('ana');
select tests.eq((public.my_order(tests.id('order_guest')) ->> 'number')::int,
  (select number from public.orders where id = tests.id('order_guest')), 'a Ana vê o detalhe da sua encomenda');
select tests.ok(not (public.my_order(tests.id('order_guest')) ? 'staff_note'), 'o detalhe não inclui notas internas');
select tests.eq(public.my_order(tests.id('order_guest')) -> 'history' -> 0 ->> 'status', 'pending', 'histórico começa em "pendente"');
select tests.eq(jsonb_array_length(public.my_order(tests.id('order_guest')) -> 'items'), 1, 'artigos da encomenda');
select tests.login('rui');
select tests.eq(public.my_order(tests.id('order_guest')), null::jsonb, 'outra conta não vê o detalhe');

-- Avaliações verificadas ------------------------------------------------------------------------------
select tests.login('ana');
select tests.throws($$select public.review_submit(tests.id('store_a'), tests.id('prod_a'), 5, 'Ótimo', 'Gostei')$$,
  'encomenda por pagar ainda não permite avaliar', 'PT001');
select tests.superuser();
update public.orders set status = 'paid' where id = tests.id('order_guest');
select tests.login('ana');
select tests.throws($$select public.review_submit(tests.id('store_a'), tests.id('prod_a'), 9, null, null)$$, 'estrelas fora de 1–5', 'PT001');
select tests.ok(public.review_submit(tests.id('store_a'), tests.id('prod_a'), 5, 'Ótimo', 'Gostei') is not null, 'avalia produto comprado');
select tests.throws($$select public.review_submit(tests.id('store_a'), tests.id('prod_a'), 4, null, null)$$, 'só uma avaliação por produto', 'PT001');
select tests.superuser();
select tests.eq((select status::text || '|' || (order_id = tests.id('order_guest'))::text from public.reviews
  where product_id = tests.id('prod_a') and title = 'Ótimo'), 'pending|true', 'fica pendente e marcada como compra verificada');
select tests.login('rui');
select tests.throws($$select public.review_submit(tests.id('store_a'), tests.id('prod_a'), 1, null, null)$$, 'quem não comprou não avalia', 'PT001');
select tests.login('guest2');
select tests.throws($$select public.review_submit(tests.id('store_a'), tests.id('prod_a'), 1, null, null)$$, 'sessão anónima não avalia', 'PT001');

-- RGPD: exportar e apagar ---------------------------------------------------------------------------
select tests.login('ana');
select tests.eq(public.my_data_export(tests.id('store_a')) -> 'cliente' ->> 'email', 'ana@cliente.pt', 'exporta os dados do cliente');
select tests.eq(jsonb_array_length(public.my_data_export(tests.id('store_a')) -> 'encomendas'), 1, 'exporta as encomendas');
select tests.throws($$select public.customer_erase(tests.id('store_a'))$$, 'não apaga com encomendas em curso', 'PT001');
select tests.superuser();
update public.orders set status = 'processing' where id = tests.id('order_guest');
update public.orders set status = 'shipped' where id = tests.id('order_guest');
update public.orders set status = 'delivered' where id = tests.id('order_guest');
select tests.login('ana');
select tests.lives($$select public.customer_erase(tests.id('store_a'))$$, 'apaga os dados depois de entregue');
select tests.eq(jsonb_array_length(public.my_orders(tests.id('store_a'))), 0, 'a conta deixa de ver as encomendas');
select tests.eq(public.my_data_export(tests.id('store_a')), null::jsonb, 'nada para exportar');
select tests.superuser();
select tests.ok((select anonymized_at is not null and user_id is null and first_name is null and email like 'apagado-%'
  from public.customers where id = tests.id('cust_guest')), 'ficha anonimizada');
select tests.eq((select count(*)::int from public.orders where id = tests.id('order_guest')), 1, 'encomenda mantém-se (obrigação fiscal)');
select tests.login('ana');
select tests.ok(public.customer_account_link(tests.id('store_a')) <> tests.id('cust_guest'), 'ao voltar, começa uma ficha nova');
