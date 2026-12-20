-- Planos pagos por transferência bancária: pedido, comprovativo, confirmação, cortesia, fim do ano e avisos.
-- Loja A: 3 membros, em experiência de 14 dias no Crescimento (79 €/mês).

-- 1. Pedido -------------------------------------------------------------------------------------------
select tests.login('owner_b');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'crescimento')$$, 'outra empresa não pede pela loja', '42501');
select tests.login('catalog_a');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'crescimento')$$, 'gestor de catálogo não contrata planos', '42501');
select tests.login('owner_a');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'essencial')$$, 'equipa acima do limite do plano', 'PT001');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'ouro')$$, 'plano desconhecido', 'PT001');

insert into tests.ids (name, id) select 'tr_1', id from public.store_transfer_request(tests.id('store_a'), 'crescimento');
select tests.eq((select net_cents from public.platform_transfers where id = tests.id('tr_1')), 79000, '12 meses pelo preço de 10');
select tests.eq((select amount_cents from public.platform_transfers where id = tests.id('tr_1')), 97170, 'total com IVA de 23%');
select tests.ok((select reference ~ '^LOJ-\d{4}-\d{4,}$' from public.platform_transfers where id = tests.id('tr_1')), 'referência LOJ- (não se confunde com a app)');
select tests.eq((select id from public.store_transfer_request(tests.id('store_a'), 'crescimento')), tests.id('tr_1'), 'repetir o pedido devolve o mesmo');
select tests.eq((select grace_until from public.platform_subscriptions where store_id = tests.id('store_a')),
  (select trial_ends_at + interval '7 days' from public.stores where id = tests.id('store_a')), 'cortesia: 7 dias depois da experiência');

insert into tests.ids (name, id) select 'tr_2', id from public.store_transfer_request(tests.id('store_a'), 'profissional');
select tests.eq((select status from public.platform_transfers where id = tests.id('tr_1')), 'cancelled', 'mudar de plano substitui o pedido por pagar');
select tests.throws($$update public.platform_transfers set status = 'confirmed'$$, 'a empresa não confirma o próprio pagamento', '42501');
select tests.throws($$update public.platform_subscriptions set paid_until = now() + interval '9 years'$$, 'a empresa não altera até quando pagou', '42501');
select tests.throws($$select public.platform_transfer_confirm(tests.id('tr_2'))$$, 'confirmar é só da Brivon', '42501');
select tests.throws($$select public.platform_transfers_maintenance()$$, 'manutenção é só do servidor', '42501');
select tests.login('owner_b');
select tests.eq((select count(*)::int from public.platform_transfers), 0, 'outra empresa não vê os pedidos');
select tests.anon();
select tests.eq((select count(*)::int from public.platform_transfers), 0, 'visitante não vê pedidos');

-- 2. Comprovativo -------------------------------------------------------------------------------------
select tests.login('owner_b');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('payment-proofs', tests.id('store_a') || '/x.pdf')$$, 'outra empresa não envia para a pasta da loja', '42501');
select tests.login('owner_a');
select tests.throws($$select public.store_transfer_register_proof(tests.id('tr_2'), tests.id('store_a') || '/nao-existe.pdf')$$, 'comprovativo que não foi enviado', 'PT001');
select tests.lives($$insert into storage.objects (bucket_id, name) values ('payment-proofs', tests.id('store_a') || '/prova.pdf')$$, 'owner envia o comprovativo');
select tests.lives($$select public.store_transfer_register_proof(tests.id('tr_2'), tests.id('store_a') || '/prova.pdf')$$, 'comprovativo registado');
select tests.throws($$select public.store_transfer_register_proof(tests.id('tr_2'), tests.id('store_b') || '/prova.pdf')$$, 'comprovativo de outra loja recusado', 'PT001');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'crescimento')$$, 'com comprovativo enviado já não se troca o pedido', 'PT001');
select tests.login('owner_b');
select tests.eq((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 0, 'outra empresa não vê o comprovativo');
select tests.anon();
select tests.eq((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 0, 'comprovativos não são públicos');
select tests.login('platform');
select tests.eq((select count(*)::int from storage.objects where bucket_id = 'payment-proofs'), 1, 'a Brivon vê o comprovativo');

-- 3. Com comprovativo não caduca; confirmar ativa o ano ------------------------------------------------
select tests.superuser();
update public.platform_transfers set expires_at = now() - interval '1 day' where id = tests.id('tr_2');
create table tests.trial as select trial_ends_at from public.stores where id = tests.id('store_a');
grant select on tests.trial to authenticated;
select tests.service();
select public.platform_transfers_maintenance();
select tests.eq((select status from public.platform_transfers where id = tests.id('tr_2')), 'pending', 'pedido com comprovativo não caduca');
select tests.login('platform');
select public.platform_transfer_confirm(tests.id('tr_2'));
select tests.eq((select plan_code || '/' || billing_status from public.stores where id = tests.id('store_a')), 'profissional/active', 'plano pago fica ativo');
select tests.eq((select paid_until from public.platform_subscriptions where store_id = tests.id('store_a')),
  (select trial_ends_at + interval '1 year' from tests.trial), 'o ano conta depois da experiência');
select tests.ok((select grace_until is null and payment_method = 'transfer' from public.platform_subscriptions where store_id = tests.id('store_a')), 'cortesia limpa e método transferência');
select tests.throws($$select public.platform_transfer_confirm(tests.id('tr_2'))$$, 'não se confirma duas vezes', 'PT001');
select public.platform_generate_invoices('2026-11');
select tests.eq((select count(*)::int from public.platform_invoices where store_id = tests.id('store_a')), 0, 'quem pagou o ano não recebe fatura mensal');
select tests.login('owner_a');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'profissional')$$, 'não renova com mais de 60 dias pagos', 'PT001');
select tests.throws($$select public.store_transfer_request(tests.id('store_a'), 'crescimento')$$, 'não muda de plano a meio do ano pago', 'PT001');

