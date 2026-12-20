-- =============================================================================
-- Área de cliente (conta profissional): lista com miniaturas, detalhe da encomenda, avaliações
-- verificadas, exportar e apagar dados (RGPD). Complementa a migration 0013.
-- =============================================================================

-- Ficha de cliente da conta autenticada nesta loja (null para visitantes e sessões anónimas).
create or replace function private.my_customer(p_store_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c
  where c.store_id = p_store_id and c.user_id = auth.uid() and c.deleted_at is null
    and auth.uid() is not null and not private.is_anonymous_user(auth.uid())
$$;
revoke execute on function private.my_customer(uuid) from public, anon, authenticated;

-- Encomendas do cliente nesta loja ("As minhas encomendas"), com miniaturas e o token da página pública.
create or replace function public.my_orders(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.placed_at desc), '[]') from (
    select o.id, o.number, o.status, o.placed_at, o.total_cents, o.access_token, o.reservation_expires_at,
           (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id and i.deleted_at is null) as item_count,
           (select string_agg(i.product_name, ', ' order by i.created_at) from public.order_items i
             where i.order_id = o.id and i.deleted_at is null) as item_names,
           (select coalesce(jsonb_agg(img), '[]') from (
              select (select im.storage_path from public.product_images im
                       where im.product_id = i.product_id and im.deleted_at is null order by im.position limit 1) as img
              from public.order_items i where i.order_id = o.id and i.deleted_at is null order by i.created_at limit 4) t
             where img is not null) as images,
           (select jsonb_build_object('method', p.method, 'status', p.status) from public.payments p
             where p.order_id = o.id order by p.created_at desc limit 1) as payment,
           (select jsonb_build_object('carrier', s.carrier, 'tracking_number', s.tracking_number, 'tracking_url', s.tracking_url)
              from public.shipments s where s.order_id = o.id and s.deleted_at is null order by s.created_at desc limit 1) as shipment
    from public.orders o
    where o.store_id = p_store_id and o.deleted_at is null
      and o.customer_id = any (private.my_customer_ids())
      and auth.uid() is not null
  ) x
$$;

-- Detalhe completo de uma encomenda do cliente (sem notas internas da equipa).
create or replace function public.my_order(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'placed_at', o.placed_at, 'paid_at', o.paid_at,
    'cancelled_at', o.cancelled_at, 'email', o.email, 'access_token', o.access_token,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents, 'shipping_cents', o.shipping_cents,
    'tax_cents', o.tax_cents, 'total_cents', o.total_cents, 'coupon_code', o.coupon_code,
    'shipping', o.shipping_snapshot, 'shipping_address', o.shipping_address, 'billing_address', o.billing_address,
    'nif', o.nif, 'customer_note', o.customer_note, 'invoice_number', o.invoice_number,
    'invoice_url', case when o.invoice_pdf_path ~ '^https://' then o.invoice_pdf_path end,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'product_id', i.product_id, 'variant_id', i.variant_id, 'name', i.product_name, 'label', i.variant_label,
                'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents, 'discount_cents', i.discount_cents,
                'total_cents', i.total_cents,
                'slug', case when p.status = 'active' and p.deleted_at is null then p.slug end,
                'image', (select im.storage_path from public.product_images im
                           where im.product_id = i.product_id and im.deleted_at is null order by im.position limit 1),
                'review', (select jsonb_build_object('rating', r.rating, 'status', r.status) from public.reviews r
                            where r.product_id = i.product_id and r.customer_id = o.customer_id and r.deleted_at is null limit 1)
              ) order by i.created_at), '[]')
              from public.order_items i left join public.products p on p.id = i.product_id
              where i.order_id = o.id and i.deleted_at is null),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('status', h.to_status, 'at', h.created_at) order by h.created_at), '[]')
                from public.order_status_history h where h.order_id = o.id and h.deleted_at is null),
    'payment', (select jsonb_build_object('method', p.method, 'status', p.status, 'amount_cents', p.amount_cents, 'paid_at', p.paid_at)
                from public.payments p where p.order_id = o.id order by p.created_at desc limit 1),
    'shipment', (select jsonb_build_object('carrier', s.carrier, 'service', s.service, 'tracking_number', s.tracking_number,
                                           'tracking_url', s.tracking_url, 'status', s.status, 'shipped_at', s.shipped_at,
                                           'delivered_at', s.delivered_at)
                 from public.shipments s where s.order_id = o.id and s.deleted_at is null order by s.created_at desc limit 1)
  )
  from public.orders o
  where o.id = p_order_id and o.deleted_at is null
    and o.customer_id = any (private.my_customer_ids()) and auth.uid() is not null
$$;

