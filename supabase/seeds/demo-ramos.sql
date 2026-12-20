-- =============================================================================
-- Lojas de teste, uma por ramo de atividade (lib/verticals.ts), para ver como ficam.
-- Fotografias: Unsplash (licença gratuita). Marcadas como lojas internas (internal = true, settings.demo_ramo = true).
-- Owner: a conta definida em seed.owner_email, p. ex.:
--   select set_config('seed.owner_email', 'eu@exemplo.pt', false);
-- Remover (a base de dados não permite DELETE físico):
--   update public.stores set deleted_at = now() where settings ? 'demo_ramo' and deleted_at is null;
-- =============================================================================
do $$
declare
  v_owner uuid := (select id from auth.users where email = lower(current_setting('seed.owner_email', true)));
  v_store uuid; v_prod uuid; v_var uuid; v_cats uuid[]; v_cat uuid; z record;
begin
  if v_owner is null then raise exception 'Defina seed.owner_email com uma conta existente'; end if;


  -- ------------------------------------------------------------------ moda: Linha Norte
  if not exists (select 1 from public.stores where lower(slug) = 'demo-moda') then
  v_store := private.provision_store('Linha Norte', 'demo-moda', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Linha Norte, Lda.', nif = '510000002',
    email = 'ola@demo-moda.exemplo.pt', address = '{"line1": "Rua de Cedofeita, 210", "postal_code": "4050-253", "city": "Porto", "country": "PT"}',
    settings = '{"vertical": "moda", "palette": "esmeralda", "font": "moderno", "image_aspect": "retrato", "tagline": "Peças intemporais, feitas para durar.", "hero_text": "Coleções cápsula desenhadas no Porto e produzidas em pequenas séries com tecidos naturais.", "free_shipping_banner": "Envio grátis acima de 60€ · Trocas grátis em 30 dias", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'novidades', 'Novidades', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'vestuario', 'Vestuário', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'calcado', 'Calçado', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'acessorios', 'Acessórios', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'poncho-croche-natural', 'Poncho de Croché Natural', 'Linha Norte', 'Poncho leve em algodão orgânico tricotado à mão, com franjas e decote em V.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=1000&q=80&auto=format&fit=crop', 'Poncho de Croché Natural');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-1PDC-1', '{"Tamanho": "Único"}'::jsonb, 5900, null, 400, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'blusao-pele-preto', 'Blusão Motard em Pele', 'Linha Norte', 'Pele de cordeiro curtida em Portugal, fechos metálicos e forro em viscose.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=1000&q=80&auto=format&fit=crop', 'Blusão Motard em Pele');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-2BME-1', '{"Tamanho": "S"}'::jsonb, 18900, 23900, 1400, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 4, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-2BME-2', '{"Tamanho": "M"}'::jsonb, 18900, 23900, 1400, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 4, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-2BME-3', '{"Tamanho": "L"}'::jsonb, 18900, 23900, 1400, 3) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 4, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-2BME-4', '{"Tamanho": "XL"}'::jsonb, 18900, 23900, 1400, 4) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'bomber-terracota', 'Bomber Terracota', 'Linha Norte', 'Blusão bomber em cetim mate com punhos canelados. Novidade da estação.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=1000&q=80&auto=format&fit=crop', 'Bomber Terracota');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-3BT-1', '{"Tamanho": "S"}'::jsonb, 7900, null, 700, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 6, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-3BT-2', '{"Tamanho": "M"}'::jsonb, 7900, null, 700, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 6, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-3BT-3', '{"Tamanho": "L"}'::jsonb, 7900, null, 700, 3) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'calca-jogger-rosa', 'Calça Jogger em Lyocell', 'Linha Norte', 'Fluida e fresca, com cintura elástica e punhos franzidos.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=1000&q=80&auto=format&fit=crop', 'Calça Jogger em Lyocell');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-4CJE-1', '{"Tamanho": "XS"}'::jsonb, 4900, 6500, 350, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 8, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-4CJE-2', '{"Tamanho": "S"}'::jsonb, 4900, 6500, 350, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 8, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-4CJE-3', '{"Tamanho": "M"}'::jsonb, 4900, 6500, 350, 3) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 8, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'MOD-4CJE-4', '{"Tamanho": "L"}'::jsonb, 4900, 6500, 350, 4) returning id into v_var;
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ alimentar: Despensa do Douro
  if not exists (select 1 from public.stores where lower(slug) = 'demo-alimentar') then
  v_store := private.provision_store('Despensa do Douro', 'demo-alimentar', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Despensa do Douro, Lda.', nif = '510373119',
    email = 'ola@demo-alimentar.exemplo.pt', address = '{"line1": "Avenida do Douro, 45", "postal_code": "5050-237", "city": "Peso da Régua", "country": "PT"}',
    settings = '{"vertical": "alimentar", "palette": "oliva", "font": "elegante", "image_aspect": "quadrado", "tagline": "Do produtor para a sua mesa.", "hero_text": "Azeite, queijos e mercearia fina de pequenos produtores do Douro e de Trás-os-Montes.", "free_shipping_banner": "Encomendas até às 12h saem no próprio dia", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'mercearia', 'Mercearia', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'bebidas', 'Bebidas', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'doces-e-compotas', 'Doces e compotas', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'cabazes', 'Cabazes', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'azeite-virgem-extra', 'Azeite Virgem Extra 750 ml', 'Quinta do Vale', 'Azeite de colheita precoce, frutado verde intenso, extraído a frio.', 'reduced'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=1000&q=80&auto=format&fit=crop', 'Azeite Virgem Extra 750 ml');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ALI-1AVE-1', '{}'::jsonb, 1290, null, 1100, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 60, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'queijo-cabra-curado', 'Queijo de Cabra Curado', 'Queijaria da Serra', 'Curado 60 dias, pasta semidura e sabor amanteigado. Peça de cerca de 500 g.', 'reduced'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=1000&q=80&auto=format&fit=crop', 'Queijo de Cabra Curado');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ALI-2QDC-1', '{}'::jsonb, 1490, null, 550, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'cafe-grao-douro', 'Café em Grão Lote Douro', 'Torrefação Régua', 'Blend 100% arábica de torra média, notas de chocolate e frutos secos.', 'normal'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1447933601403-0c6688de566e?w=1000&q=80&auto=format&fit=crop', 'Café em Grão Lote Douro');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ALI-3CEG-1', '{"Peso": "250 g"}'::jsonb, 990, 1190, 1050, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 40, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ALI-3CEG-2', '{"Peso": "1 kg"}'::jsonb, 990, 1190, 1050, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 40, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'bombons-sortidos', 'Caixa de Bombons Artesanais', 'Despensa do Douro', 'Doze bombons de chocolate negro e de leite, recheios de vinho do Porto e amêndoa.', 'normal'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1599599810769-bcde5a160d32?w=1000&q=80&auto=format&fit=crop', 'Caixa de Bombons Artesanais');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ALI-4CDB-1', '{}'::jsonb, 1650, null, 300, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 30, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ beleza: Flor de Sal Cosmética
  if not exists (select 1 from public.stores where lower(slug) = 'demo-beleza') then
  v_store := private.provision_store('Flor de Sal Cosmética', 'demo-beleza', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Flor de Sal Cosmética, Lda.', nif = '510746225',
    email = 'ola@demo-beleza.exemplo.pt', address = '{"line1": "Rua de Viana do Castelo, 12", "postal_code": "3810-064", "city": "Aveiro", "country": "PT"}',
    settings = '{"vertical": "beleza", "palette": "rosa", "font": "elegante", "image_aspect": "quadrado", "tagline": "Cosmética limpa com sal marinho português.", "hero_text": "Fórmulas veganas com sal de Aveiro e óleos botânicos, testadas dermatologicamente.", "free_shipping_banner": "Amostra grátis em todas as encomendas", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'rosto', 'Rosto', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'corpo', 'Corpo', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'cabelo', 'Cabelo', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'maquilhagem', 'Maquilhagem', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'serum-facial-vitamina-c', 'Sérum Facial Vitamina C', 'Flor de Sal', 'Sérum iluminador com 15% de vitamina C e ácido hialurónico. 30 ml.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1617897903246-719242758050?w=1000&q=80&auto=format&fit=crop', 'Sérum Facial Vitamina C');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-1SFV-1', '{}'::jsonb, 2990, null, 120, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 35, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'champo-condicionador', 'Duo Champô e Condicionador', 'Flor de Sal', 'Limpeza suave sem sulfatos, para todos os tipos de cabelo. 2 × 250 ml.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1631729371254-42c2892f0e6e?w=1000&q=80&auto=format&fit=crop', 'Duo Champô e Condicionador');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-2DCE-1', '{}'::jsonb, 2450, 2900, 600, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'kit-maquilhagem-nude', 'Kit Maquilhagem Nude', 'Flor de Sal', 'Pó compacto, batom, máscara de pestanas e dois pincéis numa bolsa de algodão.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=1000&q=80&auto=format&fit=crop', 'Kit Maquilhagem Nude');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-3KMN-1', '{"Tom": "Claro"}'::jsonb, 3900, null, 350, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 10, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-3KMN-2', '{"Tom": "Médio"}'::jsonb, 3900, null, 350, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 10, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-3KMN-3', '{"Tom": "Escuro"}'::jsonb, 3900, null, 350, 3) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'locao-corporal', 'Loção Corporal Hidratante', 'Flor de Sal', 'Textura leve que absorve depressa, com manteiga de karité e sal marinho. 200 ml.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=1000&q=80&auto=format&fit=crop', 'Loção Corporal Hidratante');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BEL-4LCH-1', '{}'::jsonb, 1690, null, 250, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 40, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ casa: Casa Clara
  if not exists (select 1 from public.stores where lower(slug) = 'demo-casa') then
  v_store := private.provision_store('Casa Clara', 'demo-casa', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Casa Clara, Lda.', nif = '511119330',
    email = 'ola@demo-casa.exemplo.pt', address = '{"line1": "Rua da Escola Politécnica, 92", "postal_code": "1200-370", "city": "Lisboa", "country": "PT"}',
    settings = '{"vertical": "casa", "palette": "terracota", "font": "elegante", "image_aspect": "quadrado", "tagline": "Casas serenas, peças com alma.", "hero_text": "Mobiliário, iluminação e têxteis de design escandinavo e mediterrânico para todos os espaços.", "free_shipping_banner": "Montagem grátis em Lisboa e Porto", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'decoracao', 'Decoração', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'mesa-e-cozinha', 'Mesa e cozinha', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'texteis', 'Têxteis', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'iluminacao', 'Iluminação', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'sofa-veludo-verde', 'Sofá de Veludo Verde 3 Lugares', 'Casa Clara', 'Estrutura em madeira maciça, assento em espuma de alta densidade e pés em carvalho.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=1000&q=80&auto=format&fit=crop', 'Sofá de Veludo Verde 3 Lugares');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CAS-1SDV-1', '{}'::jsonb, 89000, 99000, 45000, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 3, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'candeeiro-pe-industrial', 'Candeeiro de Pé Industrial', 'Casa Clara', 'Metal pintado com braço articulado. Casquilho E27.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=1000&q=80&auto=format&fit=crop', 'Candeeiro de Pé Industrial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CAS-2CDP-1', '{"Cor": "Grafite"}'::jsonb, 12900, null, 5200, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 9, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CAS-2CDP-2', '{"Cor": "Branco"}'::jsonb, 12900, null, 5200, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 9, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'jarra-ceramica-branca', 'Jarra de Cerâmica Mate', 'Casa Clara', 'Cerâmica vidrada à mão, 35 cm de altura.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?w=1000&q=80&auto=format&fit=crop', 'Jarra de Cerâmica Mate');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CAS-3JDC-1', '{}'::jsonb, 4900, null, 1800, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 14, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'almofada-penas', 'Almofada de Penas 50×70', 'Casa Clara', 'Enchimento de pena e penugem de pato, capa em percal 100% algodão.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?w=1000&q=80&auto=format&fit=crop', 'Almofada de Penas 50×70');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CAS-4ADP-1', '{}'::jsonb, 3490, null, 900, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ eletronica: Volt Tech
  if not exists (select 1 from public.stores where lower(slug) = 'demo-eletronica') then
  v_store := private.provision_store('Volt Tech', 'demo-eletronica', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Volt Tech, Lda.', nif = '511492448',
    email = 'ola@demo-eletronica.exemplo.pt', address = '{"line1": "Avenida da Liberdade, 540", "postal_code": "4710-228", "city": "Braga", "country": "PT"}',
    settings = '{"vertical": "eletronica", "palette": "oceano", "font": "tecnico", "image_aspect": "quadrado", "tagline": "Tecnologia que simplifica o seu dia.", "hero_text": "Áudio, wearables e computadores com garantia de 3 anos e apoio técnico em português.", "free_shipping_banner": "Garantia de 3 anos em todos os produtos", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'smartphones', 'Smartphones', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'computadores', 'Computadores', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'audio', 'Áudio', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'acessorios', 'Acessórios', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'auscultadores-bluetooth', 'Auscultadores Bluetooth ANC', 'Volt', 'Cancelamento ativo de ruído, 40 h de autonomia e carregamento rápido USB-C.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=1000&q=80&auto=format&fit=crop', 'Auscultadores Bluetooth ANC');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-1ABA-1', '{"Cor": "Preto"}'::jsonb, 12900, 15900, 300, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 15, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-1ABA-2', '{"Cor": "Branco"}'::jsonb, 12900, 15900, 300, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 15, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'smartwatch-fit', 'Smartwatch Fit 2', 'Volt', 'Ecrã AMOLED, GPS, monitorização de sono e 10 dias de bateria.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1000&q=80&auto=format&fit=crop', 'Smartwatch Fit 2');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-2SF2-1', '{"Cor": "Branco"}'::jsonb, 14900, null, 80, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-2SF2-2', '{"Cor": "Preto"}'::jsonb, 14900, null, 80, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'portatil-14-pro', 'Portátil 14" Pro', 'Volt', 'Processador de 8 núcleos, 16 GB de RAM, SSD de 512 GB e ecrã 2,8K.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=1000&q=80&auto=format&fit=crop', 'Portátil 14" Pro');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-3P1P-1', '{"Armazenamento": "512 GB"}'::jsonb, 89900, null, 1400, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-3P1P-2', '{"Armazenamento": "1 TB"}'::jsonb, 89900, null, 1400, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'auriculares-true-wireless', 'Auriculares True Wireless', 'Volt', 'Som equilibrado, resistência IPX5 e estojo com 28 h de carga.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1606220588913-b3aacb4d2f46?w=1000&q=80&auto=format&fit=crop', 'Auriculares True Wireless');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ELE-4ATW-1', '{}'::jsonb, 4990, null, 60, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 30, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ desporto: Ritmo Sport
  if not exists (select 1 from public.stores where lower(slug) = 'demo-desporto') then
  v_store := private.provision_store('Ritmo Sport', 'demo-desporto', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Ritmo Sport, Lda.', nif = '511865554',
    email = 'ola@demo-desporto.exemplo.pt', address = '{"line1": "Rua Ferreira Borges, 33", "postal_code": "3000-150", "city": "Coimbra", "country": "PT"}',
    settings = '{"vertical": "desporto", "palette": "turquesa", "font": "tecnico", "image_aspect": "quadrado", "tagline": "Mexa-se ao seu ritmo.", "hero_text": "Equipamento de treino, yoga e ciclismo escolhido por atletas, para todos os níveis.", "free_shipping_banner": "Envio grátis acima de 50€", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'vestuario', 'Vestuário', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'calcado', 'Calçado', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'equipamento', 'Equipamento', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'acessorios', 'Acessórios', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'tapete-yoga-pro', 'Tapete de Yoga Pro 6 mm', 'Ritmo', 'Borracha natural antiderrapante, 183 × 61 cm, com alça de transporte.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?w=1000&q=80&auto=format&fit=crop', 'Tapete de Yoga Pro 6 mm');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-1TDY-1', '{"Cor": "Verde-água"}'::jsonb, 3990, null, 1800, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-1TDY-2', '{"Cor": "Cinzento"}'::jsonb, 3990, null, 1800, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-1TDY-3', '{"Cor": "Lilás"}'::jsonb, 3990, null, 1800, 3) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'bicicleta-urbana', 'Bicicleta Urbana Single Speed', 'Ritmo', 'Quadro em aço cromoly, travões em V e pneus 700×28c.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=1000&q=80&auto=format&fit=crop', 'Bicicleta Urbana Single Speed');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-2BUS-1', '{"Tamanho": "S"}'::jsonb, 44900, 49900, 11000, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 4, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-2BUS-2', '{"Tamanho": "M"}'::jsonb, 44900, 49900, 11000, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 4, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-2BUS-3', '{"Tamanho": "L"}'::jsonb, 44900, 49900, 11000, 3) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'halteres-hexagonais', 'Par de Halteres Hexagonais', 'Ritmo', 'Ferro revestido a borracha, pega ergonómica cromada.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1576678927484-cc907957088c?w=1000&q=80&auto=format&fit=crop', 'Par de Halteres Hexagonais');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-3PDH-1', '{"Peso": "2 × 5 kg"}'::jsonb, 3490, null, 10000, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-3PDH-2', '{"Peso": "2 × 10 kg"}'::jsonb, 3490, null, 10000, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'sapatilhas-running', 'Sapatilhas de Corrida Leve', 'Ritmo', 'Malha respirável, sola de espuma reativa e 230 g por pé.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1491553895911-0055eca6402d?w=1000&q=80&auto=format&fit=crop', 'Sapatilhas de Corrida Leve');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-1', '{"Tamanho": "39"}'::jsonb, 8990, null, 700, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-2', '{"Tamanho": "40"}'::jsonb, 8990, null, 700, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-3', '{"Tamanho": "41"}'::jsonb, 8990, null, 700, 3) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-4', '{"Tamanho": "42"}'::jsonb, 8990, null, 700, 4) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-5', '{"Tamanho": "43"}'::jsonb, 8990, null, 700, 5) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 5, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'DES-4SDC-6', '{"Tamanho": "44"}'::jsonb, 8990, null, 700, 6) returning id into v_var;
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ criancas: Pequenos Passos
  if not exists (select 1 from public.stores where lower(slug) = 'demo-criancas') then
  v_store := private.provision_store('Pequenos Passos', 'demo-criancas', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Pequenos Passos, Lda.', nif = '512238669',
    email = 'ola@demo-criancas.exemplo.pt', address = '{"line1": "Rua Barão de Viamonte, 7", "postal_code": "2400-118", "city": "Leiria", "country": "PT"}',
    settings = '{"vertical": "criancas", "palette": "oceano", "font": "amigavel", "image_aspect": "quadrado", "tagline": "Crescer a brincar.", "hero_text": "Roupa, brinquedos de madeira e puericultura escolhidos com carinho, seguros e certificados CE.", "free_shipping_banner": "Embrulho para oferta grátis", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'roupa', 'Roupa', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'brinquedos', 'Brinquedos', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'puericultura', 'Puericultura', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'quarto', 'Quarto', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'comboio-madeira', 'Comboio de Madeira com Carris', 'Pequenos Passos', 'Conjunto de 40 peças em madeira de faia com tintas à base de água. +3 anos.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1596461404969-9ae70f2830c1?w=1000&q=80&auto=format&fit=crop', 'Comboio de Madeira com Carris');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-1CDM-1', '{}'::jsonb, 4490, null, 1600, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 15, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'macacao-urso', 'Macacão Polar Ursinho', 'Pequenos Passos', 'Polar macio com capuz de orelhas e fecho de correr protegido.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1522771930-78848d9293e8?w=1000&q=80&auto=format&fit=crop', 'Macacão Polar Ursinho');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-2MPU-1', '{"Idade": "0-3 meses"}'::jsonb, 2990, 3490, 250, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 10, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-2MPU-2', '{"Idade": "3-6 meses"}'::jsonb, 2990, 3490, 250, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 10, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-2MPU-3', '{"Idade": "6-12 meses"}'::jsonb, 2990, 3490, 250, 3) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'kit-brinquedos-classicos', 'Caixa de Brinquedos Clássicos', 'Pequenos Passos', 'Blocos, peões e carrinhos coloridos numa caixa de cartão reciclado. +3 anos.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1545558014-8692077e9b5c?w=1000&q=80&auto=format&fit=crop', 'Caixa de Brinquedos Clássicos');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-3CDB-1', '{}'::jsonb, 3290, null, 1200, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'robo-lata-vintage', 'Robô de Corda Vintage', 'Pequenos Passos', 'Robô em metal com mecanismo de corda. Decoração de quarto, +8 anos.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1563396983906-b3795482a59a?w=1000&q=80&auto=format&fit=crop', 'Robô de Corda Vintage');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'CRI-4RDC-1', '{}'::jsonb, 1990, null, 300, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 18, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ animais: Patas & Bigodes
  if not exists (select 1 from public.stores where lower(slug) = 'demo-animais') then
  v_store := private.provision_store('Patas & Bigodes', 'demo-animais', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Patas & Bigodes, Lda.', nif = '512611777',
    email = 'ola@demo-animais.exemplo.pt', address = '{"line1": "Avenida Luísa Todi, 280", "postal_code": "2900-063", "city": "Setúbal", "country": "PT"}',
    settings = '{"vertical": "animais", "palette": "dourado", "font": "amigavel", "image_aspect": "quadrado", "tagline": "Tudo para quem tem quatro patas.", "hero_text": "Alimentação, acessórios e brinquedos para cães e gatos, escolhidos com veterinários.", "free_shipping_banner": "Envio grátis em sacos de ração acima de 10 kg", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'caes', 'Cães', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'gatos', 'Gatos', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'alimentacao', 'Alimentação', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'acessorios', 'Acessórios', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'camisola-cao', 'Camisola com Capuz para Cão', 'Patas & Bigodes', 'Algodão cardado macio, abertura para trela. Lavável à máquina.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=1000&q=80&auto=format&fit=crop', 'Camisola com Capuz para Cão');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-1CCC-1', '{"Tamanho": "XS"}'::jsonb, 1990, null, 150, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-1CCC-2', '{"Tamanho": "S"}'::jsonb, 1990, null, 150, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-1CCC-3', '{"Tamanho": "M"}'::jsonb, 1990, null, 150, 3) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-1CCC-4', '{"Tamanho": "L"}'::jsonb, 1990, null, 150, 4) returning id into v_var;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'comedouro-ceramica', 'Comedouro de Cerâmica Antiderrapante', 'Patas & Bigodes', 'Base em silicone, 750 ml, apto para máquina de lavar loiça.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1589924691995-400dc9ecc119?w=1000&q=80&auto=format&fit=crop', 'Comedouro de Cerâmica Antiderrapante');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-2CDC-1', '{"Cor": "Azul"}'::jsonb, 1490, null, 900, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-2CDC-2', '{"Cor": "Branco"}'::jsonb, 1490, null, 900, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'biscoitos-osso', 'Biscoitos de Treino em Osso', 'Patas & Bigodes', 'Snacks com frango e batata-doce, sem cereais. Saco de 400 g.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1568640347023-a616a30bc3bd?w=1000&q=80&auto=format&fit=crop', 'Biscoitos de Treino em Osso');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-3BDT-1', '{}'::jsonb, 690, 890, 420, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 50, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'arranhador-sisal', 'Arranhador de Sisal', 'Patas & Bigodes', 'Coluna em sisal natural com base estável, 50 cm de altura.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1545249390-6bdfa286032f?w=1000&q=80&auto=format&fit=crop', 'Arranhador de Sisal');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ANI-4ADS-1', '{}'::jsonb, 2490, null, 2500, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 9, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ saude: Erva Viva
  if not exists (select 1 from public.stores where lower(slug) = 'demo-saude') then
  v_store := private.provision_store('Erva Viva', 'demo-saude', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Erva Viva, Lda.', nif = '512984883',
    email = 'ola@demo-saude.exemplo.pt', address = '{"line1": "Rua de Santo António, 61", "postal_code": "8000-138", "city": "Faro", "country": "PT"}',
    settings = '{"vertical": "saude", "palette": "turquesa", "font": "moderno", "image_aspect": "quadrado", "tagline": "Bem-estar ao natural.", "hero_text": "Aromaterapia, cosmética natural e rituais de relaxamento com plantas do Algarve.", "free_shipping_banner": "Envio grátis acima de 35€", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'suplementos', 'Suplementos', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'cuidados-pessoais', 'Cuidados pessoais', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'bem-estar', 'Bem-estar', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'natural', 'Natural', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'sabonete-lavanda', 'Sabonetes Artesanais de Lavanda', 'Erva Viva', 'Três sabonetes saponificados a frio com azeite e lavanda biológica.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1600857544200-b2f666a9a2ec?w=1000&q=80&auto=format&fit=crop', 'Sabonetes Artesanais de Lavanda');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'SAU-1SAD-1', '{}'::jsonb, 1290, null, 350, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 40, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'oleo-essencial-alecrim', 'Óleo Essencial de Alecrim 10 ml', 'Erva Viva', 'Óleo 100% puro, destilado a vapor. Para difusor ou diluído em óleo vegetal.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=1000&q=80&auto=format&fit=crop', 'Óleo Essencial de Alecrim 10 ml');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'SAU-2ÓED-1', '{}'::jsonb, 990, null, 60, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 35, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'kit-aromaterapia', 'Kit de Aromaterapia Relax', 'Erva Viva', 'Lavanda, laranja-doce e eucalipto com guia de utilização. 3 × 10 ml.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1556760544-74068565f05c?w=1000&q=80&auto=format&fit=crop', 'Kit de Aromaterapia Relax');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'SAU-3KDA-1', '{}'::jsonb, 2490, 2990, 250, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'oleo-massagem', 'Óleo de Massagem Relaxante', 'Erva Viva', 'Base de amêndoa-doce e jojoba com óleos essenciais calmantes. 100 ml.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=1000&q=80&auto=format&fit=crop', 'Óleo de Massagem Relaxante');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'SAU-4ÓDM-1', '{}'::jsonb, 1690, null, 180, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ livros: Página Solta
  if not exists (select 1 from public.stores where lower(slug) = 'demo-livros') then
  v_store := private.provision_store('Página Solta', 'demo-livros', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Página Solta, Lda.', nif = '513357998',
    email = 'ola@demo-livros.exemplo.pt', address = '{"line1": "Rua 5 de Outubro, 18", "postal_code": "7000-506", "city": "Évora", "country": "PT"}',
    settings = '{"vertical": "livros", "palette": "vinho", "font": "elegante", "image_aspect": "retrato", "tagline": "Histórias para levar consigo.", "hero_text": "Livraria independente com edições cuidadas, papelaria de autor e material de arte.", "free_shipping_banner": "Portes grátis em livros acima de 25€", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'livros', 'Livros', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'papelaria', 'Papelaria', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'arte', 'Arte', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'presentes', 'Presentes', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'coleccao-classicos', 'Coleção Clássicos Portugueses', 'Página Solta Edições', 'Cinco romances essenciais da literatura portuguesa em edição de bolso anotada.', 'reduced'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1495446815901-a7297e633e8d?w=1000&q=80&auto=format&fit=crop', 'Coleção Clássicos Portugueses');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-1CCP-1', '{}'::jsonb, 4990, 5990, 1500, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 10, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'contos-do-atlantico', 'Contos do Atlântico', 'Página Solta Edições', 'Antologia de contos de autores açorianos e madeirenses. 224 páginas.', 'reduced'::public.tax_class, 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=1000&q=80&auto=format&fit=crop', 'Contos do Atlântico');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-2CDA-1', '{"Encadernação": "Capa mole"}'::jsonb, 1690, null, 350, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 22, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-2CDA-2', '{"Encadernação": "Capa dura"}'::jsonb, 1690, null, 350, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 22, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'caderno-a5-pontilhado', 'Caderno A5 Pontilhado', 'Página Solta', 'Papel de 120 g, 160 páginas, encadernação espiral.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=1000&q=80&auto=format&fit=crop', 'Caderno A5 Pontilhado');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-3CAP-1', '{"Cor": "Branco"}'::jsonb, 990, null, 300, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 45, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-3CAP-2', '{"Cor": "Preto"}'::jsonb, 990, null, 300, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 45, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'lapis-cor-24', 'Lápis de Cor Profissionais (24)', 'Página Solta', 'Mina macia de 3,8 mm com pigmentos de alta resistência à luz.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=1000&q=80&auto=format&fit=crop', 'Lápis de Cor Profissionais (24)');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'LIV-4LDC-1', '{}'::jsonb, 1890, null, 250, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 30, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ artesanato: Barro & Linho
  if not exists (select 1 from public.stores where lower(slug) = 'demo-artesanato') then
  v_store := private.provision_store('Barro & Linho', 'demo-artesanato', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Barro & Linho, Lda.', nif = '513731105',
    email = 'ola@demo-artesanato.exemplo.pt', address = '{"line1": "Praça da República, 9", "postal_code": "2500-109", "city": "Caldas da Rainha", "country": "PT"}',
    settings = '{"vertical": "artesanato", "palette": "terracota", "font": "elegante", "image_aspect": "quadrado", "tagline": "Feito à mão em Portugal.", "hero_text": "Cerâmica, madeira e velas de artesãos portugueses, peças únicas e séries limitadas.", "free_shipping_banner": "Cada peça é única: pequenas variações são sinal de feito à mão", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'ceramica', 'Cerâmica', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'texteis', 'Têxteis', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'madeira', 'Madeira', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'presentes', 'Presentes', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'copos-gres-conjunto', 'Conjunto de 4 Copos em Grés', 'Barro & Linho', 'Grés moldado à roda com vidrado salpicado. 250 ml cada.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1610701596007-11502861dcfa?w=1000&q=80&auto=format&fit=crop', 'Conjunto de 4 Copos em Grés');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-1CD4-1', '{}'::jsonb, 3800, null, 1200, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 12, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'pratos-azul-atlantico', 'Pratos Azul Atlântico', 'Barro & Linho', 'Pratos rasos de 26 cm em faiança, vidrado em azul reativo.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?w=1000&q=80&auto=format&fit=crop', 'Pratos Azul Atlântico');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-2PAA-1', '{"Quantidade": "1 prato"}'::jsonb, 2400, null, 700, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-2PAA-2', '{"Quantidade": "Conjunto de 6"}'::jsonb, 2400, null, 700, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'tabuas-carvalho', 'Tábuas de Servir em Carvalho', 'Barro & Linho', 'Madeira de carvalho maciço oleada, feitas a partir de restos de marcenaria.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1610701596061-2ecf227e85b2?w=1000&q=80&auto=format&fit=crop', 'Tábuas de Servir em Carvalho');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-3TDS-1', '{"Tamanho": "Pequena"}'::jsonb, 3200, 3900, 1400, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 8, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-3TDS-2', '{"Tamanho": "Grande"}'::jsonb, 3200, 3900, 1400, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 8, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[4], 'vela-cera-soja', 'Vela de Cera de Soja', 'Barro & Linho', 'Vela em copo de vidro, aroma de figo e madeira, 45 h de duração.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1603006905003-be475563bc59?w=1000&q=80&auto=format&fit=crop', 'Vela de Cera de Soja');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'ART-4VDC-1', '{}'::jsonb, 1890, null, 450, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 30, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ bricolage: Oficina Mestre
  if not exists (select 1 from public.stores where lower(slug) = 'demo-bricolage') then
  v_store := private.provision_store('Oficina Mestre', 'demo-bricolage', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Oficina Mestre, Lda.', nif = '514104210',
    email = 'ola@demo-bricolage.exemplo.pt', address = '{"line1": "Rua Formosa, 120", "postal_code": "3500-105", "city": "Viseu", "country": "PT"}',
    settings = '{"vertical": "bricolage", "palette": "dourado", "font": "tecnico", "image_aspect": "quadrado", "tagline": "A ferramenta certa para cada obra.", "hero_text": "Ferramentas manuais e elétricas, jardim e auto, com aconselhamento de profissionais.", "free_shipping_banner": "Levante grátis na loja em 2 horas", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'ferramentas', 'Ferramentas', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'jardim', 'Jardim', 20) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'automovel', 'Automóvel', 30) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.categories (store_id, slug, name, position) values (v_store, 'construcao', 'Construção', 40) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'kit-ferramentas-casa', 'Kit de Ferramentas para Casa', 'Mestre', 'Martelo, alicate de corte, chaves de fendas, pregos e pincel numa caixa organizadora.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1581783898377-1c85bf937427?w=1000&q=80&auto=format&fit=crop', 'Kit de Ferramentas para Casa');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BRI-1KDF-1', '{}'::jsonb, 3490, 4290, 2200, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 18, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[2], 'pa-jardinagem', 'Pá de Transplantação', 'Mestre', 'Aço inoxidável com escala de profundidade e cabo antiderrapante.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=1000&q=80&auto=format&fit=crop', 'Pá de Transplantação');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BRI-2PDT-1', '{}'::jsonb, 1290, null, 300, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 40, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'martelo-carpinteiro', 'Martelo de Carpinteiro 450 g', 'Mestre', 'Cabeça em aço forjado, cabo em fibra de vidro com pega amortecida.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1586864387967-d02ef85d93e8?w=1000&q=80&auto=format&fit=crop', 'Martelo de Carpinteiro 450 g');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BRI-3MDC-1', '{}'::jsonb, 1690, null, 650, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 25, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[3], 'conjunto-chaves-boca', 'Conjunto de Chaves Combinadas', 'Mestre', 'Doze chaves de 8 a 19 mm em aço crómio-vanádio, com suporte.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1530124566582-a618bc2615dc?w=1000&q=80&auto=format&fit=crop', 'Conjunto de Chaves Combinadas');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'BRI-4CDC-1', '{}'::jsonb, 2990, null, 1600, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 14, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;

  -- ------------------------------------------------------------------ geral: Bazar Central
  if not exists (select 1 from public.stores where lower(slug) = 'demo-geral') then
  v_store := private.provision_store('Bazar Central', 'demo-geral', v_owner);
  update public.stores set status = 'active', internal = true, billing_status = 'active', trial_ends_at = null, legal_name = 'Bazar Central, Lda.', nif = '514477326',
    email = 'ola@demo-geral.exemplo.pt', address = '{"line1": "Rua da Carreira, 74", "postal_code": "9000-018", "city": "Funchal", "country": "PT"}',
    settings = '{"vertical": "geral", "palette": "grafite", "font": "moderno", "image_aspect": "quadrado", "tagline": "Ideias para oferecer e para si.", "hero_text": "Presentes, casa e acessórios do dia a dia, com novidades todas as semanas.", "free_shipping_banner": "Embrulho de oferta grátis em todas as encomendas", "demo_ramo": true}'
  where id = v_store;
  v_cats := array[]::uuid[];
  insert into public.categories (store_id, slug, name, position) values (v_store, 'presentes', 'Presentes', 10) returning id into v_cat; v_cats := v_cats || v_cat;
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'caixa-presente', 'Caixa de Presente Surpresa', 'Bazar Central', 'Seleção de três artigos da loja embrulhados com laço. Indique a ocasião no checkout.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=1000&q=80&auto=format&fit=crop', 'Caixa de Presente Surpresa');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'GER-1CDP-1', '{"Tamanho": "Pequena"}'::jsonb, 2990, null, 900, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'GER-1CDP-2', '{"Tamanho": "Grande"}'::jsonb, 2990, null, 900, 2) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 20, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'caneca-porcelana', 'Caneca de Porcelana Branca', 'Bazar Central', 'Porcelana fina de 350 ml, apta para micro-ondas e máquina de lavar loiça.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?w=1000&q=80&auto=format&fit=crop', 'Caneca de Porcelana Branca');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'GER-2CDP-1', '{}'::jsonb, 890, null, 350, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 60, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'saco-papel-kraft', 'Saco Tote em Papel Kraft', 'Bazar Central', 'Papel kraft lavável e resistente, para compras ou como cesto.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1544816155-12df9643f363?w=1000&q=80&auto=format&fit=crop', 'Saco Tote em Papel Kraft');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'GER-3STE-1', '{}'::jsonb, 1490, 1890, 200, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 35, 'Stock inicial');
  insert into public.products (store_id, category_id, slug, name, brand, description, tax_class, status, published_at)
  values (v_store, v_cats[1], 'banco-madeira', 'Banco Alto em Madeira', 'Bazar Central', 'Pinho maciço lixado à mão, 65 cm de altura.', 'normal', 'active', now()) returning id into v_prod;
  insert into public.product_images (store_id, product_id, storage_path, alt) values (v_store, v_prod, 'https://images.unsplash.com/photo-1503602642458-232111445657?w=1000&q=80&auto=format&fit=crop', 'Banco Alto em Madeira');
  insert into public.product_variants (store_id, product_id, sku, options, price_cents, compare_at_price_cents, weight_g, position)
  values (v_store, v_prod, 'GER-4BAE-1', '{}'::jsonb, 5900, null, 4000, 1) returning id into v_var;
  insert into public.inventory_movements (store_id, variant_id, reason, quantity, note) values (v_store, v_var, 'restock', 6, 'Stock inicial');
  for z in select id, name from public.shipping_zones where store_id = v_store loop
    if z.name = 'Portugal Continental' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'expresso_24h', 'CTT Expresso 24h', 490, 5000, 1, 2, 1);
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, is_pickup, price_cents, free_over_cents, min_days, max_days, position) values
        (v_store, z.id, 'ctt', 'locky', 'Ponto CTT / Cacifo Locky', true, 390, 5000, 1, 3, 2);
    elsif z.name in ('Madeira', 'Açores') then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'expresso_ilhas', 'CTT Expresso Ilhas', 890, 2, 4);
    elsif z.name = 'União Europeia' then
      insert into public.shipping_rates (store_id, zone_id, carrier, service, name, price_cents, min_days, max_days) values
        (v_store, z.id, 'ctt', 'ems_europa', 'CTT EMS Europa', 1490, 3, 6);
    end if;
  end loop;
  end if;
end $$;
