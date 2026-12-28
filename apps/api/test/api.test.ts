import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { sign } from '../src/auth.js';

test('accounts, roles, profile isolation and worker auth', async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  assert.match((await db.query('select current_database() as n')).rows[0].n, /_test$/);
  await db.query('truncate users, audit_log, worker_nonces cascade');
  const secret = 'x'.repeat(32);
  const server = createApp(db, secret).listen(0);
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = (path: string, method = 'GET', body?: object, headers: Record<string, string> = {}) =>
    fetch(url + path, { method, headers: { 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body) });
  const account = async (email: string) => {
    const c = { email, password: 'test-password-123' };
    assert.equal((await call('/auth/register', 'POST', c)).status, 201);
    const r = await call('/auth/login', 'POST', c);
    return { cookie: r.headers.get('set-cookie')!.split(';')[0] };
  };
  try {
    const a = await account('a@example.test'), b = await account('b@example.test');
    assert.equal((await call('/me/profile')).status, 401);
    assert.equal((await call('/me/profile', 'PUT', { fullName: 'Test A' }, a)).status, 200);
    assert.equal(await (await call('/me/profile', 'GET', undefined, b)).json(), null);
    assert.equal((await call('/admin/candidates', 'GET', undefined, a)).status, 403);
    await db.query(`update users set role='admin' where email='b@example.test'`);
    assert.equal((await call('/admin/candidates', 'GET', undefined, b)).status, 200);
    await call('/auth/logout', 'POST', undefined, a);
    assert.equal((await call('/me/profile', 'GET', undefined, a)).status, 401);
    const ts = String(Date.now()), h = { 'x-timestamp': ts, 'x-nonce': 'n1', 'x-signature': sign(secret, ts, 'n1', '{}') };
    assert.equal((await call('/worker/ping', 'POST', {}, h)).status, 200);
    assert.equal((await call('/worker/ping', 'POST', {}, h)).status, 401);
  } finally { server.close(); await db.end(); }
});
