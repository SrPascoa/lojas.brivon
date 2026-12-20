-- Subscrição dos planos: experiência grátis, loja bloqueada sem pagamento, funcionalidades por plano,
-- registo autónomo de lojas e publicação pelo owner.

select tests.superuser();
insert into tests.ids (name) values ('novo_ceo'), ('novo_ceo_sem_conf');
insert into auth.users (id, email, aud, role, email_confirmed_at)
  select id, name || '@teste.pt', 'authenticated', 'authenticated', case when name = 'novo_ceo' then now() end
    from tests.ids where name in ('novo_ceo', 'novo_ceo_sem_conf');

-- 1. Planos públicos e sem comissão ----------------------------------------------------------------
select tests.anon();
select tests.eq((select count(*)::int from public.platform_plans), 3, 'visitante vê os 3 planos (página de preços)');
select tests.eq((select sum(commission_bp)::int from public.platform_plans), 0, 'planos só com mensalidade (sem comissão)');
select tests.ok((select 'csv_export' = any (features) from public.platform_plans where code = 'profissional'),
  'exportações CSV no Profissional');
select tests.eq((select cardinality(features) from public.platform_plans where code = 'essencial'), 0,
  'Essencial sem funcionalidades avançadas');

-- 2. Registo autónomo --------------------------------------------------------------------------------
select tests.anon();
select tests.throws($$select public.self_service_create_store('X', 'LojaX', 'essencial')$$,
  'visitante sem sessão não cria lojas', '42501');

select tests.login('novo_ceo_sem_conf');
select tests.throws($$select public.self_service_create_store('Loja Nova', 'LojaNovaSemConf', 'essencial')$$,
  'e-mail por confirmar não cria loja', 'PT001');

select tests.login('novo_ceo');
select tests.throws($$select public.self_service_create_store('Loja', 'LojaY', 'ouro')$$, 'plano desconhecido recusado', 'PT001');
select tests.throws($$select public.self_service_create_store('Loja', 'planos', 'essencial')$$,
  'link reservado da plataforma recusado', '23514');
insert into tests.ids (name, id) values ('store_nova', public.self_service_create_store('Loja Nova', 'LojaNova', 'essencial'));
select tests.eq((select billing_status from public.stores where id = tests.id('store_nova')), 'trial', 'loja nova começa em experiência');
select tests.ok((select trial_ends_at between now() + interval '13 days' and now() + interval '15 days' from public.stores where id = tests.id('store_nova')),
  'experiência de 14 dias');
select tests.eq((select plan_code from public.stores where id = tests.id('store_nova')), 'essencial', 'fica com o plano escolhido');
select tests.eq((select role::text from public.store_members where store_id = tests.id('store_nova') and user_id = tests.id('novo_ceo')),
  'owner', 'quem cria fica owner');
select tests.eq((select status::text from public.stores where id = tests.id('store_nova')), 'draft', 'loja nova em rascunho');

select public.self_service_create_store('Loja 2', 'LojaNova2', 'essencial');
select public.self_service_create_store('Loja 3', 'LojaNova3', 'essencial');
select tests.throws($$select public.self_service_create_store('Loja 4', 'LojaNova4', 'essencial')$$,
  'máximo de 3 lojas por pessoa em registo autónomo', 'PT001');

-- 3. Publicação pelo owner ---------------------------------------------------------------------------
select public.store_set_published(tests.id('store_nova'), true);
select tests.eq((select status::text from public.stores where id = tests.id('store_nova')), 'active', 'owner publica a loja');
select tests.login('owner_b');
select tests.throws($$select public.store_set_published(tests.id('store_nova'), false)$$, 'outra empresa não publica a loja', '42501');
select tests.superuser();
update public.stores set status = 'suspended' where id = tests.id('store_nova');
select tests.login('novo_ceo');
select tests.throws($$select public.store_set_published(tests.id('store_nova'), true)$$, 'owner não levanta suspensão da Brivon', 'PT001');
select tests.superuser();
update public.stores set status = 'active' where id = tests.id('store_nova');

