-- Auditoria: notas internas das encomendas só para a equipa.

select tests.superuser();
update public.orders set staff_note = 'Cliente difícil' where id = tests.id('order_1');

select tests.login('cust_1');
select tests.eq(tests.count('select id, status, total_cents from public.orders'), 1::bigint, 'o cliente continua a ver a sua encomenda');
select tests.throws($$select staff_note from public.orders$$, 'o cliente não lê a nota interna', '42501');
select tests.throws($$select * from public.orders$$, '… nem com select *', '42501');
select tests.throws($$select public.order_staff_note(tests.id('order_1'))$$, 'nem pela função da equipa', '42501');

select tests.login('orders_a');
select tests.eq(public.order_staff_note(tests.id('order_1')), 'Cliente difícil', 'a equipa de encomendas lê a nota');
select tests.lives($$update public.orders set staff_note = 'Nota nova' where id = tests.id('order_1')$$, 'a equipa continua a escrever a nota');
select tests.eq(public.order_staff_note(tests.id('order_1')), 'Nota nova', 'nota atualizada');

select tests.login('owner_b');
select tests.throws($$select public.order_staff_note(tests.id('order_1'))$$, 'outra loja não lê a nota', '42501');
