import { useCallback, useRef, useState } from 'react';

/**
 * Match "moments": short, punchy banners for the things worth celebrating (or flinching at) during a match:
 * big wins, win streaks, a new high, a stop-loss or target hit, rank changes and close finishes.
 * Presentation only; they never change what a player can do.
 */
export type MomentTone = 'up' | 'down' | 'gold' | 'info';
export type Moment = { id: number; kind: string; title: string; sub?: string; tone: MomentTone; icon: string };
export type FloatPop = { id: number; text: string; tone: 'up' | 'down' };

const HOLD_MS = 2600;

export function useMoments() {
  const [queue, setQueue] = useState<Moment[]>([]);
  const [pops, setPops] = useState<FloatPop[]>([]);
  const seq = useRef(0);
  const lastKind = useRef(new Map<string, number>());
  /** Queue a moment. `cooldownMs` stops the same kind repeating too often. */
  const push = useCallback((m: Omit<Moment, 'id'>, cooldownMs = 0) => {
    const now = Date.now();
    if (cooldownMs && now - (lastKind.current.get(m.kind) ?? 0) < cooldownMs) return false;
    lastKind.current.set(m.kind, now);
    const id = ++seq.current;
    setQueue((q) => [...q.filter((x) => x.kind !== m.kind).slice(-2), { ...m, id }]);
    setTimeout(() => setQueue((q) => q.filter((x) => x.id !== id)), HOLD_MS + 400);
    return true;
  }, []);
  const pop = useCallback((text: string, tone: 'up' | 'down') => {
    const id = ++seq.current;
    setPops((p) => [...p.slice(-4), { id, text, tone }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1800);
  }, []);
  return { moments: queue, pops, push, pop };
}

/** Banner stack under the header plus a tinted edge glow for the newest moment. */
export function MomentLayer({ moments, pops, reducedMotion }: { moments: Moment[]; pops: FloatPop[]; reducedMotion: boolean }) {
  const top = moments[moments.length - 1];
  return (
    <>
      {top && !reducedMotion && <div className={`moment-glow tone-${top.tone}`} key={`g${top.id}`} aria-hidden />}
      <div className="moment-stack" aria-live="polite">
        {moments.slice(-2).map((m) => (
          <div key={m.id} className={`moment tone-${m.tone} ${reducedMotion ? 'still' : ''}`} data-testid="moment">
            <span className="moment-icon" aria-hidden>{m.icon}</span>
            <div className="moment-txt"><b>{m.title}</b>{m.sub && <span>{m.sub}</span>}</div>
          </div>
        ))}
      </div>
      <div className="pop-layer" aria-hidden>
        {pops.map((p, i) => <span key={p.id} className={`pop mono ${p.tone}`} style={{ ['--k' as string]: i }}>{p.text}</span>)}
      </div>
    </>
  );
}
