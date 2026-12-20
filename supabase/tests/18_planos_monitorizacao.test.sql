-- Planos da plataforma Brivon, faturação mensal às empresas, limites e monitorização de erros.

select tests.superuser();
insert into tests.ids (name) values ('plat_admin');
insert into auth.users (id, email) select id, 'plat@brivon.pt' from tests.ids where name = 'plat_admin';
insert into public.platform_admins (user_id) select tests.id('plat_admin');

-- 1. Isolamento de gestão de planos ---------------------------------------------------------------
select tests.login('owner_a');
select tests.eq((select count(*)::int from public.platform_plans), 3, 'empresa vê os 3 planos disponíveis');
select tests.throws($$select public.platform_set_store_plan(tests.id('store_a'), 'profissional')$$,
  'owner da loja não muda o próprio plano sem a Brivon', '42501');
select tests.throws($$update public.stores set plan_code = 'profissional' where id = tests.id('store_a')$$,
  'coluna plan_code protegida contra escrita direta', '42501');

select tests.login('plat_admin');
select public.platform_set_store_plan(tests.id('store_a'), 'essencial', 'active');
select tests.eq((select plan_code from public.stores where id = tests.id('store_a')), 'essencial', 'admin da plataforma define plano');

-- 2. Limite de membros do plano Essencial (máx. 2 membros) ----------------------------------------
-- store_a já tem 4 membros nos fixtures (owner_a, admin_a, orders_a, catalog_a) → tentar adicionar mais 1 bloqueia
select tests.login('owner_a');
select tests.throws($$insert into public.store_members (store_id, user_id, role)
  values (tests.id('store_a'), tests.id('owner_b'), 'catalog_manager')$$,
  'limite de membros do plano Essencial bloqueia novo membro', 'PT001');

-- Subir para Profissional desbloqueia
select tests.login('plat_admin');
select public.platform_set_store_plan(tests.id('store_a'), 'profissional', 'active', 14900, 50);

-- 3. Faturação mensal da Brivon às empresas -------------------------------------------------------
select tests.superuser();
update public.orders
   set status = 'paid', paid_at = '2026-11-15T12:00:00Z',
       subtotal_cents = 100000, discount_cents = 0, shipping_cents = 0, total_cents = 100000
 where id = tests.id('order_1');

select tests.login('owner_a');
select tests.throws($$select public.platform_generate_invoices('2026-11')$$,
  'empresa não gera faturação da plataforma', '42501');

select tests.login('plat_admin');
select tests.ok(public.platform_generate_invoices('2026-11') >= 1, 'emite faturas mensais da Brivon');
select tests.eq(public.platform_generate_invoices('2026-11'), 0, 'repetir o mesmo mês não duplica faturas');

select tests.login('owner_a');
-- Loja A: mensalidade negociada 149,00 € (14900) + 0,5% de 1 000,00 € (500) = 154,00 € (15400) + IVA 23% (3542) = 189,42 € (18942)
select tests.eq((select subtotal_cents from public.platform_invoices where store_id = tests.id('store_a') and period_month = '2026-11'),
  15400, 'fatura calcula mensalidade negociada + comissão de 0,5%');
select tests.eq((select total_cents from public.platform_invoices where store_id = tests.id('store_a') and period_month = '2026-11'),
  18942, 'total inclui 23% de IVA');
select tests.eq((select count(*)::int from public.platform_invoices where store_id = tests.id('store_b')),
  0, 'loja A não vê faturas Brivon da loja B');

select tests.login('orders_a');
select tests.eq((select count(*)::int from public.platform_invoices where store_id = tests.id('store_a')),
  0, 'gestor de encomendas não vê faturas da plataforma (só owner/admin)');

select tests.login('plat_admin');
select public.platform_mark_invoice_paid(
  (select id from public.platform_invoices where store_id = tests.id('store_a') and period_month = '2026-11'),
  'MB-2026-11'
);
select tests.eq((select status from public.platform_invoices where store_id = tests.id('store_a') and period_month = '2026-11'),
  'paid', 'fatura marcada como paga pela Brivon');

-- Resumo do plano para a empresa
select tests.login('owner_a');
select tests.eq(public.store_plan_summary(tests.id('store_a')) ->> 'plan_code', 'profissional', 'resumo devolve o plano da loja');
select tests.throws($$select public.store_plan_summary(tests.id('store_b'))$$, 'loja A não lê resumo da loja B', '42501');

-- 4. Monitorização de erros (privada da plataforma) -----------------------------------------------
select tests.service();
insert into public.error_logs (level, source, route, message) values ('error', 'server', '/checkout', 'Falha de teste');

select tests.anon();
select tests.eq((select count(*)::int from public.error_logs), 0, 'visitante não lê error_logs');
select tests.login('owner_a');
select tests.eq((select count(*)::int from public.error_logs), 0, 'owner de loja não lê error_logs da plataforma');
select tests.throws($$select public.platform_resolve_error(gen_random_uuid())$$, 'owner de loja não resolve erros', '42501');

select tests.login('plat_admin');
select tests.eq((select count(*)::int from public.error_logs where resolved_at is null), 1, 'admin da plataforma vê erros abertos');
select public.platform_resolve_error((select id from public.error_logs limit 1));
select tests.eq((select count(*)::int from public.error_logs where resolved_at is null), 0, 'erro marcado como resolvido');

-- 5. Etiquetas postais CTT privadas (só equipa de encomendas) -------------------------------------
select tests.superuser();
with sh as (
  insert into public.shipments (store_id, order_id, carrier, tracking_number, status)
  values (tests.id('store_a'), tests.id('order_1'), 'ctt', 'CT123456789PT', 'in_transit')
  returning id
)
insert into tests.ids (name, id) select 'ship_ctt', id from sh;

select tests.service();
select public.shipment_save_label(tests.id('ship_ctt'), tests.id('store_a'), 'JVBERi0xLjQ=', 'application/pdf');

select tests.login('cust_1');
select tests.throws($$select public.shipment_get_label(tests.id('ship_ctt'))$$, 'cliente não descarrega etiqueta postal', '42501');
select tests.login('owner_b');
select tests.throws($$select public.shipment_get_label(tests.id('ship_ctt'))$$, 'outra loja não descarrega etiqueta postal', '42501');
select tests.login('orders_a');
select tests.eq(public.shipment_get_label(tests.id('ship_ctt')) ->> 'data_b64', 'JVBERi0xLjQ=', 'equipa de encomendas lê a etiqueta PDF');
