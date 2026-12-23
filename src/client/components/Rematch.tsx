import { useEffect, useState } from 'react';
import type { RematchState } from '../net/online';

/**
 * One button after a match: the same players or bots again, on a new market.
 * `state` is set after an online match, where the other real players are asked too.
 */
export function RematchButton({ label, state, onClick, className = 'btn primary' }: { label: string; state?: RematchState | null; onClick: () => void; className?: string }) {
  const [now, setNow] = useState(Date.now());
  const waiting = !!state && state.startsAt !== null && !state.closed;
  useEffect(() => { if (!waiting) return; setNow(Date.now()); const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, [waiting]);
  const left = waiting ? Math.max(0, Math.ceil((state.startsAt! - now) / 1000)) : 0;
  const note = !state ? null : state.closed ? state.closed
    : state.wanted ? (waiting ? `Waiting for the others. Starts in ${left}s, bots fill empty seats.` : 'Starting…')
    : state.ready.length ? `${state.ready.join(', ')} ${state.ready.length === 1 ? 'wants' : 'want'} a rematch · ${left}s` : null;
  return (
    <div className="rematch">
      <button className={className} onClick={onClick} disabled={!!state?.wanted && !state.closed} data-testid="rematch">{label}</button>
      {note && <span className="faint rematch-note" role="status" data-testid="rematch-note">{note}</span>}
    </div>
  );
}
