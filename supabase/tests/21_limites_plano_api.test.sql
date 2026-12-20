-- Limites do plano aplicados na base de dados, mesmo chamando a API diretamente.
-- (Durante a experiência não há limites: as lojas daqui já têm um plano pago.)
select tests.superuser();
update public.stores set billing_status = 'active', trial_ends_at = null where id in (tests.id('store_a'), tests.id('store_b'));

-- 1. Cartões-oferta -----------------------------------------------------------------------------------
select tests.superuser();
update public.stores set plan_code = 'crescimento' where id = tests.id('store_a');
select tests.login('owner_a');
select tests.lives($$select public.gift_card_issue(tests.id('store_a'), 5000, p_custom_code => 'CARTAO-A1')$$,
  'Crescimento emite cartões-oferta');

select tests.superuser();
update public.stores set plan_code = 'essencial' where id = tests.id('store_a');
select tests.login('owner_a');
select tests.throws($$select public.gift_card_issue(tests.id('store_a'), 5000, p_custom_code => 'CARTAO-A2')$$,
  'Essencial não emite cartões-oferta pela API', 'PT001');
select tests.eq((select count(*)::int from public.gift_cards where store_id = tests.id('store_a')), 1,
  'só existe o cartão emitido antes de descer de plano');
select tests.lives($$select public.gift_card_toggle((select id from public.gift_cards where code = 'CARTAO-A1'), false)$$,
  'cartão já emitido continua a poder ser gerido no Essencial');

-- 2. Equipa (Essencial: 2 membros; a loja A tem 3 porque desceu de plano) -----------------------------
select tests.lives($$update public.store_members set role = 'admin'
  where store_id = tests.id('store_a') and user_id = tests.id('catalog_a')$$,
  'acima do limite ainda se muda o papel de um membro');
select tests.lives($$update public.store_members set deleted_at = now()
  where store_id = tests.id('store_a') and user_id in (tests.id('catalog_a'), tests.id('orders_a'))$$,
  'acima do limite ainda se removem membros');
select tests.lives($$update public.store_members set deleted_at = null
  where store_id = tests.id('store_a') and user_id = tests.id('catalog_a')$$,
  'repõe um membro enquanto há lugar');
select tests.throws($$update public.store_members set deleted_at = null
  where store_id = tests.id('store_a') and user_id = tests.id('orders_a')$$,
  'repor um membro não passa o limite do plano', 'PT001');
select tests.eq((select count(*)::int from public.store_members where store_id = tests.id('store_a') and deleted_at is null), 2,
  'equipa fica nos 2 membros do Essencial');

-- 3. Catálogo (limite baixado para 2; a loja A tem 2 produtos ativos e 1 apagado) ----------------------
select tests.superuser();
update public.platform_plans set max_products = 2 where code = 'essencial';
select tests.login('owner_a');
select tests.throws($$update public.products set deleted_at = null where id = tests.id('prod_a_deleted')$$,
  'repor um produto não passa o limite do plano', 'PT001');
select tests.lives($$update public.products set name = 'Casaco novo' where id = tests.id('prod_a')$$,
  'no limite continua a poder editar produtos');
select tests.lives($$update public.products set deleted_at = now() where id = tests.id('prod_a_draft')$$,
  'no limite continua a poder apagar produtos');
select tests.lives($$update public.products set deleted_at = null where id = tests.id('prod_a_deleted')$$,
  'repõe um produto enquanto há lugar');

-- Quem gere duas lojas não contorna o limite mudando um produto de loja.
select tests.superuser();
update public.stores set plan_code = 'crescimento' where id = tests.id('store_b');
insert into public.store_members (store_id, user_id, role) values (tests.id('store_b'), tests.id('owner_a'), 'admin');
insert into tests.ids (name) values ('prod_solto');
insert into public.products (id, store_id, slug, name) values (tests.id('prod_solto'), tests.id('store_b'), 'solto', 'Solto');
select tests.login('owner_a');
select tests.throws($$update public.products set store_id = tests.id('store_a') where id = tests.id('prod_solto')$$,
  'mudar um produto de loja não passa o limite do plano', 'PT001');
