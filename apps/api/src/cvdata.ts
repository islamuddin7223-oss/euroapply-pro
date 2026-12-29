import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
export const PERSONAL = ['fullName', 'email', 'phone', 'address', 'nationality', 'summary'];
export const SECTIONS: Record<string, string[]> = {
  employment: ['jobTitle', 'employer', 'country', 'startDate', 'endDate', 'responsibilities'],
  education: ['qualification', 'institution', 'country', 'startDate', 'endDate'],
  skills: ['name'], languages: ['name', 'level'],
  certifications: ['name', 'issuer', 'date'], training: ['name', 'provider', 'date'],
};
type Meta = Record<string, { source: string; confidence: number | null }>;
export type Cv = { personal: Record<string, string>; meta: Meta; [section: string]: any };
const DATE = /^$|^(19|20)\d\d(-(0[1-9]|1[0-2]))?$|^present$/;
const empty = (): Cv => ({ personal: Object.fromEntries(PERSONAL.map(f => [f, ''])), meta: {},
  ...Object.fromEntries(Object.keys(SECTIONS).map(s => [s, []])) });
// meta keys are "personal.<field>" or "<entry id>.<field>"
export const rows = (cv: Cv): [string, Record<string, string>, string[]][] => [['personal', cv.personal, PERSONAL],
  ...Object.entries(SECTIONS).flatMap(([s, f]) => cv[s].map((e: any) => [e.id, e, f] as [string, any, string[]]))];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const D = String.raw`(?:(?:${MONTHS.join('|')})[a-z]* )?(?:19|20)\d\d(?:-(?:0[1-9]|1[0-2]))?`;
