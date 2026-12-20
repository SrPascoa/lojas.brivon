-- =============================================================================
-- Contas de cliente nas lojas (e-mail + palavra-passe ou Google).
-- Uma conta Supabase serve todas as lojas; em cada loja liga-se a UMA ficha de cliente
-- (public.customers), e é por essa ficha que o RLS mostra as encomendas.
--
-- Compras como convidado ficam ligadas à sessão anónima do visitante. Quando a pessoa entra
-- com uma conta cujo e-mail está CONFIRMADO, a ficha com esse e-mail passa para a conta e as
-- encomendas antigas aparecem. Nunca se liga por e-mail não confirmado (senão bastava registar
-- o e-mail de outra pessoa para ver as encomendas dela).
-- =============================================================================

create or replace function private.is_anonymous_user(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_anonymous from auth.users where id = p_user_id), true)
$$;
revoke execute on function private.is_anonymous_user(uuid) from public, anon, authenticated;

-- Liga a conta autenticada à ficha de cliente da loja (cria-a se não existir). Idempotente:
-- a app chama-a ao entrar, na página "A minha conta" e depois de cada encomenda.
create or replace function public.customer_account_link(p_store_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed boolean;
  v_anonymous boolean;
  v_meta jsonb;
  v_mine uuid;
  v_match public.customers;
begin
  if v_uid is null then raise exception 'Sessão necessária' using errcode = '42501'; end if;
  select lower(email), email_confirmed_at is not null, coalesce(is_anonymous, false), coalesce(raw_user_meta_data, '{}')
    into v_email, v_confirmed, v_anonymous, v_meta
  from auth.users where id = v_uid;
  if v_email is null or v_anonymous or not v_confirmed then return null; end if;
  if not exists (select 1 from public.stores where id = p_store_id and status = 'active' and deleted_at is null) then
    raise exception 'Loja indisponível' using errcode = 'PT001';
  end if;

  select id into v_mine from public.customers
   where store_id = p_store_id and user_id = v_uid and deleted_at is null;
  select * into v_match from public.customers
   where store_id = p_store_id and email = v_email and deleted_at is null for update;

  if v_mine is not null then return v_mine; end if;

  if v_match.id is not null then
    -- Ficha de convidado (sem conta ou de sessão anónima) com o mesmo e-mail: passa para a conta.
    if v_match.user_id is null or private.is_anonymous_user(v_match.user_id) then
      update public.customers set user_id = v_uid where id = v_match.id;
      return v_match.id;
    end if;
    return null;  -- e-mail já ligado a outra conta (não deve acontecer: e-mails de conta são únicos)
  end if;

  insert into public.customers (store_id, user_id, email, first_name, last_name)
  values (p_store_id, v_uid, v_email,
          nullif(coalesce(v_meta ->> 'first_name', v_meta ->> 'given_name', split_part(v_meta ->> 'full_name', ' ', 1)), ''),
          nullif(coalesce(v_meta ->> 'last_name', v_meta ->> 'family_name',
                          nullif(regexp_replace(coalesce(v_meta ->> 'full_name', ''), '^\S+\s*', ''), '')), ''))
  returning id into v_mine;
  return v_mine;
end $$;

-- Encomendas do cliente nesta loja (para "A minha conta"). Inclui o token da página da encomenda.
create or replace function public.my_orders(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.placed_at desc), '[]') from (
    select o.id, o.number, o.status, o.placed_at, o.total_cents, o.access_token, o.reservation_expires_at,
           (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id and i.deleted_at is null) as item_count,
           (select string_agg(i.product_name, ', ' order by i.created_at) from public.order_items i
             where i.order_id = o.id and i.deleted_at is null) as item_names,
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

-- Ao entrar numa conta, o cesto da sessão anónima passa para a conta (junta com o que já lá
-- estiver). Só o servidor chama, depois de confirmar as duas sessões.
create or replace function public.cart_adopt(p_from_user uuid, p_to_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_from public.carts;
  v_to uuid;
  v_moved integer := 0;
begin
  if p_from_user is null or p_to_user is null or p_from_user = p_to_user
     or not private.is_anonymous_user(p_from_user) then
    return 0;
  end if;
  for v_from in select * from public.carts where user_id = p_from_user and status = 'active' and deleted_at is null for update loop
    select id into v_to from public.carts
     where store_id = v_from.store_id and user_id = p_to_user and status = 'active' and deleted_at is null for update;
    if v_to is null then
      update public.carts set user_id = p_to_user, last_activity_at = now() where id = v_from.id;
    else
      -- Mesma variante nos dois cestos: fica a maior quantidade (não duplica o que já foi escolhido).
      update public.cart_items t set quantity = greatest(t.quantity, f.quantity)
        from public.cart_items f
       where f.cart_id = v_from.id and f.deleted_at is null
         and t.cart_id = v_to and t.variant_id = f.variant_id and t.deleted_at is null;
      update public.cart_items f set cart_id = v_to
       where f.cart_id = v_from.id and f.deleted_at is null
         and not exists (select 1 from public.cart_items t where t.cart_id = v_to and t.variant_id = f.variant_id and t.deleted_at is null);
      update public.carts set status = 'abandoned', deleted_at = now() where id = v_from.id;
      update public.carts set last_activity_at = now() where id = v_to;
    end if;
    v_moved := v_moved + 1;
  end loop;
  return v_moved;
end $$;

revoke execute on function public.customer_account_link(uuid), public.my_orders(uuid) from public, anon;
grant execute on function public.customer_account_link(uuid), public.my_orders(uuid) to authenticated;
revoke execute on function public.cart_adopt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cart_adopt(uuid, uuid) to service_role;
