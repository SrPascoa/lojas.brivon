-- Developer Console: só admins da plataforma, lojas internas fora da faturação, planos, experiência, avisos e erros.

-- 1. Ninguém fora da Brivon usa as funções da consola --------------------------------------------
select tests.login('owner_a');
select tests.throws($$select * from public.platform_store_stats()$$, 'empresa não lê os números de todas as lojas', '42501');
select tests.throws($$select * from public.platform_users()$$, 'empresa não lê os utilizadores da plataforma', '42501');
select tests.throws($$select public.platform_update_plan('essencial', 'Grátis', null, 100, null, null, '{}')$$, 'empresa não altera planos', '42501');
select tests.throws($$select public.platform_extend_trial(tests.id('store_a'), 30)$$, 'empresa não prolonga a própria experiência', '42501');
select tests.throws($$select public.platform_set_store_internal(tests.id('store_a'), true)$$, 'empresa não se marca como interna', '42501');
select tests.throws($$select public.platform_resolve_errors('{}')$$, 'empresa não resolve erros', '42501');
select tests.throws($$update public.stores set internal = true where id = tests.id('store_a')$$, 'empresa não altera a coluna internal', '42501');
select tests.anon();
select tests.throws($$select * from public.platform_users()$$, 'visitante não lê utilizadores', '42501');

-- 2. Leituras ------------------------------------------------------------------------------------
select tests.login('platform');
select tests.eq((select owner_email from public.platform_store_stats() where store_id = tests.id('store_a')), 'owner_a@teste.pt', 'números por loja trazem o owner');
select tests.eq((select members from public.platform_store_stats() where store_id = tests.id('store_a')), 3, 'números por loja contam a equipa');
select tests.eq((select sales_30d_cents from public.platform_store_stats() where store_id = tests.id('store_a')), 0::bigint, 'encomendas por pagar não contam como vendas');
select tests.superuser();
update public.orders set status = 'paid', paid_at = now() where id = tests.id('order_1');
select tests.login('platform');
select tests.eq((select sales_30d_cents from public.platform_store_stats() where store_id = tests.id('store_a')), 14900::bigint, 'encomenda paga conta nas vendas de 30 dias');
select tests.eq((select count(*)::int from public.platform_users()), 5, 'utilizadores: equipas e Brivon, sem clientes das lojas');
select tests.eq((select platform_admin from public.platform_users() where email = 'platform@teste.pt'), true, 'utilizadores: assinala a equipa Brivon');
select tests.eq((select stores -> 0 ->> 'role' from public.platform_users() where email = 'catalog_a@teste.pt'), 'catalog_manager', 'utilizadores: traz a loja e o papel');

-- 3. Planos --------------------------------------------------------------------------------------
select tests.throws($$select public.platform_update_plan('essencial', 'Essencial', null, 0, null, null, '{}')$$, 'plano não fica a zero', 'PT001');
select tests.throws($$select public.platform_update_plan('essencial', 'Essencial', null, 2900, 0, null, '{}')$$, 'limite zero é recusado', 'PT001');
select tests.throws($$select public.platform_update_plan('essencial', 'Essencial', null, 2900, null, null, '{inventada}')$$, 'funcionalidade inventada é recusada', 'PT001');
select tests.throws($$select public.platform_update_plan('nenhum', 'Nenhum', null, 2900, null, null, '{}')$$, 'plano inexistente é recusado', 'PT001');
select public.platform_update_plan('essencial', 'Base', ' ', 3500, 150, null, '{ctt}');
select tests.eq((select format('%s|%s|%s|%s|%s|%s', name, tagline is null, monthly_cents, max_products, max_members is null, features)
  from public.platform_plans where code = 'essencial'), 'Base|t|3500|150|t|{ctt}', 'plano atualizado');

-- 4. Experiência grátis --------------------------------------------------------------------------
select tests.throws($$select public.platform_extend_trial(tests.id('store_a'), 0)$$, 'prolongar exige 1 a 90 dias', 'PT001');
select tests.superuser();
update public.stores set billing_status = 'trial', trial_ends_at = now() - interval '5 days' where id = tests.id('store_a');
select tests.eq(private.store_is_open(tests.id('store_a')), false, 'experiência terminada: loja fechada');
select tests.login('platform');
select public.platform_extend_trial(tests.id('store_a'), 7);
select tests.superuser();
select tests.eq((select trial_ends_at from public.stores where id = tests.id('store_a')) between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour',
  true, 'experiência terminada conta a partir de hoje');
