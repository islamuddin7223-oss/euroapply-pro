import { useEffect, useState } from 'react';
import { api } from './api';
const SECTIONS: Record<string, string[]> = {
  employment: ['jobTitle', 'employer', 'country', 'startDate', 'endDate', 'responsibilities'],
  education: ['qualification', 'institution', 'country', 'startDate', 'endDate'], skills: ['name'], languages: ['name', 'level'],
  certifications: ['name', 'issuer', 'date'], training: ['name', 'provider', 'date'],
};
const PERSONAL = ['fullName', 'email', 'phone', 'address', 'nationality', 'summary'];
const label = (f: string) => f.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, c => c.toUpperCase());
const blank = () => ({ personal: Object.fromEntries(PERSONAL.map(f => [f, ''])), meta: {},
  ...Object.fromEntries(Object.keys(SECTIONS).map(s => [s, []])) });

export function CvPage() {
  const [list, setList] = useState<any[]>(); const [cv, setCv] = useState<any>(blank()); const [ok, setOk] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const load = async () => {
    const l = await api<any[]>('/me/cv/versions');
    setList(l); setCv(l[0]?.data ?? blank()); setOk([]); setDirty(false);
  };
  useEffect(() => { load().catch(e => setMessage(e.message)); }, []);
  const run = async (done: string, task: () => Promise<unknown>) => {
    setBusy(true); setMessage('');
    try { await task(); await load(); setMessage(done); } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  };
  if (!list) return <p role="status">{message || 'Loading…'}</p>;
  const top = list[0];
  const change = (next: any) => { setCv(next); setDirty(true); };
  const field = (key: string, f: string, value: string, set: (v: string) => void) => {
    const k = `${key}.${f}`, m = cv.meta[k], long = f === 'summary' || f === 'responsibilities';
    const props = { name: f, value, onChange: (e: { target: { value: string } }) => set(e.target.value),
      placeholder: /date/i.test(f) ? 'YYYY or YYYY-MM' : '' };
    return (<div key={f}><label>{label(f)}{long ? <textarea rows={3} {...props} /> : <input {...props} />}</label>
      {m && m.source !== 'candidate' && !top.approved_at && <label className="check">
        <input type="checkbox" checked={ok.includes(k)} onChange={e => setOk(e.target.checked ? [...ok, k] : ok.filter(x => x !== k))} />
        Checked ({m.confidence >= 0.8 ? 'high' : m.confidence >= 0.6 ? 'medium' : 'low'} confidence, from upload)</label>}</div>);
  };
  return (<>
    <h1>Your CV</h1>
    <label>Upload a PDF or DOCX in English, up to 5 MB<input type="file" accept=".pdf,.docx" disabled={busy} onChange={e => {
      const f = e.target.files?.[0]; e.target.value = '';
      if (f) run('Uploaded. Check every field before approving.', () => api('/me/cv/uploads', 'POST', undefined, f));
    }} /></label>
    {message && <p role="status">{message}</p>}
    <form className="card wide" onSubmit={e => { e.preventDefault();
      run('Saved as a new draft.', () => api('/me/cv/versions', 'POST', { baseVersion: top?.version ?? 0, data: cv })); }}>
      <h2>{top ? `Version ${top.version}: ${top.approved_at ? 'approved' : 'draft, needs your review'}` : 'Or type your CV'}</h2>
      {PERSONAL.map(f => field('personal', f, cv.personal[f], v => change({ ...cv, personal: { ...cv.personal, [f]: v } })))}
      {Object.entries(SECTIONS).map(([s, fields]) => <fieldset key={s}><legend>{label(s)}</legend>
        {cv[s].map((e: any, i: number) => <div className="entry" key={e.id ?? e.key}>
          {fields.map(f => field(e.id, f, e[f], v => change({ ...cv, [s]: cv[s].map((x: any, j: number) => j === i ? { ...x, [f]: v } : x) })))}
          <button type="button" className="link" onClick={() => change({ ...cv, [s]: cv[s].filter((_: any, j: number) => j !== i) })}>Remove entry</button>
        </div>)}
        <button type="button" className="link" onClick={() => change({ ...cv, [s]: [...cv[s],
          { key: Math.random(), ...Object.fromEntries(fields.map(f => [f, ''])) }] })}>Add {label(s).toLowerCase()}</button>
      </fieldset>)}
      <button className="button" disabled={busy}>Save as new version</button>
      {top && !top.approved_at && <button type="button" className="button" disabled={busy || dirty}
        onClick={() => run('Version approved.', () => api(`/me/cv/versions/${top.id}/approve`, 'POST', { confirmed: ok }))}>Approve version {top.version}</button>}
    </form>
    {top && <><h2>Version history</h2><ul>{list.map(v => <li key={v.id}>
      Version {v.version}, {v.current ? 'current approved' : v.approved_at ? 'approved earlier' : 'draft'}, {v.changed.length} fields changed.{' '}
      <a href={`/api/me/cv/versions/${v.id}/pdf`}>Download PDF</a>
      {v.source_upload_id && <> <a href={`/api/me/cv/uploads/${v.source_upload_id}/file`}>Download original</a>{' '}
        <button className="link" onClick={() => confirm('Delete this original file?') &&
          run('Original file deleted.', () => api(`/me/cv/uploads/${v.source_upload_id}`, 'DELETE'))}>Delete original</button></>}
    </li>)}</ul>
    <button className="link" onClick={() => confirm('Delete all CV versions and files? This cannot be undone.') &&
      run('All CV data deleted.', () => api('/me/cv', 'DELETE'))}>Delete all CV data</button></>}
  </>);
}
