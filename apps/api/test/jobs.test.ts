import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { classify, sync, endpoint, normalise } from '../src/jobs.js';

test('contract and sponsorship labels need wording in the ad', () => {
  assert.equal(classify('Pagamento a recibos verdes').contract, 'recibos_verdes');
  assert.equal(classify('Contrato sem termo, não são recibos verdes').contract, 'unclear');
  assert.equal(classify('Great team').contract, 'unclear');
  assert.equal(classify('We offer visa sponsorship').sponsorship, 'stated_available');
  assert.equal(classify('We do not offer visa sponsorship').sponsorship, 'stated_unavailable');
  assert.equal(normalise({ vendor: 'lever' } as any, [{ id: '1', text: 'x', hostedUrl: 'https://jobs.lever.co/x/1', country: 'BR',
    categories: { location: 'Porto Alegre' } }]).length, 0);
  assert.equal(classify('Relocation to Porto').sponsorship, 'not_mentioned');
});
test('sync stores Portugal jobs, updates without duplicating, and marks removals', async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  assert.match((await db.query('select current_database() as n')).rows[0].n, /_test$/);
  await db.query('truncate job_sources cascade');
  try {
    await assert.rejects(db.query(`insert into job_sources (vendor, site, employer) values ('greenhouse','x','X')`));
    const s = (await db.query(`insert into job_sources (vendor, site, employer) values ('lever','example','Example') returning *`)).rows[0];
    const post = (id: string, location: string) => ({ id, text: 'Welder', hostedUrl: `https://jobs.lever.co/example/${id}`,
      categories: { location }, descriptionPlain: 'Fixed-term contract' });
    const feed = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
    const count = async (status: string) => (await db.query('select count(*)::int as n from jobs where status=$1', [status])).rows[0].n;
    assert.equal(endpoint(s), 'https://api.lever.co/v0/postings/example?mode=json');
    assert.equal(await sync(db, s, feed([post('1', 'Lisboa'), post('2', 'Lisboa'), post('3', 'Berlin')])), 2);
    await sync(db, s, feed([post('1', 'Lisboa'), post('2', 'Lisboa')]));
    assert.equal(await count('listed'), 2);
    await assert.rejects(sync(db, s, feed({}, 500)));
    assert.equal(await count('listed'), 2);
    await sync(db, s, feed([post('1', 'Lisboa')]));
    assert.equal(await count('removed'), 1);
  } finally { await db.query('truncate job_sources cascade'); await db.end(); }
});
