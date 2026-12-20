-- =============================================================================
-- Encomendas de DEMONSTRAÇÃO para as lojas de exemplo (dashboard com dados).
--   * clientes fictícios com e-mail @demo.brivon.pt
--   * encomendas marcadas com utm = {"demo": true}; não mexem no stock
--   * ~60 dias de histórico (o dashboard compara com o período anterior)
-- Remover: supabase/seeds/remover-demo.sql (soft-delete, como tudo na plataforma).
-- =============================================================================

do $$
declare
  v_store record;
  v_customers uuid[];
  v_customer uuid;
  v_order uuid;
  v_day integer;
  v_n integer;
  v_status public.order_status;
  v_placed timestamptz;
  v_lines integer;
  v_variant record;
  v_qty integer;
  v_rate integer;
  v_subtotal integer;
  v_tax integer;
  v_shipping integer;
  v_method public.payment_method;
  v_first text[] := array['Ana','Beatriz','Carolina','Diogo','Duarte','Francisca','Gonçalo','Inês','João','Leonor',
                          'Mariana','Martim','Matilde','Miguel','Pedro','Rita','Rodrigo','Sofia','Tiago','Tomás'];
  v_last text[] := array['Almeida','Carvalho','Costa','Ferreira','Gomes','Lopes','Marques','Martins','Mendes','Oliveira',
                         'Pereira','Ribeiro','Rodrigues','Santos','Silva','Sousa'];
  v_cities text[][] := array[['Lisboa','1250-146'],['Porto','4000-322'],['Braga','4700-435'],['Coimbra','3000-150'],
                             ['Faro','8000-138'],['Aveiro','3810-064'],['Funchal','9000-064'],['Ponta Delgada','9500-150']];
  i integer;
  k integer;
  v_city integer;
  v_fn text;
  v_ln text;
