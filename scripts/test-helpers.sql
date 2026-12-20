-- Mini framework de testes em SQL puro (corre em PGlite e em qualquer Postgres/Supabase via psql).
create schema tests;
create table tests.results (n serial primary key, ok boolean not null, description text not null);
create table tests.ids (name text primary key, id uuid not null default gen_random_uuid());
grant usage on schema tests to anon, authenticated, service_role;
grant select, insert on tests.results to anon, authenticated, service_role;
grant usage on sequence tests.results_n_seq to anon, authenticated, service_role;
grant select, insert on tests.ids to anon, authenticated, service_role;

create function tests.id(p_name text) returns uuid language plpgsql stable as $$
declare v uuid;
begin
  select id into v from tests.ids where name = p_name;
  if v is null then raise exception 'tests.id: % não existe', p_name; end if;
  return v;
end $$;

create function tests.ok(p_cond boolean, p_desc text) returns void language sql as $$
  insert into tests.results (ok, description) values (coalesce(p_cond, false), p_desc)
$$;

create function tests.eq(p_got anyelement, p_expected anyelement, p_desc text) returns void language sql as $$
  select tests.ok(p_got is not distinct from p_expected,
                  p_desc || case when p_got is distinct from p_expected
                                 then format(' (obtido: %s, esperado: %s)', p_got, p_expected) else '' end)
$$;

-- Executa SQL e espera erro (opcionalmente com um SQLSTATE específico).
create function tests.throws(p_sql text, p_desc text, p_errcode text default null) returns void
language plpgsql as $$
begin
  execute p_sql;
  perform tests.ok(false, p_desc || ' (não lançou erro)');
exception when others then
  perform tests.ok(p_errcode is null or sqlstate = p_errcode,
                   p_desc || case when p_errcode is not null and sqlstate <> p_errcode
                                  then format(' (sqlstate %s: %s)', sqlstate, sqlerrm) else '' end);
end $$;

create function tests.lives(p_sql text, p_desc text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform tests.ok(true, p_desc);
exception when others then
  perform tests.ok(false, format('%s (sqlstate %s: %s)', p_desc, sqlstate, sqlerrm));
end $$;

-- Nº de linhas visíveis para o papel atual.
create function tests.count(p_sql text) returns bigint language plpgsql as $$
declare v bigint;
begin
  execute 'select count(*) from (' || p_sql || ') s' into v;
  return v;
end $$;

-- Troca de identidade (simula o JWT que o PostgREST injeta).
create function tests.login(p_name text) returns void language plpgsql as $$
declare v_id uuid; v_email text;
begin
  perform set_config('role', 'none', false);
  v_id := tests.id(p_name);
  select email into v_email from auth.users where id = v_id;
  perform set_config('request.jwt.claim.sub', v_id::text, false);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated', 'email', v_email)::text, false);
  perform set_config('role', 'authenticated', false);
end $$;

create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  perform set_config('role', 'anon', false);
end $$;

create function tests.service() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', false);
  perform set_config('role', 'service_role', false);
end $$;

create function tests.superuser() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '', false);
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
