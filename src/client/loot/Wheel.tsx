import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { RARITY, RARITY_ORDER, sliceAt, WHEEL, wheelOdds, wheelSlices, type SpinOutcome } from '../../core/loot/loot';
import { emitAudio } from '../audio/hooks';
import { clamp, inOut, seg } from '../finish/engine';
import { chestName } from './chest';
import { ChestArt, useCanvas } from './art';
import { blend, drawWheel, ease, restAt } from './wheel';

const SPIN = 6.4, TURNS = 7, GROW = 1.3;
const pc = (v: number) => `${Number(v.toFixed(1))}%`;
type Spin = Extract<SpinOutcome, { kind: 'spin' }>;

/** The rewards wheel after a match (0.3.44). The chest is already in your book, so leaving early loses nothing. */
export function WheelStage({ spin, victory, still = false, onOpen, onDone }: { spin: Spin; victory: boolean; /** Reduced motion or calm effects: the wheel is shown where it stopped. */ still?: boolean; onOpen: () => void; onDone: () => void }) {
  const before = wheelOdds(spin.grownBefore), after = wheelOdds(spin.grown), grew = after.legendary > before.legendary;
  const slices = wheelSlices(after), won = slices.indexOf(sliceAt(slices, spin.at)), end = restAt(spin.at, TURNS);
  const [phase, setPhase] = useState<'grow' | 'ready' | 'spin' | 'won'>(still ? 'won' : grew ? 'grow' : 'ready');
  const born = useRef(performance.now()), at = useRef(performance.now()), last = useRef(-1), tock = useRef(0);
  const go = useCallback((p: 'ready' | 'spin' | 'won') => { at.current = performance.now(); setPhase(p); }, []);
  useEffect(() => {
    if (still) return;
    if (phase === 'grow') { const a = setTimeout(() => emitAudio('results.lp.modifier'), 700), b = setTimeout(() => go('ready'), 2300); return () => { clearTimeout(a); clearTimeout(b); }; }
    if (phase === 'ready') { const t = setTimeout(() => go('spin'), 5000); return () => clearTimeout(t); }
    if (phase === 'spin') { emitAudio('ui.panel.open'); const t = setTimeout(() => go('won'), SPIN * 1000 + 250); return () => clearTimeout(t); }
    emitAudio(spin.chest === 'legendary' ? 'results.promotion' : spin.chest === 'epic' ? 'trade.exit.gold' : spin.chest === 'rare' ? 'trade.exit.amethyst' : 'cosmetic.unlock');
  }, [phase, still, go, spin.chest]);
  const act = phase === 'won' ? onOpen : phase === 'spin' ? () => go('won') : () => go('spin');
  const actRef = useRef(act); actRef.current = act;
  useEffect(() => {
    const from = born.current;
    // A key meant for the reveal just before must not start the wheel.
    const k = (e: KeyboardEvent) => { if (e.repeat || performance.now() - from < 500) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); actRef.current(); } else if (e.key === 'Escape') { e.preventDefault(); onDone(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onDone]);
  const ref = useCanvas((c, w, h, t) => {
    const R = Math.min(w, h) / 2.4, e = still ? 9 : (performance.now() - at.current) / 1000, k = phase === 'grow' ? inOut(seg(e, 0.7, 0.7 + GROW)) : 1;
    const rot = phase === 'spin' ? end * ease(e / SPIN) : phase === 'won' ? end : Math.sin(t * 0.5) * 0.02;
    drawWheel(c, w / 2, h / 2 + R * 0.05, R, blend(before, after, k), { rot, t, hot: phase === 'grow' ? clamp(Math.sin(k * Math.PI)) * 0.98 + 0.01 : 0, won: phase === 'won' ? won : null, wonK: phase === 'won' ? clamp(e / 0.4) : 1 });
    if (phase === 'spin') {
      // A soft tick for every slice that passes the pointer, never faster than the ear can follow.
      const place = (((-rot / (Math.PI * 2)) % 1) + 1) % 1, i = slices.findIndex((s) => place < s.to);
      if (i !== last.current) { last.current = i; if (t - tock.current > 0.07) { tock.current = t; emitAudio('ui.hover'); } }
    }
  }, !still, [phase]);
  const show = phase === 'grow' || phase === 'ready' ? after.legendary : null;
  return (
    <div className={`loot-full wheel ${phase}`} style={{ '--r': RARITY[phase === 'won' ? spin.chest : 'legendary'].color } as CSSProperties} role="dialog" aria-modal="true" aria-label="Rewards wheel" data-testid="wheel">
      <header><h1>{phase === 'won' ? chestName(spin.chest) : 'Rewards wheel'}</h1>
        <p>{phase === 'won' ? (spin.chest === 'legendary' ? 'The rarest slice. It starts again at its smallest size.' : 'It is yours. Open it now or keep it in Loot.') : grew ? 'You won, so the legendary slice grew.' : before.legendary >= WHEEL.max ? 'The legendary slice is as large as it gets.' : victory ? 'Wins in ranked, casual and Last Standing make the legendary slice grow.' : 'Win a match to make the legendary slice grow.'}</p></header>
      <div className="wheel-box"><canvas ref={ref} className="wheel-canvas" aria-hidden />{phase === 'won' && <div className="wheel-prize"><ChestArt tier={spin.chest} live={!still} /></div>}</div>
      <footer>
        <ul className="wheel-odds">{[...RARITY_ORDER].reverse().map((r) => (
          <li key={r} className={`${phase === 'won' && r === spin.chest ? 'landed' : ''}`} style={{ '--c': RARITY[r].color } as CSSProperties}><i /><span>{RARITY[r].label}</span><b className="mono">{pc(after[r])}</b>{r === 'legendary' && grew && show !== null && <em className="mono">+{pc(after.legendary - before.legendary)}</em>}</li>))}</ul>
        <div className="loot-act">
          {phase === 'won' ? <><button className="btn primary" autoFocus onClick={onOpen} data-testid="wheel-open">Open it now</button><button className="btn" onClick={onDone} data-testid="wheel-keep">Keep it for later</button></>
            : phase === 'spin' ? <button className="btn" onClick={() => go('won')} data-testid="wheel-skip">Skip</button>
              : <button className="btn primary" onClick={() => go('spin')} data-testid="wheel-spin">Spin</button>}
        </div>
      </footer>
    </div>
  );
}

/** One line on the results page: what this match gave, or how close the next spin is. */
export function LootLine({ outcome, onOpen }: { outcome: SpinOutcome; onOpen?: () => void }) {
  if (outcome.kind === 'part') return <div className="loot-line" data-testid="loot-line"><span className="loot-thirds">{Array.from({ length: WHEEL.thirds }, (_, i) => <i key={i} className={i < outcome.thirds ? 'on' : ''} />)}</span><span><b>{outcome.thirds} of {WHEEL.thirds} towards a wheel spin</b><small>A match against bots, with Autopilot, or under four minutes counts for a third.</small></span></div>;
  return <div className="loot-line" style={{ '--r': RARITY[outcome.chest].color } as CSSProperties} data-testid="loot-line"><ChestArt tier={outcome.chest} /><span><b>{chestName(outcome.chest)}</b><small>From the rewards wheel</small></span>{onOpen && <button className="btn" onClick={onOpen}>Open</button>}</div>;
}
