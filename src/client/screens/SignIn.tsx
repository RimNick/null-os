import { useEffect, useRef, useState } from 'react';
import { NullMark } from '../components/Logo';
import { online, useOnline } from '../net/online';
import './signin.css';

/**
 * SIGN-IN PAGE (0.3.14). Shown after startup when the player isn't signed in (desktop program). Continue with Google,
 * Discord or Microsoft (whichever the server has switched on), or an email and password, or play offline as a guest.
 * Guests keep every offline mode; online play needs an account (owner decision, 0.3.9).
 */
export const SIGNIN_KEY = 'null.signin.skip.v1';
/** "Stay signed in" off: the session is dropped at the next start (App reads this before showing the page). */
export const STAY_KEY = 'null.signin.stay.v1';
export const signInSkipped = () => { try { return localStorage.getItem(SIGNIN_KEY) === '1'; } catch { return false; } };

const ICONS: Record<string, JSX.Element> = {
  google: <svg viewBox="0 0 24 24" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.4c-.24 1.4-1.66 4.1-5.4 4.1-3.25 0-5.9-2.7-5.9-6s2.65-6 5.9-6c1.85 0 3.1.79 3.8 1.47l2.6-2.5C16.7 3.6 14.6 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.43 0 9.03-3.82 9.03-9.2 0-.62-.07-1.09-.15-1.56H12z" /></svg>,
  discord: <svg viewBox="0 0 24 24" aria-hidden><path fill="#5865F2" d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1A19.8 19.8 0 0 0 6.1 21l1.3-2a12.7 12.7 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.7 19.7 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.6zM8 15.4c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4c1.2 0 2.2 1.1 2.2 2.4s-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4c1.2 0 2.2 1.1 2.2 2.4s-1 2.4-2.2 2.4z" /></svg>,
  microsoft: <svg viewBox="0 0 24 24" aria-hidden><path fill="#F25022" d="M2 2h9.5v9.5H2z" /><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00A4EF" d="M2 12.5h9.5V22H2z" /><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" /></svg>,
};

export function SignInScreen({ name, rank, onDone }: { name: string; rank?: string; onDone: () => void }) {
  const s = useOnline();
  const [providers, setProviders] = useState<Array<{ id: string; label: string }> | null>(null);
  const [reach, setReach] = useState<'checking' | 'ok' | 'down'>('checking');
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [callsign, setCallsign] = useState(name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16));
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [server, setServer] = useState(s.prefs.server);
  const [editServer, setEditServer] = useState(false);
  const [dontAsk, setDontAsk] = useState(false);
  const [stay, setStay] = useState(() => { try { return localStorage.getItem(STAY_KEY) !== '0'; } catch { return true; } });
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    const base = online.base();
    setReach('checking'); setProviders(null);
    if (!base) { setReach('down'); return; }
    fetch(`${base}/api/oauth/providers`).then((r) => r.json()).then((j) => { if (live) { setProviders(j.providers ?? []); setReach('ok'); } })
      .catch(() => { if (live) { setProviders([]); setReach('down'); } });
    return () => { live = false; abort.current?.abort(); };
  }, [s.prefs.server]);
  useEffect(() => { if (s.account) onDone(); }, [s.account]); // eslint-disable-line react-hooks/exhaustive-deps

  const guest = () => { try { if (dontAsk) localStorage.setItem(SIGNIN_KEY, '1'); } catch { /* storage unavailable */ } onDone(); };
  const via = async (id: string, label: string) => {
    setErr(null); setBusy(id); abort.current = new AbortController();
    try { localStorage.setItem(STAY_KEY, stay ? '1' : '0'); } catch { /* storage unavailable */ }
    try { const ok = await online.continueWith(id, abort.current.signal); if (!ok && !abort.current.signal.aborted) setErr(`${label} sign-in timed out. Try again.`); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };
  const submit = async () => {
    setErr(null); setBusy('email');
    try { localStorage.setItem(STAY_KEY, stay ? '1' : '0'); } catch { /* storage unavailable */ }
    try {
      online.setPrefs({}, { name, rank });
      await online.auth(tab, tab === 'login' ? { id: email, password } : { email, callsign, password });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };

  const configured = new Set((providers ?? []).map((p) => p.id));
  const canSubmit = !busy && reach !== 'down' && !!email && password.length >= (tab === 'signup' ? 8 : 1) && (tab === 'login' || callsign.length >= 3);
  const ALL = [{ id: 'google', label: 'Google' }, { id: 'discord', label: 'Discord' }, { id: 'microsoft', label: 'Microsoft' }];

  return (
    <div className="signin" data-testid="signin">
      <aside className="si-panel">
        <div className="si-brand"><NullMark size={30} /><b>NULL</b></div>
        {busy && busy !== 'email' ? (
          <div className="si-wait">
            <div className="m-spin" />
            <h1>Check your browser</h1>
            <p className="dim">Finish signing in with {ALL.find((p) => p.id === busy)?.label}. NULL signs you in here automatically.</p>
            <button className="btn small" onClick={() => abort.current?.abort()}>Cancel</button>
          </div>
        ) : (
          <form className="si-form" onSubmit={(e) => { e.preventDefault(); if (canSubmit) void submit(); }}>
            <h1>{tab === 'login' ? 'Sign in' : 'Create account'}</h1>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tab === 'login' ? 'Email or callsign' : 'Email'} autoComplete="username" data-testid="signin-email" />
            {tab === 'signup' && <input value={callsign} onChange={(e) => setCallsign(e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16))} placeholder="Callsign" aria-label="Callsign (3 to 16 letters, numbers, _)" />}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tab === 'signup' ? 'Password (8+ characters)' : 'Password'} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} data-testid="signin-password" />
            <div className="si-social" role="group" aria-label="Continue with">
              {ALL.map((p) => {
                const on = configured.has(p.id);
                return <button type="button" key={p.id} className={`si-soc ${p.id}`} disabled={!on} title={on ? `Continue with ${p.label}` : `${p.label} sign-in isn't switched on for this server yet`} aria-label={`Continue with ${p.label}`} onClick={() => void via(p.id, p.label)} data-testid={`continue-${p.id}`}>{ICONS[p.id]}</button>;
              })}
            </div>
            <label className="si-stay"><input type="checkbox" checked={stay} onChange={(e) => setStay(e.target.checked)} /> Stay signed in</label>
            {err && <p className="down si-err">{err}</p>}
            {reach === 'down' && <p className="si-note">Can't reach the online server. You can still play offline.</p>}
            <button className="si-go" disabled={!canSubmit} aria-label={tab === 'login' ? 'Sign in' : 'Create account'} data-testid="signin-submit">
              {busy === 'email' ? <div className="m-spin small" /> : <svg viewBox="0 0 24 24" aria-hidden><path d="M5 12h12M12 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </button>
            <div className="si-links">
              <button type="button" className="linkish" onClick={() => { setTab(tab === 'login' ? 'signup' : 'login'); setErr(null); }}>{tab === 'login' ? 'Create account' : 'I already have an account'}</button>
              <button type="button" className="linkish" onClick={guest} data-testid="signin-guest">Play offline as a guest</button>
            </div>
            <label className="si-dont faint"><input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} /> Don't show this at startup</label>
          </form>
        )}
        <div className="si-foot faint">
          <div>Server: {editServer
            ? <><input className="mono" value={server} onChange={(e) => setServer(e.target.value)} /> <button className="btn small" onClick={() => { online.setPrefs({ server }); setEditServer(false); }}>Save</button></>
            : <><span className="mono">{s.prefs.server}</span> <button className="linkish" onClick={() => setEditServer(true)}>change</button></>}</div>
          <div>Paper money only · v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : ''}</div>
        </div>
      </aside>
      <SignInArt />
    </div>
  );
}

