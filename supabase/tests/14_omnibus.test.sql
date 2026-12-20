-- Regra Omnibus: o preço riscado é sempre o preço mais baixo dos 30 dias anteriores à redução.

select tests.superuser();
select tests.eq((select count(*) from public.price_history where variant_id = tests.id('var_a') and ends_at is null), 1::bigint,
  'cada variante tem o preço atual no histórico');

select tests.login('catalog_a');
update public.product_variants set price_cents = 11900, compare_at_price_cents = 11901 where id = tests.id('var_a');
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), 14900,
  'promoção: o preço riscado passa a ser o mais baixo dos 30 dias anteriores (149 €), não o escrito');
select tests.eq((select price_prior_cents from public.product_variants where id = tests.id('var_a')), 14900, 'referência guardada');

update public.product_variants set price_cents = 15900, compare_at_price_cents = 99999 where id = tests.id('var_a');
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), null::integer,
  'subir o preço e anunciar desconto: sem preço riscado (houve 119 € nos últimos 30 dias)');

update public.product_variants set price_cents = 12900, compare_at_price_cents = 99999 where id = tests.id('var_a');
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), null::integer,
  'baixar de 159 € para 129 €: não é desconto, porque 119 € foi o mais baixo dos 30 dias');
select tests.eq(public.variant_lowest_30d(tests.id('var_a')), 11900, 'a equipa vê o mais baixo dos 30 dias (119 €)');

update public.product_variants set compare_at_price_cents = 99999 where id = tests.id('var_a');
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), null::integer,
  'mudar só o preço riscado também respeita a referência');

-- Preços com mais de 30 dias não contam.
select tests.superuser();
update public.price_history set starts_at = now() - interval '90 days', ends_at = now() - interval '40 days'
 where variant_id = tests.id('var_a') and ends_at is not null;
update public.price_history set starts_at = now() - interval '40 days' where variant_id = tests.id('var_a') and ends_at is null;
select tests.login('catalog_a');
update public.product_variants set price_cents = 9900, compare_at_price_cents = 1 where id = tests.id('var_a');
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), 12900,
  'preços de há mais de 30 dias são ignorados: riscado = 129 € (o preço dos últimos 30 dias)');
select tests.eq((select count(*) from public.price_history where variant_id = tests.id('var_a')), 5::bigint,
  'histórico com todas as mudanças de preço');
select tests.eq((select count(*) from public.price_history where variant_id = tests.id('var_a') and ends_at is null), 1::bigint,
  'só um preço em vigor de cada vez');

-- Produto novo não pode anunciar desconto.
insert into public.product_variants (store_id, product_id, sku, price_cents, compare_at_price_cents)
values (tests.id('store_a'), tests.id('prod_a'), 'A-NEW', 5000, 8000);
select tests.eq((select compare_at_price_cents from public.product_variants where sku = 'A-NEW'), null::integer,
  'variante nova: sem preço anterior, sem preço riscado');

select tests.throws($$update public.product_variants set price_prior_cents = 99999 where id = tests.id('var_a')$$,
  'a equipa não escreve a referência à mão', '42501');
select tests.throws($$insert into public.price_history (store_id, variant_id, price_cents) values (tests.id('store_a'), tests.id('var_a'), 1)$$,
  'nem o histórico', '42501');

select tests.login('cust_1');
select tests.eq(tests.count('select * from public.price_history'), 0::bigint, 'clientes não veem o histórico');
select tests.anon();
select tests.eq((select compare_at_price_cents from public.product_variants where id = tests.id('var_a')), 12900,
  'a montra lê o preço riscado legal');
select tests.login('owner_b');
select tests.eq(tests.count($$select * from public.price_history where variant_id = tests.id('var_a')$$), 0::bigint,
  'outra loja não vê o histórico');
