import express, { type Request, type Response, type NextFunction } from 'express';
import type pg from 'pg';
import { cvRoutes, type CvOptions } from './cv.js';
import { jobRoutes } from './jobs.js';
import * as auth from './auth.js';

export function createApp(db: pg.Pool, workerSecret = '', cv?: CvOptions, jobFetch?: typeof fetch) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb', verify: (req, _res, buf) => { (req as any).raw = buf.toString(); } }));
  const h = (fn: (req: Request, res: Response) => Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
  const audit = (id: string, action: string) =>
    db.query('insert into audit_log (user_id, action) values ($1,$2)', [id, action]);
  const token = (req: Request) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
  const csrfFor = (t: string) => auth.sha256('csrf:' + t);
  const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  const cookie = { httpOnly: true, sameSite: 'strict', secure: true, path: '/' } as const;
  const dummy = auth.hashPassword('unused-dummy-password');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const o = req.get('origin');
    if (!['GET', 'HEAD'].includes(req.method) && o && o !== origin) return res.status(403).json({ error: 'BAD_ORIGIN' });
    next();
  });
  const only = (...roles: string[]) => (req: Request, res: Response, next: NextFunction) => {
    db.query(`update sessions s set last_seen_at=now() from users u where u.id=s.user_id and s.token_hash=$1
      and s.expires_at>now() and s.last_seen_at > now() - interval '30 minutes' returning u.id, u.role, u.email`, [auth.sha256(token(req))]).then(r => {
      const user = r.rows[0];
      if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
      if (req.method !== 'GET' && req.get('x-csrf-token') !== csrfFor(token(req)))
        return res.status(403).json({ error: 'CSRF' });
      if (!roles.includes(user.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      res.locals.userId = user.id; res.locals.user = user; next();
    }).catch(next);
  };
  const tries = new Map<string, { n: number; until: number }>(); // single-process limiter
  const limit = (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? '', now = Date.now();
    let t = tries.get(key);
    if (!t || t.until < now) tries.set(key, (t = { n: 0, until: now + 60_000 }));
    if (++t.n > 20) return res.status(429).json({ error: 'RATE_LIMITED' });
    next();
  };
  const credentials = (b: any) =>
    typeof b?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email) && b.email.length <= 254 &&
    typeof b.password === 'string' && b.password.length >= 12 && b.password.length <= 200;

  app.get('/health', (_req, res) => { res.json({ status: 'ok' }); });
  app.post('/auth/register', limit, h(async (req, res) => {
    if (!credentials(req.body)) return res.status(400).json({ error: 'INVALID_INPUT' });
    const r = await db.query(`insert into users (email, password_hash) values ($1,$2)
      on conflict (email) do nothing returning id`,
      [req.body.email.toLowerCase(), await auth.hashPassword(req.body.password)]);
    if (!r.rowCount) return res.status(409).json({ error: 'EMAIL_TAKEN' });
    await audit(r.rows[0].id, 'register');
    res.status(201).json({ id: r.rows[0].id });
  }));
  app.post('/auth/login', limit, h(async (req, res) => {
    if (!credentials(req.body)) return res.status(400).json({ error: 'INVALID_INPUT' });
    const email = req.body.email.toLowerCase(), key = auth.sha256(`${email}|${req.ip}`);
    // counted before checking, so parallel guesses cannot slip past
    const n = (await db.query(`insert into login_attempts values ($1, 1, now() + interval '15 minutes')
      on conflict (key) do update set
        failures = case when login_attempts.reset_at < now() then 1 else login_attempts.failures + 1 end,
        reset_at = case when login_attempts.reset_at < now() then excluded.reset_at else login_attempts.reset_at end
      returning failures`, [key])).rows[0].failures;
    if (n > 5) return res.status(429).json({ error: 'RATE_LIMITED' });
    const u = (await db.query('select id, password_hash from users where email=$1', [email])).rows[0];
    const ok = await auth.verifyPassword(req.body.password, u?.password_hash ?? await dummy);
    if (!u || !ok) return res.status(401).json({ error: 'BAD_CREDENTIALS' });
    await db.query('delete from login_attempts where key=$1', [key]);
    if (!u.password_hash.startsWith('$argon2'))
      await db.query('update users set password_hash=$1 where id=$2', [await auth.hashPassword(req.body.password), u.id]);
    await db.query('delete from sessions where token_hash=$1 or expires_at < now()', [auth.sha256(token(req))]);
    const t = auth.newToken();
    await db.query(`insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + interval '12 hours')`, [auth.sha256(t), u.id]);
    await audit(u.id, 'login');
    res.cookie('sid', t, { ...cookie, maxAge: 43_200_000 }).json({ ok: true });
  }));
  app.get('/auth/me', only('candidate', 'admin'), h(async (req, res) => {
    const { email, role } = res.locals.user;
    res.json({ email, role, csrf: csrfFor(token(req)) });
  }));
  app.post('/auth/logout', only('candidate', 'admin'), h(async (req, res) => {
    await db.query('delete from sessions where token_hash=$1', [auth.sha256(token(req))]);
    res.clearCookie('sid', cookie).json({ ok: true });
  }));
  app.get('/me/profile', only('candidate'), h(async (_req, res) => {
    const r = await db.query('select * from candidate_profiles where user_id=$1', [res.locals.userId]);
    res.json(r.rows[0] ?? null);
  }));
  app.put('/me/profile', only('candidate'), h(async (req, res) => {
    const { fullName, countryOfResidence = null, nationality = null, phone = null } = req.body ?? {};
    const code = (v: unknown) => v === null || (typeof v === 'string' && /^[A-Z]{2}$/.test(v));
    if (typeof fullName !== 'string' || !fullName.trim() || fullName.length > 200 || !code(countryOfResidence) ||
      !code(nationality) || !(phone === null || (typeof phone === 'string' && phone.length <= 30)))
      return res.status(400).json({ error: 'INVALID_INPUT' });
    await db.query(`insert into candidate_profiles values ($1,$2,$3,$4,$5)
      on conflict (user_id) do update set full_name=$2, country_of_residence=$3, nationality=$4, phone=$5, updated_at=now()`,
      [res.locals.userId, fullName.trim(), countryOfResidence, nationality, phone]);
    await audit(res.locals.userId, 'profile.update');
    res.json({ ok: true });
  }));
  app.get('/admin/candidates', only('admin'), h(async (_req, res) => {
    await audit(res.locals.userId, 'admin.list_candidates');
    res.json((await db.query(`select id, email, created_at from users where role='candidate'
      order by created_at desc limit 50`)).rows);
  }));
  if (cv) cvRoutes(app, db, only, h, audit, cv);
  jobRoutes(app, db, only, h, audit, jobFetch);
  app.post('/worker/ping', h(async (req, res) => {
    const [ts, nonce, sig] = ['x-timestamp', 'x-nonce', 'x-signature'].map(n => req.get(n) ?? '');
    if (!auth.validSignature(workerSecret, ts, nonce, (req as any).raw ?? '', sig))
      return res.status(401).json({ error: 'BAD_SIGNATURE' });
    const r = await db.query('insert into worker_nonces (nonce) values ($1) on conflict do nothing', [nonce]);
    if (!r.rowCount) return res.status(401).json({ error: 'REPLAY' });
    res.json({ ok: true });
  }));
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err.message);
    res.status(err.status ?? 500).json({ error: err.status === 413 ? 'TOO_LARGE' : err.status ? 'BAD_REQUEST' : 'INTERNAL' });
  });
  return app;
}
