import { useEffect, useMemo, useRef, useState } from 'react';
import type { MatchResult } from '../../core/match/match';
import { emitAudio } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import { sparks } from '../components/sparks';
import { ordinal, signedUsd, usd } from '../format';
import { beats, DROP, ENTER, moneyAt, tallyOf } from './tally';

/**
 * The final tally: every player starts on the same line, their winning trades lift them, then the losing trades come off
 * one place at a time, from last to first, until one player is left standing.
 */
export function TallyReveal({ result, onDone }: { result: MatchResult; onDone: () => void }) {
  const tally = useMemo(() => tallyOf(result), [result]);
  const plan = useMemo(() => beats(tally.order), [tally]);
  const codes = useMemo(() => new Map(result.competitors.map((c) => [c.id, avatarOf(c)])), [result]);
  const [t, setT] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => { const s = (now - t0) / 1000; setT(s); if (s < plan.end) raf = requestAnimationFrame(tick); else done.current(); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [plan]);

  const settled = plan.settle.filter((b) => t >= b.at + DROP).length;
  const box = useRef<HTMLDivElement>(null);
  const n = plan.settle.length;
  useEffect(() => {
    if (!settled) return;
    const key = plan.settle[settled - 1].key, g = tally.groups.find((x) => x.key === key)!;
    emitAudio(settled === n ? 'results.lp.total' : 'results.lp.modifier');
    const el = box.current?.querySelector(`[data-key="${CSS.escape(key)}"] .ty-face`);
    if (settled === n) sparks(el, 'var(--gold)', 54, 170); else if (g.me) sparks(el, 'var(--null-green)', 30, 80);
  }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps

  const span = tally.high - tally.low, level = (v: number) => ((v - tally.low) / span) * 100;
  const start = tally.groups[0].lines[0].start;
  const phase = t < ENTER ? 'start' : t < plan.settle[0].at ? 'add' : settled < n ? 'settle' : 'won';
  const winner = tally.groups.find((g) => g.place === 1);
  const winnerName = winner?.name ?? winner?.lines[0].name;
  const left = n - settled;
  const line = phase === 'start' ? 'Everyone starts level' : phase === 'add' ? result.competitors.some((c) => c.bounty) ? 'Adding winning trades and bounties' : 'Adding the winning trades' : phase === 'won' ? `${winner?.me && !winner.name ? 'You take' : `${winnerName} takes`} first place` : left === 1 ? 'One left' : left === 2 ? 'The final two' : 'Taking off the losing trades';
  const people = tally.groups.reduce((a, g) => a + g.lines.length, 0);
  let seat = 0;
  return (
    <div className={`tally ph-${phase} ${people > 8 ? 'many' : ''}`} ref={box} data-testid="tally">
      <div className="ty-head"><div className="caps">Final tally</div><h2 key={line}>{line}</h2></div>
      <div className="ty-board">
        <div className="ty-groups">
          {tally.groups.map((g) => {
            const beat = plan.settle.find((b) => b.key === g.key)!, isIn = t >= beat.at + DROP, now = t >= beat.at && !isIn, first = g.place === 1;
            const lines = g.lines.map((l) => ({ l, v: moneyAt(l, t, seat++, beat.at) }));
            const total = lines.reduce((a, x) => a + x.v, 0);
            return (
              <div key={g.key} data-key={g.key} className={`ty-group ${g.name ? 'team' : ''} ${g.me ? 'me' : ''} ${isIn ? 'in' : ''} ${now ? 'now' : ''} ${isIn && first ? 'first' : ''} ${phase === 'won' && !first ? 'past' : ''}`} style={{ flexGrow: g.lines.length }}>
                <div className="ty-cols">
                  <i className="ty-line" style={{ bottom: `calc(var(--face) + (100% - var(--face) - var(--num)) * ${level(start) / 100} - var(--face))` }} />
                  {lines.map(({ l, v }) => (
                    <div key={l.id} className={`ty-col ${l.me ? 'you' : ''} ${v > start + 0.5 ? 'above' : v < start - 0.5 ? 'below' : ''}`} style={{ ['--v' as string]: Math.max(0, level(v)) / 100 }}>
                      <div className="ty-bar" />
                      <div className="ty-face"><Avatar code={codes.get(l.id)!} size={96} />{isIn && first && !g.name && <span className="ty-crown" aria-hidden />}</div>
                      <div className="ty-num mono">{usd(v, 0)}</div>
                    </div>
                  ))}
                </div>
                <div className="ty-names">{g.lines.map((l) => <span key={l.id} title={l.name}>{l.me ? <b>You</b> : l.name}</span>)}</div>
                <div className="ty-foot">
                  {g.name && <strong>{g.name}</strong>}
                  <span className="ty-place">{isIn ? ordinal(g.place) : '\u00a0'}</span>
                  <span className={`mono ty-sum ${total > g.start ? 'up' : total < g.start ? 'down' : ''}`}>{signedUsd(isIn ? g.final - g.start : total - g.start)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