-- Avaliação de um produto comprado: fica "compra verificada" (order_id) e pendente de moderação.
create or replace function public.review_submit(p_store_id uuid, p_product_id uuid, p_rating integer, p_title text, p_body text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_customer uuid := private.my_customer(p_store_id);
  v_order uuid;
  v_id uuid;
begin
  if v_customer is null then raise exception 'Entre na sua conta para avaliar.' using errcode = 'PT001'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas.' using errcode = 'PT001'; end if;
  select o.id into v_order from public.orders o join public.order_items i on i.order_id = o.id
   where o.customer_id = v_customer and i.product_id = p_product_id and i.deleted_at is null and o.deleted_at is null
     and o.status in ('paid', 'processing', 'shipped', 'delivered')
   order by o.placed_at desc limit 1;
  if v_order is null then raise exception 'Só pode avaliar produtos que comprou.' using errcode = 'PT001'; end if;
  if exists (select 1 from public.reviews where customer_id = v_customer and product_id = p_product_id and deleted_at is null) then
    raise exception 'Já avaliou este produto.' using errcode = 'PT001';
  end if;
  insert into public.reviews (store_id, product_id, customer_id, order_id, rating, title, body)
  values (p_store_id, p_product_id, v_customer, v_order, p_rating,
          nullif(left(btrim(coalesce(p_title, '')), 120), ''), nullif(left(btrim(coalesce(p_body, '')), 2000), ''))
  returning id into v_id;
  return v_id;
end $$;

-- RGPD (art. 20.º): todos os dados do cliente nesta loja.
create or replace function public.my_data_export(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when c.id is null then null else jsonb_build_object(
    'exportado_em', now(),
    'loja', (select name from public.stores where id = p_store_id),
    'cliente', jsonb_build_object('email', c.email, 'nome', c.first_name, 'apelido', c.last_name, 'telefone', c.phone,
                                  'nif', c.nif, 'cliente_desde', c.created_at),
    'moradas', (select coalesce(jsonb_agg(jsonb_build_object('nome', a.first_name || ' ' || a.last_name, 'empresa', a.company,
                  'morada', a.line1, 'morada2', a.line2, 'codigo_postal', a.postal_code, 'localidade', a.city,
                  'pais', a.country_code, 'telefone', a.phone)), '[]')
                from public.addresses a where a.customer_id = c.id and a.deleted_at is null),
    'encomendas', (select coalesce(jsonb_agg(jsonb_build_object('numero', o.number, 'data', o.placed_at, 'estado', o.status,
                     'total_cents', o.total_cents, 'email', o.email, 'nif', o.nif, 'morada_entrega', o.shipping_address,
                     'morada_faturacao', o.billing_address, 'nota', o.customer_note,
                     'artigos', (select jsonb_agg(jsonb_build_object('produto', i.product_name, 'variante', i.variant_label,
                                   'quantidade', i.quantity, 'total_cents', i.total_cents))
                                 from public.order_items i where i.order_id = o.id and i.deleted_at is null)
                   ) order by o.placed_at), '[]')
                   from public.orders o where o.customer_id = c.id and o.deleted_at is null),
    'avaliacoes', (select coalesce(jsonb_agg(jsonb_build_object('produto', p.name, 'estrelas', r.rating, 'titulo', r.title,
                     'texto', r.body, 'estado', r.status, 'data', r.created_at)), '[]')
                   from public.reviews r join public.products p on p.id = r.product_id
                   where r.customer_id = c.id and r.deleted_at is null),
    'lista_de_desejos', (select coalesce(jsonb_agg(p.name), '[]') from public.wishlists w join public.products p on p.id = w.product_id
                         where w.customer_id = c.id and w.deleted_at is null),
    'consentimentos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', x.type, 'aceite', x.granted, 'versao', x.policy_version,
                         'origem', x.source, 'data', x.created_at) order by x.created_at), '[]')
                       from public.consents x where x.store_id = p_store_id and x.user_id = auth.uid())
  ) end
  from (select private.my_customer(p_store_id) as cid) m
  left join public.customers c on c.id = m.cid
$$;

-- RGPD (art. 17.º): apaga os dados pessoais do cliente nesta loja. As encomendas mantêm-se
-- (obrigação fiscal de guardar faturas e documentos de suporte), mas deixam de estar ligadas à conta.
create or replace function public.customer_erase(p_store_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_customer uuid := private.my_customer(p_store_id);
begin
  if v_customer is null then raise exception 'Sessão necessária' using errcode = '42501'; end if;
  if exists (select 1 from public.orders where customer_id = v_customer and deleted_at is null
               and status in ('pending', 'paid', 'processing', 'shipped')) then
    raise exception 'Tem encomendas em curso. Pode apagar os seus dados depois de as receber.' using errcode = 'PT001';
  end if;
  update public.addresses set label = null, first_name = '—', last_name = '—', company = null, line1 = '—', line2 = null,
         postal_code = case when country_code = 'PT' then '0000-000' else '—' end, city = '—', district = null, phone = null,
         is_default_shipping = false, is_default_billing = false, deleted_at = coalesce(deleted_at, now())
   where customer_id = v_customer;
  update public.wishlists set deleted_at = now() where customer_id = v_customer and deleted_at is null;
  update public.carts set status = 'abandoned', deleted_at = now(), email = null
   where store_id = p_store_id and user_id = auth.uid() and status = 'active' and deleted_at is null;
  update public.customers set first_name = null, last_name = null, phone = null, nif = null,
         email = 'apagado-' || id || '@anonimo.invalid', user_id = null, anonymized_at = now()
   where id = v_customer;
  insert into public.consents (store_id, user_id, type, granted, policy_version, source)
  values (p_store_id, auth.uid(), 'newsletter', false, 'rgpd', 'conta: dados apagados');
end $$;

revoke execute on function public.my_orders(uuid), public.my_order(uuid), public.review_submit(uuid, uuid, integer, text, text),
  public.my_data_export(uuid), public.customer_erase(uuid) from public, anon;
grant execute on function public.my_orders(uuid), public.my_order(uuid), public.review_submit(uuid, uuid, integer, text, text),
  public.my_data_export(uuid), public.customer_erase(uuid) to authenticated;
