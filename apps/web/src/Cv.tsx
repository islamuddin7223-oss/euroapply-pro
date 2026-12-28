import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';
const LABELS = { fullName: 'Full name', email: 'Email', phone: 'Phone', summary: 'About me', experience: 'Work experience',
  education: 'Education and training', skills: 'Skills', languages: 'Languages', certifications: 'Certifications' };
type Version = { id: string; version: number; data: Record<string, string>; approved_at: string | null;
  current: boolean; changed: string[]; source_upload_id: string | null };

export function CvPage() {
  const [list, setList] = useState<Version[]>(); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const load = async () => setList(await api<Version[]>('/me/cv/versions'));
  useEffect(() => { load().catch(e => setMessage(e.message)); }, []);
  const run = async (done: string, task: () => Promise<unknown>) => {
    setBusy(true); setMessage('');
    try { await task(); await load(); setMessage(done); } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  };
  if (!list) return <p role="status">{message || 'Loading…'}</p>;
  const top = list[0];
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    run('Saved as a new draft.', () => api('/me/cv/versions', 'POST', { baseVersion: top?.version ?? 0, data }));
  };
  return (<>
    <h1>Your CV</h1>
    <label>Upload a PDF or DOCX in English, up to 5 MB<input type="file" accept=".pdf,.docx" disabled={busy} onChange={e => {
      const f = e.target.files?.[0]; e.target.value = '';
      if (f) run('Uploaded. Check every field below before approving.', () => api('/me/cv/uploads', 'POST', undefined, f));
    }} /></label>
    {message && <p role="status">{message}</p>}
    <form className="card wide" onSubmit={save} key={top?.id ?? 'new'}>
      <h2>{top ? `Version ${top.version}: ${top.approved_at ? 'approved' : 'draft, needs your review'}` : 'Or type your CV'}</h2>
      {Object.entries(LABELS).map(([k, label], i) => <label key={k}>{label}
        {top && !top.data[k] && <small className="error">Empty</small>}
        {i < 3 ? <input name={k} defaultValue={top?.data[k]} /> : <textarea name={k} rows={4} defaultValue={top?.data[k]} />}</label>)}
      <button className="button" disabled={busy}>Save as new version</button>
      {top && !top.approved_at && <><small>Approval applies to the saved version. Save any edits first.</small>
        <button type="button" className="button" disabled={busy}
          onClick={() => run('Version approved.', () => api(`/me/cv/versions/${top.id}/approve`, 'POST', {}))}>Approve version {top.version}</button></>}
    </form>
    {top && <><h2>Version history</h2><ul>{list.map(v => <li key={v.id}>
      Version {v.version}, {v.current ? 'current approved' : v.approved_at ? 'approved earlier' : 'draft'}.
      {v.changed.length > 0 && ` Changed: ${v.changed.map(c => LABELS[c as keyof typeof LABELS]).join(', ')}.`}{' '}
      <a href={`/api/me/cv/versions/${v.id}/pdf`}>Download PDF</a>
      {v.source_upload_id && <> <a href={`/api/me/cv/uploads/${v.source_upload_id}/file`}>Download original</a></>}
    </li>)}</ul></>}
  </>);
}
