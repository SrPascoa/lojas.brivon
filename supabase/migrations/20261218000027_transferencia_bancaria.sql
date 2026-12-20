-- =============================================================================
-- Planos Brivon pagos por TRANSFERÊNCIA BANCÁRIA (mesmo modelo da app Brivon):
--   * só anual: 12 meses pelo preço de 10, com IVA de 23%;
--   * a empresa pede, recebe uma referência LOJ-AAAA-NNNN, transfere e anexa o comprovativo;
--   * a Brivon confirma em /painel/plataforma e só aí o plano fica ativo por um ano;
--   * 7 dias de cortesia enquanto se espera o dinheiro (uma vez por período pago).
-- A Stripe continua igual. Uma loja nunca paga pelas duas vias ao mesmo tempo.
-- O prefixo LOJ- distingue estes pagamentos dos da app (BRV-), que entram na mesma conta bancária.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Como e até quando a loja pagou (tabela só visível para owner/admin e plataforma)
-- -----------------------------------------------------------------------------
alter table public.platform_subscriptions
  add column payment_method      text not null default 'stripe' check (payment_method in ('stripe', 'transfer')),
  add column paid_until          timestamptz,   -- só transferências: fim do ano pago
  add column grace_until         timestamptz,   -- cortesia; fica preenchida depois de usada, para não se repetir
  add column renewal_notice_days integer;       -- último aviso de renovação enviado (30, 15 ou 7)

-- -----------------------------------------------------------------------------
-- 2. Pedidos de pagamento
-- -----------------------------------------------------------------------------
create sequence private.platform_transfer_seq start 1;

create table public.platform_transfers (
  id                 uuid primary key default gen_random_uuid(),
  store_id           uuid not null references public.stores (id),
  reference          text not null unique,
  plan_code          text not null references public.platform_plans (code),
  net_cents          integer not null check (net_cents > 0),
  vat_cents          integer not null check (vat_cents >= 0),
  amount_cents       integer not null check (amount_cents > 0),
  status             text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'expired', 'cancelled')),
  expires_at         timestamptz not null default (now() + interval '14 days'),
  proof_path         text,
  proof_uploaded_at  timestamptz,
  reminded_at        timestamptz,
  rejection_reason   text check (length(rejection_reason) <= 500),
  requested_by       uuid references auth.users (id),
  decided_by         uuid references auth.users (id),
  decided_at         timestamptz,
  period_start       timestamptz,
  period_end         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  check (net_cents + vat_cents = amount_cents),
  check (status <> 'confirmed' or (decided_at is not null and period_start is not null and period_end is not null))
);
-- Uma referência viva por loja: com duas, não se saberia a qual pertence a transferência.
create unique index platform_transfers_one_pending on public.platform_transfers (store_id) where status = 'pending' and deleted_at is null;
create index platform_transfers_store_idx on public.platform_transfers (store_id, created_at desc);

create trigger set_updated_at before update on public.platform_transfers for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.platform_transfers for each row execute function private.prevent_hard_delete();
alter table public.platform_transfers enable row level security;
create policy "owner/admin e plataforma veem as transferências" on public.platform_transfers
  for select to authenticated using (private.can_manage_store(store_id) or private.is_platform_admin());
revoke insert, update, delete on public.platform_transfers from anon, authenticated;

-- Comprovativos: bucket PRIVADO (trazem IBAN e nome do titular). Sem substituir nem apagar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy "owner/admin enviam comprovativos da própria loja" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'payment-proofs' and private.can_manage_store(private.try_uuid((storage.foldername(name))[1])));
create policy "owner/admin e plataforma veem comprovativos" on storage.objects
  for select to authenticated using (
    bucket_id = 'payment-proofs'
    and (private.can_manage_store(private.try_uuid((storage.foldername(name))[1])) or private.is_platform_admin()));

-- -----------------------------------------------------------------------------
-- 3. Loja aberta: às regras anteriores junta-se a cortesia e o fim do ano pago
-- -----------------------------------------------------------------------------
create or replace function private.store_is_open(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(ps.grace_until > now(), false)
        or case s.billing_status
             when 'active' then ps.paid_until is null or ps.paid_until > now()
             when 'past_due' then ps.paid_until is null or ps.paid_until > now()
             when 'trial' then s.trial_ends_at is null or s.trial_ends_at > now()
             else false
           end
      from public.stores s
      left join public.platform_subscriptions ps on ps.store_id = s.id and ps.deleted_at is null
     where s.id = p_store_id and s.deleted_at is null
  ), false)
$$;

-- Subscrição Stripe que ainda cobra (ou tenta cobrar) sozinha.
create function private.store_has_live_stripe(p_store_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_subscriptions
     where store_id = p_store_id and deleted_at is null and stripe_subscription_id is not null
       and stripe_status in ('active', 'trialing', 'past_due', 'unpaid', 'paused'))
