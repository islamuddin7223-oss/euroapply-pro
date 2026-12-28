import express from 'express';
import { randomUUID } from 'node:crypto';
import { sha256 } from './auth.js';
import { detect, readText, type Scanner, vault } from './files.js';
import { parseCv, cleanCv, renderPdf, FIELDS } from './cvdata.js';
export type CvOptions = { store: ReturnType<typeof vault>; scan?: Scanner; allowUnscanned?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;

export function cvRoutes(app: express.Express, db: any, only: any, h: any, audit: any, o: CvOptions) {
  const me = only('candidate');
  const own = async (table: 'cv_uploads' | 'cv_versions', id: string, user: string) =>
    UUID.test(id) ? (await db.query(`select * from ${table} where id=$1 and user_id=$2`, [id, user])).rows[0] : undefined;
  const addVersion = async (user: string, base: number, data: object, upload: string | null) => {
    // unique(user_id, version) makes a concurrent save lose instead of overwriting
    const r = await db.query(`insert into cv_versions (user_id, version, data, source_upload_id)
      select $1::uuid, $2::int + 1, $3::jsonb, $4::uuid
      where (select coalesce(max(version),0) from cv_versions where user_id=$1::uuid) = $2::int
      on conflict (user_id, version) do nothing returning id, version`, [user, base, data, upload]);
    if (r.rows[0]) await audit(user, 'cv.version');
    return r.rows[0];
  };
  const latest = async (user: string) => (await db.query(
    'select coalesce(max(version),0)::int as v from cv_versions where user_id=$1', [user])).rows[0].v;

  app.post('/me/cv/uploads', me, express.raw({ type: 'application/octet-stream', limit: '5mb' }), h(async (req: any, res: any) => {
    const user = res.locals.userId, b: Buffer = req.body;
    const kind = Buffer.isBuffer(b) ? detect(b) : null;
    if (!kind) return res.status(415).json({ error: 'UNSUPPORTED_FILE' });
    const hash = sha256(b as any);
    if ((await db.query('select 1 from cv_uploads where user_id=$1 and sha256=$2', [user, hash])).rowCount)
      return res.status(409).json({ error: 'DUPLICATE_FILE' });
    if (!o.scan && !o.allowUnscanned) return res.status(503).json({ error: 'SCANNER_UNAVAILABLE' });
    if (o.scan && (await o.scan(b)) !== 'clean') return res.status(422).json({ error: 'MALWARE_DETECTED' });
    let text: string;
    try { text = await readText(b, kind); } catch { return res.status(422).json({ error: 'UNREADABLE_FILE' }); }
    const id = randomUUID(), name = String(req.get('x-file-name') ?? 'cv').slice(0, 200);
    await o.store.put(id, b);
    try {
      await db.query('insert into cv_uploads (id,user_id,sha256,kind,original_name,size,scanned) values ($1,$2,$3,$4,$5,$6,$7)',
        [id, user, hash, kind, name, b.length, !!o.scan]);
    } catch (e) { await o.store.remove(id); throw e; }
    const version = await addVersion(user, await latest(user), parseCv(text), id);
    res.status(201).json({ uploadId: id, version, textFound: !!text.trim() });
  }));
  app.get('/me/cv/uploads/:id/file', me, h(async (req: any, res: any) => {
    const u = await own('cv_uploads', req.params.id, res.locals.userId);
    if (!u) return res.status(404).json({ error: 'NOT_FOUND' });
    res.set('X-Content-Type-Options', 'nosniff').attachment(`original.${u.kind}`).send(await o.store.get(u.id));
  }));
  app.get('/me/cv/versions', me, h(async (_req: any, res: any) => {
    const rows = (await db.query('select * from cv_versions where user_id=$1 order by version', [res.locals.userId])).rows;
    res.json(rows.map((r: any, i: number) => ({ ...r,
      changed: i ? FIELDS.filter(f => r.data[f] !== rows[i - 1].data[f]) : [],
      // only the newest version can carry approval for applications
      current: i === rows.length - 1 && !!r.approved_at })).reverse());
  }));
  app.post('/me/cv/versions', me, h(async (req: any, res: any) => {
    const data = cleanCv(req.body?.data), base = req.body?.baseVersion;
    if (!data || !Number.isInteger(base)) return res.status(400).json({ error: 'INVALID_INPUT' });
    const v = await addVersion(res.locals.userId, base, data, null);
    if (!v) return res.status(409).json({ error: 'VERSION_CONFLICT' });
    res.status(201).json(v);
  }));
  app.post('/me/cv/versions/:id/approve', me, h(async (req: any, res: any) => {
    const v = await own('cv_versions', req.params.id, res.locals.userId);
    if (!v) return res.status(404).json({ error: 'NOT_FOUND' });
    if (!v.data.fullName || !v.data.email) return res.status(400).json({ error: 'MISSING_REQUIRED' });
    if (v.version !== await latest(res.locals.userId) || v.approved_at) return res.status(409).json({ error: 'VERSION_CONFLICT' });
    await db.query('update cv_versions set approved_at=now() where id=$1', [v.id]);
    await audit(res.locals.userId, 'cv.approve');
    res.json({ ok: true });
  }));
  app.get('/me/cv/versions/:id/pdf', me, h(async (req: any, res: any) => {
    const v = await own('cv_versions', req.params.id, res.locals.userId);
    if (!v) return res.status(404).json({ error: 'NOT_FOUND' });
    res.attachment(`cv-v${v.version}.pdf`).send(await renderPdf(v.data, !v.approved_at));
  }));
}
