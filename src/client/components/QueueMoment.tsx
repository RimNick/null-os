import { useEffect, useState, type ReactNode } from 'react';
import { avatarUrl } from './Avatar';
import '../styles/queue.css';

/** The two queue pop-ups, shared by local and online play: looking for players, then "Match found". */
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