-- 4. Acesso e bloqueio --------------------------------------------------------------------------------
select tests.anon();
select tests.eq(public.store_access(tests.id('store_nova')) ->> 'open', 'true', 'experiência a decorrer: loja aberta');
select tests.ok(public.store_access(tests.id('store_nova')) ->> 'billing_status' is null, 'estado de faturação não é público');

select tests.superuser();
update public.stores set trial_ends_at = now() - interval '1 day' where id = tests.id('store_nova');
select tests.anon();
select tests.eq(public.store_access(tests.id('store_nova')) ->> 'open', 'false', 'experiência terminada sem plano: loja fechada');

select tests.superuser();
select tests.throws($$insert into public.orders (store_id, number, email, subtotal_cents, total_cents)
  values (tests.id('store_nova'), 1, 'c@teste.pt', 100, 100)$$, 'loja fechada não aceita encomendas', 'PT001');

update public.stores set billing_status = 'past_due' where id = tests.id('store_nova');
select tests.eq(private.store_is_open(tests.id('store_nova')), true, 'pagamento em atraso: aberta enquanto a Stripe tenta cobrar');
update public.stores set billing_status = 'cancelled' where id = tests.id('store_nova');
select tests.eq(private.store_is_open(tests.id('store_nova')), false, 'subscrição cancelada: loja fechada');
update public.stores set billing_status = 'active' where id = tests.id('store_nova');
select tests.eq(private.store_is_open(tests.id('store_nova')), true, 'subscrição paga: loja aberta');

-- 5. Funcionalidades por plano ------------------------------------------------------------------------
select tests.login('novo_ceo');
select tests.throws($$insert into public.store_domains (store_id, hostname) values (tests.id('store_nova'), 'www.lojanova.pt')$$,
  'Essencial não liga domínio próprio', 'PT001');
select tests.superuser();
update public.stores set plan_code = 'crescimento' where id = tests.id('store_nova');
select tests.login('novo_ceo');
select tests.lives($$insert into public.store_domains (store_id, hostname) values (tests.id('store_nova'), 'www.lojanova.pt')$$,
  'Crescimento liga domínio próprio');

select tests.superuser();
update public.store_domains set verified_at = now() where hostname = 'www.lojanova.pt';
select tests.anon();
select tests.eq((select count(*)::int from public.store_domains where hostname = 'www.lojanova.pt'), 1, 'domínio verificado encaminha');
select tests.superuser();
update public.stores set plan_code = 'essencial' where id = tests.id('store_nova');
select tests.anon();
select tests.eq((select count(*)::int from public.store_domains where hostname = 'www.lojanova.pt'), 0,
  'ao descer para Essencial o domínio próprio deixa de encaminhar');

-- 6. Subscrição Stripe: privada e fora da faturação manual --------------------------------------------
select tests.service();
insert into public.platform_subscriptions (store_id, stripe_customer_id, stripe_subscription_id, stripe_status)
  values (tests.id('store_nova'), 'cus_teste', 'sub_teste', 'active');
select tests.login('owner_b');
select tests.eq((select count(*)::int from public.platform_subscriptions where store_id = tests.id('store_nova')), 0,
  'outra empresa não vê a subscrição');
select tests.throws($$update public.platform_subscriptions set stripe_status = 'active'$$, 'empresa não altera a subscrição', '42501');
select tests.login('novo_ceo');
select tests.eq((select stripe_subscription_id from public.platform_subscriptions where store_id = tests.id('store_nova')), 'sub_teste',
  'owner vê a própria subscrição');

select tests.login('platform');
select public.platform_generate_invoices('2026-11');
select tests.eq((select count(*)::int from public.platform_invoices where store_id = tests.id('store_nova')), 0,
  'loja paga pela Stripe não recebe fatura manual da Brivon');
select tests.eq((select count(*)::int from public.platform_invoices where store_id = tests.id('store_b')), 0,
  'loja em experiência não recebe fatura');
