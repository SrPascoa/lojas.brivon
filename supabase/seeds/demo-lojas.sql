-- =============================================================================
-- Lojas de exemplo: Atelier Atlântico (produtos dos mockups) e AgroPascoa.
-- Não cria contas: usa owners já existentes (ver v_atelier_owner / v_agro_owner).
-- =============================================================================


do $$
declare
  v_atelier uuid;
  v_agro uuid;
  v_cat_vest uuid; v_cat_calc uuid; v_cat_aces uuid; v_cat_casa uuid; v_cat_cabaz uuid;
  v_prod uuid;
  v_zone uuid;
  r record;
  -- Owners: por omissão as contas de teste do seed.sql; noutro projeto, definir antes de correr:
  --   select set_config('seed.owner_email', 'eu@exemplo.pt', false);
  v_atelier_owner uuid := (select id from auth.users where email = lower(coalesce(
    nullif(current_setting('seed.owner_email', true), ''), 'ceo@atelieratlantico.pt')));
  v_agro_owner uuid := (select id from auth.users where email = lower(coalesce(
    nullif(current_setting('seed.owner_email', true), ''), 'ceo@agropascoa.pt')));
begin
  if v_atelier_owner is null or v_agro_owner is null then
    raise exception 'Owner das lojas de exemplo não encontrado em auth.users';
  end if;
  if exists (select 1 from public.stores where lower(slug) in ('atelieratlantico', 'agropascoa')) then
    raise exception 'As lojas de exemplo já existem';
  end if;
  -- ---------------------------------------------------------------- Atelier Atlântico
  v_atelier := private.provision_store('Atelier Atlântico', 'AtelierAtlantico', v_atelier_owner);
  update public.stores set
    status = 'active', billing_status = 'active', trial_ends_at = null, legal_name = 'Atelier Atlântico, Lda.', nif = '509999990',
    email = 'ola@atelieratlantico.pt', phone = '+351 210 998 877',
    address = '{"line1":"Avenida da Liberdade, 182","postal_code":"1250-146","city":"Lisboa","country":"PT"}',
    settings = '{"vertical":"moda","palette":"esmeralda","font":"moderno","image_aspect":"retrato","tagline":"Elegância Atlântica. Raízes Artesanais.","hero_text":"Vestuário, calçado e peças para a casa feitos por artesãos portugueses, em séries pequenas e materiais naturais.","free_shipping_banner":"Envio grátis em compras superiores a 50€ | Entregas CTT 24h","instagram_url":"https://instagram.com/atelieratlantico"}'
  where id = v_atelier;

  insert into public.store_domains (store_id, hostname, is_primary)
  values (v_atelier, 'atelieratlantico.pt', true);   -- por verificar

  insert into public.categories (store_id, slug, name, position) values (v_atelier, 'vestuario', 'Vestuário', 1) returning id into v_cat_vest;
  insert into public.categories (store_id, slug, name, position) values (v_atelier, 'calcado', 'Calçado', 2) returning id into v_cat_calc;
  insert into public.categories (store_id, slug, name, position) values (v_atelier, 'acessorios', 'Acessórios', 3) returning id into v_cat_aces;
  insert into public.categories (store_id, slug, name, position) values (v_atelier, 'ceramica-casa', 'Cerâmica & Casa', 4) returning id into v_cat_casa;

  for r in select * from (values
    ('casaco-la-merino', 'Casaco de Lã Merino', 'Atelier Atlântico · Guarda', v_cat_vest,
     'Lã 100% natural fiada na Serra da Estrela com corte contemporâneo e botões de osso reciclado.',
     14900, 18900, 1800, 'AT-MER', array['S','M','L','XL'], array[4,6,5,3],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuAWacOxUahZMPdmvdtq1L3NiU1NeLuy5nEgm7XKp8yPrXPYGiYcFiUuMo5W9B6v8Ivn44nJHsDDy5-nqfUkNuQCxl5lVJlx3TINPS4DVKsPlrYfwB_euXNDI75xPOurDipSntYoKTcmU3EI41bEue1hrc-XhvIJsmXiZ4S64k-dSBu-YsDbZ5isXSo4tfRnXvl2xh8gcuZiND_IKxAwidisDlWET8IPKvEN_uEXxMFEX3gim4eGa2PoMQ'),
    ('camisa-linho-atlantico', 'Camisa Linho Atlântico', 'Atelier Atlântico · Guimarães', v_cat_vest,
     'Tecido pré-lavado que ganha maciez e nobreza com o uso diário. Gola desestruturada moderna.',
     7500, 9500, 300, 'AT-LIN', array['S','M','L','XL'], array[8,10,10,6],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuDMwEIaf_u_rc4c98X6eJNhSzbtGNZt9cZhZnGZFVNz5rlLkR_16BYZ668soZuZvIcTg7UPEuQHTaZcnfvam2QUzcx75O4INuUHaUFC-5a3qRDgU9WWMbjvwNkoPxMmg-OXn3OAGOm7XUctbnCbSlUDK7J4i829gVzgQw_fHzu_-PWE3lk9NDGfW3SGiQnecp5DxP6lvBzJhALon-YF-T3QuhXiYdtqxDT0Q7Dbs9osYpmN7gR3C9fOfg'),
    ('botas-artesanais-couro', 'Botas Artesanais Couro', 'S. João da Madeira', v_cat_calc,
     'Couro curtido de forma vegetal sem metais pesados. Sola de borracha vulcanizada antiderrapante.',
     18000, null, 1400, 'AT-BOT', array['40','41','42','43'], array[1,1,1,0],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuDowJngRiboH4rJnOWMpwQA8rVN_YigGGgO4F_YbpLwh1ZJB2Y4UsdOWU_phnEfACIh3RRSxcryZAKwA87pkKQ-HC21Ctc9do4g-6RVDFTFBLb9zp9CNujUC6PR2ST5QOUNQPYpMJSkBN06T1Cfwk66oFAU9dx9rGhS9K1swReUjhH6t-hT7jht0ENHkqhk-f--3M_NsWCwRGLH1su2q9ZraeRWGRVO_Hv1Gd2OE1C_DgcG48MrT9wj8Q'),
    ('jarra-ceramica-vidrada', 'Jarra Cerâmica Vidrada', 'Caldas da Rainha', v_cat_casa,
     'Modelada manualmente em roda de oleiro com vidrado reativo único em cada exemplar.',
     4200, null, 900, 'AT-JAR', array['Único'], array[12],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuCbnSz0ns8Vn2gcV4y-e-M3XaiEVofrePpbAa7jf2ep1rbfNzmOQLHn06WwGhnrQAsyiAZphqocHBbTbyOvvKRtwKU1h21mQT3EbB2Q7p0F1bWC78PSZbZ3pfZLfIYdsRm0ttUxU4Tvn7Fu_awbsS45KV7eEeChrj1mLSBXkNCAtXGMHUaNKCVuWQjcfP_LqcH_mOlGo5mhfsPq9OW_29jq5QorAniLh7rjeO5m1z8fQdrPGOuHJsUCZQ'),
    ('manta-bordada-tradicional', 'Manta Bordada Tradicional', 'Mértola · Alentejo', v_cat_casa,
     'Tecida em teares manuais de madeira centenários. Dimensão confortável de 140x200 cm.',
     8900, null, 1600, 'AT-MAN', array['140x200'], array[7],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuCtho_Ke2-KODKwhqt4Ck3DoEqoozx91WCIZeok05BueJYfaJraMIrZn3zO5n-jWTJNdZO7lhM_-d4LtQdx2R6yvDUN7f5d8CYI_dXIDfq2JGfzhvAtItboeAJ2VV-DGusT0e490sDfVgnAcQLKp66dv0yqCDneKRcdxYDh3S3PDPn2_MgZJBUt9o5X786i6g84vedN0YX2JRoZCj_O7UyP8Ag1NN15WlLOtDj4SGxFegm6BHGzBr3Teg'),
    ('mochila-urbana-impermeavel', 'Mochila Urbana Impermeável', 'Porto Design Lab', v_cat_aces,
     'Lona reciclada repelente de água com compartimento almofadado para portátil até 16".',
     11000, null, 900, 'AT-MOC', array['Único'], array[0],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuAIHrn2wA4bkBM4yyK750SZKjZK17XevjC4zww4E6k_1zrV01-gsnUsoVS00wAzKLVwqZwigv5N2wwMX5S0ZOM08RQNxJ59JaYKmAML2Kw_WnI1nDWKEeB57cVf00sZ1wMlInTx0EHUSWDFHJG9bK-qz5-o2lHv76JmITiYXeyhTuWw0K22y7PtsuwB_sKgOr9lPHjY8Jz1zvAroZ4I7lGXVUQ-1ufpeb4NA_1xWklmKc0UQFePiYcSjg'),
    ('cinto-couro-artesanal', 'Cinto em Couro Artesanal', 'Acessórios · Couro Curtido Vegetal', v_cat_aces,
     'Couro curtido vegetal com fivela em latão escovado. Acabamento manual.',
     3900, null, 250, 'AT-CIN', array['90','100','110'], array[5,5,5],
     'https://lh3.googleusercontent.com/aida-public/AB6AXuDuoFgvIDec8GfeHzw8M6uiXce17UDCkaKguhDMukNrMEJUBZSVMvX2E07Qh-gwQzJae2nsrCAoP9dcY7WP5WuDMHV1JvTAxW8KCG8FitYG2v5dm1CMoJRiOP7i_bKFXv-iSLVJVHGq99i3B8K0amWp2ytxiy9KBzGf9T-XklVZoRsvwhPvZGR_oR1pwSvMPvGu4jm4H-KKkZp6F1ft5md8Sip_aVhDJkbZBsdDZNXxdxfofcSImBPZSg')
  ) as p (slug, name, brand, category_id, description, price, compare_at, weight, sku, sizes, stocks, image)
  loop
    insert into public.products (store_id, category_id, slug, name, brand, description, status, published_at)
    values (v_atelier, r.category_id, r.slug, r.name, r.brand, r.description, 'active', now())
    returning id into v_prod;

    insert into public.product_images (store_id, product_id, storage_path, alt)
    values (v_atelier, v_prod, r.image, r.name);

    for i in 1 .. array_length(r.sizes, 1) loop
      with v as (
        insert into public.product_variants (store_id, product_id, sku, options, price_cents,
                                             compare_at_price_cents, weight_g, position)
        values (v_atelier, v_prod, r.sku || '-' || r.sizes[i], jsonb_build_object('Tamanho', r.sizes[i]),
                r.price, r.compare_at, r.weight, i)
        returning id)
      insert into public.inventory_movements (store_id, variant_id, reason, quantity, note)
      select v_atelier, v.id, 'restock', r.stocks[i], 'Stock inicial' from v where r.stocks[i] > 0;
    end loop;
  end loop;

  -- Portes (zonas criadas por provision_store)
  for r in select z.id, z.name from public.shipping_zones z where z.store_id = v_atelier loop
    if r.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_atelier, r.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 590, 5000, 1, 1, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_atelier, r.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky 24h', true, 450, 5000, 1, 2, 2);
    elsif r.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days) values
        (v_atelier, r.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 990, 10000, 2, 4);
    elsif r.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_atelier, r.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    else
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_atelier, r.id, 'ctt', 'ems_internacional', 'CTT EMS Internacional', 2490, 5, 12);
    end if;
  end loop;

  insert into public.coupons (store_id, code, type, value) values
    (v_atelier, 'BEMVINDO10', 'percent', 1000),
    (v_atelier, 'ATLANTICO10', 'percent', 1000),
    (v_atelier, 'PORTESGRATIS', 'free_shipping', 0);

  insert into public.store_integrations (store_id, provider, mode, config) values
    (v_atelier, 'stripe', 'test', '{}'),
    (v_atelier, 'ifthenpay', 'test', '{"mb_entity":"21245"}'),
    (v_atelier, 'moloni', 'test', '{}'),
    (v_atelier, 'ctt', 'test', '{}');

  -- ---------------------------------------------------------------- AgroPascoa
  v_agro := private.provision_store('AgroPascoa', 'AgroPascoa', v_agro_owner);
  update public.stores set status = 'active', billing_status = 'active', trial_ends_at = null, email = 'geral@agropascoa.pt',
    settings = '{"vertical":"alimentar","palette":"oliva","font":"elegante","image_aspect":"quadrado","tagline":"Sabores da Páscoa, direto do produtor.","hero_text":"Cabazes, amêndoas e doçaria tradicional de produtores portugueses, embalados à mão e enviados frescos.","free_shipping_banner":"Encomende até quinta-feira para receber antes da Páscoa"}'
  where id = v_agro;
  insert into public.categories (store_id, slug, name) values (v_agro, 'cabazes', 'Cabazes de Páscoa')
    returning id into v_cat_cabaz;
  insert into public.products (store_id, category_id, slug, name, description, tax_class, status, published_at)
  values (v_agro, v_cat_cabaz, 'cabaz-tradicional', 'Cabaz Tradicional de Páscoa',
          'Folar, amêndoas e queijo da região.', 'reduced', 'active', now())
  returning id into v_prod;
  with v as (
    insert into public.product_variants (store_id, product_id, sku, price_cents, weight_g)
    values (v_agro, v_prod, 'AP-CAB-1', 3490, 2500) returning id)
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note)
  select v_agro, id, 'restock', 40, 'Stock inicial' from v;

  select id into v_zone from public.shipping_zones where store_id = v_agro and name = 'Portugal Continental';
  insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days)
  values (v_agro, v_zone, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 690, 1, 1);

  -- ---------------------------------------------------------------- Cliente (só com as contas de teste)
  if exists (select 1 from auth.users where id = 'a0000000-0000-4000-8000-000000000004') then
  insert into public.customers (store_id, user_id, email, first_name, last_name, phone, nif)
  values (v_atelier, 'a0000000-0000-4000-8000-000000000004', 'cliente@exemplo.pt', 'Miguel', 'Costa Alves',
          '+351912345678', '234891002');
  insert into public.addresses (store_id, customer_id, first_name, last_name, line1, line2, postal_code, city,
                                district, is_default_shipping, is_default_billing)
  select v_atelier, c.id, 'Miguel', 'Costa Alves', 'Avenida da Liberdade, nº 182', '3º Esquerdo', '1250-146',
         'Lisboa', 'Lisboa', true, true
  from public.customers c where c.email = 'cliente@exemplo.pt' and c.store_id = v_atelier;
  end if;
end $$;
