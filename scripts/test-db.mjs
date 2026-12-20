// Corre migrations + seed + testes SQL num Postgres em WASM (PGlite), sem Docker.
// Uso: npm run test:db [-- filtro]
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = fileURLToPath(new URL('..', import.meta.url));
const extensions = { pg_trgm, pgcrypto };
const read = (...p) => readFile(join(root, ...p), 'utf8');
const filter = process.argv[2] ?? '';

async function runFile(db, label, sql) {
  try {
    await db.exec(sql);
  } catch (err) {
    throw new Error(`${label}: ${err.message}${err.position ? ` (posição ${err.position})` : ''}`);
  }
}

const base = new PGlite({ extensions });
await runFile(base, 'shim', await read('scripts', 'supabase-shim.sql'));

const migrations = (await readdir(join(root, 'supabase', 'migrations'))).filter((f) => f.endsWith('.sql')).sort();
for (const file of migrations) await runFile(base, file, await read('supabase', 'migrations', file));
console.log(`✔ ${migrations.length} migrations aplicadas`);

// O seed corre numa cópia: valida o seed sem contaminar os dados de teste.
const snapshotNoData = await base.dumpDataDir('none');
const seedDb = new PGlite({ extensions, loadDataDir: snapshotNoData });
for (const f of ['seed.sql', 'seeds/demo-lojas.sql', 'seeds/demo-encomendas.sql']) {
  await runFile(seedDb, f, await read('supabase', f));
  console.log(`✔ ${f} aplicado`);
}
{
  const { rows } = await seedDb.query(`select s.slug, count(o.*)::int as encomendas,
      count(*) filter (where o.status in ('paid','processing','shipped','delivered'))::int as vendas,
      (select count(*)::int from public.reviews r where r.store_id = s.id) as avaliacoes
    from public.stores s left join public.orders o on o.store_id = s.id group by s.slug, s.id order by 1`);
  console.log('  demo:', rows.map((r) => `${r.slug} ${r.encomendas} encomendas (${r.vendas} vendas, ${r.avaliacoes} avaliações)`).join('; '));
  // Correr outra vez não duplica.
  await runFile(seedDb, 'demo-encomendas (2.ª vez)', await read('supabase', 'seeds', 'demo-encomendas.sql'));
  const again = await seedDb.query(`select count(*)::int as n from public.orders`);
  console.log(`  2.ª execução: ${again.rows[0].n} encomendas (sem duplicar)`);
  await seedDb.exec("select set_config('seed.owner_email', 'admin@brivon.pt', false)");
  await runFile(seedDb, 'seeds/demo-ramos.sql', await read('supabase', 'seeds', 'demo-ramos.sql'));
  console.log('✔ seeds/demo-ramos.sql aplicado');
}
await seedDb.close();

await runFile(base, 'test-helpers', await read('scripts', 'test-helpers.sql'));
await runFile(base, '_fixtures.sql', await read('supabase', 'tests', '_fixtures.sql'));
const snapshot = await base.dumpDataDir('none');
await base.close();

const testFiles = (await readdir(join(root, 'supabase', 'tests')))
  .filter((f) => f.endsWith('.test.sql') && f.includes(filter))
  .sort();

let passed = 0;
let failed = 0;
for (const file of testFiles) {
  const db = new PGlite({ extensions, loadDataDir: snapshot });
  let crash = null;
  try {
    await db.exec(await read('supabase', 'tests', file));
  } catch (err) {
    crash = err.message;
  }
  await db.exec('reset role');
  const { rows } = await db.query('select ok, description from tests.results order by n');
  console.log(`\n${file}`);
  for (const r of rows) {
    console.log(`  ${r.ok ? '✔' : '✘'} ${r.description}`);
    r.ok ? passed++ : failed++;
  }
  if (crash) {
    console.log(`  ✘ ERRO NÃO ESPERADO: ${crash}`);
    failed++;
  }
  await db.close();
}

console.log(`\n${passed} passaram, ${failed} falharam`);
process.exitCode = failed ? 1 : 0; // sem process.exit(): no Windows, sair à força com o PGlite aberto rebenta o libuv