const RANGE = new RegExp(`^(${D}) ?(?:-|–|to) ?(${D}|present|current)$`, 'i');
const iso = (v: string) => {
  const m = /^([a-z]{3})[a-z]* (\d{4})$/i.exec(v);
  if (m) return `${m[2]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`;
  return /present|current/i.test(v) ? 'present' : v;
};
const HEADINGS: [string, RegExp][] = [
  ['summary', /^(summary|profile|about me)$/], ['employment', /^((work|professional) )?experience$|^employment( history)?$/],
  ['education', /^education( and training)?$/], ['skills', /^((technical|key) )?skills$/],
  ['languages', /^languages?( skills)?$/], ['certifications', /^(certifications?|certificates)$/], ['training', /^(training|courses)$/],
];
// Rule-based. Scores are fixed per rule, not measured probabilities. Unrecognised lines are kept, not guessed at.
export function parseCv(text: string, source: string): Cv {
  const cv = empty(), lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const set = (key: string, obj: any, field: string, value: string, confidence: number) => {
    obj[field] = value; cv.meta[`${key}.${field}`] = { source, confidence };
  };
  const add = (section: string) => {
    const e: any = { id: randomUUID(), ...Object.fromEntries(SECTIONS[section].map(f => [f, ''])) };
    cv[section].push(e); return e;
  };
  const found = (f: string, re: RegExp, c: number) => { const m = text.match(re)?.[0]; if (m) set('personal', cv.personal, f, m, c); };
  found('email', /[\w.+-]+@[\w-]+(\.[\w-]+)+/, 0.95);
  found('phone', /(?<![\w/])\+\d[\d ()-]{7,18}\d/, 0.8);
  if (/^\p{L}[\p{L}'.-]*( \p{L}[\p{L}'.-]*){1,4}$/u.test(lines[0] ?? '') && !/curriculum|resume/i.test(lines[0]))
    set('personal', cv.personal, 'fullName', lines[0], 0.6);
  let section = '', entry: any;
  for (const line of lines) {
    const head = HEADINGS.find(([, re]) => re.test(line.toLowerCase().replace(/:$/, '')));
    if (head) { section = head[0]; entry = undefined; continue; }
    if (section === 'summary') set('personal', cv.personal, 'summary', [cv.personal.summary, line].filter(Boolean).join('\n'), 0.7);
    else if (section === 'skills') for (const s of line.split(/[,;•]/).map(v => v.trim()).filter(Boolean)) { const e = add(section); set(e.id, e, 'name', s, 0.7); }
    else if (section === 'languages') {
      const [name, level] = line.split(/\s*[:–-]\s*/), e = add(section);
      set(e.id, e, 'name', name, 0.7); if (level) set(e.id, e, 'level', level, 0.7);
    } else if (section === 'certifications' || section === 'training') { const e = add(section); set(e.id, e, 'name', line, 0.5); }
    else if (section) {
      const [title, org] = section === 'employment' ? ['jobTitle', 'employer'] : ['qualification', 'institution'];
      const range = RANGE.exec(line), header = !/^[•*-]/.test(line) && line.length < 100 && /^(.+?) at ([^,]+)(?:, ([^,]+))?$/.exec(line);
      if (header) {
        entry = add(section); set(entry.id, entry, title, header[1], 0.6); set(entry.id, entry, org, header[2], 0.6);
        if (header[3]) set(entry.id, entry, 'country', header[3], 0.5);
      } else {
        entry ??= add(section);
        if (range) { set(entry.id, entry, 'startDate', iso(range[1]), 0.8); set(entry.id, entry, 'endDate', iso(range[2]), 0.8); }
        else if (section === 'employment') set(entry.id, entry, 'responsibilities', [entry.responsibilities, line].filter(Boolean).join('\n'), 0.4);
        else set(entry.id, entry, title, [entry[title], line].filter(Boolean).join(' '), 0.3);
      }
    }
  }
  return cv;
}
// Versions saved before structuring stay untouched in the database; this is a read-time view.
export function upgrade(data: any): Cv {
  if (data.personal) return data;
  const cv = parseCv(['SUMMARY', data.summary, 'EXPERIENCE', data.experience, 'EDUCATION', data.education,
    'SKILLS', data.skills, 'LANGUAGES', data.languages, 'CERTIFICATIONS', data.certifications].join('\n'), 'legacy');
  Object.assign(cv.personal, { fullName: data.fullName, email: data.email, phone: data.phone });
  return cv;
}
// Validates input and sets source tracking server-side; the client cannot supply it.
export function cleanCv(input: any, previous?: Cv): Cv | null {
  const cv = empty(), old = new Map(previous ? rows(previous).map(([k, v]) => [k, v]) : []);
  const take = (from: any, to: any, key: string, fields: string[]) => fields.every(f => {
    const v = from?.[f];
    if (typeof v !== 'string' || v.length > 5000 || (/date/i.test(f) && !DATE.test(v))) return false;
    to[f] = v.replace(/\0/g, '').trim();
    const same = old.get(key)?.[f] === to[f], m = previous?.meta[`${key}.${f}`];
    if (same && m) cv.meta[`${key}.${f}`] = m;
    else if (to[f]) cv.meta[`${key}.${f}`] = { source: 'candidate', confidence: null };
    return true;
  });
  if (!take(input?.personal, cv.personal, 'personal', PERSONAL)) return null;
  const ids = new Set<string>();
  for (const [s, fields] of Object.entries(SECTIONS)) {
    if (!Array.isArray(input[s]) || input[s].length > 100) return null;
    for (const item of input[s]) {
      const id = old.has(item?.id) && !ids.has(item.id) ? item.id : randomUUID(), e = { id };
      ids.add(id);
      if (!take(item, e, id, fields)) return null;
      cv[s].push(e);
    }
  }
  return cv;
}
export const extracted = (cv: Cv) => Object.entries(cv.meta).filter(([, m]) => m.source !== 'candidate').map(([k]) => k);
const font = (n: string) => createRequire(import.meta.url).resolve(`dejavu-fonts-ttf/ttf/${n}.ttf`);
export function renderPdf(cv: Cv, draft: boolean): Promise<Buffer> {
  return new Promise(done => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 }), parts: Buffer[] = [];
    const say = (t: string, size = 10, bold = false, color = '#14213d') =>
      doc.font(font(bold ? 'DejaVuSans-Bold' : 'DejaVuSans')).fontSize(size).fillColor(color).text(t);
    doc.on('data', p => parts.push(p)).on('end', () => done(Buffer.concat(parts)));
    if (draft) say('DRAFT: not approved', 9, false, '#a4161a');
    const p = cv.personal;
    say(p.fullName || 'Name missing', 22, true);
    say([p.email, p.phone, p.address, p.nationality].filter(Boolean).join('  |  '));
    const section = (title: string) => { doc.moveDown(); say(title, 12, true, '#0b5c8c'); };
    if (p.summary) { section('About me'); say(p.summary); }
    const titles: Record<string, string> = { employment: 'Work experience', education: 'Education', skills: 'Skills',
      languages: 'Language skills', certifications: 'Certifications', training: 'Training' };
    for (const [s, title] of Object.entries(titles)) {
      if (!cv[s].length) continue;
      section(title);
      for (const e of cv[s]) {
        if (s === 'skills' || s === 'languages') { say([e.name, e.level].filter(Boolean).join(': ')); continue; }
        say([e.jobTitle ?? e.qualification ?? e.name, e.employer ?? e.institution ?? e.issuer ?? e.provider, e.country].filter(Boolean).join(', '), 10, true);
        const when = [e.startDate, e.endDate, e.date].filter(Boolean).join(' to ');
        if (when) say(when);
        if (e.responsibilities) say(e.responsibilities);
      }
    }
    doc.end();
  });
}
