import express, { type Request, type Response, type NextFunction } from 'express';
import type pg from 'pg';
import * as auth from './auth.js';

export function createApp(db: pg.Pool, workerSecret = '') {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb', verify: (req, _res, buf) => { (req as any).raw = buf.toString(); } }));
  const h = (fn: (req: Request, res: Response) => Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
  const audit = (id: string, action: string) =>
    db.query('insert into audit_log (user_id, action) values ($1,$2)', [id, action]);
  const token = (req: Request) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
  const only = (role: string) => (req: Request, res: Response, next: NextFunction) => {
    db.query(`select u.id, u.role from sessions s join users u on u.id=s.user_id
      where s.token_hash=$1 and s.expires_at>now()`, [auth.sha256(token(req))]).then(r => {
      const user = r.rows[0];
      if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
      if (user.role !== role) return res.status(403).json({ error: 'FORBIDDEN' });
      res.locals.userId = user.id; next();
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
    const u = (await db.query('select id, password_hash from users where email=$1',
      [req.body.email.toLowerCase()])).rows[0];
    if (!u || !(await auth.verifyPassword(req.body.password, u.password_hash)))
      return res.status(401).json({ error: 'BAD_CREDENTIALS' });
    const t = auth.newToken();
    await db.query(`insert into sessions values ($1,$2, now() + interval '12 hours')`, [auth.sha256(t), u.id]);
    await audit(u.id, 'login');
    res.cookie('sid', t, { httpOnly: true, sameSite: 'strict', maxAge: 43_200_000,
      secure: process.env.NODE_ENV === 'production' }).json({ ok: true });
  }));
  app.post('/auth/logout', h(async (req, res) => {
    await db.query('delete from sessions where token_hash=$1', [auth.sha256(token(req))]);
    res.clearCookie('sid').json({ ok: true });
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
    res.status(err.status ?? 500).json({ error: err.status ? 'BAD_REQUEST' : 'INTERNAL' });
  });
  return app;
}
