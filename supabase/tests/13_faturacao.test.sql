-- Faturação por API: reserva da emissão (sem faturas duplicadas) e visibilidade do estado.

select tests.service();
select tests.eq(public.invoice_claim(tests.id('order_1')), false, 'encomenda por pagar não é faturada');

select tests.superuser();
update public.orders set status = 'paid', paid_at = now() where id = tests.id('order_1');

select tests.service();
select tests.eq(public.invoice_claim(tests.id('order_1')), true, 'encomenda paga: reserva a emissão');
select tests.eq(public.invoice_claim(tests.id('order_1')), false, 'segundo pedido em simultâneo não reserva (sem duplicados)');
select tests.eq(public.invoice_claim(tests.id('order_1'), true), false, '… nem como nova tentativa enquanto está pendente');

update public.orders set invoice_status = 'failed', invoice_error = 'Taxa de IVA em falta' where id = tests.id('order_1');
select tests.eq(public.invoice_claim(tests.id('order_1')), false, 'falha não é repetida automaticamente');
select tests.eq(public.invoice_claim(tests.id('order_1'), true), true, 'a equipa pode tentar de novo depois de uma falha');
select tests.eq((select invoice_error from public.orders where id = tests.id('order_1')), null::text, 'a nova tentativa limpa o erro');

update public.orders set invoice_attempted_at = now() - interval '11 minutes' where id = tests.id('order_1');
select tests.eq(public.invoice_claim(tests.id('order_1')), true, 'reserva perdida há mais de 10 min é retomada');

update public.orders set invoice_status = 'issued', invoice_number = 'FR 2026/1', invoice_issued_at = now() where id = tests.id('order_1');
select tests.eq(public.invoice_claim(tests.id('order_1'), true), false, 'fatura emitida nunca é emitida outra vez');

select tests.login('cust_1');
select tests.eq((select invoice_status from public.orders where id = tests.id('order_1')), 'issued', 'o cliente vê o estado da fatura');
select tests.throws($$select invoice_error from public.orders$$, 'o cliente não lê os erros técnicos', '42501');
select tests.throws($$select public.invoice_claim(tests.id('order_1'), true)$$, 'o cliente não pede faturas', '42501');

select tests.login('orders_a');
select tests.throws($$select public.invoice_claim(tests.id('order_1'), true)$$, 'a equipa pede pelo servidor, não pela API direta', '42501');
select tests.throws($$update public.orders set invoice_number = 'X' where id = tests.id('order_1')$$, 'a equipa não altera o número da fatura', '42501');

-- Notas de crédito nos reembolsos
select tests.superuser();
update public.orders set invoice_external_id = '9001' where id = tests.id('order_1');
insert into public.payments (id, store_id, order_id, provider, method, status, amount_cents, paid_at)
values (gen_random_uuid(), tests.id('store_a'), tests.id('order_1'), 'stripe', 'card', 'succeeded', 5000, now());
with t as (
  insert into public.refunds (store_id, order_id, payment_id, amount_cents, status)
  select tests.id('store_a'), tests.id('order_1'), p.id, 2000, 'succeeded'
  from public.payments p where p.order_id = tests.id('order_1') limit 1
  returning id
)
insert into tests.ids (name, id) select 'ref_nc', id from t;

select tests.service();
select tests.eq(public.credit_note_claim(tests.id('ref_nc')), true, 'reserva emissão da nota de crédito');
select tests.eq(public.credit_note_claim(tests.id('ref_nc')), false, 'não duplica nota de crédito em curso');
select tests.superuser();
update public.refunds set credit_note_status = 'failed', credit_note_error = 'Erro API' where id = tests.id('ref_nc');
select tests.service();
select tests.eq(public.credit_note_claim(tests.id('ref_nc'), false), false, 'falha não repete sozinha');
select tests.eq(public.credit_note_claim(tests.id('ref_nc'), true), true, 'nova tentativa manual permitida');
select tests.superuser();
update public.refunds set credit_note_status = 'issued', credit_note_number = 'NC 2026/1' where id = tests.id('ref_nc');
select tests.service();
select tests.eq(public.credit_note_claim(tests.id('ref_nc'), true), false, 'nota de crédito emitida nunca repete');
select tests.login('cust_1');
select tests.eq((public.order_returns(tests.id('order_1')) -> 'refunds' -> 0 ->> 'credit_note_number'), 'NC 2026/1', 'cliente vê número da nota de crédito');
select tests.eq((public.order_returns(tests.id('order_1')) -> 'refunds' -> 0 ->> 'credit_note_error'), null::text, 'cliente não vê erros técnicos da nota de crédito');
