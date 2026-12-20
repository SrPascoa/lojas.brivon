-- =============================================================================
-- Auditoria (dez. 2026): correções de segurança.
-- =============================================================================

-- 1) Notas internas das encomendas (staff_note) só para a equipa.
-- O RLS de orders deixa o cliente ler as suas encomendas, e o RLS filtra linhas, não colunas:
-- sem isto, um cliente (ou um convidado, pela sessão anónima) lia a nota pela API.
-- Os papéis da API passam a ter SELECT em todas as colunas exceto staff_note.
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders' and column_name <> 'staff_note';
  execute 'revoke select on public.orders from anon, authenticated';
  execute format('grant select (%s) on public.orders to anon, authenticated', v_cols);
end $$;

-- A equipa lê a nota por aqui (o painel mostra-a no detalhe da encomenda).
create or replace function public.order_staff_note(p_order_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_store uuid;
  v_note text;
begin
  select store_id, staff_note into v_store, v_note from public.orders where id = p_order_id;
  if v_store is null or not private.can_manage_orders(v_store) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return v_note;
end $$;
revoke execute on function public.order_staff_note(uuid) from public, anon;
grant execute on function public.order_staff_note(uuid) to authenticated;

-- As finanças liam "o.*" (que inclui staff_note): passam a ler só as colunas de que precisam.
create or replace function public.store_finance(p_store_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_from date := (date_trunc('month', now() at time zone 'Europe/Lisbon') - interval '11 months')::date;
  v_result jsonb;
begin
  if not private.can_manage_orders(p_store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  with sales as (
    select o.id, o.placed_at, o.total_cents, o.tax_cents, o.shipping_cents, o.discount_cents from public.orders o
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
