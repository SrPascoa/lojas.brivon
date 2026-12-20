-- =============================================================================
-- Dashboard de gestão da loja. Funções "security invoker": correm com as permissões
-- de quem chama, por isso cada papel só agrega o que já pode ver pelo RLS
-- (ex.: o gestor de catálogo vê stock e produtos, mas vendas a zero).
-- Os dias contam no fuso de Lisboa.
-- =============================================================================

-- Encomendas que contam como venda.
create function private.is_sale(p_status public.order_status) returns boolean
language sql immutable set search_path = '' as $$
  select p_status in ('paid', 'processing', 'shipped', 'delivered')
$$;

create function public.store_dashboard(p_store_id uuid, p_days integer default 30) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_today date := (now() at time zone 'Europe/Lisbon')::date;
  v_from date := v_today - (v_days - 1);
  v_prev date := v_from - v_days;
  v_result jsonb;
begin
  if not private.is_staff(p_store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  with sales as (
    select o.id, o.customer_id, o.total_cents, (o.placed_at at time zone 'Europe/Lisbon')::date as day
    from public.orders o
    where o.store_id = p_store_id and o.deleted_at is null and private.is_sale(o.status)
      and (o.placed_at at time zone 'Europe/Lisbon')::date >= v_prev
  ),
  cur as (select * from sales where day >= v_from),
  prev as (select * from sales where day < v_from),
  lines as (
    select i.product_id, i.product_name, i.quantity, i.total_cents
    from public.order_items i join cur on cur.id = i.order_id
  )
  select jsonb_build_object(
    'days', v_days,
    'revenue', coalesce((select sum(total_cents) from cur), 0),
    'revenue_prev', coalesce((select sum(total_cents) from prev), 0),
    'orders', (select count(*) from cur),
    'orders_prev', (select count(*) from prev),
    'customers', (select count(distinct customer_id) from cur),
    'customers_prev', (select count(distinct customer_id) from prev),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day::date, 'revenue', coalesce(s.revenue, 0), 'orders', coalesce(s.orders, 0)) order by d.day), '[]')
      from generate_series(v_from, v_today, interval '1 day') as d(day)
      left join (select day, sum(total_cents) as revenue, count(*) as orders from cur group by day) s on s.day = d.day::date
    ),
    'by_category', (
      select coalesce(jsonb_agg(c order by c.revenue desc), '[]') from (
        select coalesce(cat.name, 'Sem categoria') as name, sum(l.total_cents) as revenue
        from lines l
        left join public.products p on p.id = l.product_id
        left join public.categories cat on cat.id = p.category_id
        group by 1 order by 2 desc limit 6
      ) c
    ),
    'top_products', (
      select coalesce(jsonb_agg(t order by t.quantity desc), '[]') from (
        select l.product_id, max(l.product_name) as name, sum(l.quantity) as quantity, sum(l.total_cents) as revenue,
               (select im.storage_path from public.product_images im
                 where im.product_id = l.product_id and im.deleted_at is null order by im.position limit 1) as image
        from lines l group by l.product_id order by 3 desc limit 5
      ) t
    ),
    'to_handle', (
      select count(*) from public.orders
      where store_id = p_store_id and deleted_at is null and status in ('paid', 'processing')
    ),
    'pending_payment', (
      select count(*) from public.orders where store_id = p_store_id and deleted_at is null and status = 'pending'
    ),
    'pending_reviews', (
      select count(*) from public.reviews where store_id = p_store_id and deleted_at is null and status = 'pending'
    ),
    'low_stock', (
      select coalesce(jsonb_agg(s order by s.available), '[]') from (
        select v.id, v.product_id, p.name, v.sku, v.options, v.stock_on_hand - v.stock_reserved as available
        from public.product_variants v join public.products p on p.id = v.product_id
        where v.store_id = p_store_id and v.deleted_at is null and v.is_active
          and p.deleted_at is null and p.status = 'active'
          and v.stock_on_hand - v.stock_reserved <= v.low_stock_threshold
        order by 6 limit 8
      ) s
    ),
    'recent_orders', (
      select coalesce(jsonb_agg(r order by r.placed_at desc), '[]') from (
        select o.id, o.number, o.status, o.total_cents, o.placed_at,
               coalesce(nullif(trim(concat_ws(' ', c.first_name, c.last_name)), ''), o.email) as customer,
               (select i.product_name from public.order_items i where i.order_id = o.id order by i.created_at limit 1) as product,
               (select count(*) from public.order_items i where i.order_id = o.id) as lines
        from public.orders o left join public.customers c on c.id = o.customer_id
        where o.store_id = p_store_id and o.deleted_at is null
        order by o.placed_at desc limit 6
      ) r
    )
  ) into v_result;

  return v_result;
end $$;
revoke execute on function public.store_dashboard(uuid, integer) from public, anon;
grant execute on function public.store_dashboard(uuid, integer) to authenticated;

-- Totais por cliente (lista de clientes). security_invoker: aplica o RLS de quem consulta.
create view public.customer_stats with (security_invoker = true) as
select c.id as customer_id, c.store_id,
       count(o.id) filter (where private.is_sale(o.status)) as orders,
       coalesce(sum(o.total_cents) filter (where private.is_sale(o.status)), 0) as spent_cents,
       max(o.placed_at) as last_order_at
from public.customers c
left join public.orders o on o.customer_id = c.id and o.deleted_at is null
where c.deleted_at is null
group by c.id, c.store_id;
revoke all on public.customer_stats from anon;
grant select on public.customer_stats to authenticated;

-- Finanças: vendas, IVA e métodos de pagamento por mês (últimos 12 meses).
create function public.store_finance(p_store_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_from date := (date_trunc('month', now() at time zone 'Europe/Lisbon') - interval '11 months')::date;
  v_result jsonb;
begin
  if not private.can_manage_orders(p_store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  with sales as (
    select o.* from public.orders o
    where o.store_id = p_store_id and o.deleted_at is null and private.is_sale(o.status)
      and (o.placed_at at time zone 'Europe/Lisbon')::date >= v_from
  )
  select jsonb_build_object(
    'monthly', (
      select coalesce(jsonb_agg(m order by m.month), '[]') from (
        select to_char(date_trunc('month', placed_at at time zone 'Europe/Lisbon'), 'YYYY-MM') as month,
               count(*) as orders, sum(total_cents) as gross_cents, sum(tax_cents) as tax_cents,
               sum(shipping_cents) as shipping_cents, sum(discount_cents) as discount_cents
        from sales group by 1
      ) m
    ),
    'tax_by_rate', (
      select coalesce(jsonb_agg(t order by t.rate_bp desc), '[]') from (
        select i.tax_rate_bp as rate_bp, sum(i.total_cents) as gross_cents, sum(i.tax_cents) as tax_cents
        from public.order_items i join sales s on s.id = i.order_id
        group by 1
      ) t
    ),
    'by_method', (
      select coalesce(jsonb_agg(p order by p.amount_cents desc), '[]') from (
        select pay.method, count(*) as payments, sum(pay.amount_cents) as amount_cents
        from public.payments pay join sales s on s.id = pay.order_id
        where pay.status in ('succeeded', 'partially_refunded', 'refunded')
        group by 1
      ) p
    ),
    'refunded_cents', (
      select coalesce(sum(r.amount_cents), 0) from public.refunds r
      where r.store_id = p_store_id and r.status = 'succeeded' and r.deleted_at is null
    )
  ) into v_result;
  return v_result;
end $$;
revoke execute on function public.store_finance(uuid) from public, anon;
grant execute on function public.store_finance(uuid) to authenticated;
