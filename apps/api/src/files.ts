import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { execFile } from 'node:child_process';
import { writeFile, readFile, mkdir, unlink, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inflateRawSync } from 'node:zlib';
import { Worker } from 'node:worker_threads';

export function detect(b: Buffer): 'pdf' | 'docx' | null {
  if (b.subarray(0, 5).toString() === '%PDF-') return 'pdf';
  if (b.length < 4 || b.readUInt32LE(0) !== 0x04034b50) return null;
  // inflate every entry under one budget: sizes declared in the archive are not trusted
  let left = 25_000_000, entries = 0, word = false;
  try {
    for (let i = b.indexOf('PK\x01\x02'); i >= 0; i = b.indexOf('PK\x01\x02', i + 4)) {
      const method = b.readUInt16LE(i + 10), size = b.readUInt32LE(i + 20), at = b.readUInt32LE(i + 42);
      const name = b.subarray(i + 46, i + 46 + b.readUInt16LE(i + 28)).toString().toLowerCase();
      if (++entries > 500 || name.endsWith('vbaproject.bin') || (method !== 0 && method !== 8)) return null;
      const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size);
      const out = method === 8 ? inflateRawSync(raw, { maxOutputLength: left + 1 }) : raw;
      if ((left -= out.length) < 0 || (name === '[content_types].xml' && out.includes('macroEnabled'))) return null;
      if (name === 'word/document.xml') word = true;
    }
  } catch { return null; }
  return word ? 'docx' : null;
}
export function readText(b: Buffer, kind: 'pdf' | 'docx', { timeoutMs = 15_000, memoryMb = 256 } = {}) {
  return new Promise<string>((ok, no) => {
    const w = new Worker(new URL('./parse-worker.js', import.meta.url),
      { workerData: { bytes: b, kind }, resourceLimits: { maxOldGenerationSizeMb: memoryMb } });
    const t = setTimeout(() => { no(new Error('parse timeout')); w.terminate(); }, timeoutMs);
    w.once('message', ok).once('error', no).once('exit', () => { clearTimeout(t); no(new Error('parser exited')); });
  });
}
export type Scanner = (b: Buffer) => Promise<'clean' | 'infected'>;
export const clamav = (bin: string, database?: string): Scanner => async b => {
  const dir = await mkdtemp(join(tmpdir(), 'scan-'));
  try {
    await writeFile(join(dir, 'f'), b, { mode: 0o644 });
    return await new Promise((ok, no) => execFile(bin, ['--no-summary', ...(database ? ['-d', database] : []), join(dir, 'f')], { timeout: 60_000 },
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
    remove: (id: string) => unlink(join(dir, id)).catch(e => { if (e.code !== 'ENOENT') throw e; }),
  };
}
