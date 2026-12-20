-- Lojas: criação pela plataforma, nome/logotipo/link editáveis, domínios, equipa e segredos.

-- Criação ------------------------------------------------------------------------
select tests.login('owner_a');
select tests.throws($$select public.create_store('Pirata', 'Pirata', tests.id('owner_a'))$$,
  'owner de loja não cria lojas', '42501');
select tests.throws($$select public.set_store_status(tests.id('store_a'), 'suspended')$$,
  'owner não muda o estado da própria loja', '42501');

select tests.login('platform');
select tests.lives($$insert into tests.ids (name, id) values ('store_c', public.create_store('Loja C', 'LojaC', tests.id('stranger')))$$,
  'plataforma cria loja com owner');
select tests.superuser();
select tests.eq(tests.count($$select 1 from public.shipping_zones where store_id = tests.id('store_c')$$), 5::bigint,
  'loja nova nasce com 5 zonas (Continente, Madeira, Açores, UE, Mundo)');
select tests.eq((select status::text from public.stores where id = tests.id('store_c')), 'draft', 'loja nova nasce em rascunho');
select tests.login('stranger');
select tests.eq(tests.count($$select 1 from public.stores where id = tests.id('store_c')$$), 1::bigint,
  'o owner vê a sua loja mesmo em rascunho');
select tests.anon();
select tests.eq(tests.count($$select 1 from public.stores where id = tests.id('store_c')$$), 0::bigint,
  'loja em rascunho não é pública');

-- Nome, logotipo e link editáveis ---------------------------------------------------------------
select tests.login('owner_a');
select tests.lives($$update public.stores set name = 'Atelier Novo', logo_path = tests.id('store_a') || '/logo.svg',
  slug = 'AgroPascoa2' where id = tests.id('store_a')$$, 'owner edita nome, logotipo e link');
select tests.throws($$update public.stores set status = 'suspended' where id = tests.id('store_a')$$,
  'owner não edita o estado (coluna protegida)', '42501');
select tests.throws($$update public.stores set next_order_number = 1 where id = tests.id('store_a')$$,
  'owner não mexe no contador de encomendas', '42501');
select tests.throws($$update public.stores set slug = 'tem espaço' where id = tests.id('store_a')$$,
  'link com espaços é rejeitado', '23514');
select tests.throws($$update public.stores set slug = 'Admin' where id = tests.id('store_a')$$,
  'link reservado é rejeitado', '23514');
select tests.throws($$update public.stores set slug = 'lojab' where id = tests.id('store_a')$$,
  'link já usado por outra loja é rejeitado (sem distinguir maiúsculas)', '23505');
update public.stores set name = 'Roubada' where id = tests.id('store_b');

select tests.superuser();
select tests.eq((select name from public.stores where id = tests.id('store_b')), 'Loja B', 'owner_a não editou a loja B');
select tests.eq((select slug from public.stores where id = tests.id('store_a')), 'AgroPascoa2', 'link mantém maiúsculas para exibição');

-- Domínios próprios ----------------------------------------------------------------
select tests.login('owner_a');
select tests.lives($$insert into public.store_domains (store_id, hostname, is_primary) values (tests.id('store_a'), 'atelier.pt', true)$$,
  'owner adiciona domínio próprio');
select tests.throws($$insert into public.store_domains (store_id, hostname, verified_at) values (tests.id('store_a'), 'outro.pt', now())$$,
  'owner não marca domínio como verificado', '42501');
select tests.throws($$insert into public.store_domains (store_id, hostname) values (tests.id('store_a'), 'Maiusculas.PT')$$,
  'hostname tem de estar em minúsculas', '23514');
select tests.login('owner_b');
select tests.throws($$insert into public.store_domains (store_id, hostname) values (tests.id('store_b'), 'atelier.pt')$$,
  'o mesmo domínio não pode pertencer a duas lojas', '23505');
select tests.anon();
select tests.eq(tests.count($$select 1 from public.store_domains where hostname = 'atelier.pt'$$), 0::bigint,
  'domínio por verificar não é resolvido');
select tests.service();
update public.store_domains set verified_at = now() where hostname = 'atelier.pt';
select tests.anon();
select tests.eq((select store_id from public.store_domains where hostname = 'atelier.pt'), tests.id('store_a'),
  'domínio verificado resolve para a loja');

-- Equipa ----------------------------------------------------------------------------
select tests.login('owner_a');
select tests.throws($$update public.store_members set deleted_at = now()
  where store_id = tests.id('store_a') and user_id = tests.id('owner_a')$$,
  'a loja não pode ficar sem owner', 'P0001');
select tests.lives($$insert into public.store_members (store_id, user_id, role) values (tests.id('store_a'), tests.id('stranger'), 'admin')$$,
  'owner adiciona membros');
select tests.login('stranger');
select tests.throws($$insert into public.store_members (store_id, user_id, role) values (tests.id('store_a'), tests.id('cust_1'), 'owner')$$,
  'admin não se promove nem adiciona owners (só owner gere equipa)', '42501');
select tests.login('orders_a');
select tests.eq(tests.count('select 1 from public.store_members'), 4::bigint,
  'membro vê os 4 colegas da loja A (owner, catálogo, encomendas, admin novo)');
select tests.eq(tests.count($$select 1 from public.store_members where store_id <> tests.id('store_a')$$), 0::bigint,
  'membro não vê equipas de outras lojas');

-- Integrações e segredos (Vault) ----------------------------------------------------
select tests.login('owner_a');
select tests.lives($$with x as (
  insert into public.store_integrations (store_id, provider, mode, config)
  values (tests.id('store_a'), 'stripe', 'test', '{"account_id":"acct_A"}') returning id)
  insert into tests.ids (name, id) select 'int_a', id from x$$,
  'owner liga a sua conta Stripe');
select tests.lives($$select public.set_store_integration_secret(tests.id('int_a'), '{"webhook_secret":"whsec_x"}')$$,
  'owner guarda o segredo no Vault');
select tests.ok((select secret_id is not null and connected_at is not null from public.store_integrations where id = tests.id('int_a')),
  'integração fica ligada ao segredo');
select tests.throws('select * from vault.secrets', 'owner não lê o Vault', '42501');
select tests.throws($$select public.get_store_integration_secret(tests.id('store_a'), 'stripe', 'test')$$,
  'owner não lê segredos pela API', '42501');
select tests.throws($$update public.store_integrations set secret_id = gen_random_uuid() where id = tests.id('int_a')$$,
  'owner não aponta a integração para outro segredo', '42501');

select tests.login('owner_b');
select tests.throws($$select public.set_store_integration_secret(tests.id('int_a'), 'roubo')$$,
  'owner_b não escreve segredos da loja A', '42501');
select tests.eq(tests.count('select 1 from public.store_integrations'), 0::bigint, 'owner_b não vê integrações da loja A');
select tests.throws($$insert into public.store_integrations (store_id, provider, mode, config)
  values (tests.id('store_b'), 'stripe', 'test', '{"account_id":"acct_A"}')$$,
  'a mesma conta Stripe não liga a duas lojas', '23505');

select tests.service();
select tests.eq(public.get_store_integration_secret(tests.id('store_a'), 'stripe', 'test'), '{"webhook_secret":"whsec_x"}',
  'servidor (service_role) lê o segredo');