/** Full-bleed animated art: drifting candles behind the NULL mark. Decorative only (no prices, no data). */
export function SignInArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    let raf = 0, w = 0, h = 0, t0 = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const candles: Array<{ o: number; c: number; hi: number; lo: number }> = [];
    let v = 0.5; for (let i = 0; i < 400; i++) { const o = v; v = Math.min(0.85, Math.max(0.15, v + (rnd() - 0.48) * 0.05)); candles.push({ o, c: v, hi: Math.max(o, v) + rnd() * 0.02, lo: Math.min(o, v) - rnd() * 0.02 }); }
    const size = () => { const r = cv.getBoundingClientRect(); w = cv.width = Math.round(r.width * devicePixelRatio); h = cv.height = Math.round(r.height * devicePixelRatio); };
    size(); addEventListener('resize', size);
    const draw = (now: number) => {
      const s = still ? 0 : Math.max(0, now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      const cw = 22 * devicePixelRatio, off = (s * 18 * devicePixelRatio) % cw, first = Math.floor((s * 18 * devicePixelRatio) / cw);
      for (let layer = 0; layer < 2; layer++) {
        const scale = layer ? 1 : 0.6, alpha = layer ? 0.5 : 0.18, yOff = layer ? 0.08 : -0.12;
        for (let i = 0; i * cw * scale < w + cw; i++) {
          const k = candles[(((first + i + layer * 97) % candles.length) + candles.length) % candles.length];
          const x = i * cw * scale - off * scale, Y = (q: number) => h * (1 - q + yOff) ;
          const up = k.c >= k.o;
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = ctx.fillStyle = up ? '#7fe0a0' : '#ff7f86';
          ctx.fillRect(x + cw * scale * 0.48, Y(k.hi), 1.2 * devicePixelRatio, Y(k.lo) - Y(k.hi));
          const top = Y(Math.max(k.o, k.c)), bh = Math.max(2, Math.abs(Y(k.o) - Y(k.c)));
          ctx.fillRect(x + cw * scale * 0.2, top, cw * scale * 0.6, bh);
        }
      }
      ctx.globalAlpha = 1;
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); };
  }, []);
  return (
    <section className="si-art" aria-hidden>
      <canvas ref={ref} />
      <div className="si-art-glow" />
      <div className="si-art-mark"><NullMark size={260} /></div>
      <div className="si-art-copy">
        <div className="si-kicker">Season 0 · Ranked Arena</div>
        <h2>Real markets.<br />Trade together.<br />Compete globally.</h2>
        <div className="si-news"><b>Monthly Clan Championship</b><span>Cash prize from the NULL team. Free entry after 10 online ranked matches.</span></div>
      </div>
    </section>
  );
}
