import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
export const SECTIONS = ['experience', 'education', 'skills', 'languages', 'certifications'] as const;
export const FIELDS = ['fullName', 'email', 'phone', 'summary', ...SECTIONS] as const;
export type Cv = Record<(typeof FIELDS)[number], string>;
const HEADINGS: [keyof Cv, RegExp][] = [
  ['summary', /^(summary|profile|about me)$/], ['experience', /^((work|professional) )?experience$|^employment( history)?$/],
  ['education', /^education( and training)?$/], ['skills', /^((technical|key) )?skills$/],
  ['languages', /^languages?( skills)?$/], ['certifications', /^(certifications?|certificates)$/],
];
// Copies only what is in the text. Anything not recognised stays empty for the candidate to fill in.
export function parseCv(text: string): Cv {
  const cv = Object.fromEntries(FIELDS.map(f => [f, ''])) as Cv;
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  cv.email = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? '';
  cv.phone = text.match(/(?<![\w/])\+\d[\d ()-]{7,18}\d/)?.[0] ?? '';
  if (/^\p{L}[\p{L}'.-]*( \p{L}[\p{L}'.-]*){1,4}$/u.test(lines[0] ?? '') && !/curriculum|resume/i.test(lines[0])) cv.fullName = lines[0];
  let current: keyof Cv | undefined;
  for (const line of lines) {
    const head = HEADINGS.find(([, re]) => re.test(line.toLowerCase().replace(/:$/, '')));
    if (head) current = head[0];
    else if (current) cv[current] += (cv[current] ? '\n' : '') + line;
  }
  return cv;
}
export function cleanCv(input: any): Cv | null {
  if (!input || FIELDS.some(f => typeof input[f] !== 'string' || input[f].length > 5000)) return null;
  return Object.fromEntries(FIELDS.map(f => [f, input[f].replace(/\0/g, '').trim()])) as Cv;
}
const font = (n: string) => createRequire(import.meta.url).resolve(`dejavu-fonts-ttf/ttf/${n}.ttf`);
export function renderPdf(cv: Cv, draft: boolean): Promise<Buffer> {
  return new Promise(done => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 }), parts: Buffer[] = [];
    doc.on('data', p => parts.push(p)).on('end', () => done(Buffer.concat(parts)));
    if (draft) doc.font(font('DejaVuSans')).fontSize(9).fillColor('#a4161a').text('DRAFT: not approved');
    doc.font(font('DejaVuSans-Bold')).fontSize(22).fillColor('#14213d').text(cv.fullName || 'Name missing');
    doc.font(font('DejaVuSans')).fontSize(10).text([cv.email, cv.phone].filter(Boolean).join('  |  '));
    const titles = { summary: 'About me', experience: 'Work experience', education: 'Education and training',
      skills: 'Skills', languages: 'Language skills', certifications: 'Certifications' };
    for (const [key, title] of Object.entries(titles)) {
      if (!cv[key as keyof Cv]) continue;
      doc.moveDown().font(font('DejaVuSans-Bold')).fontSize(12).fillColor('#0b5c8c').text(title);
      doc.font(font('DejaVuSans')).fontSize(10).fillColor('#14213d').text(cv[key as keyof Cv]);
    }
    doc.end();
  });
}
