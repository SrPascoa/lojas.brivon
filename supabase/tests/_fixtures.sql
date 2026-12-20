-- Dados de teste: 2 lojas (A e B), equipa, 3 clientes e 1 encomenda por cliente.
--   Loja A: owner_a, catalog_a (catalog_manager), orders_a (orders_manager); clientes cust_1 e cust_2
--   Loja B: owner_b; cliente cust_3
--   platform: admin da plataforma; stranger: conta sem relação com nenhuma loja

insert into tests.ids (name) values
  ('platform'), ('owner_a'), ('catalog_a'), ('orders_a'), ('owner_b'),
  ('cust_1'), ('cust_2'), ('cust_3'), ('stranger');
insert into auth.users (id, email, aud, role)
  select id, name || '@teste.pt', 'authenticated', 'authenticated' from tests.ids;
insert into public.platform_admins (user_id) values (tests.id('platform'));

insert into tests.ids (name, id) values
  ('store_a', private.provision_store('Loja A', 'LojaA', tests.id('owner_a'))),
  ('store_b', private.provision_store('Loja B', 'LojaB', tests.id('owner_b')));
update public.stores set status = 'active';
insert into public.store_members (store_id, user_id, role) values
  (tests.id('store_a'), tests.id('catalog_a'), 'catalog_manager'),
  (tests.id('store_a'), tests.id('orders_a'), 'orders_manager');

-- Catálogo
insert into tests.ids (name) values
  ('cat_a'), ('cat_b'), ('prod_a'), ('prod_a_draft'), ('prod_a_deleted'), ('prod_b'),
  ('var_a'), ('var_a_draft'), ('var_b');
insert into public.categories (id, store_id, slug, name) values
  (tests.id('cat_a'), tests.id('store_a'), 'casacos', 'Casacos'),
  (tests.id('cat_b'), tests.id('store_b'), 'cabazes', 'Cabazes');
insert into public.products (id, store_id, category_id, slug, name, status, deleted_at) values
  (tests.id('prod_a'),         tests.id('store_a'), tests.id('cat_a'), 'casaco-la',  'Casaco de Lã',   'active', null),
  (tests.id('prod_a_draft'),   tests.id('store_a'), tests.id('cat_a'), 'rascunho',   'Rascunho',       'draft',  null),
  (tests.id('prod_a_deleted'), tests.id('store_a'), tests.id('cat_a'), 'apagado',    'Apagado',        'active', now()),
  (tests.id('prod_b'),         tests.id('store_b'), tests.id('cat_b'), 'cabaz',      'Cabaz de Páscoa','active', null);
insert into public.product_variants (id, store_id, product_id, sku, price_cents) values
  (tests.id('var_a'),       tests.id('store_a'), tests.id('prod_a'),       'A-1', 14900),
  (tests.id('var_a_draft'), tests.id('store_a'), tests.id('prod_a_draft'), 'A-2',  5000),
  (tests.id('var_b'),       tests.id('store_b'), tests.id('prod_b'),       'B-1',  2500);
insert into public.inventory_movements (store_id, variant_id, reason, quantity) values
  (tests.id('store_a'), tests.id('var_a'), 'restock', 10),
  (tests.id('store_b'), tests.id('var_b'), 'restock', 5);

-- Clientes
insert into tests.ids (name) values ('c1'), ('c2'), ('c3');
insert into public.customers (id, store_id, user_id, email) values
  (tests.id('c1'), tests.id('store_a'), tests.id('cust_1'), 'cust_1@teste.pt'),
  (tests.id('c2'), tests.id('store_a'), tests.id('cust_2'), 'cust_2@teste.pt'),
  (tests.id('c3'), tests.id('store_b'), tests.id('cust_3'), 'cust_3@teste.pt');
insert into tests.ids (name) values ('addr_1'), ('addr_2'), ('addr_3');
insert into public.addresses (id, store_id, customer_id, first_name, last_name, line1, postal_code, city) values
  (tests.id('addr_1'), tests.id('store_a'), tests.id('c1'), 'Ana',  'Silva', 'Rua A, 1', '1000-001', 'Lisboa'),
  (tests.id('addr_2'), tests.id('store_a'), tests.id('c2'), 'Rui',  'Costa', 'Rua B, 2', '4000-001', 'Porto'),
  (tests.id('addr_3'), tests.id('store_b'), tests.id('c3'), 'Inês', 'Melo',  'Rua C, 3', '9500-001', 'Ponta Delgada');

-- Encomendas (como o servidor faria)
create function tests.make_order(p_store uuid, p_customer uuid, p_variant uuid) returns uuid
language plpgsql as $$
declare
  v_order uuid; v_email text; v_product uuid; v_price integer; v_tax integer;
begin
  select email into v_email from public.customers where id = p_customer;
  select product_id, price_cents into v_product, v_price from public.product_variants where id = p_variant;
  v_tax := round(v_price * 23 / 123.0);
  insert into public.orders (store_id, customer_id, email, subtotal_cents, tax_cents, total_cents,
                             tax_mode, tax_region, shipping_snapshot, shipping_address, billing_address)
  values (p_store, p_customer, v_email, v_price, v_tax, v_price, 'domestic', 'PT', '{}', '{}', '{}')
  returning id into v_order;
  insert into public.order_items (store_id, order_id, product_id, variant_id, sku, product_name, quantity,
                                  unit_price_cents, total_cents, tax_class, tax_rate_bp, tax_cents)
  values (p_store, v_order, v_product, p_variant, 'SKU', 'Produto', 1, v_price, v_price, 'normal', 2300, v_tax);
  insert into public.payments (store_id, order_id, provider, method, amount_cents)
  values (p_store, v_order, 'ifthenpay', 'mbway', v_price);
  return v_order;
end $$;

insert into tests.ids (name, id) values
  ('order_1', tests.make_order(tests.id('store_a'), tests.id('c1'), tests.id('var_a'))),
  ('order_2', tests.make_order(tests.id('store_a'), tests.id('c2'), tests.id('var_a'))),
  ('order_3', tests.make_order(tests.id('store_b'), tests.id('c3'), tests.id('var_b')));
