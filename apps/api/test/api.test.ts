import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { sign } from '../src/auth.js';

test('accounts, roles, profile isolation and worker auth', async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  assert.match((await db.query('select current_database() as n')).rows[0].n, /_test$/);
  await db.query('truncate users, audit_log, worker_nonces, login_attempts cascade');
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
    const set = r.headers.get('set-cookie')!;
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(set.includes(flag));
    const cookie = set.split(';')[0];
    const me: any = await (await call('/auth/me', 'GET', undefined, { cookie })).json();
    return { cookie, 'x-csrf-token': me.csrf as string };
  };
  try {
    const a = await account('a@example.test'), b = await account('b@example.test');
    assert.equal((await call('/me/profile')).status, 401);
    assert.equal((await call('/me/profile', 'PUT', { fullName: 'Test A' }, a)).status, 200);
    assert.equal(await (await call('/me/profile', 'GET', undefined, b)).json(), null);
    assert.equal((await call('/admin/candidates', 'GET', undefined, a)).status, 403);
    assert.equal((await call('/me/profile', 'PUT', { fullName: 'X' }, { cookie: a.cookie })).status, 403);
    assert.equal((await call('/me/profile', 'PUT', { fullName: 'X' }, { ...a, origin: 'https://evil.test' })).status, 403);
    assert.equal((await call('/me/profile', 'PUT', { fullName: '' }, a)).status, 400);
    const aId = (await db.query(`select id from users where email='a@example.test'`)).rows[0].id;
    await call('/me/profile', 'PUT', { fullName: 'Test B', userId: aId, user_id: aId }, b);
    assert.equal(((await (await call('/me/profile', 'GET', undefined, a)).json()) as any).full_name, 'Test A');
    assert.match((await db.query('select password_hash from users limit 1')).rows[0].password_hash, /^\$argon2id\$/);
    const again = await call('/auth/login', 'POST', { email: 'b@example.test', password: 'test-password-123' }, b);
    assert.notEqual(again.headers.get('set-cookie')!.split(';')[0], b.cookie);
    assert.equal((await call('/auth/me', 'GET', undefined, b)).status, 401); // rotated
    await db.query(`update sessions set last_seen_at = now() - interval '31 minutes' where user_id <> $1`, [aId]);
    const idle = { cookie: again.headers.get('set-cookie')!.split(';')[0] };
    assert.equal((await call('/auth/me', 'GET', undefined, idle)).status, 401);
    await db.query(`delete from login_attempts`);
    const login = async () => ({ cookie: (await call('/auth/login', 'POST', { email: 'b@example.test', password: 'test-password-123' }))
      .headers.get('set-cookie')!.split(';')[0] });
    const before = await login();
    await db.query(`update users set role='admin' where email='b@example.test'`);
    assert.equal((await call('/auth/me', 'GET', undefined, before)).status, 401);
    assert.equal((await call('/admin/candidates', 'GET', undefined, await login())).status, 200);
    const bad = { email: 'a@example.test', password: 'wrong-password-123' };
    for (let i = 0; i < 5; i++) assert.equal((await call('/auth/login', 'POST', bad)).status, 401);
    assert.equal((await call('/auth/login', 'POST', { ...bad, password: 'test-password-123' })).status, 429);
    let last = 0;
    for (let i = 0; i < 20; i++) last = (await call('/auth/login', 'POST', {})).status;
    assert.equal(last, 429); // per-IP limit
    await call('/auth/logout', 'POST', undefined, a);
    assert.equal((await call('/me/profile', 'GET', undefined, a)).status, 401);
    const ts = String(Date.now()), h = { 'x-timestamp': ts, 'x-nonce': 'n1', 'x-signature': sign(secret, ts, 'n1', '{}') };
    assert.equal((await call('/worker/ping', 'POST', {}, h)).status, 200);
    assert.equal((await call('/worker/ping', 'POST', {}, h)).status, 401);
  } finally { server.close(); await db.end(); }
});