select tests.eq(private.store_is_open(tests.id('store_a')), true, 'experiência prolongada reabre a loja');
update public.stores set billing_status = 'active', trial_ends_at = null where id = tests.id('store_a');
select tests.login('platform');
select tests.throws($$select public.platform_extend_trial(tests.id('store_a'), 7)$$, 'loja com plano ativo não volta à experiência', 'PT001');
select tests.superuser();
update public.stores set billing_status = 'trial', trial_ends_at = now() where id = tests.id('store_b');
insert into public.platform_subscriptions (store_id, stripe_subscription_id, stripe_status) values (tests.id('store_b'), 'sub_x', 'trialing');
select tests.login('platform');
select tests.throws($$select public.platform_extend_trial(tests.id('store_b'), 7)$$, 'com subscrição Stripe não se prolonga à mão', 'PT001');

-- 5. Lojas internas não são faturadas ------------------------------------------------------------
select public.platform_set_store_internal(tests.id('store_a'), true);
select tests.eq((select internal from public.platform_store_stats() where store_id = tests.id('store_a')), true, 'loja marcada como interna');
select tests.eq(public.platform_generate_invoices('2026-11'), 0, 'loja interna não recebe fatura');
select public.platform_set_store_internal(tests.id('store_a'), false);
select tests.eq(public.platform_generate_invoices('2026-11'), 1, 'loja normal com acordo direto recebe fatura');

-- 6. Avisos --------------------------------------------------------------------------------------
insert into public.platform_announcements (title, body, published) values ('Manutenção', 'Domingo às 3h.', true), ('Rascunho', 'Ainda não.', false);
insert into public.platform_announcements (title, body, published, expires_at) values ('Antigo', 'Já passou.', true, now() - interval '1 day');
select tests.eq(tests.count('select 1 from public.platform_announcements'), 3::bigint, 'a plataforma vê todos os avisos');
select tests.login('catalog_a');
select tests.eq(tests.count('select 1 from public.platform_announcements'), 1::bigint, 'a equipa só vê avisos publicados e dentro do prazo');
select tests.throws($$insert into public.platform_announcements (title, body) values ('Falso', 'Aviso falso')$$, 'a equipa não cria avisos', '42501');
update public.platform_announcements set title = 'Alterado';
select tests.login('cust_1');
select tests.eq(tests.count('select 1 from public.platform_announcements'), 0::bigint, 'clientes das lojas não veem avisos');
select tests.anon();
select tests.throws($$select 1 from public.platform_announcements$$, 'visitantes não leem avisos', '42501');
select tests.login('platform');
select tests.eq(tests.count($$select 1 from public.platform_announcements where title = 'Alterado'$$), 0::bigint, 'a equipa não altera avisos');
update public.platform_announcements set deleted_at = now() where title = 'Manutenção';
select tests.login('catalog_a');
select tests.eq(tests.count('select 1 from public.platform_announcements'), 0::bigint, 'aviso apagado deixa de aparecer');

-- 7. Erros ---------------------------------------------------------------------------------------
select tests.superuser();
insert into public.error_logs (source, message) values ('server', 'x'), ('server', 'x'), ('cron', 'y');
select tests.login('platform');
select tests.eq(public.platform_resolve_errors(array(select id from public.error_logs where message = 'x')), 2, 'resolve todas as ocorrências do grupo');
select tests.eq(tests.count('select 1 from public.error_logs where resolved_at is null'), 1::bigint, 'os outros erros ficam por resolver');

-- 8. Link reservado ------------------------------------------------------------------------------
select tests.superuser();
select tests.throws($$update public.stores set slug = 'Developer' where id = tests.id('store_a')$$, 'nenhuma loja fica com o link /developer', '23514');

-- 9. Configurações e segredos da plataforma (Vault) ----------------------------------------------
select tests.login('owner_a');
select tests.eq(tests.count('select 1 from public.platform_settings'), 0::bigint, 'empresa não vê configurações da Brivon');
select tests.throws($$select public.platform_save_stripe_settings(true, 'sk_test_1234567890', false, null, false, null)$$, 'empresa não altera Stripe da Brivon', '42501');
select tests.throws($$select public.platform_save_transfer_settings(true, 'Brivon', null, null, 'geral@brivon.pt')$$, 'empresa não altera IBAN da Brivon', '42501');
select tests.throws($$select public.platform_save_email_settings('re_1234567890', false, 'ola@brivon.pt', 'Brivon', true)$$, 'empresa não altera Resend da Brivon', '42501');
select tests.throws($$select public.platform_save_monitoring_settings(null, false)$$, 'empresa não altera Sentry da Brivon', '42501');
select tests.throws($$select public.platform_get_runtime_settings()$$, 'empresa não lê segredos desencriptados', '42501');

