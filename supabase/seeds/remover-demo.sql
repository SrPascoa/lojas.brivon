-- Remove (soft-delete) os dados criados por demo-encomendas.sql. Os registos ficam com deleted_at
-- preenchido e deixam de aparecer no painel e nas estatísticas.
update public.reviews set deleted_at = now()
 where deleted_at is null and order_id in (select id from public.orders where utm ->> 'demo' = 'true');
update public.orders set deleted_at = now() where deleted_at is null and utm ->> 'demo' = 'true';
update public.customers set deleted_at = now() where deleted_at is null and email like '%@demo.brivon.pt';
