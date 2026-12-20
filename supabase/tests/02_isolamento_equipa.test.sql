-- Equipas: cada loja só vê os seus dados; cada papel só faz o que lhe compete.

select tests.login('owner_a');
select tests.eq(tests.count('select 1 from public.orders'), 2::bigint, 'owner_a vê as 2 encomendas da loja A');
select tests.eq(tests.count($$select 1 from public.orders where store_id = tests.id('store_b')$$), 0::bigint,
  'owner_a não vê encomendas da loja B');
select tests.eq(tests.count($$select 1 from public.customers where store_id = tests.id('store_b')$$), 0::bigint,
  'owner_a não vê clientes da loja B');
select tests.eq(tests.count($$select 1 from public.products where store_id = tests.id('store_a')$$), 3::bigint,
  'owner_a vê todos os produtos da loja (incl. rascunho e apagado)');
select tests.throws($$update public.orders set total_cents = 1 where id = tests.id('order_1')$$,
  'nem o owner altera totais de encomendas', '42501');
update public.orders set status = 'paid' where id = tests.id('order_3');

select tests.login('owner_b');
select tests.eq(tests.count('select 1 from public.orders'), 1::bigint, 'owner_b vê só a encomenda da loja B');
select tests.eq((select status::text from public.orders), 'pending', 'owner_a não alterou a encomenda da loja B');

select tests.login('orders_a');
select tests.eq(tests.count('select 1 from public.orders'), 2::bigint, 'gestor de encomendas vê encomendas da loja');
select tests.lives($$update public.orders set status = 'paid' where id = tests.id('order_1')$$,
  'gestor de encomendas muda o estado');
select tests.eq(tests.count($$select 1 from public.order_status_history where order_id = tests.id('order_1')$$), 2::bigint,
  'mudança de estado fica no histórico');
select tests.eq((select actor_id from public.order_status_history where order_id = tests.id('order_1') and to_status = 'paid'),
  tests.id('orders_a'), 'histórico regista quem mudou o estado');
select tests.throws($$insert into public.coupons (store_id, code, type, value) values (tests.id('store_a'), 'TESTE10', 'percent', 1000)$$,
  'gestor de encomendas não cria cupões', '42501');
select tests.throws($$insert into public.products (store_id, slug, name) values (tests.id('store_a'), 'novo', 'Novo')$$,
  'gestor de encomendas não cria produtos', '42501');
select tests.eq(tests.count('select 1 from public.store_integrations'), 0::bigint, 'gestor de encomendas não vê integrações');

select tests.login('catalog_a');
select tests.eq(tests.count('select 1 from public.orders'), 0::bigint, 'gestor de catálogo não vê encomendas');
select tests.eq(tests.count('select 1 from public.customers'), 0::bigint, 'gestor de catálogo não vê clientes');
select tests.lives($$update public.products set name = 'Casaco de Lã Merino' where id = tests.id('prod_a')$$,
  'gestor de catálogo edita produtos');
select tests.lives($$insert into public.products (store_id, category_id, slug, name) values (tests.id('store_a'), tests.id('cat_a'), 'novo', 'Novo')$$,
  'gestor de catálogo cria produtos');
select tests.throws($$insert into public.products (store_id, slug, name) values (tests.id('store_b'), 'intruso', 'Intruso')$$,
  'gestor de catálogo da loja A não cria produtos na loja B', '42501');
select tests.throws($$insert into public.products (store_id, category_id, slug, name) values (tests.id('store_a'), tests.id('cat_b'), 'misto', 'Misto')$$,
  'FK composta impede usar categoria de outra loja', '23503');
update public.products set name = 'Hackeado' where id = tests.id('prod_b');
update public.stores set name = 'Hackeada' where id = tests.id('store_a');

select tests.superuser();
select tests.eq((select name from public.products where id = tests.id('prod_b')), 'Cabaz de Páscoa',
  'produto da loja B ficou intacto');
select tests.eq((select name from public.stores where id = tests.id('store_a')), 'Loja A', 'nome da loja A ficou intacto');
