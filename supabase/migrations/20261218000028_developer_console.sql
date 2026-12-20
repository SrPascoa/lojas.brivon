-- =============================================================================
-- Developer Console da Brivon (/developer): o que faltava na base de dados.
--   1. Lojas internas (demonstração/teste) ficam fora das métricas e da faturação.
--   2. Números por loja e utilizadores das empresas, só para admins da plataforma.
--   3. Edição dos planos e prolongamento da experiência grátis.
--   4. Avisos da Brivon às empresas, mostrados no painel de cada loja.
--   5. Resolver de uma vez todas as ocorrências do mesmo erro.
--   6. Configurações e ligações da plataforma Brivon (Stripe, Transferência Bancária, Resend/SMTP e Sentry no Vault).
-- =============================================================================

-- O endereço da consola não pode ser link de uma loja (só valida lojas novas).
alter table public.stores drop constraint stores_slug_reserved;
alter table public.stores add constraint stores_slug_reserved check (lower(slug) <> all (array[
  'admin', 'api', 'auth', 'login', 'logout', 'registo', 'conta', 'checkout', 'carrinho',
  'www', 'static', 'assets', 'public', 'plataforma', 'brivon', 'sitemap', 'robots',
  'planos', 'precos', 'criar-loja', 'painel', 'entrar', 'sair', 'nova-palavra-passe', 'recuperar-palavra-passe',
  'developer'
])) not valid;

-- -----------------------------------------------------------------------------
-- 1. Lojas internas
-- -----------------------------------------------------------------------------
alter table public.stores add column internal boolean not null default false;
update public.stores set internal = true where settings ->> 'demo_ramo' = 'true';

