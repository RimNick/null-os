import { useEffect, useState } from 'react';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import { MobileQueue } from './Mobile';
import { online, useOnline } from '../net/online';
import { queueTitle } from '../../core/net/protocol';
import { usd } from '../format';

/** 0.4.3: the phone's Online settings: server address, account, name and sign-out. */
export function MobileOnlineSettings({ name, rank, onSignIn }: { name: string; rank?: string; onSignIn: () => void }) {
  const s = useOnline();
  const [server, setServer] = useState(s.prefs.server);
  const [callsign, setCallsign] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const status = s.status === 'online' ? `Connected${s.rttMs != null ? ` · ${s.rttMs} ms` : ''}` : s.status === 'connecting' || s.status === 'reconnecting' ? 'Connecting…' : s.prefs.enabled ? 'Not connected' : 'Off';
  return (
    <div className="mo-online">
      <label className="mo-row"><span>Play online</span><input type="checkbox" checked={s.prefs.enabled} onChange={(e) => online.setPrefs({ enabled: e.target.checked }, { name, rank })} /></label>
      <div className="mo-line"><input value={server} onChange={(e) => setServer(e.target.value)} aria-label="Server address" autoCapitalize="none" autoCorrect="off" />
        <button onClick={() => online.setPrefs({ server: server.trim() }, { name, rank })} disabled={server.trim() === s.prefs.server}>Save</button></div>
      <p className="m-fine">Status: {status}</p>
      {s.account ? <>
        <div className="mo-acct"><span>Signed in as <b>{s.account.callsign}</b></span><button onClick={() => void online.signOut()}>Sign out</button></div>
        <form className="mo-line" onSubmit={(e) => { e.preventDefault(); setMsg(null); online.renameAccount(callsign.trim()).then(() => { setCallsign(''); setMsg('Name changed.'); }, (x: Error) => setMsg(x.message)); }}>
          <input value={callsign} onChange={(e) => setCallsign(e.target.value)} placeholder="New name (3 to 16 letters, numbers or _)" maxLength={16} autoCapitalize="none" />
          <button disabled={callsign.trim().length < 3}>Change</button>
        </form>
      </> : <button onClick={onSignIn}>Sign in or create an account</button>}
      {msg && <p className={/changed/.test(msg) ? 'm-fine' : 'err'}>{msg}</p>}
    </div>
  );
}

/** 0.4.3: online queue / match-found overlay on the phone (server-driven). */
export function MobileOnlineQueue({ avatar }: { avatar?: string }) {
  const s = useOnline();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, []);
  const f = s.found;
  const left = f ? Math.max(0, Math.ceil((f.at + f.deadlineMs - now) / 1000)) : undefined;
  const fmt = f?.format ?? (s.searching?.key.split(':').find((k) => k in FORMATS) as MatchFormat | undefined) ?? 'solo';
  const sub = f ? `${queueTitle(f.mode ?? 'ranked', `· ${FORMATS[f.format].label}`)}${f.pot ? ` · stake ${usd(f.pot.stake, 0)}, pot ${usd(f.pot.size, 0)}` : ''} · ${f.seats.filter((x) => x.human).length} real player${f.seats.filter((x) => x.human).length === 1 ? '' : 's'}`
    : `${FORMATS[fmt].label} · online · ${s.searching?.humans ?? 1} searching`;
  return <MobileQueue avatar={avatar} stage={f ? 'found' : 'searching'} format={fmt} secondsLeft={left} subtitle={sub} accepted={!!f?.accepted} onAccept={() => online.accept()} onCancel={() => (f ? online.decline() : online.unqueue())} />;
}
