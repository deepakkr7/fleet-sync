import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient, request } from './api';
import { demoClient } from './demo';
import { Dashboard } from './Dashboard';
import type { Session } from './types';

export function Brand() { return <div className="brand"><span className="brand-mark">f<span>↗</span></span><span>FleetSync<span className="brand-dot">.</span></span></div>; }
export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');
  const expire = useCallback(() => { setSession(null); setNotice('Your session ended. Sign in again to continue.'); }, []);
  const client = useMemo(() => session ? session.demo ? demoClient() : apiClient(session.token, expire) : null, [session, expire]);
  useEffect(() => {
    if (!session || session.demo) return;
    const timer = setTimeout(expire, Math.max(0, session.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [session, expire]);
  if (session && client) return <Dashboard client={client} session={session} logout={() => { setSession(null); setNotice(''); }} />;
  return <Login notice={notice} onSession={setSession} />;
}

function Login({ notice, onSession }: { notice: string; onSession: (session: Session) => void }) {
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      if (register) await request('/auth/register', '', 'POST', { email, password });
      const auth = await request<{ access_token: string; expires_in: number }>('/auth/login', '', 'POST', { email, password });
      const user = await request<{ role: Session['role'] }>('/auth/me', auth.access_token);
      onSession({ token: auth.access_token, email, role: user.role, expires: Date.now() + auth.expires_in * 1000, demo: false });
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <main className="login-layout"><section className="login-story"><Brand/><div><span className="eyebrow">CONNECTED DEVICES. CLEARER DECISIONS.</span><h1>Your fleet.<br/>In full view.</h1><p>From the first signal to the latest reading.<br/>Stay connected to every device that matters.</p><div className="signal-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="signal-center">⌁</div><span className="satellite s1"/><span className="satellite s2"/><span className="satellite s3"/></div></div><span className="story-footer">REAL-TIME MONITORING / FLEETSYNC</span></section>
    <section className="login-side"><div className="login-card"><span className="eyebrow">YOUR OPERATIONS WORKSPACE</span><h2>{register ? 'Create your account' : 'Welcome back'}</h2><p className="muted">{register ? 'Start with a viewer account. An administrator can grant device management access.' : 'Sign in to see how your fleet is doing.'}</p>
      {notice && <p className="notice" role="status">{notice}</p>}{error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={submit}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@company.com"/></label><label>Password<input type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={12} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 12 characters"/></label><button className="primary wide" disabled={busy}>{busy ? 'Connecting…' : register ? 'Create account' : 'Sign in'} <span>→</span></button></form>
      <p className="auth-switch">{register ? 'Already have an account?' : 'New to FleetSync?'} <button className="text-button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Sign in' : 'Create an account'}</button></p><div className="divider"><span>OR TAKE A LOOK AROUND</span></div><button className="secondary wide" onClick={() => onSession({ token: '', email: 'demo@fleetsync.local', role: 'admin', expires: Infinity, demo: true })}>Explore demo <span>↗</span></button><p className="demo-note">Sample devices. No account or hardware needed.</p>
    </div><span className="login-footer">FleetSync · Device intelligence, at a glance.</span></section></main>;
}
