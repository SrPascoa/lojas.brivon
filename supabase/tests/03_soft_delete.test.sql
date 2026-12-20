-- Regra 1: nunca DELETE físico.

select tests.login('owner_a');
select tests.throws($$delete from public.products where id = tests.id('prod_a')$$,
  'owner não consegue DELETE (privilégio revogado)', '42501');
select tests.throws($$delete from public.orders where id = tests.id('order_1')$$,
  'owner não consegue DELETE de encomendas', '42501');

select tests.service();
select tests.throws($$delete from public.products where id = tests.id('prod_a')$$,
  'service_role também não consegue DELETE (trigger)', 'P0001');
select tests.throws($$delete from public.customers where id = tests.id('c1')$$,
  'service_role não apaga clientes (RGPD = anonimizar)', 'P0001');

select tests.superuser();
select tests.throws($$delete from public.stores where id = tests.id('store_b')$$,
  'nem o superuser apaga lojas', 'P0001');

-- Soft-delete pelo caminho certo
select tests.login('catalog_a');
select tests.lives($$update public.products set deleted_at = now() where id = tests.id('prod_a')$$,
  'gestor de catálogo faz soft-delete');
select tests.anon();
select tests.eq(tests.count($$select 1 from public.products where id = tests.id('prod_a')$$), 0::bigint,
  'produto com deleted_at desaparece da loja pública');
select tests.eq(tests.count($$select 1 from public.product_variants where product_id = tests.id('prod_a')$$), 0::bigint,
  'e as suas variantes também');
select tests.login('catalog_a');
select tests.eq(tests.count($$select 1 from public.products where id = tests.id('prod_a')$$), 1::bigint,
  'a equipa continua a ver o produto apagado (restauro/auditoria)');
select tests.lives($$update public.products set deleted_at = null where id = tests.id('prod_a')$$,
  'gestor de catálogo restaura o produto');

-- Tabelas só de inserção
select tests.superuser();
select tests.throws($$update public.inventory_movements set quantity = 999$$,
  'movimentos de stock são imutáveis', 'P0001');
select tests.throws($$update public.order_status_history set note = 'x'$$,
  'histórico de estados é imutável', 'P0001');

-- updated_at automático
select tests.superuser();
update public.products set updated_at = '2000-01-01' where id = tests.id('prod_b');
select tests.ok((select updated_at > '2001-01-01' from public.products where id = tests.id('prod_b')),
  'updated_at é sempre preenchido pelo trigger');
