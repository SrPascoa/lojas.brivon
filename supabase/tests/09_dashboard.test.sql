-- Dashboard: agrega só o que cada papel pode ver; nunca dados de outra loja.

select tests.superuser();
update public.orders set status = 'paid' where id = tests.id('order_1');
update public.orders set status = 'paid' where id = tests.id('order_3');   -- loja B
update public.orders set placed_at = now() - interval '40 days' where id = tests.id('order_2');
insert into public.inventory_movements (store_id, variant_id, reason, quantity)
  values (tests.id('store_a'), tests.id('var_a'), 'adjustment', -8);        -- fica com 2 → stock baixo

select tests.login('owner_a');
select tests.eq((public.store_dashboard(tests.id('store_a'), 30) ->> 'revenue')::int, 14900,
  'owner vê a receita das vendas pagas (pendentes não contam)');
select tests.eq((public.store_dashboard(tests.id('store_a'), 30) ->> 'orders')::int, 1, 'conta 1 encomenda paga');
select tests.eq((public.store_dashboard(tests.id('store_a'), 7) -> 'daily') ->> -1 is not null, true,
  'série diária termina hoje');
select tests.eq(jsonb_array_length(public.store_dashboard(tests.id('store_a'), 7) -> 'daily'), 7, 'série de 7 dias tem 7 pontos');
select tests.eq((public.store_dashboard(tests.id('store_a'), 30) -> 'top_products' -> 0 ->> 'quantity')::int, 1,
  'top produtos conta quantidades vendidas');
select tests.eq(public.store_dashboard(tests.id('store_a'), 30) -> 'low_stock' -> 0 ->> 'sku', 'A-1',
  'variante com 2 unidades aparece em stock baixo');
select tests.eq((public.store_dashboard(tests.id('store_a'), 30) ->> 'to_handle')::int, 1, 'encomenda paga fica por tratar');
select tests.throws($$select public.store_dashboard(tests.id('store_b'), 30)$$, 'owner_a não abre o dashboard da loja B', '42501');
select tests.eq((select spent_cents from public.customer_stats where customer_id = tests.id('c1')), 14900::bigint,
  'estatísticas do cliente somam as compras pagas');
select tests.eq(tests.count($$select 1 from public.customer_stats where store_id = tests.id('store_b')$$), 0::bigint,
  'estatísticas de clientes da loja B são invisíveis');
select tests.eq(jsonb_array_length(public.store_finance(tests.id('store_a')) -> 'tax_by_rate'), 1, 'finanças agrupam IVA por taxa');

select tests.login('catalog_a');
select tests.eq((public.store_dashboard(tests.id('store_a'), 30) ->> 'revenue')::int, 0,
  'gestor de catálogo não vê vendas (RLS aplicado dentro da função)');
select tests.eq(jsonb_array_length(public.store_dashboard(tests.id('store_a'), 30) -> 'low_stock'), 1,
  'gestor de catálogo vê o stock baixo');
select tests.throws($$select public.store_finance(tests.id('store_a'))$$, 'gestor de catálogo não abre as finanças', '42501');

select tests.login('cust_1');
select tests.throws($$select public.store_dashboard(tests.id('store_a'), 30)$$, 'cliente não abre o dashboard', '42501');

select tests.anon();
select tests.throws($$select public.store_dashboard(tests.id('store_a'), 30)$$, 'anónimo não abre o dashboard', '42501');
select tests.throws($$select * from public.customer_stats$$, 'anónimo não lê estatísticas de clientes', '42501');