select tests.login('platform');
select tests.eq(tests.count('select 1 from public.platform_settings'), 1::bigint, 'admin da Brivon vê estado das configurações');
select tests.throws($$select public.platform_get_runtime_settings()$$, 'nem o browser do admin lê segredos desencriptados (só service_role)', '42501');

-- Validações Stripe + limpeza de preços em cache quando a chave muda
select tests.superuser();
update public.platform_plans set stripe_product_id = 'prod_antigo', stripe_price_id = 'price_antigo', stripe_price_cents = 7900 where code = 'crescimento';
select tests.login('platform');
select tests.throws($$select public.platform_save_stripe_settings(true, 'chave_invalida', false, null, false, null)$$, 'chave Stripe inválida é recusada', 'PT001');
select tests.throws($$select public.platform_save_stripe_settings(true, null, false, 'invalido', false, null)$$, 'segredo webhook inválido é recusado', 'PT001');
select tests.throws($$select public.platform_save_stripe_settings(true, null, false, null, false, 'iva_23')$$, 'taxa IVA Stripe inválida é recusada', 'PT001');
select public.platform_save_stripe_settings(true, 'sk_test_abcdefgh1234', false, 'whsec_abcdefgh1234', false, 'txr_iva23pt');
select tests.eq((select stripe_mode from public.platform_settings), 'test', 'modo Stripe detetado como teste');
select tests.eq((select stripe_price_id is null from public.platform_plans where code = 'crescimento'), true, 'mudar chave Stripe limpa preços antigos em cache');
-- Guardar sem repetir a chave mantém o segredo atual
select public.platform_save_stripe_settings(true, '', false, '', false, null);
select tests.eq((select stripe_secret_id is not null and stripe_tax_rate_id is null from public.platform_settings), true, 'deixar chave em branco mantém segredo no Vault');
-- Limpar e voltar a gravar reutiliza o registo no Vault sem erro de nome único
select public.platform_save_stripe_settings(false, '', true, '', true, null);
select tests.eq((select stripe_secret_id is null and stripe_mode is null and not stripe_enabled from public.platform_settings), true, 'limpar chave Stripe remove referência e modo');
select public.platform_save_stripe_settings(true, 'sk_live_zyxwvuts9876', false, 'whsec_zyxwvuts9876', false, null);
select tests.eq((select stripe_mode from public.platform_settings), 'live', 'voltar a guardar chave Stripe em modo produção');

-- Validações Transferência Bancária (mod-97 ISO 13616)
select tests.throws($$select public.platform_save_transfer_settings(true, 'Brivon, Lda.', 'PT50000201231234567890155', 'Banco', 'geral@brivon.pt')$$, 'IBAN com dígito errado é recusado', 'PT001');
select public.platform_save_transfer_settings(true, 'Brivon Unipessoal, Lda.', 'pt50 0002 0123 1234 5678 9015 4', 'Millennium bcp', 'Contas@Brivon.pt');
select tests.eq((select bank_iban || '|' || admin_email from public.platform_settings), 'PT50000201231234567890154|contas@brivon.pt', 'IBAN validado e normalizado');

-- Validações E-mail (Resend) e Sentry
select tests.throws($$select public.platform_save_email_settings('errada', false, 'notificacoes@brivon.pt', 'Lojas Brivon', true)$$, 'API key Resend inválida é recusada', 'PT001');
select public.platform_save_email_settings('re_abcdefgh1234', false, 'Notificacoes@Brivon.pt', 'Lojas Brivon', true);
select tests.throws($$select public.platform_save_monitoring_settings('https://sentry.io/sem-chave', false)$$, 'DSN Sentry inválido é recusado', 'PT001');
select public.platform_save_monitoring_settings('https://pub123@o1.ingest.sentry.io/42', false);

-- Só o servidor (service_role) lê os segredos desencriptados
select tests.service();
select tests.eq((select public.platform_get_runtime_settings() ->> 'stripe_secret_key'), 'sk_live_zyxwvuts9876', 'service_role lê chave Stripe do Vault');
select tests.eq((select public.platform_get_runtime_settings() ->> 'resend_api_key'), 're_abcdefgh1234', 'service_role lê chave Resend do Vault');
select tests.eq((select public.platform_get_runtime_settings() ->> 'sentry_dsn'), 'https://pub123@o1.ingest.sentry.io/42', 'service_role lê DSN Sentry do Vault');
