-- =============================================================================
-- Endurecimento aplicado a TODAS as tabelas de public:
--   * updated_at automático
--   * DELETE físico bloqueado (trigger, inclui service_role) + privilégio revogado
--   * tabelas de registo só aceitam inserções
--   * a migration falha se alguma tabela não tiver RLS ativo
-- =============================================================================

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    if not exists (select 1 from pg_class where relname = t.relname
                   and relnamespace = 'public'::regnamespace and relrowsecurity) then
      raise exception 'RLS não está ativo em public.%', t.relname;
    end if;

    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function private.set_updated_at()', t.relname);
    execute format('create trigger prevent_hard_delete before delete on public.%I
                    for each row execute function private.prevent_hard_delete()', t.relname);
    execute format('revoke delete, truncate on public.%I from anon, authenticated', t.relname);
  end loop;
end $$;

-- Tabelas futuras: sem DELETE para os papéis da API.
alter default privileges in schema public revoke delete, truncate on tables from anon, authenticated;

-- Registos imutáveis.
do $$
declare
  t text;
begin
  foreach t in array array['inventory_movements', 'order_status_history', 'coupon_redemptions',
                           'consents', 'audit_log']
  loop
    execute format('create trigger prevent_update before update on public.%I
                    for each row execute function private.prevent_update()', t);
    execute format('revoke update on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Funções privadas: executáveis só onde as policies precisam.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_platform_admin(), private.has_store_role(uuid, public.store_role[]),
  private.is_staff(uuid), private.can_manage_store(uuid), private.can_manage_catalog(uuid),
  private.can_manage_orders(uuid), private.is_store_owner(uuid), private.my_customer_ids(),
  private.try_uuid(text), private.eu_countries()
to anon, authenticated;
