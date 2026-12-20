-- =============================================================================
-- Experiência grátis sem escolher plano.
--   * Ao criar a loja a empresa já não escolhe plano: durante os 14 dias tem todas as
--     funcionalidades e não tem limites de produtos nem de equipa.
--   * O plano escolhe-se no painel (o aviso aparece nos últimos dias da experiência);
--     ao escolher, os limites do plano são validados (como já acontecia ao descer de plano).
--   * Terminada a experiência, valem as funcionalidades e os limites do plano da loja.
-- =============================================================================

-- Experiência a decorrer (o mesmo critério que private.store_is_open usa para 'trial').
create function private.store_in_trial(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.stores s
     where s.id = p_store_id and s.deleted_at is null and s.billing_status = 'trial'
       and (s.trial_ends_at is null or s.trial_ends_at > now()))
$$;

-- Todas as funcionalidades que um plano pode ter (a mesma lista de platform_update_plan).
create function private.all_plan_features() returns text[]
language sql immutable set search_path = '' as $$
  select array['custom_domain', 'invoicing', 'ctt', 'abandoned_cart', 'gift_cards',
               'marketing_pixels', 'csv_export', 'priority_support']
$$;

grant execute on function private.store_in_trial(uuid), private.all_plan_features() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Funcionalidades: todas durante a experiência
-- -----------------------------------------------------------------------------
create or replace function private.store_has_feature(p_store_id uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.store_in_trial(p_store_id) or exists (
    select 1 from public.stores s join public.platform_plans p on p.code = s.plan_code
     where s.id = p_store_id and p_feature = any (p.features)
  )
$$;

create or replace function public.store_access(p_store_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'open', private.store_is_open(s.id),
    'plan_code', s.plan_code,
    'plan_name', p.name,
    'features', to_jsonb(case when private.store_in_trial(s.id) then private.all_plan_features() else p.features end)
  )
  from public.stores s join public.platform_plans p on p.code = s.plan_code
  where s.id = p_store_id and s.deleted_at is null
$$;

-- -----------------------------------------------------------------------------
-- 2. Limites de catálogo e equipa: não se aplicam durante a experiência
-- -----------------------------------------------------------------------------
create or replace function private.enforce_plan_product_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
  v_plan_name text;
  v_count integer;
begin
  if private.store_in_trial(new.store_id) then return new; end if;
  select p.max_products, p.name into v_max, v_plan_name
    from public.stores s join public.platform_plans p on p.code = s.plan_code
   where s.id = new.store_id;
  if v_max is not null then
    select count(*) into v_count from public.products where store_id = new.store_id and deleted_at is null;
    if v_count >= v_max then
      raise exception 'Atingiu o limite de % produtos do plano %. Mude de plano em Plano e faturação.', v_max, v_plan_name
        using errcode = 'PT001';
    end if;
  end if;
  return new;
end $$;

create or replace function private.enforce_plan_member_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
  v_plan_name text;
  v_count integer;
begin
  if private.store_in_trial(new.store_id) then return new; end if;
  select p.max_members, p.name into v_max, v_plan_name
    from public.stores s join public.platform_plans p on p.code = s.plan_code
   where s.id = new.store_id;
  if v_max is not null then
    select count(*) into v_count from public.store_members where store_id = new.store_id and deleted_at is null;
    if v_count >= v_max then
      raise exception 'Atingiu o limite de % membros de equipa do plano %. Mude de plano em Plano e faturação.', v_max, v_plan_name
        using errcode = 'PT001';
    end if;
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Registo autónomo: o plano passa a ser opcional
-- -----------------------------------------------------------------------------
create or replace function public.self_service_create_store(p_name text, p_slug text, p_plan_code text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_store_id uuid;
begin
  if v_uid is null then
    raise exception 'Sem sessão' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = v_uid and email_confirmed_at is not null) then
    raise exception 'Confirme primeiro o seu e-mail.' using errcode = 'PT001';
  end if;
  if (select count(*) from public.store_members m join public.stores s on s.id = m.store_id
       where m.user_id = v_uid and m.role = 'owner' and m.deleted_at is null and s.deleted_at is null) >= 3 then
    raise exception 'Já é responsável por 3 lojas. Fale com a Brivon para abrir mais.' using errcode = 'PT001';
  end if;
  if p_plan_code is not null and not exists (select 1 from public.platform_plans where code = p_plan_code and deleted_at is null) then
    raise exception 'Plano desconhecido.' using errcode = 'PT001';
  end if;

  v_store_id := private.provision_store(btrim(p_name), btrim(p_slug), v_uid);
  update public.stores
     set plan_code = coalesce(p_plan_code, plan_code), billing_status = 'trial', trial_ends_at = now() + interval '14 days'
   where id = v_store_id;
  return v_store_id;
end $$;
revoke execute on function public.self_service_create_store(text, text, text) from public, anon;
grant execute on function public.self_service_create_store(text, text, text) to authenticated;
