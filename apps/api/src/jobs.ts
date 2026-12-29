import type express from 'express';

export type Source = { id: string; vendor: 'lever' | 'greenhouse'; site: string; region: string; employer: string };
const PT = /\b(portugal|lisbon|lisboa|porto|braga|coimbra|aveiro|faro|set[uú]bal|leiria|funchal)(?![\p{L}])/iu;
const plain = (html: string) => html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/g, '\n')
  .replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const around = (text: string, m: RegExpExecArray) => text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, ' ').trim();
const find = (text: string, re: RegExp) => { const m = re.exec(text); return m && around(text, m); };
// Keyword rules: a label always carries the words it came from. No match means "unclear", never "salaried".
export function classify(text: string) {
  const hits = ([
    ['recibos_verdes', /recibos?[ -]verdes?/i],
    ['contractor', /freelanc\w*|independent contractor|presta[cç][aã]o de servi[cç]os|contractor (role|position|basis)/i],
    ['fixed_term', /fixed[- ]term|contrato a termo|temporary contract/i],
    ['permanent', /permanent (contract|position|employment)|contrato sem termo|open[- ]ended contract/i],
  ] as const).flatMap(([label, re]) => { const e = find(text, re); return e ? [[label, e] as const] : []; });
  const negated = hits.some(([, e]) => /\b(no|not|sem recibos|n[aã]o)\b.{0,30}(recibos|freelanc|contractor)/i.test(e));
  const kinds = new Set(hits.map(h => h[0] === 'recibos_verdes' ? 'contractor' : h[0]));
  const contract = !hits.length || negated || kinds.size > 1 ? 'unclear' : hits[0][0];
  const no = find(text, /(no|not|unable to|cannot|can't|do(es)? not|won't)[^.\n]{0,50}(sponsor\w*|work permit)|(sponsorship)[^.\n]{0,30}not (available|offered)|(must|need to)[^.\n]{0,40}(right|authori[sz]ed) to work/i);
  const yes = find(text, /(we (offer|provide)|includes?)[^.\n]{0,30}(visa|work permit) (sponsorship|support)|visa sponsorship (is )?(available|offered|provided)/i);
  return { contract, contractEvidence: hits.map(h => h[1]).join(' | ') || null,
    sponsorship: no ? 'stated_unavailable' : yes ? 'stated_available' : 'not_mentioned', sponsorshipEvidence: no ?? yes };
}
export function endpoint(s: Source) {
  return s.vendor === 'lever' ? `https://api.${s.region === 'eu' ? 'eu.' : ''}lever.co/v0/postings/${s.site}?mode=json`
    : `https://boards-api.greenhouse.io/v1/boards/${s.site}/jobs?content=true`;
}
export function normalise(s: Source, body: any) {
  const list: any[] = s.vendor === 'lever' ? body : body.jobs;
  if (!Array.isArray(list)) throw new Error('unexpected response');
  return list.map(j => s.vendor === 'lever' ? {
    externalId: String(j.id), url: j.hostedUrl, title: j.text, location: [...(j.categories?.allLocations ?? [j.categories?.location])].join('; '),
    country: j.country, salary: j.salaryRange ? `${j.salaryRange.min}-${j.salaryRange.max} ${j.salaryRange.currency} ${j.salaryRange.interval}` : null,
    description: [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join('\n'),
  } : { externalId: String(j.id), url: j.absolute_url, title: j.title, location: j.location?.name ?? '', country: null,
    salary: null, description: plain(j.content ?? '') })
    .filter(j => j.externalId && j.title && /^https:\/\//.test(j.url) && (j.country ? j.country === 'PT' : PT.test(j.location)));
}
export async function sync(db: any, s: Source, get: typeof fetch = fetch) {
  const res = await get(endpoint(s), { redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'user-agent': 'EuroApplyPro-discovery/0.1' } });
  if (!res.ok) throw new Error(`source returned ${res.status}`);
  const jobs = normalise(s, await res.json()); // a failure here leaves stored jobs untouched
  for (const j of jobs) {
    const c = classify(`${j.title}\n${j.description}`);
    const print = [s.employer, j.title, j.location].join('|').toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, ' ');
    await db.query(`insert into jobs (source_id, external_id, url, title, location, salary, description, contract,
      contract_evidence, sponsorship, sponsorship_evidence, fingerprint) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      on conflict (source_id, external_id) do update set url=$3, title=$4, location=$5, salary=$6, description=$7,
      contract=$8, contract_evidence=$9, sponsorship=$10, sponsorship_evidence=$11, fingerprint=$12,
      status='listed', last_seen_at=now()`,
      [s.id, j.externalId, j.url, j.title, j.location, j.salary, j.description, c.contract, c.contractEvidence,
        c.sponsorship, c.sponsorshipEvidence, print]);
  }
  await db.query(`update jobs set status='removed' where source_id=$1 and not (external_id = any($2))`, [s.id, jobs.map(j => j.externalId)]);
  await db.query('update job_sources set last_synced_at=now() where id=$1', [s.id]);
  return jobs.length;
}
export function jobRoutes(app: express.Express, db: any, only: any, h: any, audit: any, get?: typeof fetch) {
  app.get('/jobs', only('candidate', 'admin'), h(async (_req: any, res: any) => res.json((await db.query(
    `select j.id, j.title, s.employer, j.location, j.salary, j.contract, j.contract_evidence, j.sponsorship,
      j.sponsorship_evidence, j.url, s.vendor as source, j.last_seen_at, j.description,
      exists(select 1 from jobs d where d.fingerprint=j.fingerprint and d.status='listed' and d.id<>j.id) as possible_duplicate
     from jobs j join job_sources s on s.id=j.source_id where j.status='listed' order by j.first_seen_at desc limit 100`)).rows)));
  app.post('/admin/sources', only('admin'), h(async (req: any, res: any) => {
    const { vendor, site, employer, region = 'global', permissionEvidence = null } = req.body ?? {};
    try {
      const r = await db.query(`insert into job_sources (vendor, site, region, employer, permission_evidence)
        values ($1,$2,$3,$4,$5) returning id`, [vendor, site, region, employer, permissionEvidence]);
      await audit(res.locals.userId, 'source.add');
      res.status(201).json(r.rows[0]);
    } catch (e: any) {
      if (!String(e.code).startsWith('23')) throw e;
      res.status(400).json({ error: 'INVALID_INPUT' });
    }
  }));
  app.post('/admin/sources/:id/sync', only('admin'), h(async (req: any, res: any) => {
    // claim first, so one source is fetched at most once an hour
    const s = /^[0-9a-f-]{36}$/.test(req.params.id) ? (await db.query(`update job_sources set last_synced_at=now() where id=$1
      and (last_synced_at is null or last_synced_at < now() - interval '1 hour') returning *`, [req.params.id])).rows[0] : null;
    if (!s) return res.status(429).json({ error: 'RATE_LIMITED' });
    try { const count = await sync(db, s, get); await audit(res.locals.userId, 'source.sync'); res.json({ count }); }
    catch (e: any) { console.error(e.message); res.status(502).json({ error: 'SOURCE_FAILED' }); }
  }));
}
