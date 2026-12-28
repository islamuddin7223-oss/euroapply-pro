import pg from 'pg'; import { readdir, readFile } from 'node:fs/promises';
const db = new pg.Client(process.env.DATABASE_URL); await db.connect();
await db.query('select pg_advisory_lock(1)');
await db.query('create table if not exists schema_migrations (name text primary key)');
for (const f of (await readdir('db/migrations')).sort()) {
  if ((await db.query('select 1 from schema_migrations where name=$1', [f])).rowCount) continue;
  await db.query('begin');
  await db.query(await readFile(`db/migrations/${f}`, 'utf8'));
  await db.query('insert into schema_migrations values ($1)', [f]);
  await db.query('commit'); console.log('applied', f);
}
await db.end();
