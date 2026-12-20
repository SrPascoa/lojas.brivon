-- =============================================================================
-- Limites do plano também para quem chama a API diretamente (sem passar pelo painel):
--   1. Cartões-oferta: só se emitem nos planos que os incluem.
--   2. Equipa: repor um membro removido conta para o limite, tal como adicionar um novo.
--   3. Catálogo: repor um produto apagado, ou mudá-lo para outra loja, conta para o limite.
-- Não altera dados existentes: cartões já emitidos continuam válidos e nada é removido.
-- =============================================================================

-- 1. Cartões-oferta (a emissão é sempre um INSERT; usar, devolver saldo e desativar são UPDATE e continuam livres).
create function private.enforce_gift_cards_feature() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.store_has_feature(new.store_id, 'gift_cards') then
    raise exception 'Os cartões-oferta estão disponíveis a partir do plano Crescimento.' using errcode = 'PT001';
  end if;
  return new;
end $$;
create trigger gift_cards_enforce_feature before insert on public.gift_cards
  for each row execute function private.enforce_gift_cards_feature();

-- 2. e 3. As funções de limite contam as linhas ativas da loja; a linha a repor ainda não está nessa contagem.
create trigger store_members_enforce_plan_limit_restore before update on public.store_members
  for each row when (old.deleted_at is not null and new.deleted_at is null)
  execute function private.enforce_plan_member_limit();

create trigger products_enforce_plan_limit_restore before update on public.products
  for each row when (new.deleted_at is null and (old.deleted_at is not null or new.store_id <> old.store_id))
  execute function private.enforce_plan_product_limit();
