import { useEffect, useState, type ReactNode } from 'react';
import { avatarUrl } from './Avatar';
import '../styles/queue.css';

/** Minutes and seconds since the search began. */
function SearchClock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { setNow(Date.now()); const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, [since]);
  const secs = Math.max(0, Math.floor((now - since) / 1000));
  return <b className="mono">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</b>;
}

/** A search on PC: it runs in the menu bar while you use the rest of the game. `note` is the longer line for the Play screen. */
export type Search = { since: number; mode: string; note: string; cancel: () => void };

/** The search, on every tab: opens Play, and can be cancelled from anywhere. */
export function SearchStatus({ search, on, float, onOpen }: { search: Search; /** Play is the open tab. */ on?: boolean; /** On a page without the menu bar. */ float?: boolean; onOpen: () => void }) {
  return (
    <div className={`nav-search ${on ? 'on' : ''} ${float ? 'float' : ''}`} data-testid="search-status">
      <button className="ns-open" data-nav="play" onClick={onOpen} aria-current={on ? 'page' : undefined} title={`${search.mode}. ${search.note}`}><i className="ns-ring" aria-hidden /><span>Searching</span><SearchClock since={search.since} /></button>
      <button className="ns-cancel" onClick={search.cancel} aria-label="Cancel search" title="Cancel search" data-testid="search-cancel"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M1.5 1.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="2" /></svg></button>
      <span className="sr-only" role="status">Searching for a match</span>
    </div>
  );
}

/** The two queue pop-ups, shared by local and online play: looking for players (phone only, PC has SearchStatus), then "Match found". */
export function QueueSearching({ avatar, title, mode, note, cancel, testId }: { avatar?: string; title: string; mode: string; note: ReactNode; cancel: () => void; testId?: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => { const i = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(i); }, []);
  return (
    <div className="modal-back qm-back"><div className="modal panel queue qm" role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <div className="qm-ring searching" aria-hidden>{avatar && <img src={avatarUrl(avatar, true)} alt="" draggable={false} />}</div>
      <div className="qm-mode">{mode}</div>
      <h2>{title}</h2>
      <div className="qm-time mono">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</div>
      <div className="qm-note">{note}</div>
      <button className="btn ghost" onClick={cancel}>Cancel</button>
    </div></div>
  );
}

export function QueueFound({ avatar, mode, left, total, testId, children, buttons }: { avatar?: string; mode: string; /** Seconds left to accept. */ left: number; total: number; testId: string; children?: ReactNode; buttons: ReactNode }) {
  return (
    <div className="modal-back qm-back"><div className="modal panel queue found qm" role="dialog" aria-modal="true" aria-label="Match found" data-testid={testId}>
      <div className="qm-ring" style={{ ['--left' as string]: `${Math.max(0, Math.min(1, left / total)) * 360}deg` }} aria-hidden>{avatar && <img src={avatarUrl(avatar, true)} alt="" draggable={false} />}<b className="mono">{Math.max(0, Math.ceil(left))}</b></div>
      <div className="qm-mode">{mode}</div>
      <h2>Match found</h2>
      {children}
      <div className="queue-btns">{buttons}</div>
    </div></div>
  );
}
