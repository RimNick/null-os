import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { signedPct, signedUsd } from '../format';
import { useCountUp } from '../screens/ResultsFx';
import { shake } from '../components/sparks';
import type { WinSize } from './climb';

/**
 * The full-screen hit for a big sale, or for taking the lead (0.3.31). It shows only real results: the profit it counts
 * up to is the trade's net profit after fees. It never takes the pointer, and any click or key clears it at once, so
 * trading is never held up. Full effects only; the calmer level keeps the ordinary banner instead.
 */
export type Hit = { id: number; look: WinSize | 'lead'; title: string; sub: string; pnl?: number; ret?: number; streak?: number };
const HOLD: Record<Hit['look'], number> = { big: 1500, gold: 2100, mega: 2900, lead: 1500 };
const COUNT: Record<Hit['look'], number> = { big: 550, gold: 850, mega: 1300, lead: 0 };

export function BigHit({ hit, onDone }: { hit: Hit; onDone: () => void }) {
  const [out, setOut] = useState(false);
  const [landed, setLanded] = useState(hit.pnl === undefined);
  const done = useRef(onDone);
  done.current = onDone;
  const v = useCountUp(hit.pnl ?? 0, { ms: COUNT[hit.look] });
  useEffect(() => {
    const land = setTimeout(() => { setLanded(true); if (hit.look === 'mega' || hit.look === 'gold') shake(document.querySelector('.m-center')); }, COUNT[hit.look]);
    const leave = setTimeout(() => setOut(true), HOLD[hit.look]);
    const clear = () => setOut(true);
    window.addEventListener('pointerdown', clear);
    window.addEventListener('keydown', clear);
    return () => { clearTimeout(land); clearTimeout(leave); window.removeEventListener('pointerdown', clear); window.removeEventListener('keydown', clear); };
  }, [hit]);
  useEffect(() => {
    if (!out) return;
    const t = setTimeout(() => done.current(), 260);
    return () => clearTimeout(t);
  }, [out]);
  return (
    <div className={`hit hit-${hit.look} ${landed ? 'landed' : ''} ${out ? 'out' : ''}`} data-testid="big-hit" aria-live="polite">
      <div className="hit-rays" aria-hidden />
      <div className="hit-box">
        <div className="hit-title">{[...hit.title].map((c, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{c === ' ' ? '\u00a0' : c}</span>)}</div>
        {hit.pnl !== undefined && <div className="hit-usd num-cells">{[...signedUsd(landed ? hit.pnl : v)].map((c, i) => <i key={i} className={c >= '0' && c <= '9' ? 'd' : ''}>{c}</i>)}</div>}
        <div className="hit-sub">{hit.sub}{hit.ret !== undefined && <b className="mono"> {signedPct(hit.ret)}</b>}</div>
        {(hit.streak ?? 0) >= 2 && <div className="hit-streak">{hit.streak} wins in a row</div>}
      </div>
    </div>
  );
}
