import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { execFile } from 'node:child_process';
import { writeFile, readFile, mkdir, unlink, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

export function detect(b: Buffer): 'pdf' | 'docx' | null {
  if (b.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (b.length < 4 || b.readUInt32LE(0) !== 0x04034b50) return null;
  // walk the ZIP central directory: require a Word body, refuse macros and huge expansion
  let total = 0, word = false;
  for (let i = b.indexOf('PK\x01\x02'); i >= 0 && i + 46 <= b.length; i = b.indexOf('PK\x01\x02', i + 4)) {
    total += b.readUInt32LE(i + 24);
    const name = b.subarray(i + 46, i + 46 + b.readUInt16LE(i + 28)).toString();
    if (name === 'word/document.xml') word = true;
    if (name.endsWith('vbaProject.bin')) return null;
  }
  return word && total <= 25_000_000 ? 'docx' : null;
}
export async function readText(b: Buffer, kind: 'pdf' | 'docx') {
  if (kind === 'docx') return (await mammoth.extractRawText({ buffer: b })).value;
  const pdf = await getDocumentProxy(new Uint8Array(b));
  if (pdf.numPages > 20) throw new Error('too many pages');
  return (await extractText(pdf, { mergePages: true })).text;
}
export type Scanner = (b: Buffer) => Promise<'clean' | 'infected'>;
export const clamav = (bin: string): Scanner => async b => {
  const dir = await mkdtemp(join(tmpdir(), 'scan-'));
  try {
    await writeFile(join(dir, 'f'), b, { mode: 0o644 });
    return await new Promise((ok, no) => execFile(bin, ['--no-summary', join(dir, 'f')], { timeout: 60_000 },
      (e: any) => !e ? ok('clean') : e.code === 1 ? ok('infected') : no(new Error('scanner failed'))));
  } finally { await rm(dir, { recursive: true, force: true }); }
};
export function vault(dir: string, keyHex: string) {
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== 32) throw new Error('DOCUMENT_KEY must be 64 hex characters');
  return {
    async put(id: string, b: Buffer) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(b), c.final()]);
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await writeFile(join(dir, id), Buffer.concat([iv, c.getAuthTag(), enc]), { mode: 0o600 });
    },
    async get(id: string) {
      const f = await readFile(join(dir, id)), d = createDecipheriv('aes-256-gcm', key, f.subarray(0, 12));
      d.setAuthTag(f.subarray(12, 28));
      return Buffer.concat([d.update(f.subarray(28)), d.final()]);
    },
    remove: (id: string) => unlink(join(dir, id)).catch(() => {}),
  };
}
