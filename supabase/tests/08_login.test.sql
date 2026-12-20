-- Suporte ao login: caminhos reservados, pesquisa por e-mail e equipa.

select tests.login('owner_a');
select tests.throws($$update public.stores set slug = 'Painel' where id = tests.id('store_a')$$,
  '"painel" não pode ser link de loja', '23514');
select tests.throws($$update public.stores set slug = 'entrar' where id = tests.id('store_a')$$,
  '"entrar" não pode ser link de loja', '23514');
select tests.throws($$select public.find_user_id_by_email('cust_1@teste.pt')$$,
  'owner não pesquisa contas por e-mail', '42501');

select tests.eq((select array_agg(email order by email) from public.store_team(tests.id('store_a'))),
  array['catalog_a@teste.pt', 'orders_a@teste.pt', 'owner_a@teste.pt'], 'owner vê a equipa com e-mails');
select tests.throws($$select * from public.store_team(tests.id('store_b'))$$,
  'owner_a não vê a equipa da loja B', '42501');

select tests.login('cust_1');
select tests.throws($$select * from public.store_team(tests.id('store_a'))$$,
  'cliente não vê a equipa da loja', '42501');

select tests.anon();
select tests.throws($$select public.find_user_id_by_email('owner_a@teste.pt')$$,
  'anónimo não pesquisa contas', '42501');

select tests.service();
select tests.eq(public.find_user_id_by_email('  OWNER_A@teste.pt '), tests.id('owner_a'),
  'servidor encontra a conta (sem distinguir maiúsculas nem espaços)');
select tests.eq(public.find_user_id_by_email('ninguem@teste.pt'), null::uuid, 'e-mail sem conta devolve null');
