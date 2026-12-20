-- =============================================================================
-- Contas de TESTE (só desenvolvimento local, supabase db reset). Palavra-passe: password123
-- NUNCA correr num projeto acessível pela internet. As lojas de exemplo estão em seeds/demo-lojas.sql.
--   admin@brivon.pt                 → admin da plataforma
--   ceo@atelieratlantico.pt         → owner da Atelier Atlântico (loja.brivon.pt/AtelierAtlantico)
--   ceo@agropascoa.pt               → owner da AgroPascoa      (loja.brivon.pt/AgroPascoa)
--   cliente@exemplo.pt              → cliente
-- =============================================================================

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change,
  created_at, updated_at)
select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.email,
       extensions.crypt('password123', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', '{}', '', '', '', '',
       now(), now()
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'admin@brivon.pt'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'ceo@atelieratlantico.pt'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'ceo@agropascoa.pt'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, 'cliente@exemplo.pt')
) as u (id, email);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at)
select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email), now()
from auth.users where email in ('admin@brivon.pt', 'ceo@atelieratlantico.pt', 'ceo@agropascoa.pt', 'cliente@exemplo.pt');

insert into public.platform_admins (user_id) values ('a0000000-0000-4000-8000-000000000001');