-- 4. Avisos e renovação --------------------------------------------------------------------------------
select tests.superuser();
update public.platform_subscriptions set paid_until = now() + interval '20 days' where store_id = tests.id('store_a');
select tests.service();
select tests.eq(public.platform_transfer_notices_claim() -> 'renewals' -> 0 ->> 'days', '30', 'aviso dos 30 dias');
select tests.eq(jsonb_array_length(public.platform_transfer_notices_claim() -> 'renewals'), 0, 'o mesmo aviso não se repete');
select tests.superuser();
update public.platform_subscriptions set paid_until = now() + interval '5 days' where store_id = tests.id('store_a');
select tests.service();
select tests.eq(public.platform_transfer_notices_claim() -> 'renewals' -> 0 ->> 'days', '7', 'aviso dos 7 dias');

select tests.login('owner_a');
insert into tests.ids (name, id) select 'tr_3', id from public.store_transfer_request(tests.id('store_a'), 'profissional');
select tests.superuser();
update public.platform_transfers set expires_at = now() + interval '12 hours' where id = tests.id('tr_3');
select tests.service();
select tests.eq(public.platform_transfer_notices_claim() -> 'deadlines' -> 0 ->> 'id', tests.id('tr_3')::text, 'lembrete no último dia do prazo');
select tests.eq(jsonb_array_length(public.platform_transfer_notices_claim() -> 'deadlines'), 0, 'lembrete só uma vez');
select tests.login('platform');
select public.platform_transfer_confirm(tests.id('tr_3'));
select tests.eq((select paid_until from public.platform_subscriptions where store_id = tests.id('store_a')),
  now() + interval '5 days' + interval '1 year', 'renovar cedo não perde dias');

-- 5. Fim do ano sem renovar: cortesia única, depois fecha ----------------------------------------------
select tests.superuser();
update public.platform_subscriptions set paid_until = now() - interval '1 hour' where store_id = tests.id('store_a');
select tests.eq(private.store_is_open(tests.id('store_a')), false, 'ano terminado: loja fechada');
select tests.login('owner_a');
insert into tests.ids (name, id) select 'tr_4', id from public.store_transfer_request(tests.id('store_a'), 'profissional');
select tests.superuser();
select tests.eq(private.store_is_open(tests.id('store_a')), true, 'cortesia reabre a loja');
select tests.login('platform');
select tests.throws($$select public.platform_transfer_reject(tests.id('tr_4'), '')$$, 'recusar exige motivo', 'PT001');
select public.platform_transfer_reject(tests.id('tr_4'), 'Não recebemos o valor.');
select tests.superuser();
select tests.eq(private.store_is_open(tests.id('store_a')), false, 'recusado: a cortesia termina');
select tests.login('owner_a');
insert into tests.ids (name, id) select 'tr_5', id from public.store_transfer_request(tests.id('store_a'), 'profissional');
select tests.superuser();
select tests.eq(private.store_is_open(tests.id('store_a')), false, 'pedir outra vez não dá nova cortesia');
select tests.service();
select public.platform_transfers_maintenance();
select tests.eq((select billing_status from public.stores where id = tests.id('store_a')), 'cancelled', 'manutenção marca o plano como terminado');

-- 6. Caducar e reabrir ---------------------------------------------------------------------------------
select tests.superuser();
update public.platform_transfers set expires_at = now() - interval '1 minute' where id = tests.id('tr_5');
select tests.service();
select public.platform_transfers_maintenance();
select tests.eq((select status from public.platform_transfers where id = tests.id('tr_5')), 'expired', 'sem comprovativo, caduca');
select tests.login('platform');
select tests.lives($$select public.platform_transfer_reopen(tests.id('tr_5'))$$, 'a Brivon reabre um pedido caducado');
select public.platform_transfer_confirm(tests.id('tr_5'));
select tests.superuser();
select tests.eq(private.store_is_open(tests.id('store_a')), true, 'pago depois de reaberto: loja aberta');

-- Acordo direto depois de o ano terminar: a Brivon reativa à mão.
update public.platform_subscriptions set paid_until = now() - interval '1 day' where store_id = tests.id('store_a');
select tests.login('platform');
select public.platform_set_store_plan(tests.id('store_a'), 'crescimento', 'active');
select tests.superuser();
select tests.eq(private.store_is_open(tests.id('store_a')), true, 'reativação manual volta a abrir a loja');

-- 7. Nunca Stripe e transferência ao mesmo tempo -------------------------------------------------------
select tests.login('owner_b');
insert into tests.ids (name, id) select 'tr_b', id from public.store_transfer_request(tests.id('store_b'), 'essencial');
select tests.service();
update public.platform_subscriptions set stripe_subscription_id = 'sub_b', stripe_status = 'active' where store_id = tests.id('store_b');
select tests.login('platform');
select tests.throws($$select public.platform_transfer_confirm(tests.id('tr_b'))$$, 'não confirma com subscrição Stripe ativa', 'PT001');
select tests.login('owner_b');
select tests.throws($$select public.store_transfer_request(tests.id('store_b'), 'essencial')$$, 'não pede transferência com subscrição Stripe ativa', 'PT001');
