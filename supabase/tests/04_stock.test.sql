-- Stock nunca fica negativo. var_a começa com 10 unidades (fixtures).
-- Nota: PGlite tem uma só ligação; a garantia sob concorrência vem do UPDATE à linha da
-- variante (lock) + CHECK constraints. Teste com transações paralelas na Fase 2 (Supabase real).

select tests.service();
create temp table v as select tests.id('var_a') as id, tests.id('store_a') as store_id;

insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'reserve', 8 from v;
select tests.eq((select stock_reserved from public.product_variants where id = (select id from v)), 8,
  'reserva de 8 unidades aplicada');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'reserve', 3 from v$$, 'reservar além do disponível falha', 'P0002');
select tests.eq((select stock_reserved from public.product_variants where id = (select id from v)), 8,
  'reserva falhada não deixou rasto');

insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'release', 8 from v;
select tests.eq((select stock_reserved from public.product_variants where id = (select id from v)), 0,
  'libertação de reserva aplicada');

select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'release', 1 from v$$, 'libertar sem reserva falha', 'P0002');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'adjustment', -11 from v$$, 'acerto que deixaria stock negativo falha', 'P0002');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'sale', 1 from v$$, 'venda sem reserva falha', 'P0002');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'restock', -5 from v$$, 'entrada negativa é rejeitada', '23514');

insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'reserve', 10 from v;
insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'sale', 10 from v;
select tests.eq((select array[stock_on_hand, stock_reserved] from public.product_variants where id = (select id from v)),
  array[0, 0], 'reserva + venda esgota o stock: 0 em mão, 0 reservado');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  select store_id, id, 'reserve', 1 from v$$, 'sem stock não há reserva', 'P0002');

-- Permissões
select tests.login('catalog_a');
select tests.lives($$insert into public.inventory_movements (store_id, variant_id, reason, quantity, created_by)
  values (tests.id('store_a'), tests.id('var_a'), 'restock', 5, tests.id('catalog_a'))$$,
  'gestor de catálogo regista entrada de stock');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity, created_by)
  values (tests.id('store_a'), tests.id('var_a'), 'reserve', 1, tests.id('catalog_a'))$$,
  'gestor de catálogo não faz reservas (só o servidor)', '42501');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity, created_by)
  values (tests.id('store_a'), tests.id('var_a'), 'restock', 5, tests.id('owner_a'))$$,
  'não se pode registar movimento em nome de outro utilizador', '42501');
select tests.throws($$update public.product_variants set stock_on_hand = 999 where id = tests.id('var_a')$$,
  'stock não se edita diretamente, só por movimentos', '42501');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity, created_by)
  values (tests.id('store_b'), tests.id('var_b'), 'restock', 5, tests.id('catalog_a'))$$,
  'gestor de catálogo da loja A não mexe no stock da loja B', '42501');

select tests.login('cust_1');
select tests.throws($$insert into public.inventory_movements (store_id, variant_id, reason, quantity, created_by)
  values (tests.id('store_a'), tests.id('var_a'), 'restock', 5, tests.id('cust_1'))$$,
  'cliente não mexe no stock', '42501');
