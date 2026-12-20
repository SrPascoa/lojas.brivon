-- Catálogo público, IVA por região, avaliações moderadas, consentimentos e Storage.

select tests.anon();
select tests.eq(tests.count($$select 1 from public.products where store_id = tests.id('store_a')$$), 1::bigint,
  'anónimo vê só o produto ativo e não apagado da loja A');
select tests.eq(tests.count($$select 1 from public.product_variants where id = tests.id('var_a_draft')$$), 0::bigint,
  'variantes de rascunhos não são públicas');
select tests.eq(tests.count($$select 1 from public.products where search_vector @@ plainto_tsquery('portuguese', 'casacos')$$), 1::bigint,
  'pesquisa full-text em português encontra "casacos" → "Casaco"');
select tests.eq(tests.count('select 1 from public.store_integrations'), 0::bigint, 'anónimo não vê integrações');

-- Região fiscal derivada do código postal ----------------------------------------------------------------
select tests.superuser();
select tests.eq((select region from public.addresses where id = tests.id('addr_1')), 'PT', '1000-001 → Continente');
select tests.eq((select region from public.addresses where id = tests.id('addr_3')), 'PT-20', '9500-001 → Açores');
insert into public.addresses (store_id, customer_id, first_name, last_name, line1, postal_code, city)
  values (tests.id('store_a'), tests.id('c1'), 'A', 'B', 'Rua', '9000-001', 'Funchal');
select tests.eq((select region from public.addresses where postal_code = '9000-001'), 'PT-30', '9000-001 → Madeira');
insert into public.addresses (store_id, customer_id, first_name, last_name, line1, postal_code, city, country_code)
  values (tests.id('store_a'), tests.id('c1'), 'A', 'B', 'Calle', '28001', 'Madrid', 'ES');
select tests.eq((select region from public.addresses where postal_code = '28001'), 'ES', 'Espanha → ES');
select tests.throws($$insert into public.addresses (store_id, customer_id, first_name, last_name, line1, postal_code, city)
  values (tests.id('store_a'), tests.id('c1'), 'A', 'B', 'Rua', '1000', 'Lisboa')$$,
  'código postal PT inválido é rejeitado', '23514');

-- Taxas de IVA ------------------------------------------------------------------------------
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'PT', 'normal'), 2300, 'Continente normal 23%');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'PT', 'intermediate'), 1300, 'Continente intermédia 13%');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'PT', 'reduced'), 600, 'Continente reduzida 6%');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'PT-30', 'normal'), 2200, 'Madeira normal 22%');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'PT-20', 'normal'), 1600, 'Açores normal 16%');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'DE', 'normal'), 1900, 'Alemanha (OSS) 19%');
select tests.login('owner_a');
select tests.lives($$insert into public.tax_rates (store_id, region, tax_class, rate_bp, valid_from)
  values (tests.id('store_a'), 'DE', 'reduced', 700, '2025-01-01')$$, 'owner acrescenta taxa reduzida OSS para DE');
select tests.throws($$insert into public.tax_rates (region, tax_class, rate_bp) values ('PT', 'normal', 100)$$,
  'owner não altera as taxas da plataforma', '42501');
select tests.eq(public.resolve_tax_rate(tests.id('store_a'), 'DE', 'reduced'), 700, 'taxa da loja é usada');
select tests.eq(public.resolve_tax_rate(tests.id('store_b'), 'DE', 'reduced'), null::integer, 'e não afeta a loja B');

-- Avaliações ------------------------------------------------------------------------------
select tests.login('cust_1');
select tests.lives($$insert into public.reviews (store_id, product_id, customer_id, rating, title)
  values (tests.id('store_a'), tests.id('prod_a'), tests.id('c1'), 5, 'Excelente')$$, 'cliente escreve avaliação');
select tests.throws($$insert into public.reviews (store_id, product_id, customer_id, rating, status)
  values (tests.id('store_a'), tests.id('prod_a_draft'), tests.id('c1'), 5, 'approved')$$,
  'cliente não autoaprova avaliações', '42501');
select tests.throws($$insert into public.reviews (store_id, product_id, customer_id, rating)
  values (tests.id('store_a'), tests.id('prod_a_draft'), tests.id('c2'), 1)$$,
  'cliente não escreve em nome de outro', '42501');
select tests.anon();
select tests.eq(tests.count('select 1 from public.reviews'), 0::bigint, 'avaliação pendente não é pública');
select tests.login('catalog_a');
select tests.lives($$update public.reviews set status = 'approved', moderated_by = tests.id('catalog_a'), moderated_at = now()
  where customer_id = tests.id('c1')$$, 'equipa aprova a avaliação');
select tests.anon();
select tests.eq(tests.count('select 1 from public.reviews'), 1::bigint, 'avaliação aprovada fica pública');

-- Consentimentos (RGPD) ----------------------------------------------------------------------------
select tests.anon();
select tests.lives($$insert into public.consents (store_id, anonymous_id, type, granted, policy_version, source)
  values (tests.id('store_a'), 'cookie-xyz', 'cookies_analytics', true, '2026-10', 'banner')$$,
  'visitante anónimo regista consentimento de cookies');
select tests.eq(tests.count('select 1 from public.consents'), 0::bigint, 'anónimo não lê consentimentos');
select tests.login('cust_1');
select tests.throws($$insert into public.consents (store_id, user_id, type, granted, policy_version)
  values (tests.id('store_a'), tests.id('cust_2'), 'newsletter', true, '2026-10')$$,
  'ninguém regista consentimentos em nome de outro', '42501');

-- Storage (logótipos e imagens) ----------------------------------------------------------------------------
select tests.login('owner_a');
select tests.lives($$insert into storage.objects (bucket_id, name) values ('store-assets', tests.id('store_a') || '/logo.svg')$$,
  'owner carrega o logótipo na pasta da sua loja');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('store-assets', tests.id('store_b') || '/logo.svg')$$,
  'owner não escreve na pasta de outra loja', '42501');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('store-assets', 'sem-pasta.png')$$,
  'ficheiros fora de uma pasta de loja são rejeitados', '42501');
select tests.login('cust_1');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('store-assets', tests.id('store_a') || '/x.png')$$,
  'cliente não carrega ficheiros', '42501');

-- Loja suspensa ----------------------------------------------------------------------------
select tests.login('platform');
select public.set_store_status(tests.id('store_b'), 'suspended');
select tests.anon();
select tests.eq(tests.count($$select 1 from public.stores where id = tests.id('store_b')$$), 0::bigint,
  'loja suspensa deixa de ser pública');
select tests.login('stranger');
select tests.throws($$insert into public.customers (store_id, user_id, email) values (tests.id('store_b'), tests.id('stranger'), 'stranger@teste.pt')$$,
  'não há novos clientes numa loja suspensa', '42501');