$$;

-- -----------------------------------------------------------------------------
-- 4. A empresa pede para pagar. O valor calcula-se sempre aqui, nunca vem do browser.
-- -----------------------------------------------------------------------------
create function public.store_transfer_request(p_store_id uuid, p_plan_code text) returns public.platform_transfers
language plpgsql security definer set search_path = '' as $$
declare
  v_store   public.stores;
  v_plan    public.platform_plans;
  v_sub     public.platform_subscriptions;
  v_pending public.platform_transfers;
  v_new     public.platform_transfers;
  v_net     integer;
  v_vat     integer;
  v_count   integer;
begin
  if not private.can_manage_store(p_store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_store from public.stores where id = p_store_id and deleted_at is null for update;
  if not found then raise exception 'Loja inexistente.' using errcode = 'PT001'; end if;
  select * into v_plan from public.platform_plans where code = p_plan_code and deleted_at is null;
  if not found then raise exception 'Plano desconhecido.' using errcode = 'PT001'; end if;
  select * into v_sub from public.platform_subscriptions where store_id = p_store_id;

  if private.store_has_live_stripe(p_store_id) then
    raise exception 'A subscrição já é cobrada automaticamente. Cancele-a primeiro em "Pagamento e faturas" para passar a pagar por transferência.'
      using errcode = 'PT001';
  end if;
  if v_sub.paid_until > now() then
    if p_plan_code <> v_store.plan_code then
      raise exception 'O plano atual está pago até %. Para mudar de plano antes disso, contacte a Brivon.',
        to_char(v_sub.paid_until at time zone 'Europe/Lisbon', 'DD/MM/YYYY') using errcode = 'PT001';
    end if;
    if v_sub.paid_until > now() + interval '60 days' then
      raise exception 'O plano está pago até %. Pode renovar nos últimos 60 dias.',
        to_char(v_sub.paid_until at time zone 'Europe/Lisbon', 'DD/MM/YYYY') using errcode = 'PT001';
    end if;
  end if;

  -- Como na subscrição por cartão: descer de plano não pode deixar a loja acima dos limites.
  if v_plan.max_products is not null then
    select count(*) into v_count from public.products where store_id = p_store_id and deleted_at is null;
    if v_count > v_plan.max_products then
      raise exception 'O plano % permite até % produtos e a loja tem %. Apague produtos primeiro.',
        v_plan.name, v_plan.max_products, v_count using errcode = 'PT001';
    end if;
  end if;
  if v_plan.max_members is not null then
    select count(*) into v_count from public.store_members where store_id = p_store_id and deleted_at is null;
    if v_count > v_plan.max_members then
      raise exception 'O plano % permite até % membros e a equipa tem %. Remova membros primeiro.',
        v_plan.name, v_plan.max_members, v_count using errcode = 'PT001';
    end if;
  end if;

  -- 12 meses pelo preço de 10. O preço negociado só vale para o plano em que foi negociado.
  v_net := 10 * case when v_store.plan_code = v_plan.code
                     then coalesce(v_store.custom_monthly_cents, v_plan.monthly_cents) else v_plan.monthly_cents end;
  if v_net <= 0 then raise exception 'Este plano não tem nada a pagar.' using errcode = 'PT001'; end if;
  v_vat := round(v_net::numeric * 0.23)::int;

  select * into v_pending from public.platform_transfers
   where store_id = p_store_id and status = 'pending' and deleted_at is null for update;
  if found then
    if v_pending.plan_code = v_plan.code and v_pending.amount_cents = v_net + v_vat then return v_pending; end if;
    if v_pending.proof_path is not null then
      raise exception 'Já enviou o comprovativo do pedido %. Para o alterar, contacte a Brivon.', v_pending.reference using errcode = 'PT001';
    end if;
    update public.platform_transfers set status = 'cancelled' where id = v_pending.id;
  end if;

  insert into public.platform_transfers (store_id, reference, plan_code, net_cents, vat_cents, amount_cents, requested_by)
  values (p_store_id,
          'LOJ-' || to_char(now() at time zone 'Europe/Lisbon', 'YYYY') || '-'
                 || lpad(nextval('private.platform_transfer_seq')::text, 4, '0'),
          v_plan.code, v_net, v_vat, v_net + v_vat, (select auth.uid()))
  returning * into v_new;

  -- Cortesia de 7 dias depois do acesso que já tem. Só se dá se ainda não foi usada neste período.
  insert into public.platform_subscriptions (store_id, grace_until)
  values (p_store_id, greatest(now(), case when v_store.billing_status = 'trial' then v_store.trial_ends_at end, v_sub.paid_until) + interval '7 days')
  on conflict (store_id) do update
    set grace_until = coalesce(public.platform_subscriptions.grace_until, excluded.grace_until);
  return v_new;
end $$;

create function public.store_transfer_register_proof(p_transfer_id uuid, p_path text) returns public.platform_transfers
language plpgsql security definer set search_path = '' as $$
declare
  v public.platform_transfers;
begin
  select * into v from public.platform_transfers where id = p_transfer_id and deleted_at is null for update;
  if not found or not private.can_manage_store(v.store_id) then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v.status <> 'pending' then
    raise exception 'Este pedido já não está à espera de pagamento.' using errcode = 'PT001';
  end if;
  if p_path is null or split_part(p_path, '/', 1) <> v.store_id::text
     or not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_path) then
    raise exception 'Comprovativo inválido.' using errcode = 'PT001';
  end if;
  update public.platform_transfers set proof_path = p_path, proof_uploaded_at = now() where id = v.id returning * into v;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Decisão da Brivon
