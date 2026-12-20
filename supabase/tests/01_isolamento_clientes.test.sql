-- Critério de aceitação: nenhum utilizador consegue ler encomendas (ou dados) de outro.

-- cust_1 (loja A) ---------------------------------------------------------------
select tests.login('cust_1');
select tests.eq(tests.count('select 1 from public.orders'), 1::bigint, 'cust_1 vê exatamente 1 encomenda');
select tests.eq((select id from public.orders), tests.id('order_1'), 'cust_1 vê a SUA encomenda');
select tests.eq(tests.count($$select 1 from public.orders where id = tests.id('order_2')$$), 0::bigint,
  'cust_1 não vê a encomenda do cust_2 (mesma loja)');
select tests.eq(tests.count($$select 1 from public.orders where id = tests.id('order_3')$$), 0::bigint,
  'cust_1 não vê a encomenda do cust_3 (outra loja)');
select tests.eq(tests.count('select 1 from public.order_items'), 1::bigint, 'cust_1 vê só as suas linhas de encomenda');
select tests.eq(tests.count('select 1 from public.payments'), 1::bigint, 'cust_1 vê só os seus pagamentos');
select tests.eq(tests.count('select 1 from public.order_status_history'), 1::bigint, 'cust_1 vê só o seu histórico');
select tests.eq(tests.count('select 1 from public.customers'), 1::bigint, 'cust_1 vê só o seu registo de cliente');
select tests.eq(tests.count('select 1 from public.addresses'), 1::bigint, 'cust_1 vê só as suas moradas');
select tests.eq(tests.count('select 1 from public.store_integrations'), 0::bigint, 'cust_1 não vê integrações');
select tests.eq(tests.count('select 1 from public.payment_events'), 0::bigint, 'cust_1 não vê eventos de pagamento');
select tests.eq(tests.count('select 1 from public.coupons'), 0::bigint, 'cust_1 não consegue listar cupões');
select tests.eq(tests.count('select 1 from public.audit_log'), 0::bigint, 'cust_1 não vê auditoria');

-- Escritas proibidas
select tests.throws($$insert into public.orders (store_id, customer_id, email, subtotal_cents, tax_cents, total_cents,
  tax_mode, tax_region, shipping_snapshot, shipping_address, billing_address)
  values (tests.id('store_a'), tests.id('c1'), 'cust_1@teste.pt', 1, 0, 1, 'domestic', 'PT', '{}', '{}', '{}')$$,
  'cust_1 não cria encomendas diretamente (só o servidor)', '42501');
select tests.throws($$update public.orders set total_cents = 1 where id = tests.id('order_1')$$,
  'cust_1 não altera totais da própria encomenda', '42501');
update public.orders set status = 'paid' where id = tests.id('order_1');
update public.orders set status = 'paid' where id = tests.id('order_2');
select tests.throws($$insert into public.addresses (store_id, customer_id, first_name, last_name, line1, postal_code, city)
  values (tests.id('store_a'), tests.id('c2'), 'X', 'Y', 'Rua', '1000-001', 'Lisboa')$$,
  'cust_1 não cria moradas noutro cliente', '42501');
update public.addresses set city = 'Hackeado' where id = tests.id('addr_2');
select tests.throws($$insert into public.customers (store_id, user_id, email)
  values (tests.id('store_b'), tests.id('cust_1'), 'cust_3@teste.pt')$$,
  'cust_1 não cria registo de cliente com e-mail alheio', '42501');
select tests.lives($$insert into public.customers (store_id, user_id, email)
  values (tests.id('store_b'), tests.id('cust_1'), 'cust_1@teste.pt')$$,
  'cust_1 pode tornar-se cliente da loja B com o próprio e-mail');
select tests.throws($$update public.customers set email = 'outro@teste.pt' where id = tests.id('c1')$$,
  'cust_1 não altera o e-mail do registo (coluna protegida)', '42501');
select tests.lives($$update public.customers set first_name = 'Ana' where id = tests.id('c1')$$,
  'cust_1 edita o próprio nome');

select tests.superuser();
select tests.eq((select status::text from public.orders where id = tests.id('order_1')), 'pending',
  'UPDATE de estado pelo cliente não teve efeito na própria encomenda');
select tests.eq((select status::text from public.orders where id = tests.id('order_2')), 'pending',
  'UPDATE de estado pelo cliente não teve efeito na encomenda alheia');
select tests.eq((select city from public.addresses where id = tests.id('addr_2')), 'Porto',
  'UPDATE à morada alheia não teve efeito');

-- cust_2 ------------------------------------------------------------------------
select tests.login('cust_2');
select tests.eq(tests.count('select 1 from public.orders'), 1::bigint, 'cust_2 vê exatamente 1 encomenda');
select tests.eq((select id from public.orders), tests.id('order_2'), 'cust_2 vê a SUA encomenda');
select tests.eq(tests.count($$select 1 from public.addresses where id = tests.id('addr_1')$$), 0::bigint,
  'cust_2 não vê a morada do cust_1');

-- cust_3 (loja B) ----------------------------------------------------------------
select tests.login('cust_3');
select tests.eq(tests.count('select 1 from public.orders'), 1::bigint, 'cust_3 vê exatamente 1 encomenda');
select tests.eq((select id from public.orders), tests.id('order_3'), 'cust_3 vê a SUA encomenda');

-- Conta sem relação e visitante anónimo --------------------------------------------
select tests.login('stranger');
select tests.eq(tests.count('select 1 from public.orders'), 0::bigint, 'conta sem compras não vê encomendas');
select tests.eq(tests.count('select 1 from public.customers'), 0::bigint, 'conta sem compras não vê clientes');

select tests.anon();
select tests.eq(tests.count('select 1 from public.orders'), 0::bigint, 'anónimo não vê encomendas');
select tests.eq(tests.count('select 1 from public.customers'), 0::bigint, 'anónimo não vê clientes');
select tests.eq(tests.count('select 1 from public.addresses'), 0::bigint, 'anónimo não vê moradas');
select tests.eq(tests.count('select 1 from public.payments'), 0::bigint, 'anónimo não vê pagamentos');
select tests.eq(tests.count('select 1 from public.carts'), 0::bigint, 'anónimo não vê carrinhos');
