// Depuração: corre um ficheiro de teste instrução a instrução e mostra a primeira que falha.
// Uso: node scripts/test-step.mjs 10_checkout.test.sql
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const root = process.cwd();
const read = (...p) => readFile(join(root, ...p), 'utf8');
const db = new PGlite({ extensions: { pg_trgm, pgcrypto } });
await db.exec(await read('scripts', 'supabase-shim.sql'));
for (const f of (await readdir(join(root, 'supabase', 'migrations'))).sort()) await db.exec(await read('supabase', 'migrations', f));
await db.exec(await read('scripts', 'test-helpers.sql'));
await db.exec(await read('supabase', 'tests', '_fixtures.sql'));
const sql = await read('supabase', 'tests', process.argv[2]);
// divide por instruções de topo (linhas que terminam em ;) respeitando $$
const stmts = []; let cur = ''; let inDollar = false;
for (const line of sql.split('\n')) {
  cur += line + '\n';
  if ((line.match(/\$\$/g) || []).length % 2 === 1) inDollar = !inDollar;
  if (!inDollar && /;\s*$/.test(line)) { stmts.push(cur); cur = ''; }
}
for (const s of stmts) {
  try { await db.exec(s); } catch (e) { console.log('FALHOU:', s.trim().slice(0, 200), '\n→', e.message); break; }
}
const { rows } = await db.query('select ok, description from tests.results order by n');
for (const r of rows) if (!r.ok) console.log('✘', r.description);
console.log(rows.length, 'asserções executadas');