begin
  perform setseed(0.42);

  for v_store in
    select id, slug from public.stores
    where lower(slug) in ('atelieratlantico', 'agropascoa') and deleted_at is null
  loop
    if exists (select 1 from public.orders where store_id = v_store.id and utm ->> 'demo' = 'true') then
      raise notice 'Loja % já tem encomendas de demonstração — ignorada', v_store.slug;
      continue;
    end if;

    -- Clientes
    v_customers := '{}';
    for i in 1 .. case when lower(v_store.slug) = 'agropascoa' then 10 else 22 end loop
      v_fn := v_first[1 + floor(random() * array_length(v_first, 1))::int];
      v_ln := v_last[1 + floor(random() * array_length(v_last, 1))::int];
      v_city := 1 + floor(random() * 8)::int;
      insert into public.customers (store_id, email, first_name, last_name, phone)
      values (v_store.id,
              lower(translate(v_fn || '.' || v_ln, 'ãáàçéêíóôõúÁÉÍÓÚ', 'aaaceeiooouAEIOU')) || i || '@demo.brivon.pt',
              v_fn, v_ln, '+3519' || lpad((floor(random() * 99999999))::text, 8, '0'))
      returning id into v_customer;
      insert into public.addresses (store_id, customer_id, first_name, last_name, line1, postal_code, city,
                                    is_default_shipping, is_default_billing)
      values (v_store.id, v_customer, v_fn, v_ln, 'Rua das Flores, ' || (1 + floor(random() * 200)::int),
              v_cities[v_city][2], v_cities[v_city][1], true, true);
      v_customers := v_customers || v_customer;
    end loop;

    -- Encomendas, do dia mais antigo para o mais recente (numeração cronológica)
    for v_day in reverse 59 .. 0 loop
      for v_n in 1 .. floor(random() * case when lower(v_store.slug) = 'agropascoa' then 2 else 4 end)::int loop
        v_customer := v_customers[1 + floor(random() * array_length(v_customers, 1))::int];
        v_placed := date_trunc('day', now()) - make_interval(days => v_day)
                    + make_interval(hours => 8 + floor(random() * 14)::int, mins => floor(random() * 60)::int);
        if v_placed > now() then v_placed := now() - interval '5 minutes'; end if;

        v_status := case
          when random() < 0.05 then 'cancelled'
          when v_day > 6 then 'delivered'
          when v_day > 3 then (array['shipped','delivered'])[1 + floor(random() * 2)::int]::public.order_status
          when v_day > 1 then (array['processing','shipped'])[1 + floor(random() * 2)::int]::public.order_status
          else (array['pending','paid','processing'])[1 + floor(random() * 3)::int]::public.order_status
        end;
        v_method := (array['mbway','mbway','multibanco','card','apple_pay'])[1 + floor(random() * 5)::int]::public.payment_method;

        insert into public.orders (store_id, customer_id, email, status, subtotal_cents, discount_cents, shipping_cents,
                                   tax_cents, total_cents, tax_mode, tax_region, shipping_snapshot, shipping_address,
                                   billing_address, utm, placed_at, created_at, paid_at, cancelled_at)
        select v_store.id, c.id, c.email, v_status, 0, 0, 0, 0, 0, 'domestic', 'PT',
               '{"carrier":"ctt","service":"expresso_24h","name":"CTT Expresso 24h"}',
               jsonb_build_object('name', c.first_name || ' ' || c.last_name, 'line1', a.line1,
                                  'postal_code', a.postal_code, 'city', a.city, 'country', 'PT'),
               jsonb_build_object('name', c.first_name || ' ' || c.last_name, 'line1', a.line1,
                                  'postal_code', a.postal_code, 'city', a.city, 'country', 'PT'),
               jsonb_build_object('demo', true,
                                  'source', (array['instagram','google','facebook','direto','newsletter'])[1 + floor(random() * 5)::int]),
               v_placed, v_placed,
               case when v_status not in ('pending', 'cancelled') then v_placed + interval '3 minutes' end,
               case when v_status = 'cancelled' then v_placed + interval '2 days' end
        from public.customers c join public.addresses a on a.customer_id = c.id
        where c.id = v_customer limit 1
        returning id into v_order;

        -- Linhas (1 a 3 artigos)
        v_subtotal := 0; v_tax := 0;
        v_lines := 1 + floor(random() * 3)::int;
        for k in 1 .. v_lines loop
          select v.id, v.product_id, v.sku, v.price_cents, v.options, p.name, p.tax_class into v_variant
          from public.product_variants v join public.products p on p.id = v.product_id
          where v.store_id = v_store.id and v.deleted_at is null and v.is_active and p.status = 'active' and p.deleted_at is null
          order by random() limit 1;
          exit when v_variant is null;
          continue when exists (select 1 from public.order_items where order_id = v_order and variant_id = v_variant.id);
          v_qty := case when random() < 0.8 then 1 else 2 end;
          v_rate := public.resolve_tax_rate(v_store.id, 'PT', v_variant.tax_class);
          insert into public.order_items (store_id, order_id, product_id, variant_id, sku, product_name, variant_label,
                                          quantity, unit_price_cents, total_cents, tax_class, tax_rate_bp, tax_cents, created_at)
          values (v_store.id, v_order, v_variant.product_id, v_variant.id, v_variant.sku, v_variant.name,
                  nullif((select string_agg(value, ' · ') from jsonb_each_text(v_variant.options)), ''),
                  v_qty, v_variant.price_cents, v_variant.price_cents * v_qty, v_variant.tax_class, v_rate,
                  round(v_variant.price_cents * v_qty * v_rate / (10000.0 + v_rate)), v_placed);
          v_subtotal := v_subtotal + v_variant.price_cents * v_qty;
          v_tax := v_tax + round(v_variant.price_cents * v_qty * v_rate / (10000.0 + v_rate));
        end loop;

        v_shipping := case when v_subtotal >= 5000 then 0 else 590 end;
        v_tax := v_tax + round(v_shipping * 2300 / 12300.0);
        update public.orders set subtotal_cents = v_subtotal, shipping_cents = v_shipping, tax_cents = v_tax,
                                 total_cents = v_subtotal + v_shipping
        where id = v_order;

        insert into public.payments (store_id, order_id, provider, method, status, amount_cents, paid_at, created_at,
                                     mb_entity, mb_reference, provider_payment_id)
        values (v_store.id, v_order,
                case when v_method in ('mbway', 'multibanco') then 'ifthenpay' else 'stripe' end::public.payment_provider,
                v_method,
                case v_status when 'pending' then 'pending' when 'cancelled' then 'expired' else 'succeeded' end::public.payment_status,
                v_subtotal + v_shipping,
                case when v_status not in ('pending', 'cancelled') then v_placed + interval '3 minutes' end,
                v_placed,
                case when v_method = 'multibanco' then '21245' end,
                case when v_method = 'multibanco' then lpad((floor(random() * 999999999))::text, 9, '0') end,
                'demo_' || v_order);

        if v_status in ('shipped', 'delivered') then
          insert into public.shipments (store_id, order_id, carrier, service, tracking_number, tracking_url, status,
                                        shipped_at, delivered_at)
          values (v_store.id, v_order, 'ctt', 'expresso_24h',
                  'RR' || lpad((floor(random() * 999999999))::text, 9, '0') || 'PT',
                  null, (case when v_status = 'delivered' then 'delivered' else 'in_transit' end)::public.shipment_status, v_placed + interval '1 day',
                  case when v_status = 'delivered' then v_placed + interval '2 days' end);
        end if;
      end loop;
    end loop;

    -- Avaliações: aprovadas (antigas) e pendentes de moderação (recentes)
    insert into public.reviews (store_id, product_id, customer_id, order_id, rating, title, body, status, created_at)
    select distinct on (i.product_id, o.customer_id)
           v_store.id, i.product_id, o.customer_id, o.id,
           case when random() < 0.75 then 5 else 4 end,
           (array['Excelente qualidade','Recomendo','Muito bonito','Chegou rápido','Tal como na fotografia'])[1 + floor(random() * 5)::int],
           'Avaliação de demonstração.',
           case when o.placed_at > now() - interval '10 days' then 'pending' else 'approved' end::public.review_status,
           o.placed_at + interval '3 days'
    from public.orders o join public.order_items i on i.order_id = o.id
    where o.store_id = v_store.id and o.status = 'delivered' and o.utm ->> 'demo' = 'true' and random() < 0.3;
  end loop;
end $$;
