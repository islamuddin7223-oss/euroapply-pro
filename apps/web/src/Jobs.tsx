import { useEffect, useState } from 'react';
import { api } from './api';
const CONTRACT: Record<string, string> = { recibos_verdes: 'Recibos Verdes (self-employed, not a salaried contract)',
  contractor: 'Freelance or contractor', fixed_term: 'Fixed-term wording found', permanent: 'Permanent wording found', unclear: 'Contract type not clear' };
const VISA: Record<string, string> = { stated_available: 'Ad says sponsorship is available', stated_unavailable: 'Ad restricts sponsorship or requires work rights',
  not_mentioned: 'Sponsorship not mentioned' };

export function JobsPage() {
  const [jobs, setJobs] = useState<any[]>(); const [error, setError] = useState('');
  useEffect(() => { api<any[]>('/jobs').then(setJobs, e => setError(e.message)); }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!jobs) return <p role="status">Loading…</p>;
  return (<><h1>Jobs in Portugal</h1>
    <p>Taken from employers’ public job feeds. Not verified with the employer. Nothing is applied for from this page.</p>
    {!jobs.length && <p>No jobs have been collected yet.</p>}
    {jobs.map(j => <article className="card" key={j.id}>
      <h2>{j.title}</h2><p>{j.employer}, {j.location}{j.salary && `. ${j.salary}`}</p>
      <p>{CONTRACT[j.contract]}{j.contract_evidence && <small><br />From the ad: “{j.contract_evidence}”</small>}</p>
      <p>{VISA[j.sponsorship]}{j.sponsorship_evidence && <small><br />From the ad: “{j.sponsorship_evidence}”</small>}</p>
      {j.possible_duplicate && <p>Possibly listed more than once.</p>}
      <details><summary>Description and requirements</summary><p className="pre">{j.description}</p></details>
      <p><a href={j.url} target="_blank" rel="noopener noreferrer">View original ad</a> (last seen {new Date(j.last_seen_at).toLocaleDateString()})</p>
    </article>)}
  </>);
}
