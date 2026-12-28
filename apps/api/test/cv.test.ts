import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import pg from 'pg';
import JSZip from 'jszip';
import PDFDocument from 'pdfkit';
import { createApp } from '../src/app.js';
import { vault, readText } from '../src/files.js';

const lines = ['Test Person', 'test@example.test', '+000 1234 56789', 'Work Experience', 'Welder at Example Works', 'Skills', 'Welding'];
const docx = async (ls: string[]) => {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  z.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${ls.map(l => `<w:p><w:r><w:t>${l}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
};
const pdf = (ls: string[]) => new Promise<Buffer>(ok => {
  const d = new PDFDocument(), p: Buffer[] = [];
  d.on('data', c => p.push(c)).on('end', () => ok(Buffer.concat(p))); d.text(ls.join('\n')); d.end();
});

test('CV upload, review, versions, export and isolation', async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  assert.match((await db.query('select current_database() as n')).rows[0].n, /_test$/);
  await db.query('truncate users, login_attempts cascade');
  const dir = await mkdtemp(`${tmpdir()}/cv-`);
  const opts = { store: vault(dir, 'ab'.repeat(32)), scan: async (b: Buffer) => b.includes('FAKE-VIRUS') ? 'infected' as const : 'clean' as const };
  const server = createApp(db, '', opts).listen(0), url = `http://127.0.0.1:${(server.address() as any).port}`;
  const call = (path: string, user: object, method = 'GET', body?: any) => fetch(url + path, { method,
    headers: { 'content-type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json', ...user },
    body: Buffer.isBuffer(body) ? new Uint8Array(body) : body && JSON.stringify(body) });
  const account = async (email: string) => {
    const c = { email, password: 'test-password-123' };
    await call('/auth/register', {}, 'POST', c);
    const cookie = (await call('/auth/login', {}, 'POST', c)).headers.get('set-cookie')!.split(';')[0];
    return { cookie, 'x-csrf-token': ((await (await call('/auth/me', { cookie })).json()) as any).csrf };
  };
  const versions = async (u: object) => (await (await call('/me/cv/versions', u)).json()) as any[];
  const upload = async (u: object, b: Buffer) => (await call('/me/cv/uploads', u, 'POST', b)).status;
  try {
    const a = await account('a@example.test'), b = await account('b@example.test');
    const file = await docx(lines);
    assert.equal(await upload(a, file), 201);
    assert.equal(await upload(a, file), 409);
    let [v1] = await versions(a);
    assert.equal(v1.data.fullName, 'Test Person');
    assert.equal(v1.data.experience, 'Welder at Example Works');
    assert.equal(v1.data.education, '');
    assert.equal(await upload(a, await pdf(lines)), 201);
    assert.equal((await versions(a))[0].data.skills, 'Welding');
    assert.equal(await upload(a, Buffer.from('name,email\nrenamed text,x')), 415);
    const zip = new JSZip(); zip.file('a.txt', 'x');
    assert.equal(await upload(a, await zip.generateAsync({ type: 'nodebuffer' })), 415);
    assert.equal(await upload(a, Buffer.from('%PDF-1.7 broken')), 422);
    assert.equal(await upload(a, Buffer.from('%PDF-FAKE-VIRUS')), 422);
    assert.equal(await upload(a, Buffer.alloc(6_000_000)), 413);
    assert.equal(await upload({ cookie: a.cookie }, file), 403);

    const top = (await versions(a))[0];
    assert.equal((await call(`/me/cv/versions/${top.id}/approve`, a, 'POST', {})).status, 200);
    assert.equal((await versions(a))[0].current, true);
    const edit = { baseVersion: 2, data: { ...top.data, skills: 'Welding, rigging' } };
    assert.equal((await call('/me/cv/versions', a, 'POST', edit)).status, 201);
    assert.equal((await call('/me/cv/versions', a, 'POST', edit)).status, 409);
    const after = await versions(a);
    assert.deepEqual(after[0].changed, ['skills']);
    assert.equal(after.some(v => v.current), false);
    assert.equal(after[1].data.skills, 'Welding');
    await assert.rejects(db.query(`update cv_versions set data='{}' where id=$1`, [top.id]), /immutable/);

    v1 = after[after.length - 1];
    for (const path of [`/me/cv/versions/${v1.id}/pdf`, `/me/cv/uploads/${v1.source_upload_id}/file`]) {
      assert.equal((await call(path, a)).status, 200);
      assert.equal((await call(path, b)).status, 404);
      assert.equal((await call(path, {})).status, 401);
    }
    assert.equal((await call(`/me/cv/versions/${after[0].id}/approve`, b, 'POST', {})).status, 404);
    assert.deepEqual(await versions(b), []);
    const out = Buffer.from(await (await call(`/me/cv/versions/${after[0].id}/pdf`, a)).arrayBuffer());
    await mkdir('/tmp/shots', { recursive: true }); await writeFile('/tmp/shots/export.pdf', out);
    await writeFile('/tmp/shots/sample.docx', file);
    assert.match(await readText(out, 'pdf'), /rigging/);
  } finally { server.close(); await db.end(); }
});
