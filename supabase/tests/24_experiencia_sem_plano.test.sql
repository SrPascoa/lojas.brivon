-- Experiência grátis sem escolher plano: todas as funcionalidades e sem limites durante os 14 dias.

select tests.superuser();
insert into tests.ids (name) values ('ceo_exp');
insert into auth.users (id, email, aud, role, email_confirmed_at)
  select id, 'ceo_exp@teste.pt', 'authenticated', 'authenticated', now() from tests.ids where name = 'ceo_exp';

-- 1. Criar a loja sem plano --------------------------------------------------------------------------
select tests.login('ceo_exp');
insert into tests.ids (name, id) values ('store_exp', public.self_service_create_store('Loja Exp', 'LojaExp'));
select tests.eq((select billing_status from public.stores where id = tests.id('store_exp')), 'trial', 'loja sem plano começa em experiência');
select tests.ok((select plan_code is not null from public.stores where id = tests.id('store_exp')), 'fica com um plano por omissão');

-- 2. Todas as funcionalidades durante a experiência ---------------------------------------------------
select tests.superuser();
update public.stores set plan_code = 'essencial' where id = tests.id('store_exp');
select tests.anon();
select tests.eq((select jsonb_array_length(public.store_access(tests.id('store_exp')) -> 'features')), 8,
  'em experiência: todas as funcionalidades, mesmo no Essencial');
select tests.login('ceo_exp');
select tests.lives($$insert into public.store_domains (store_id, hostname) values (tests.id('store_exp'), 'www.lojaexp.pt')$$,
  'em experiência liga domínio próprio');

-- 3. Sem limites durante a experiência ----------------------------------------------------------------
select tests.superuser();
update public.platform_plans set max_products = 1, max_members = 1 where code = 'essencial';
select tests.login('ceo_exp');
select tests.lives($$insert into public.products (store_id, slug, name) values (tests.id('store_exp'), 'p1', 'P1'), (tests.id('store_exp'), 'p2', 'P2')$$,
  'em experiência não há limite de produtos');
select tests.superuser();
select tests.lives($$insert into public.store_members (store_id, user_id, role) values (tests.id('store_exp'), tests.id('owner_b'), 'catalog_manager')$$,
  'em experiência não há limite de equipa');

-- 4. Terminada a experiência valem as regras do plano -------------------------------------------------
update public.stores set trial_ends_at = now() - interval '1 day' where id = tests.id('store_exp');
select tests.anon();
select tests.eq((select jsonb_array_length(public.store_access(tests.id('store_exp')) -> 'features')), 0,
  'experiência terminada: só as funcionalidades do plano');
select tests.superuser();
select tests.throws($$insert into public.products (store_id, slug, name) values (tests.id('store_exp'), 'p3', 'P3')$$,
  'experiência terminada: volta o limite de produtos', 'PT001');
update public.platform_plans set max_products = 100, max_members = 2 where code = 'essencial';