create function public.platform_set_store_internal(p_store_id uuid, p_internal boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.stores set internal = coalesce(p_internal, false) where id = p_store_id and deleted_at is null;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Leituras agregadas (sem dados dos clientes das lojas)
-- -----------------------------------------------------------------------------
create function public.platform_store_stats()
returns table (store_id uuid, internal boolean, owner_email text, products integer, members integer,
               orders_30d integer, sales_30d_cents bigint, prev_sales_30d_cents bigint, last_order_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
    select s.id, s.internal,
           (select u.email::text from public.store_members m join auth.users u on u.id = m.user_id
             where m.store_id = s.id and m.role = 'owner' and m.deleted_at is null order by m.created_at limit 1),
           (select count(*)::int from public.products p where p.store_id = s.id and p.deleted_at is null),
           (select count(*)::int from public.store_members m where m.store_id = s.id and m.deleted_at is null),
           coalesce(o.orders_30d, 0), coalesce(o.sales_30d, 0), coalesce(o.prev_30d, 0), o.last_at
      from public.stores s
      left join (
        select x.store_id,
               (count(*) filter (where x.placed_at >= now() - interval '30 days'))::int as orders_30d,
               (sum(x.total_cents) filter (where x.placed_at >= now() - interval '30 days'))::bigint as sales_30d,
               (sum(x.total_cents) filter (where x.placed_at < now() - interval '30 days'
                                             and x.placed_at >= now() - interval '60 days'))::bigint as prev_30d,
               max(x.placed_at) as last_at
          from public.orders x
         where x.deleted_at is null and private.is_sale(x.status)
         group by x.store_id
      ) o on o.store_id = s.id
     where s.deleted_at is null;
end $$;

-- Contas das empresas (equipas das lojas) e da Brivon. Os clientes finais das lojas não entram aqui.
create function public.platform_users()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz,
               confirmed boolean, platform_admin boolean, stores jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null,
           exists (select 1 from public.platform_admins a where a.user_id = u.id and a.deleted_at is null),
           coalesce(m.stores, '[]'::jsonb)
      from auth.users u
      left join lateral (
        select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', sm.role) order by s.name) as stores
          from public.store_members sm join public.stores s on s.id = sm.store_id and s.deleted_at is null
         where sm.user_id = u.id and sm.deleted_at is null
      ) m on true
     where m.stores is not null
        or exists (select 1 from public.platform_admins a where a.user_id = u.id and a.deleted_at is null)
     order by u.created_at desc;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Planos e experiência grátis
-- -----------------------------------------------------------------------------
-- Preço novo: vale para subscrições e pedidos novos. Quem já paga pela Stripe mantém o preço com que subscreveu.
create function public.platform_update_plan(
  p_code text, p_name text, p_tagline text, p_monthly_cents integer,
  p_max_products integer, p_max_members integer, p_features text[]
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 40 then
    raise exception 'O nome do plano deve ter 2 a 40 caracteres.' using errcode = 'PT001';
  end if;
  if p_monthly_cents is null or p_monthly_cents not between 100 and 1000000 then
    raise exception 'A mensalidade deve ficar entre 1 € e 10 000 €.' using errcode = 'PT001';
  end if;
  if p_max_products < 1 or p_max_members < 1 then
    raise exception 'Os limites têm de ser pelo menos 1 (vazio = ilimitado).' using errcode = 'PT001';
  end if;
  if not coalesce(p_features, '{}') <@ array['custom_domain', 'invoicing', 'ctt', 'abandoned_cart', 'gift_cards',
                                            'marketing_pixels', 'csv_export', 'priority_support'] then
    raise exception 'Funcionalidade desconhecida.' using errcode = 'PT001';
  end if;
  update public.platform_plans
     set name = btrim(p_name), tagline = nullif(btrim(coalesce(p_tagline, '')), ''), monthly_cents = p_monthly_cents,
         max_products = p_max_products, max_members = p_max_members, features = coalesce(p_features, '{}')
   where code = p_code and deleted_at is null;
  if not found then raise exception 'Plano desconhecido.' using errcode = 'PT001'; end if;
end $$;

-- Dá mais dias de experiência, a contar do fim atual (ou de hoje, se já terminou). Reabre a loja.
create function public.platform_extend_trial(p_store_id uuid, p_days integer) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_store public.stores;
  v_until timestamptz;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'Indique entre 1 e 90 dias.' using errcode = 'PT001';
  end if;
  select * into v_store from public.stores where id = p_store_id and deleted_at is null for update;
  if not found then raise exception 'Loja inexistente.' using errcode = 'PT001'; end if;
  if private.store_has_live_stripe(p_store_id) then
    raise exception 'A loja já tem uma subscrição Stripe: a experiência é gerida pela Stripe.' using errcode = 'PT001';
  end if;
  if v_store.billing_status not in ('trial', 'cancelled') then
    raise exception 'A loja tem um plano ativo: não está em experiência.' using errcode = 'PT001';
  end if;
  v_until := greatest(now(), v_store.trial_ends_at) + make_interval(days => p_days);
  update public.stores set billing_status = 'trial', trial_ends_at = v_until where id = p_store_id;
  return v_until;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Avisos da Brivon às empresas
-- -----------------------------------------------------------------------------
create table public.platform_announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(btrim(title)) between 3 and 120),
  body        text not null check (length(btrim(body)) between 3 and 1000),
  severity    text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  plan_code   text references public.platform_plans (code),   -- null = empresas de todos os planos
  published   boolean not null default false,
  expires_at  timestamptz,
  created_by  uuid default auth.uid() references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create trigger set_updated_at before update on public.platform_announcements for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_announcements for each row execute function private.prevent_hard_delete();
alter table public.platform_announcements enable row level security;

-- As contas de cliente das lojas também são "authenticated": os avisos são só para as equipas.
create function private.is_any_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.store_members where user_id = (select auth.uid()) and deleted_at is null)
$$;
grant execute on function private.is_any_staff() to authenticated;

create policy "equipas das lojas veem avisos publicados" on public.platform_announcements
  for select to authenticated using (
    published and deleted_at is null and (expires_at is null or expires_at > now()) and private.is_any_staff());
create policy "plataforma vê todos os avisos" on public.platform_announcements
  for select to authenticated using (private.is_platform_admin());
create policy "plataforma cria avisos" on public.platform_announcements
  for insert to authenticated with check (private.is_platform_admin());
create policy "plataforma altera avisos" on public.platform_announcements
  for update to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());
