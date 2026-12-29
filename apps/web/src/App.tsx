import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from './api';
import { JobsPage } from './Jobs';
import { CvPage } from './Cv';

type User = { email: string; role: string };
type Profile = { full_name: string; country_of_residence: string | null; nationality: string | null; phone: string | null } | null;
const go = (page: string) => { location.hash = page; };

export function App() {
  const [page, setPage] = useState(location.hash.slice(1));
  const [user, setUser] = useState<User | null | undefined>();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const f = () => setPage(location.hash.slice(1));
    addEventListener('hashchange', f);
    api<User>('/auth/me').then(setUser, () => setUser(null));
    return () => removeEventListener('hashchange', f);
  }, []);
  const expired = () => { setUser(null); setNotice('Your session ended. Sign in again.'); go('login'); };
  const logout = async () => {
    try { await api('/auth/logout', 'POST', {}); setNotice('You are signed out.'); }
    catch (e) { if ((e as ApiError).code !== 'UNAUTHENTICATED') return alert((e as Error).message); }
    setUser(null); go('login');
  };
  const signedIn = async () => { setNotice(''); setUser(await api<User>('/auth/me')); go('dashboard'); };
  const priv = page === 'dashboard' || page === 'profile' || page === 'cv' || page === 'jobs';
  return (<>
    <header><a className="brand" href="#">EuroApply Pro</a><nav aria-label="Main">
      {user ? <><a href="#dashboard">Dashboard</a><a href="#profile">Profile</a><a href="#cv">CV</a><a href="#jobs">Jobs</a><button className="link" onClick={logout}>Sign out</button></>
        : <><a href="#login">Sign in</a><a href="#register">Create account</a></>}
    </nav></header>
    <main>
      {user === undefined ? <p role="status">Loading…</p>
        : page === 'register' ? <Auth key="r" register done={signedIn} />
        : page === 'login' || (priv && !user) ? <Auth key="l" notice={notice} done={signedIn} />
        : priv && user!.role !== 'candidate' ? <p>The admin console is not built yet.</p>
        : page === 'jobs' ? <JobsPage />
        : page === 'cv' ? <CvPage />
        : page === 'dashboard' ? <Dashboard expired={expired} />
        : page === 'profile' ? <ProfileForm expired={expired} />
        : <Home />}
    </main>
    <footer>In development. Accounts are for testing only; do not enter real personal data.</footer>
  </>);
}

function Home() {
  return (<>
    <section className="hero">
      <h1>Apply for work in Europe, and know what was actually sent</h1>
      <p>EuroApply Pro is being built to help international candidates prepare and track job applications. No application is sent without your approval.</p>
      <a className="button" href="#register">Create account</a>
    </section>
    <h2>How an application will move</h2>
    <ol className="steps">
      <li><b>Prepared</b> You see the job and the documents.</li>
      <li><b>Approved</b> You agree to send exactly those.</li>
      <li><b>Submitted</b> It is sent through a permitted route.</li>
      <li><b>Confirmed</b> Marked only when there is evidence.</li>
    </ol>
  </>);
}

function Auth({ register, notice, done }: { register?: boolean; notice?: string; done: () => Promise<void> }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(''); setBusy(true);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (register) await api('/auth/register', 'POST', body);
      await api('/auth/login', 'POST', body); await done();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (<form className="card" onSubmit={submit}>
    <h1>{register ? 'Create account' : 'Sign in'}</h1>
    {notice && <p role="status">{notice}</p>}
    <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
    <label>Password<input name="password" type="password" minLength={12} maxLength={200} required
      autoComplete={register ? 'new-password' : 'current-password'} /></label>
    <small>At least 12 characters.</small>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
  </form>);
}

function useProfile(expired: () => void) {
  const [profile, setProfile] = useState<Profile | undefined>(); const [error, setError] = useState('');
  useEffect(() => { api<Profile>('/me/profile').then(setProfile, (e: ApiError) =>
    e.code === 'UNAUTHENTICATED' ? expired() : setError(e.message)); }, []);
  return { profile, error };
}

function Dashboard({ expired }: { expired: () => void }) {
  const { profile, error } = useProfile(expired);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (profile === undefined) return <p role="status">Loading…</p>;
  return (<>
    <h1>{profile ? `Welcome, ${profile.full_name}` : 'Welcome'}</h1>
    <div className="grid">
      <section className="card"><h2>Profile</h2><p>{profile ? 'Your basic details are saved.' : 'Add your name to start your profile.'}</p>
        <a className="button" href="#profile">{profile ? 'Edit profile' : 'Create profile'}</a></section>
      <section className="card"><h2>CV</h2><p>Upload, review and export your CV.</p><a className="button" href="#cv">Manage CV</a></section>
      <section className="card"><h2>Applications</h2><p>Matching and applications are not available yet.</p><a className="button" href="#jobs">Browse jobs</a></section>
    </div>
  </>);
}

function ProfileForm({ expired }: { expired: () => void }) {
  const { profile, error: loadError } = useProfile(expired);
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  if (loadError) return <p className="error" role="alert">{loadError}</p>;
  if (profile === undefined) return <p role="status">Loading…</p>;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError(''); setMessage(''); setBusy(true);
    const d = new FormData(e.currentTarget), v = (n: string) => String(d.get(n)).trim();
    try {
      await api('/me/profile', 'PUT', { fullName: v('fullName'), phone: v('phone') || null,
        countryOfResidence: v('country').toUpperCase() || null, nationality: v('nationality').toUpperCase() || null });
      setMessage('Profile saved.');
    } catch (x) { if ((x as ApiError).code === 'UNAUTHENTICATED') expired(); else setError((x as Error).message); }
    setBusy(false);
  };
  const code = { pattern: '[A-Za-z]{2}', maxLength: 2, title: 'Two-letter country code' };
  return (<form className="card" onSubmit={submit}>
    <h1>Your profile</h1>
    <label>Full legal name<input name="fullName" required maxLength={200} defaultValue={profile?.full_name} /></label>
    <label>Phone (optional)<input name="phone" type="tel" maxLength={30} defaultValue={profile?.phone ?? ''} /></label>
    <label>Country of residence, two letters such as BD<input name="country" {...code} defaultValue={profile?.country_of_residence ?? ''} /></label>
    <label>Nationality, two letters<input name="nationality" {...code} defaultValue={profile?.nationality ?? ''} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
  </form>);
}
