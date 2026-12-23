import { emitAudio } from '../audio/hooks';
import { useEffect, useRef, useState } from 'react';
import { ICONS } from '../screens/SignIn';
import { online, useOnline, type Friend } from './online';
import { FORMATS } from '../../core/match/match';
import { normaliseServerUrl } from './connection';
import type { RemoteMatch } from './RemoteMatch';
import { Avatar, avatarOf } from '../components/Avatar';
import './online.css';

export const money = (x: number) => `${x >= 0 ? '+' : '−'}$${Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const statusLabel: Record<string, string> = { offline: 'Offline', connecting: 'Connecting…', online: 'Online', reconnecting: 'Reconnecting…', error: 'Cannot connect' };

/** Lobby dock: Local/Online switch, server status, who is online and their Seasonal Bank. */
export function OnlineDock({ name, rank, onOpenSettings }: { name: string; rank?: string; onOpenSettings: () => void }) {
  const s = useOnline();
  const on = s.prefs.enabled;
  return (
    <aside className={`online-dock panel ${on ? 'is-on' : ''}`} data-testid="online-dock">
      <div className="od-head">
        <div className="od-switch" role="radiogroup" aria-label="Play mode" title={on ? undefined : 'Local plays against simulated opponents on this PC. Switch to Online to play real people on a NULL server; empty seats are filled by bots.'}>
          <button role="radio" aria-checked={!on} className={!on ? 'on' : ''} onClick={() => online.setPrefs({ enabled: false })} data-testid="mode-local">Local</button>
          <button role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => online.setPrefs({ enabled: true }, { name, rank })} data-testid="mode-online">Online</button>
        </div>
        {on && <span className={`od-status st-${s.status}`} data-testid="online-status"><i />{s.needAccount && s.status === 'error' ? 'Sign-in needed' : statusLabel[s.status]}{s.status === 'online' && s.rttMs !== null ? <b className="mono"> {s.rttMs} ms</b> : null}</span>}
      </div>
      {on && s.status !== 'online' && (
        <div className="od-note">
          <p className="dim">{s.status === 'error' ? (s.error ?? 'The server did not answer.') : `Connecting to ${s.url || s.prefs.server}…`}</p>
          <button className="link-btn" onClick={onOpenSettings} data-testid="dock-settings">{s.needAccount ? 'Sign in or create an account →' : 'Server address in Settings →'}</button>
        </div>
      )}
      {on && s.status === 'online' && (
        <>
          <div className="od-server"><span className="caps faint">{s.serverName}</span><span className="faint">{s.players.length} online</span></div>
          {s.account && <div className="od-acct"><span className="faint">Signed in as</span><b>{s.account.callsign}</b></div>}
          {s.party && (
            <div className="od-party" data-testid="party-dock">
              <div className="od-party-h"><span className="caps faint">Your party</span><button className="link-btn" onClick={() => online.partyLeave()}>Leave</button></div>
              {s.party.members.map((m) => <span key={m.id} className={m.you ? 'you' : ''}><Avatar code={avatarOf(m)} size={20} />{m.name}{m.name === s.party!.leader ? ' · leader' : ''}</span>)}
              {s.party.pending.map((n) => <span key={n} className="faint">{n} · invited</span>)}
              <span className="faint">{s.party.leader === s.party.members.find((m) => m.you)?.name ? 'Pick a format and press Find match to queue together.' : `${s.party.leader} starts the search.`}</span>
            </div>
          )}
          {s.friends.some((f) => f.online) && <div className="od-friends"><span className="caps faint">Friends online</span><span>{s.friends.filter((f) => f.online).map((f) => f.callsign + (f.status === 'match' ? ' (in a match)' : '')).join(', ')}</span></div>}
          {s.live.length > 0 && (
            <div className="od-live" data-testid="live-matches">
              <span className="caps faint">Live now</span>
              {s.live.slice(0, 3).map((l) => (
                <button key={l.matchId} className="od-live-row" onClick={() => online.spectate(l.matchId)} title="Watch this match read-only">
                  <span>{l.format.toUpperCase()} · {l.humans.join(', ') || 'bots'}</span><span className="faint">{l.phase === 'prep' ? 'preparing' : 'live'}{l.spectators ? ` · ${l.spectators} watching` : ''}</span><b>Watch</b>
                </button>
              ))}
            </div>
          )}
          {s.bank && <div className="od-bank" title="Your net profit across all online matches this season, beyond each match's $10,000 start."><span className="caps faint">Your Seasonal Bank</span><b className={`mono ${s.bank.net >= 0 ? 'up' : 'down'}`}>{money(s.bank.net)}</b></div>}
        </>
      )}
    </aside>
  );
}

/** Queue, match-found and notice modals for online play. */
export function OnlineModals() {
  const s = useOnline();
  const [now, setNow] = useState(Date.now());
  const invitedAt = s.match ? undefined : s.invite?.at;
  useEffect(() => { if (invitedAt) emitAudio('social.invite'); }, [invitedAt]);
  useEffect(() => { if (!s.searching && !s.found) return; const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, [s.searching, s.found]);
  if (s.found) {
    const left = Math.max(0, Math.ceil((s.found.at + s.found.deadlineMs - now) / 1000));
    const teams = FORMATS[s.found.format].teams;
    return (
      <div className="modal-back"><div className="modal panel queue found online-found" data-testid="online-match-found">
        <div className="caps faint">Online · {s.found.mode === 'standing' ? 'Last Trader Standing' : <>{s.found.mode === 'casual' ? 'Casual · ' : ''}{FORMATS[s.found.format].label}</>} · {s.found.market === 'historical' ? 'Historical market' : 'Synthetic market'}</div>
        <h2>Match found</h2>
        <div className="accept-ring mono" style={{ ['--p' as string]: Math.min(1, left / 10) }}>{left}</div>
        <div className="of-seats">
          {Array.from({ length: teams }, (_, t) => (
            <div key={t} className="of-team">{s.found!.seats.filter((x) => x.teamId === t).map((x) => (
              <span key={x.id} className={`of-seat ${x.human ? 'human' : 'bot'}`}>{x.human && <Avatar code={avatarOf({ ...x, isBot: false })} size={24} />}{x.human ? x.name : 'Bot'}</span>
            ))}</div>
          ))}
        </div>
        <div className="queue-btns">
          {s.found.accepted
            ? <span className="dim">Accepted. Waiting for the other players…</span>
            : <><button className="btn primary" onClick={() => online.accept()} data-testid="online-accept">Accept</button><button className="btn" onClick={() => online.decline()}>Decline</button></>}
        </div>
      </div></div>
    );
  }
  if (s.invite && !s.match) {
    return (
      <div className="modal-back"><div className="modal panel" data-testid="party-invite">
        <div className="caps faint">Party invite</div>
        <h2>{s.invite.from} invited you</h2>
        <p className="dim">Join their party to queue together. In team formats you play on the same team; in Solo you share the match as rivals. The party leader starts the search.</p>
        <div className="queue-btns"><button className="btn primary" onClick={() => online.partyAnswer(true)} data-testid="party-accept">Join party</button><button className="btn" onClick={() => online.partyAnswer(false)}>Decline</button></div>
      </div></div>
    );
  }
  if (s.searching) {
    const secs = Math.ceil(s.searching.startsInMs / 1000);
    return (
      <div className="modal-back"><div className="modal panel queue" data-testid="online-searching">
        <div className="spinner" aria-hidden />
        <h2>Finding players</h2>
        <p className="dim">{s.searching.seats ? `${s.searching.humans} of ${s.searching.seats} seats taken by real players` : 'Joining the queue…'}</p>
        {s.searching.seats > 0 && <p className="faint">{secs > 0 ? `Bots fill the empty seats in ${secs}s.` : 'Starting…'}</p>}
        <button className="btn ghost" onClick={() => online.unqueue()}>Cancel</button>
      </div></div>
    );
  }
  if (s.notice && !s.match) {
    return (
      <div className="modal-back"><div className="modal panel" data-testid="online-notice">
        <h2>Online</h2>
        <p className="dim">{s.notice}</p>
        <div className="queue-btns"><button className="btn primary" onClick={() => online.clearNotice()}>OK</button></div>
      </div></div>
    );
  }
  return null;
}

/** 0.3.14: messages from the NULL team (developer panel). Shown anywhere, one at a time, until dismissed. */
export function TeamMessages() {
  const s = useOnline();
  const m = s.announcements[0];
  if (!m) return null;
  return (
    <div className="team-msg" role="status" data-testid="team-message">
      <span className="team-msg-mark">//</span>
      <div><div className="caps faint">{m.broadcast ? 'Announcement' : 'Message'} from the NULL team · {new Date(m.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div><p>{m.text}</p></div>
      <button className="btn small" onClick={() => online.dismissAnnouncement(m.id)}>{s.announcements.length > 1 ? `Next (${s.announcements.length - 1})` : 'Got it'}</button>
    </div>
  );
}

/** In-match overlay: connection state, ping and server notices. Presentation only. */
export function OnlineMatchHud({ match, onStopWatching }: { match: RemoteMatch; onStopWatching?: () => void }) {
  const s = useOnline();
  const [toasts, setToasts] = useState<Array<{ id: number; text: string; kind: 'error' | 'info' }>>([]);
  useEffect(() => {
    let n = 0;
    match.onNotice = (text, kind) => {
      const id = ++n + Date.now();
      setToasts((t) => [...t.slice(-2), { id, text, kind }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
    };
    return () => { match.onNotice = undefined; };
  }, [match]);
  const humans = match.competitors.filter((c) => c.human).length;
  return (
    <>
      <div className={`online-hud st-${s.status}`} data-testid="online-hud" title={`${humans} real player${humans === 1 ? '' : 's'} · server authoritative`}>
        <i />{s.status === 'online' ? <>Online{s.rttMs !== null && <b className="mono"> {s.rttMs} ms</b>}</> : statusLabel[s.status]}
        <span className="faint"> · {humans} human{humans === 1 ? '' : 's'}</span>
        {match.spectating && <><span className="spectate-tag"> · Watching</span>{onStopWatching && <button className="link-btn" onClick={onStopWatching} data-testid="stop-watching">Stop watching</button>}</>}
      </div>
      {s.status === 'reconnecting' && <div className="online-reconnect" role="status">Connection lost. Reconnecting… The match keeps running on the server and your positions stay open.</div>}
      <div className="online-toasts">{toasts.map((t) => <div key={t.id} className={`online-toast ${t.kind}`}>{t.text}</div>)}</div>
    </>
  );
}

/** Settings → Online. */
export function OnlineSettings({ name, rank }: { name: string; rank?: string }) {
  const s = useOnline();
  const [addr, setAddr] = useState(s.prefs.server);
  let valid = true;
  try { normaliseServerUrl(addr); } catch { valid = false; }
  return (
    <section className="panel pad" data-testid="online-settings">
      <h3 className="caps faint">Online</h3>
      <label className="set-row"><span>Play online</span>
        <input type="checkbox" checked={s.prefs.enabled} onChange={(e) => online.setPrefs({ enabled: e.target.checked }, { name, rank })} data-testid="online-enabled" /></label>
      <label className="set-row"><span>Server address</span>
        <input className="od-input mono" value={addr} spellCheck={false} onChange={(e) => setAddr(e.target.value)} onBlur={() => valid && addr !== s.prefs.server && online.setPrefs({ server: addr }, s.prefs.enabled ? { name, rank } : undefined)} placeholder="localhost:8787" data-testid="online-server" /></label>
      {!valid && <p className="down">That address is not valid.</p>}
      {s.status === 'online' && s.markets.length === 1
        ? <div className="set-row"><span>Ranked market</span><b>{s.markets[0] === 'historical' ? 'Real history · date hidden' : 'Practice market (server has no history yet)'}</b></div>
        : <label className="set-row"><span>Online market</span>
          <select value={s.prefs.market} onChange={(e) => online.setPrefs({ market: e.target.value as 'synthetic' | 'historical' })}>
            <option value="historical" disabled={s.status === 'online' && !s.markets.includes('historical')}>Real history (if the server has packs)</option>
            <option value="synthetic">Practice market</option>
          </select></label>}
      <div className="set-row"><span>Status</span><b className={`od-status st-${s.status}`}><i />{s.needAccount && s.status === 'error' ? 'Sign-in needed' : statusLabel[s.status]}{s.serverName ? ` · ${s.serverName}` : ''}</b></div>
      {s.error && s.status !== 'online' && <p className="faint">{s.error}</p>}
      <AccountBox />
      <HostOnThisPc name={name} rank={rank} />
      <p className="faint">The server runs the market clock, fills every order and keeps the Seasonal Bank, so everyone sees the same prices and nobody can see ahead. Match length is in the Game section.</p>
    </section>
  );
}

/** 0.3.9: sign in or create an account on the server you play on. Offline play never needs one. */
const presence = (f: Friend) => f.status === 'match' ? 'In a match' : f.status === 'queue' ? 'Looking for a match' : f.online ? 'Online' : 'Offline';

/** 0.3.10: friends on this server. Add by callsign; watch a friend who is in a match. */
function FriendsBox() {
  const s = useOnline();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); if (!name.trim()) return; setBusy(true); setErr(null);
    try { await online.addFriend(name.trim()); setName(''); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="friends-box" data-testid="friends-box">
      <div className="fb-head"><span className="caps faint">Friends</span><span className="faint">{s.friends.filter((f) => f.online).length} online</span></div>
      <form className="fb-add" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a friend by callsign" maxLength={16} data-testid="friend-input" />
        <button className="btn small" disabled={busy || !name.trim()} data-testid="friend-add">Add</button>
      </form>
      {err && <p className="acct-err">{err}</p>}
      {s.friends.length === 0 && <p className="faint">No friends yet. Ask yours for their callsign and add them here.</p>}
      {s.friends.map((f) => (
        <div key={f.callsign} className={`fb-row ${f.online ? 'on' : ''}`}>
          <i /><b><Avatar code={avatarOf({ name: f.callsign, avatar: f.avatar })} size={24} />{f.callsign}</b><span className="faint">{f.rank ?? ''}</span><span className="faint">{presence(f)}</span>
          {f.status === 'match' && f.matchId ? <button className="link-btn" onClick={() => online.spectate(f.matchId)}>Watch</button>
            : f.online && !s.party?.members.some((m) => m.name === f.callsign) ? <button className="link-btn" onClick={() => online.partyInvite(f.callsign)} data-testid="friend-invite">Invite</button> : <span />}
          <button className="link-btn faint" onClick={() => void online.removeFriend(f.callsign).catch(() => undefined)} title="Remove friend">Remove</button>
        </div>
      ))}
    </div>
  );
}

function AccountBox() {
  const s = useOnline();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ id: '', email: '', callsign: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 0.3.14: "Continue with" buttons for the providers this server has switched on.
  const [providers, setProviders] = useState<Array<{ id: string; label: string }>>([]);
  const [via, setVia] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    let live = true; const base = online.base(); setProviders([]);
    if (base) fetch(`${base}/api/oauth/providers`).then((r) => r.json()).then((j) => { if (live) setProviders(j.providers ?? []); }).catch(() => { /* server unreachable: email form shows the error */ });
    return () => { live = false; abort.current?.abort(); };
  }, [s.prefs.server]);
  const continueWith = async (id: string, label: string) => {
    if (via) { abort.current?.abort(); setVia(null); return; }
    setErr(null); setVia(id); abort.current = new AbortController();
    try { const ok = await online.continueWith(id, abort.current.signal); if (!ok && !abort.current.signal.aborted) setErr(`${label} sign-in timed out. Try again.`); }
    catch (x) { setErr((x as Error).message); }
    finally { setVia(null); }
  };
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await online.auth(mode, mode === 'login' ? { id: f.id, password: f.password } : { email: f.email, callsign: f.callsign, password: f.password }); setF({ id: '', email: '', callsign: '', password: '' }); }
    catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  if (s.account) return (
    <>
      <div className="acct-box is-in" data-testid="account-box">
        <div><span className="caps faint">Signed in</span><b>{s.account.callsign}</b><span className="faint">{s.account.email}</span></div>
        <button className="btn small" onClick={() => void online.signOut()} data-testid="account-signout">Sign out</button>
      </div>
      <form className="acct-rename" onSubmit={(e) => { e.preventDefault(); setBusy(true); setErr(null); online.renameAccount(f.callsign.trim()).then(() => setF({ ...f, callsign: '' }), (x: Error) => setErr(x.message)).finally(() => setBusy(false)); }}>
        <input className="od-input" placeholder="New name (3 to 16 letters, numbers or _)" maxLength={16} value={f.callsign} onChange={(e) => setF({ ...f, callsign: e.target.value })} data-testid="account-rename" />
        <button className="btn small" disabled={busy || f.callsign.trim().length < 3}>Change name</button>
      </form>
      {err && <p className="down acct-err">{err}</p>}
      <FriendsBox />
    </>
  );
  return (
    <form className={`acct-box ${s.needAccount ? 'needed' : ''}`} onSubmit={go} data-testid="account-box">
      <div className="acct-head"><b>{s.needAccount ? 'Sign in to play online' : 'Account'}</b>
        <span className="acct-tabs"><button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Sign in</button><button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')} data-testid="account-tab-signup">Create account</button></span></div>
      {mode === 'login'
        ? <input className="od-input" placeholder="Email or callsign" autoComplete="username" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} data-testid="account-id" />
        : <>
            <input className="od-input" type="email" placeholder="Email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="account-email" />
            <input className="od-input" placeholder="Callsign (3 to 16 letters, numbers or _)" maxLength={16} value={f.callsign} onChange={(e) => setF({ ...f, callsign: e.target.value })} data-testid="account-callsign" />
          </>}
      <input className="od-input" type="password" placeholder={mode === 'signup' ? 'Password (8+ characters)' : 'Password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="account-password" />
      <button className="btn small primary" disabled={busy} data-testid="account-submit">{busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      {providers.length > 0 && <div className="acct-via">
        <span className="caps faint">{via ? 'Finish signing in in your browser…' : 'Or continue with'}</span>
        <div className="si-social">{providers.map((p) => <button type="button" key={p.id} className={`si-soc ${p.id}`} disabled={!!via && via !== p.id} title={via === p.id ? 'Cancel' : `Continue with ${p.label}`} aria-label={`Continue with ${p.label}`} onClick={() => void continueWith(p.id, p.label)} data-testid={`account-continue-${p.id}`}>{ICONS[p.id]}</button>)}</div>
      </div>}
      {err && <p className="down acct-err">{err}</p>}
      <p className="faint acct-note">Free, and needed to play online on this server. Local matches, Personal Trading and the Academy work without one. No payment details, ever.</p>
    </form>
  );
}

/** Desktop only: run the NULL server inside this app so friends can join. */
function HostOnThisPc({ name, rank }: { name: string; rank?: string }) {
  const bridge = typeof window !== 'undefined' ? window.nullServer : undefined;
  const [st, setSt] = useState<NullHostStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { void bridge?.status().then(setSt); return bridge?.onStatus?.(setSt); }, [bridge]);
  if (!bridge) return null;
  const share = async () => {
    setBusy(true); setErr(null);
    try { setSt(await (st?.publicUrl || st?.sharing ? bridge.unshare!() : bridge.share!())); } catch (e) { setErr((e as Error).message.replace(/^Error invoking remote method '[^']+':\s*/, '')); }
    setBusy(false);
  };
  const publicAddr = st?.publicUrl ? st.publicUrl.replace(/^https:\/\//, '') : null;
  const toggle = async () => {
    setBusy(true); setErr(null);
    try {
      if (st?.running) setSt(await bridge.stop());
      else {
        const r = await bridge.start({ port: 8787, name });
        setSt(r);
        online.setPrefs({ enabled: true, server: `localhost:${r.port}` }, { name, rank });
      }
    } catch (e) { setErr((e as Error).message.replace(/^Error invoking remote method '[^']+':\s*/, '')); }
    setBusy(false);
  };
  return (
    <>
      <div className="set-row"><span>Host a server on this PC</span>
        <button className="btn small" disabled={busy} onClick={() => void toggle()} data-testid="host-toggle">{st?.running ? 'Stop hosting' : 'Start hosting'}</button></div>
      {st?.running && (
        <p className="dim">Hosting on port <b className="mono">{st.port}</b>. Friends on your network type <b className="mono">{st.addresses.map((a) => `${a}:${st.port}`).join(' or ') || `your-ip:${st.port}`}</b> as their server address. Keep NULL open while others play.</p>
      )}
      {st?.running && bridge.openAdmin && (
        <div className="set-row"><span><b>Developer panel</b><br /><span className="faint">Players, money, messages, bans and cup dates for this server. Opens in your browser.</span></span>
          <button className="btn small" disabled={busy} onClick={() => { setErr(null); void bridge.openAdmin!().catch((e: Error) => setErr(e.message.replace(/^Error invoking remote method '[^']+':\s*/, ''))); }} data-testid="open-admin">Open developer panel</button></div>
      )}
      {st?.running && bridge.share && (
        <div className="relay-box" data-testid="relay">
          <div className="set-row"><span><b>Play over the internet</b><br /><span className="faint">Free relay, no router setup. Friends anywhere can join.</span></span>
            <button className="btn small primary" disabled={busy || (st.sharing && !st.publicUrl)} onClick={() => void share()} data-testid="share-toggle">{st.publicUrl ? 'Stop sharing' : st.sharing ? (st.progress != null ? `Downloading relay ${Math.round(st.progress * 100)}%` : 'Connecting…') : 'Share over the internet'}</button></div>
          {publicAddr && <div className="relay-addr">
            <span className="caps faint">Friends type this as their server address</span>
            <div className="relay-row"><b className="mono" data-testid="relay-url">{publicAddr}</b><button className="btn small" onClick={() => { void navigator.clipboard?.writeText(publicAddr); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy'}</button></div>
            <span className="faint">The address changes each time you share. It goes through Cloudflare's free Quick Tunnel relay, which has no uptime guarantee.</span>
          </div>}
          {!st.sharing && !st.publicUrl && <p className="faint">The first time, NULL downloads Cloudflare's free relay tool (about 60 MB, from Cloudflare's official GitHub releases).</p>}
          {st.error && <p className="down">{st.error}</p>}
        </div>
      )}
      {err && <p className="down">{/EADDRINUSE/.test(err) ? 'Port 8787 is already in use (is another server running?).' : err}</p>}
    </>
  );
}
