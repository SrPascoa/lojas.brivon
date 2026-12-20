-- =============================================================================
-- Regra Omnibus (DL 109-G/2021, art. 6.º-A do DL 138/90): ao anunciar uma redução de preço,
-- o preço anterior mostrado tem de ser o preço mais baixo praticado nos 30 dias anteriores
-- à redução. A loja deixa de escrever o preço riscado à mão: indica só que quer anunciar a
-- promoção (compare_at_price_cents preenchido) e a base de dados põe lá o valor legal.
--
--   * price_history: histórico de preços de cada variante (prova para a ASAE).
--   * price_prior_cents: preço mais baixo dos 30 dias antes de o preço atual entrar em vigor.
--     Fica fixo enquanto o preço não muda (a referência é a data do início da redução).
--   * compare_at_price_cents = price_prior_cents se este for maior do que o preço; senão null
--     (o preço não baixou em relação aos últimos 30 dias: não há desconto a anunciar).
-- =============================================================================

create table public.price_history (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id),
  variant_id   uuid not null,
  price_cents  integer not null check (price_cents >= 0),
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  foreign key (store_id, variant_id) references public.product_variants (store_id, id),
  check (ends_at is null or ends_at >= starts_at)
);
create index price_history_variant_idx on public.price_history (variant_id, starts_at desc);
create unique index price_history_open_key on public.price_history (variant_id) where ends_at is null;

alter table public.product_variants
  add column price_prior_cents integer check (price_prior_cents >= 0),
  add column price_since timestamptz not null default now();

-- Dados anteriores ao histórico: o preço atual começa na criação da variante e o preço riscado
-- que a loja já declarava fica como referência (não há registo melhor para trás).
insert into public.price_history (store_id, variant_id, price_cents, starts_at, created_by)
select store_id, id, price_cents, created_at, null from public.product_variants;
update public.product_variants set price_since = created_at,
       price_prior_cents = case when compare_at_price_cents > price_cents then compare_at_price_cents end;

-- Antes de gravar: referência Omnibus quando o preço muda e preço riscado legal.
create or replace function private.variant_omnibus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.price_prior_cents := null;          -- produto novo: não há preço anterior
    new.price_since := now();
  elsif new.price_cents is distinct from old.price_cents then
    -- Preços em vigor em algum momento dos últimos 30 dias (inclui o que vigorava até agora).
    select min(h.price_cents) into new.price_prior_cents
      from public.price_history h
     where h.variant_id = new.id and h.deleted_at is null
       and coalesce(h.ends_at, now()) > now() - interval '30 days';
    new.price_since := now();
  else
    new.price_prior_cents := old.price_prior_cents;
    new.price_since := old.price_since;
  end if;

  if new.compare_at_price_cents is not null then
    new.compare_at_price_cents := case when new.price_prior_cents > new.price_cents then new.price_prior_cents end;
  end if;
  return new;
end $$;
create trigger product_variants_omnibus before insert or update of price_cents, compare_at_price_cents
  on public.product_variants for each row execute function private.variant_omnibus();

-- Depois de gravar: fecha o preço anterior e abre o novo no histórico.
create or replace function private.variant_price_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.price_cents is not distinct from old.price_cents then return new; end if;
    update public.price_history set ends_at = now() where variant_id = new.id and ends_at is null;
  end if;
  insert into public.price_history (store_id, variant_id, price_cents, starts_at)
  values (new.store_id, new.id, new.price_cents, now());
  return new;
end $$;
create trigger product_variants_price_history after insert or update of price_cents
  on public.product_variants for each row execute function private.variant_price_history();

-- Preço mais baixo dos últimos 30 dias, se o preço mudasse agora (o painel mostra-o ao editar).
create or replace function public.variant_lowest_30d(p_variant_id uuid) returns integer
language sql stable security invoker set search_path = '' as $$
  select min(h.price_cents) from public.price_history h
   where h.variant_id = p_variant_id and h.deleted_at is null
     and coalesce(h.ends_at, now()) > now() - interval '30 days'
$$;

-- Mesmo endurecimento das outras tabelas (0008): updated_at, sem DELETE físico, só inserções.
-- O histórico só é atualizado para fechar um preço (ends_at), pelo trigger acima.
create trigger set_updated_at before update on public.price_history
  for each row execute function private.set_updated_at();
create trigger prevent_hard_delete before delete on public.price_history
  for each row execute function private.prevent_hard_delete();

alter table public.price_history enable row level security;
create policy "equipa vê histórico de preços" on public.price_history
  for select to authenticated using (private.is_staff(store_id));
-- Escrita só pelos triggers.
revoke insert, update, delete on public.price_history from anon, authenticated;
revoke execute on function public.variant_lowest_30d(uuid) from public, anon;
grant execute on function public.variant_lowest_30d(uuid) to authenticated;