-- -----------------------------------------------------------------------------
create function public.platform_transfer_confirm(p_transfer_id uuid) returns public.platform_transfers
language plpgsql security definer set search_path = '' as $$
declare
  v       public.platform_transfers;
  v_store public.stores;
  v_start timestamptz;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select * into v from public.platform_transfers where id = p_transfer_id and deleted_at is null for update;
  if not found then raise exception 'Pedido inexistente.' using errcode = 'PT001'; end if;
  if v.status <> 'pending' then raise exception 'Este pedido já foi tratado.' using errcode = 'PT001'; end if;
  select * into v_store from public.stores where id = v.store_id for update;
  if private.store_has_live_stripe(v.store_id) then
    raise exception 'A loja tem uma subscrição Stripe ativa. Cancele-a primeiro, para não pagar duas vezes.' using errcode = 'PT001';
  end if;

  -- O ano conta a partir do fim do que a empresa já tem (experiência ou período pago): não perde dias.
  select greatest(now(), case when v_store.billing_status = 'trial' then v_store.trial_ends_at end,
                  (select ps.paid_until from public.platform_subscriptions ps where ps.store_id = v.store_id)) into v_start;

  update public.platform_transfers
     set status = 'confirmed', decided_at = now(), decided_by = (select auth.uid()),
         period_start = v_start, period_end = v_start + interval '1 year'
   where id = v.id returning * into v;
  update public.stores
     set billing_status = 'active', trial_ends_at = null, plan_code = v.plan_code,
         custom_monthly_cents = case when plan_code = v.plan_code then custom_monthly_cents end,
         custom_commission_bp = case when plan_code = v.plan_code then custom_commission_bp end
   where id = v.store_id;
  insert into public.platform_subscriptions (store_id, payment_method, paid_until)
  values (v.store_id, 'transfer', v.period_end)
  on conflict (store_id) do update
    set payment_method = 'transfer', paid_until = excluded.paid_until, grace_until = null, renewal_notice_days = null;
  return v;
end $$;

create function public.platform_transfer_reject(p_transfer_id uuid, p_reason text) returns public.platform_transfers
language plpgsql security definer set search_path = '' as $$
declare
  v        public.platform_transfers;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Indique o motivo (5 a 500 caracteres): a empresa recebe-o por e-mail.' using errcode = 'PT001';
  end if;
  update public.platform_transfers
     set status = 'rejected', rejection_reason = v_reason, decided_at = now(), decided_by = (select auth.uid())
   where id = p_transfer_id and status = 'pending' and deleted_at is null returning * into v;
  if not found then raise exception 'Este pedido já foi tratado.' using errcode = 'PT001'; end if;
  -- A cortesia termina já e fica gasta.
  update public.platform_subscriptions set grace_until = least(grace_until, now()) where store_id = v.store_id;
  return v;
end $$;

-- Pedido caducado cujo dinheiro afinal chegou: volta a ficar pendente, com a mesma referência.
create function public.platform_transfer_reopen(p_transfer_id uuid) returns public.platform_transfers
language plpgsql security definer set search_path = '' as $$
declare
  v public.platform_transfers;
begin
  if not private.is_platform_admin() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.platform_transfers
     set status = 'pending', expires_at = now() + interval '7 days', reminded_at = null
   where id = p_transfer_id and status = 'expired' and deleted_at is null returning * into v;
  if not found then raise exception 'Só se reabrem pedidos caducados.' using errcode = 'PT001'; end if;
  return v;
exception when unique_violation then
  raise exception 'A loja já tem outro pedido por confirmar. Trate esse primeiro.' using errcode = 'PT001';
end $$;

-- -----------------------------------------------------------------------------
-- 6. Tarefas periódicas (servidor)
-- -----------------------------------------------------------------------------
-- Caduca pedidos sem comprovativo e fecha as lojas cujo ano pago terminou.
create function public.platform_transfers_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_expired integer;
  v_ended   integer;