revoke all on public.platform_announcements from anon, authenticated;
grant select on public.platform_announcements to authenticated;
grant insert (title, body, severity, plan_code, published, expires_at) on public.platform_announcements to authenticated;
grant update (title, body, severity, plan_code, published, expires_at, deleted_at) on public.platform_announcements to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Erros: o mesmo erro repete-se muitas vezes; resolve-se o grupo todo
-- -----------------------------------------------------------------------------
create function public.platform_resolve_errors(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.error_logs set resolved_at = now()
   where id = any (p_ids) and resolved_at is null and deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Faturação manual do mês: igual à anterior, mas sem as lojas internas
-- -----------------------------------------------------------------------------
create or replace function public.platform_generate_invoices(p_month text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_row record;
  v_orders integer;
  v_gross integer;
  v_refunded integer;
  v_net integer;
  v_sub integer;
  v_comm integer;
  v_subtotal integer;
  v_tax integer;
  v_code text;
  v_created integer := 0;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Indique o mês no formato AAAA-MM.' using errcode = 'PT001';
  end if;

  v_start := ((p_month || '-01')::date::timestamp at time zone 'Europe/Lisbon');
  v_end := (((p_month || '-01')::date + interval '1 month')::timestamp at time zone 'Europe/Lisbon');

  for v_row in
    select s.id as store_id, s.plan_code,
           coalesce(s.custom_monthly_cents, p.monthly_cents) as monthly_cents,
           coalesce(s.custom_commission_bp, p.commission_bp) as commission_bp
      from public.stores s
      join public.platform_plans p on p.code = s.plan_code
     where s.deleted_at is null and not s.internal and s.status in ('active', 'suspended')
       and s.billing_status in ('active', 'past_due')
       and not exists (select 1 from public.platform_subscriptions ps
                        where ps.store_id = s.id and (ps.stripe_subscription_id is not null or ps.paid_until is not null) and ps.deleted_at is null)
  loop
    if exists (select 1 from public.platform_invoices where store_id = v_row.store_id and period_month = p_month and deleted_at is null) then
      continue;
    end if;

    select count(*)::int, coalesce(sum(o.total_cents), 0)::int
      into v_orders, v_gross
      from public.orders o
     where o.store_id = v_row.store_id and o.deleted_at is null
       and o.status in ('paid', 'processing', 'shipped', 'delivered', 'refunded')
       and o.paid_at >= v_start and o.paid_at < v_end;

    select coalesce(sum(r.amount_cents), 0)::int into v_refunded
      from public.refunds r
     where r.store_id = v_row.store_id and r.deleted_at is null and r.status = 'succeeded'
       and r.completed_at >= v_start and r.completed_at < v_end;

    v_net := greatest(0, v_gross - v_refunded);
    v_sub := v_row.monthly_cents;
    v_comm := round(v_net::numeric * v_row.commission_bp / 10000)::int;
    v_subtotal := v_sub + v_comm;
    if v_subtotal = 0 then continue; end if;

    v_tax := round(v_subtotal::numeric * 0.23)::int; -- IVA 23% (serviço B2B em Portugal)
    v_code := 'BRV-' || replace(p_month, '-', '') || '-' || lpad(nextval('private.platform_invoice_seq')::text, 4, '0');

    insert into public.platform_invoices (
      invoice_code, store_id, period_month, plan_code, orders_count, net_sales_cents,
      subscription_cents, commission_bp, commission_cents, subtotal_cents, tax_cents, total_cents, due_at
    ) values (
      v_code, v_row.store_id, p_month, v_row.plan_code, v_orders, v_net,
      v_sub, v_row.commission_bp, v_comm, v_subtotal, v_tax, v_subtotal + v_tax, now() + interval '15 days'
    );
    v_created := v_created + 1;
  end loop;
  return v_created;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Configurações e ligações da própria plataforma Brivon (segredos no Vault)
-- -----------------------------------------------------------------------------
create table public.platform_settings (
  id                       boolean primary key default true check (id),
  stripe_enabled           boolean not null default true,
  stripe_mode              text check (stripe_mode in ('test', 'live')),
  stripe_secret_id         uuid,
  stripe_webhook_secret_id uuid,
  stripe_tax_rate_id       text,
  transfer_enabled         boolean not null default true,
  bank_holder              text not null default 'Brivon Unipessoal, Lda.',
  bank_iban                text,
  bank_name                text,
  admin_email              text not null default 'geral@brivon.pt',
  resend_secret_id         uuid,
  resend_from              text,
  resend_from_name         text not null default 'Lojas Brivon',
  auth_smtp                boolean,
  sentry_secret_id         uuid,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  deleted_at               timestamptz
);
insert into public.platform_settings (id) values (true) on conflict do nothing;
create trigger set_updated_at before update on public.platform_settings for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_settings for each row execute function private.prevent_hard_delete();
alter table public.platform_settings enable row level security;
create policy "plataforma vê configurações" on public.platform_settings
  for select to authenticated using (private.is_platform_admin());
revoke all on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to authenticated;

-- Guarda, atualiza ou limpa um segredo da plataforma no Supabase Vault (reutiliza o registo pelo nome).
create function private.save_platform_secret(
  p_current uuid, p_secret text, p_clear boolean, p_name text, p_desc text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_val text := nullif(btrim(coalesce(p_secret, '')), '');
  v_id  uuid;
begin
  if v_val is null then
    if coalesce(p_clear, false) then
      if p_current is not null then perform vault.update_secret(p_current, ''); end if;
      return null;
    end if;
    return p_current;
  end if;
  if p_current is not null then
    perform vault.update_secret(p_current, v_val);
    return p_current;
  end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is not null then
    perform vault.update_secret(v_id, v_val);
    return v_id;
  end if;
  return vault.create_secret(v_val, p_name, p_desc);
end $$;
revoke execute on function private.save_platform_secret(uuid, text, boolean, text, text) from public, anon, authenticated;

create function public.platform_save_stripe_settings(
  p_enabled boolean, p_secret_key text, p_clear_secret boolean,
  p_webhook_secret text, p_clear_webhook boolean, p_tax_rate_id text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cur     public.platform_settings;
  v_key     text := nullif(btrim(coalesce(p_secret_key, '')), '');
  v_wh      text := nullif(btrim(coalesce(p_webhook_secret, '')), '');
  v_tax     text := nullif(btrim(coalesce(p_tax_rate_id, '')), '');
  v_old_key text;
  v_new_id  uuid;
  v_wh_id   uuid;
  v_mode    text;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if v_key is not null and v_key !~ '^(sk|rk)_(live|test)_[A-Za-z0-9_-]{8,}$' then
    raise exception 'A chave secreta da Stripe deve começar por sk_live_ ou sk_test_.' using errcode = 'PT001';
  end if;
  if v_wh is not null and v_wh !~ '^whsec_[A-Za-z0-9_-]{8,}$' then
    raise exception 'O segredo do webhook deve começar por whsec_.' using errcode = 'PT001';
  end if;
  if v_tax is not null and v_tax !~ '^txr_[A-Za-z0-9_-]+$' then
    raise exception 'O ID da taxa de IVA na Stripe começa por txr_ (deixe vazio para usar o Stripe Tax).' using errcode = 'PT001';
  end if;

  select * into v_cur from public.platform_settings where id = true for update;
  if v_cur.stripe_secret_id is not null then
    select decrypted_secret into v_old_key from vault.decrypted_secrets where id = v_cur.stripe_secret_id;
  end if;

  v_new_id := private.save_platform_secret(v_cur.stripe_secret_id, v_key, p_clear_secret, 'platform:stripe_secret_key', 'Brivon Stripe Secret Key');
  v_wh_id  := private.save_platform_secret(v_cur.stripe_webhook_secret_id, v_wh, p_clear_webhook, 'platform:stripe_webhook_secret', 'Brivon Stripe Webhook Secret');
  v_mode   := case
                when v_new_id is null then null
                when v_key is not null then case when v_key ~ '^(sk|rk)_live_' then 'live' else 'test' end
                else v_cur.stripe_mode
              end;

  update public.platform_settings
     set stripe_enabled = coalesce(p_enabled, true),
         stripe_mode = v_mode,
         stripe_secret_id = v_new_id,
         stripe_webhook_secret_id = v_wh_id,
         stripe_tax_rate_id = v_tax
   where id = true;

  -- Se a chave Stripe mudou (ex.: de teste para produção ou para outra conta), limpa IDs antigos de preços/produtos.
  if (v_key is not null and v_key is distinct from v_old_key) or (v_new_id is null and v_cur.stripe_secret_id is not null) then
    update public.platform_plans set stripe_product_id = null, stripe_price_id = null, stripe_price_cents = null;
  end if;
end $$;

create function public.platform_save_transfer_settings(
  p_enabled boolean, p_holder text, p_iban text, p_bank_name text, p_admin_email text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_holder     text := btrim(coalesce(p_holder, ''));
  v_iban       text := nullif(upper(regexp_replace(coalesce(p_iban, ''), '\s+', '', 'g')), '');
  v_bank       text := nullif(btrim(coalesce(p_bank_name, '')), '');
  v_email      text := lower(btrim(coalesce(p_admin_email, '')));
  v_rearranged text;
  v_digits     text := '';
  v_ch         text;
  i            integer;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if length(v_holder) not between 2 and 120 then
    raise exception 'Indique o titular da conta bancária (2 a 120 caracteres).' using errcode = 'PT001';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Indique um e-mail válido para receber os alertas e comprovativos.' using errcode = 'PT001';
  end if;
  if v_iban is not null then
    if v_iban !~ '^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$' or (v_iban like 'PT%' and length(v_iban) <> 25) then
      raise exception 'Formato de IBAN inválido (em Portugal tem 25 caracteres: PT50…).' using errcode = 'PT001';
    end if;
    v_rearranged := substring(v_iban from 5) || substring(v_iban from 1 for 4);
    for i in 1 .. length(v_rearranged) loop
      v_ch := substring(v_rearranged from i for 1);
      v_digits := v_digits || case when v_ch between 'A' and 'Z' then (ascii(v_ch) - 55)::text else v_ch end;
    end loop;
    if mod(v_digits::numeric, 97) <> 1 then
      raise exception 'IBAN inválido: os dígitos de controlo não conferem.' using errcode = 'PT001';
    end if;
  end if;

  update public.platform_settings
     set transfer_enabled = coalesce(p_enabled, true),
         bank_holder = v_holder,
         bank_iban = v_iban,
         bank_name = v_bank,
         admin_email = v_email
   where id = true;
end $$;

create function public.platform_save_email_settings(
  p_api_key text, p_clear_key boolean, p_from_email text, p_from_name text, p_auth_smtp boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cur  public.platform_settings;
  v_key  text := nullif(btrim(coalesce(p_api_key, '')), '');
  v_from text := nullif(lower(btrim(coalesce(p_from_email, ''))), '');
  v_name text := coalesce(nullif(btrim(coalesce(p_from_name, '')), ''), 'Lojas Brivon');
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if v_key is not null and v_key !~ '^re_[A-Za-z0-9_-]{8,}$' then
    raise exception 'A API key do Resend deve começar por re_.' using errcode = 'PT001';
  end if;
  if v_from is not null and v_from !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Indique um e-mail de envio válido (ex.: notificacoes@brivon.pt).' using errcode = 'PT001';
  end if;
  if length(v_name) > 80 then
    raise exception 'O nome de remetente não pode ter mais de 80 caracteres.' using errcode = 'PT001';
  end if;

  select * into v_cur from public.platform_settings where id = true for update;
  update public.platform_settings
     set resend_secret_id = private.save_platform_secret(v_cur.resend_secret_id, v_key, p_clear_key, 'platform:resend_api_key', 'Brivon Resend API Key'),
         resend_from = v_from,
         resend_from_name = v_name,
         auth_smtp = p_auth_smtp
   where id = true;
end $$;

create function public.platform_save_monitoring_settings(p_sentry_dsn text, p_clear_dsn boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cur public.platform_settings;
  v_dsn text := nullif(btrim(coalesce(p_sentry_dsn, '')), '');
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if v_dsn is not null and v_dsn !~ '^https://[^@\s]+@[^/\s]+/\d+' then
    raise exception 'O DSN do Sentry deve ter o formato https://chave@o0.ingest.sentry.io/0.' using errcode = 'PT001';
  end if;
  select * into v_cur from public.platform_settings where id = true for update;
  update public.platform_settings
     set sentry_secret_id = private.save_platform_secret(v_cur.sentry_secret_id, v_dsn, p_clear_dsn, 'platform:sentry_dsn', 'Brivon Sentry DSN')
   where id = true;
end $$;

-- Leitura dos segredos desencriptados: EXCLUSIVA para o servidor (service_role).
create function public.platform_get_runtime_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'stripe_enabled',        ps.stripe_enabled,
    'stripe_mode',           ps.stripe_mode,
    'stripe_secret_key',     nullif(sk.decrypted_secret, ''),
    'stripe_webhook_secret', nullif(wh.decrypted_secret, ''),
    'stripe_tax_rate_id',    ps.stripe_tax_rate_id,
    'transfer_enabled',      ps.transfer_enabled,
    'bank_holder',           ps.bank_holder,
    'bank_iban',             ps.bank_iban,
    'bank_name',             ps.bank_name,
    'admin_email',           ps.admin_email,
    'resend_api_key',        nullif(rk.decrypted_secret, ''),
    'resend_from',           ps.resend_from,
    'resend_from_name',      ps.resend_from_name,
    'auth_smtp',             ps.auth_smtp,
    'sentry_dsn',            nullif(sd.decrypted_secret, '')
  )
  from public.platform_settings ps
  left join vault.decrypted_secrets sk on sk.id = ps.stripe_secret_id
  left join vault.decrypted_secrets wh on wh.id = ps.stripe_webhook_secret_id
  left join vault.decrypted_secrets rk on rk.id = ps.resend_secret_id
  left join vault.decrypted_secrets sd on sd.id = ps.sentry_secret_id
  where ps.id = true
$$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke execute on function public.platform_set_store_internal(uuid, boolean), public.platform_store_stats(), public.platform_users(),
  public.platform_update_plan(text, text, text, integer, integer, integer, text[]), public.platform_extend_trial(uuid, integer),
  public.platform_resolve_errors(uuid[]),
  public.platform_save_stripe_settings(boolean, text, boolean, text, boolean, text),
  public.platform_save_transfer_settings(boolean, text, text, text, text),
  public.platform_save_email_settings(text, boolean, text, text, boolean),
  public.platform_save_monitoring_settings(text, boolean) from public, anon;
grant execute on function public.platform_set_store_internal(uuid, boolean), public.platform_store_stats(), public.platform_users(),
  public.platform_update_plan(text, text, text, integer, integer, integer, text[]), public.platform_extend_trial(uuid, integer),
  public.platform_resolve_errors(uuid[]),
  public.platform_save_stripe_settings(boolean, text, boolean, text, boolean, text),
  public.platform_save_transfer_settings(boolean, text, text, text, text),
  public.platform_save_email_settings(text, boolean, text, text, boolean),
  public.platform_save_monitoring_settings(text, boolean) to authenticated;

revoke execute on function public.platform_get_runtime_settings() from public, anon, authenticated;
grant execute on function public.platform_get_runtime_settings() to service_role;
