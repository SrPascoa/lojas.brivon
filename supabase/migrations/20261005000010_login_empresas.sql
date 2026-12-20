-- =============================================================================
-- Login de empresas e plataforma (Supabase Auth, e-mail + palavra-passe, por convite).
-- =============================================================================

-- Caminhos usados pelo login/painel não podem ser links de loja.
alter table public.stores drop constraint stores_slug_reserved;
alter table public.stores add constraint stores_slug_reserved check (lower(slug) <> all (array[
  'admin', 'api', 'auth', 'login', 'logout', 'registo', 'conta', 'checkout', 'carrinho',
  'www', 'static', 'assets', 'public', 'plataforma', 'brivon', 'sitemap', 'robots',
  'entrar', 'sair', 'painel', 'recuperar-palavra-passe', 'nova-palavra-passe'
]));

-- Convites: encontrar uma conta existente pelo e-mail. Só o servidor (service_role).
create function public.find_user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1
$$;
revoke execute on function public.find_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.find_user_id_by_email(text) to service_role;

-- Equipa da loja com e-mails (auth.users não é legível pela API). Só para membros da loja.
create function public.store_team(p_store_id uuid)
returns table (member_id uuid, user_id uuid, email text, role public.store_role, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
    select m.id, m.user_id, u.email::text, m.role, m.created_at
    from public.store_members m
    join auth.users u on u.id = m.user_id
    where m.store_id = p_store_id and m.deleted_at is null
    order by m.created_at;
end $$;
revoke execute on function public.store_team(uuid) from public, anon;
grant execute on function public.store_team(uuid) to authenticated;