begin
  update public.platform_transfers set status = 'expired'
   where status = 'pending' and proof_path is null and expires_at < now() and deleted_at is null;
  get diagnostics v_expired = row_count;
  update public.stores s set billing_status = 'cancelled'
    from public.platform_subscriptions ps
   where ps.store_id = s.id and ps.deleted_at is null and ps.payment_method = 'transfer'
     and ps.paid_until < now() and coalesce(ps.grace_until, '-infinity') <= now()
     and s.billing_status in ('active', 'past_due') and s.deleted_at is null;
  get diagnostics v_ended = row_count;
  return jsonb_build_object('caducados', v_expired, 'terminados', v_ended);
end $$;

-- Escolhe e marca os avisos a enviar: renovação (30, 15 e 7 dias) e último dia do prazo de um pedido.
create function public.platform_transfer_notices_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_renewals  jsonb;
  v_deadlines jsonb;
begin
  with due as (
    select ps.store_id, ps.paid_until,
           case when ps.paid_until <= now() + interval '7 days' then 7
                when ps.paid_until <= now() + interval '15 days' then 15 else 30 end as days
      from public.platform_subscriptions ps join public.stores s on s.id = ps.store_id and s.deleted_at is null
     where ps.payment_method = 'transfer' and ps.deleted_at is null
       and ps.paid_until > now() and ps.paid_until <= now() + interval '30 days'
       and not exists (select 1 from public.platform_transfers t
                        where t.store_id = ps.store_id and t.status = 'pending' and t.deleted_at is null)
  ), claimed as (
    update public.platform_subscriptions ps set renewal_notice_days = due.days
      from due where ps.store_id = due.store_id and coalesce(ps.renewal_notice_days, 999) > due.days
    returning ps.store_id, due.paid_until, due.days
  )
  select coalesce(jsonb_agg(to_jsonb(claimed)), '[]') into v_renewals from claimed;

  with claimed as (
    update public.platform_transfers set reminded_at = now()
     where status = 'pending' and proof_path is null and reminded_at is null and deleted_at is null
       and expires_at > now() and expires_at <= now() + interval '1 day'
    returning id, store_id, reference, amount_cents, expires_at
  )
  select coalesce(jsonb_agg(to_jsonb(claimed)), '[]') into v_deadlines from claimed;
  return jsonb_build_object('renewals', v_renewals, 'deadlines', v_deadlines);
end $$;

-- -----------------------------------------------------------------------------
-- 7. Funções existentes que passam a conhecer as transferências
-- -----------------------------------------------------------------------------
-- Faturação manual do mês: quem pagou o ano por transferência não é cobrado outra vez.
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
     where s.deleted_at is null and s.status in ('active', 'suspended')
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

create or replace function public.platform_set_store_plan(
  p_store_id uuid, p_plan_code text, p_billing_status text default 'active',
  p_custom_monthly_cents integer default null, p_custom_commission_bp integer default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not private.is_platform_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.platform_plans where code = p_plan_code and deleted_at is null) then
    raise exception 'Plano desconhecido.' using errcode = 'PT001';
  end if;
  if p_billing_status not in ('trial', 'active', 'past_due', 'cancelled') then
    raise exception 'Estado de faturação inválido.' using errcode = 'PT001';
  end if;
  update public.stores
     set plan_code = p_plan_code,
         billing_status = p_billing_status,
         trial_ends_at = case when p_billing_status = 'trial' then coalesce(trial_ends_at, now() + interval '14 days') else null end,
         custom_monthly_cents = p_custom_monthly_cents,
         custom_commission_bp = p_custom_commission_bp
   where id = p_store_id and deleted_at is null;
  -- Reativação à mão (acordo direto) depois de o ano pago por transferência ter terminado.
  if p_billing_status in ('active', 'past_due') then
    update public.platform_subscriptions set paid_until = null, payment_method = 'stripe'
     where store_id = p_store_id and paid_until <= now();
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke execute on function private.store_has_live_stripe(uuid) from public;
revoke execute on function public.store_transfer_request(uuid, text), public.store_transfer_register_proof(uuid, text),
  public.platform_transfer_confirm(uuid), public.platform_transfer_reject(uuid, text), public.platform_transfer_reopen(uuid),
  public.platform_transfers_maintenance(), public.platform_transfer_notices_claim() from public, anon, authenticated;
grant execute on function public.store_transfer_request(uuid, text), public.store_transfer_register_proof(uuid, text),
  public.platform_transfer_confirm(uuid), public.platform_transfer_reject(uuid, text), public.platform_transfer_reopen(uuid) to authenticated;
grant execute on function public.platform_transfers_maintenance(), public.platform_transfer_notices_claim() to service_role;
