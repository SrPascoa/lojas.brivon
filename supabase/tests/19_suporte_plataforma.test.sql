-- Modo suporte da Brivon (só leitura, com prazo e registo), ficha da empresa e troca de owner.
-- As leituras do suporte só existem em transações READ ONLY (como as do PostgREST para GET e funções STABLE).
-- Numa transação só de leitura não se escreve em tests.results: os valores vão para uma tabela temporária.

select tests.superuser();
create temp table ro (k text primary key, v bigint);
grant select, insert on ro to authenticated;

-- 1. Sem sessão de suporte, a plataforma não vê dados internos da loja ----------------------------
select tests.login('platform');
begin;
set transaction read only;
insert into ro select 'sem_sessao_orders', count(*) from public.orders where store_id = tests.id('store_a');
commit;
select tests.eq((select v from ro where k = 'sem_sessao_orders'), 0::bigint, 'sem sessão: plataforma não vê encomendas da loja');

-- 2. Abrir sessão: só admins da plataforma, com motivo -------------------------------------------
select tests.login('owner_a');
select tests.throws($$select public.platform_support_start(tests.id('store_b'), 'Quero espreitar a concorrência')$$,
  'owner de outra loja não abre sessão de suporte', '42501');

select tests.login('platform');
select tests.throws($$select public.platform_support_start(tests.id('store_a'), 'abc')$$,
  'sessão de suporte exige motivo', 'PT001');
select tests.lives($$select public.platform_support_start(tests.id('store_a'), 'Pedido #123: encomenda sem envio')$$,
  'admin da plataforma abre sessão de suporte com motivo');

-- 3. Com sessão: lê tudo em transação só de leitura, só nessa loja --------------------------------
begin;
set transaction read only;
insert into ro select 'orders_a', count(*) from public.orders where store_id = tests.id('store_a');
insert into ro select 'orders_b', count(*) from public.orders where store_id = tests.id('store_b');
insert into ro select 'products_a', count(*) from public.products where store_id = tests.id('store_a') and deleted_at is null;
insert into ro select 'customers_a', count(*) from public.customers where store_id = tests.id('store_a');
insert into ro select 'team_a', count(*) from public.store_team(tests.id('store_a'));
insert into ro select 'dashboard', (public.store_dashboard(tests.id('store_a'), 30) is not null)::int;
commit;
select tests.eq((select v from ro where k = 'orders_a'), 2::bigint, 'suporte vê as encomendas da loja A');
select tests.eq((select v from ro where k = 'orders_b'), 0::bigint, 'suporte não vê encomendas de outra loja (B)');
select tests.eq((select v from ro where k = 'products_a'), 2::bigint, 'suporte vê produtos, incluindo rascunhos');
select tests.eq((select v from ro where k = 'customers_a'), 2::bigint, 'suporte vê clientes da loja');
select tests.eq((select v from ro where k = 'team_a'), 3::bigint, 'suporte vê a equipa (store_team)');
select tests.eq((select v from ro where k = 'dashboard'), 1::bigint, 'suporte vê o dashboard (função STABLE)');

-- 4. Com sessão: nenhuma escrita ----------------------------------------------------------------
select tests.eq(tests.count($$select 1 from public.orders where store_id = tests.id('store_a')$$), 0::bigint,
  'transação de escrita: o suporte não conta como equipa');
update public.products set name = 'Alterado pelo suporte' where id = tests.id('prod_a');
select tests.superuser();
select tests.eq((select name from public.products where id = tests.id('prod_a')), 'Casaco de Lã', 'suporte não altera produtos');
select tests.login('platform');
select tests.throws($$insert into public.categories (store_id, slug, name) values (tests.id('store_a'), 'x', 'X')$$,
  'suporte não cria categorias', '42501');
begin;
set transaction read only;
do $$
begin
  update public.products set name = 'X' where id = tests.id('prod_a');
  insert into ro values ('escrita_ro', 0);
exception when read_only_sql_transaction then
  insert into ro values ('escrita_ro', 1);
end $$;
commit;
select tests.eq((select v from ro where k = 'escrita_ro'), 1::bigint, 'transação só de leitura recusa escritas');

-- 5. Transparência: o owner vê o acesso; outra loja não ------------------------------------------
select tests.login('owner_a');
select tests.eq(tests.count('select 1 from public.platform_support_sessions'), 1::bigint, 'owner da loja A vê o acesso de suporte');
select tests.login('owner_b');
select tests.eq(tests.count('select 1 from public.platform_support_sessions'), 0::bigint, 'owner da loja B não vê acessos da loja A');
select tests.login('platform');
select tests.throws($$update public.platform_support_sessions set reason = 'apagar rasto'$$,
  'ninguém edita o registo de acessos diretamente', '42501');

-- 6. Terminar e expirar -------------------------------------------------------------------------
select public.platform_support_end();
begin;
set transaction read only;
insert into ro select 'depois_fim', count(*) from public.orders where store_id = tests.id('store_a');
commit;
select tests.eq((select v from ro where k = 'depois_fim'), 0::bigint, 'sessão terminada: deixa de ver a loja');

select public.platform_support_start(tests.id('store_a'), 'Verificar stock em falta');
select tests.superuser();
update public.platform_support_sessions set expires_at = now() - interval '1 minute' where ended_at is null;
select tests.login('platform');
begin;
set transaction read only;
insert into ro select 'expirada', count(*) from public.orders where store_id = tests.id('store_a');
commit;
select tests.eq((select v from ro where k = 'expirada'), 0::bigint, 'sessão expirada: deixa de ver a loja');

-- 7. Ficha da empresa -----------------------------------------------------------------------------
select tests.login('owner_a');
select tests.throws($$select public.platform_store_overview(tests.id('store_a'))$$, 'empresa não lê a ficha da plataforma', '42501');
select tests.login('platform');
select tests.eq(jsonb_array_length(public.platform_store_overview(tests.id('store_a')) -> 'team'), 3, 'ficha lista a equipa');
select tests.eq((public.platform_store_overview(tests.id('store_a')) ->> 'products_active')::int, 1, 'ficha conta produtos ativos');
select tests.eq(jsonb_array_length(public.platform_store_overview(tests.id('store_a')) -> 'support_sessions'), 2,
  'ficha mostra o histórico de acessos de suporte');

-- 8. Troca de owner -------------------------------------------------------------------------------
select tests.login('owner_a');
select tests.throws($$select public.platform_set_store_owner(tests.id('store_a'), tests.id('stranger'))$$,
  'empresa não usa a troca de owner da plataforma', '42501');
select tests.login('platform');
select public.platform_set_store_owner(tests.id('store_a'), tests.id('stranger'));
select tests.superuser();
select tests.eq((select role::text from public.store_members where store_id = tests.id('store_a') and user_id = tests.id('stranger')),
  'owner', 'novo owner definido pela Brivon');
select tests.eq((select role::text from public.store_members where store_id = tests.id('store_a') and user_id = tests.id('owner_a')),
  'admin', 'owner anterior passa a administrador');
select tests.eq((select count(*)::int from public.store_members where store_id = tests.id('store_a') and role = 'owner' and deleted_at is null),
  1, 'a loja fica com exatamente um owner');
