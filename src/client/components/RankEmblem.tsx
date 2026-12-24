import { memo, useId, type CSSProperties, type ReactNode } from 'react';
import type { RankTier } from '../../core/scoring/ranks';
import { divisionBars, rankAura, rankEmblem, rankFrame, RANK_LOOK, type Shape } from '../art/rankEmblems';
import '../styles/rank.css';

const draw = (list: Shape[], id: string) => list.map((s, i) => <path key={i} d={s.d} fill={s.fill === 'url(#face)' ? `url(#${id}f)` : s.fill} opacity={s.op} stroke={s.stroke} strokeWidth={s.sw} strokeLinejoin="miter" pathLength={s.move?.k === 'line' ? 100 : undefined} />);

/** The same, with every moving part in a group that styles/rank.css can move. `--i` sets the parts off one after another. */
const alive = (list: Shape[], id: string) => {
  const out: ReactNode[] = [];
  for (let i = 0; i < list.length;) {
    const m = list[i].move; let j = i + 1;
    while (j < list.length && list[j].move?.k === m?.k && list[j].move?.i === m?.i) j++;
    const parts = draw(list.slice(i, j), id);
    out.push(m ? <g key={i} className={`rk-${m.k}`} style={{ '--i': m.i, '--t': ((Math.abs(m.i) * 7) % 11) / 11, '--x': `${m.to?.[0] ?? 0}px`, '--y': `${m.to?.[1] ?? 0}px`, transformOrigin: `${m.k === 'dot' ? m.to![0] : 0}px ${m.y ?? 0}px` } as CSSProperties}>{parts}{m.k === 'line' && <path className="rk-run" d={list[i].d} fill="none" stroke="#fff" strokeWidth={2.6} pathLength={100} />}</g> : <g key={i}>{parts}</g>);
    i = j;
  }
  return out;
};

/** The first emblems have little around the card, so they are drawn a little larger. */
const ZOOM: Partial<Record<RankTier, number>> = { Iron: 1.22, Bronze: 1.22, Silver: 1.12 };

/**
 * The emblem of a rank (art/rankEmblems.ts). Shows a rank; players themselves are shown by their avatar.
 * Below 36 pixels only the card and its mark are drawn, so it stays readable. `live` brings it to life: it builds
 * itself up when it appears or changes, and then its market keeps moving.
 */
export const RankMark = memo(function RankMark({ tier = 'NULL', size = 64, division = null, live = false, plain = size < 36, className = '' }: { tier?: RankTier; size?: number; division?: number | null; live?: boolean; plain?: boolean; className?: string }) {
  const id = `rk${useId().replace(/\W/g, '')}`, e = rankEmblem(tier), L = RANK_LOOK[tier], half = 104 / (ZOOM[tier] ?? 1), top = division !== null ? 100 - half * 2 : 4 - half, parts = live ? alive : draw;
  return (
    <svg className={`rank-mark ${live ? 'live' : ''} tier-${tier.toLowerCase()} ${className}`} width={size} height={size} viewBox={plain ? '-60 -56 120 120' : `${-half} ${top} ${half * 2} ${half * 2}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor={L.face[2]} /><stop offset="0.5" stopColor={L.face[1]} /><stop offset="1" stopColor={L.face[0]} /></linearGradient>
        {e.glow > 0 && <radialGradient id={`${id}g`}><stop offset="0.2" stopColor={L.light} stopOpacity={e.glow} /><stop offset="0.6" stopColor={L.light} stopOpacity={e.glow * 0.28} /><stop offset="1" stopColor={L.light} stopOpacity="0" /></radialGradient>}
        {live && <clipPath id={`${id}c`}><path d={e.plate} /></clipPath>}
        {live && <linearGradient id={`${id}s`}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.6" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>}
      </defs>
      <g key={tier}>
      {!plain && <>
        {e.glow > 0 && <circle className="rk-glow" r="103" fill={`url(#${id}g)`} />}
        {e.halo.length > 0 && <g className="rk-halo">{draw(e.halo, id)}</g>}
        {parts(e.city, id)}
        {e.lit.length > 0 && <g className="rk-lit">{parts(e.lit, id)}</g>}
      </>}
      <g transform={plain ? undefined : `scale(${e.size})`}><g className="rk-card">
        {parts(e.body, id)}
        {live && <g clipPath={`url(#${id}c)`}><path className="rk-sheen" d="M-24 -80H10L-16 80H-50Z" fill={`url(#${id}s)`} /></g>}
      </g></g>
      {!plain && e.drift.length > 0 && <g className="rk-drift">{parts(e.drift, id)}</g>}
      {!plain && division !== null && <g key={division}>{parts(divisionBars(tier, division), id)}</g>}
      </g>
    </svg>
  );
});

/**
 * What the rank adds to a card's outline: brackets, a small skyline, a price scale and a glow that grow with the tier. Lies over a box whose
 * outline is already drawn.
 */
export const RankFrame = memo(function RankFrame({ tier, className = '', live = false }: { tier: RankTier; className?: string; /** Its small skyline moves like a market. */ live?: boolean }) {
  const f = rankFrame(tier), id = 'rf';
  return (
    <span className={`rank-frame ${live ? 'live' : ''} ${className}`} style={{ '--rf-light': RANK_LOOK[tier].light, '--rf-glow': f.glow } as CSSProperties} aria-hidden>
      {f.glow > 0 && <i className="rf-glow" />}
      {f.side.length > 0 && <><svg className="rf-side l" viewBox="-50 -50 100 100">{draw(f.sideL, id)}</svg><svg className="rf-side r" viewBox="-50 -50 100 100">{draw(f.side, id)}</svg></>}
      <svg className="rf-corner l" viewBox="-60 -60 120 120">{draw(f.left, id)}</svg><svg className="rf-corner r" viewBox="-60 -60 120 120">{draw(f.right, id)}</svg>
      {f.top.length > 0 && <svg className="rf-top" viewBox="-100 -75 200 100">{(live ? alive : draw)(f.top, id)}</svg>}
    </span>
  );
});

/** The skyline of a rank, standing behind the player on the profile. Moving parts are layers of their own, so nothing else is redrawn. */
export const RankAura = memo(function RankAura({ tier }: { tier: RankTier }) {
  const a = rankAura(tier);
  const layer = (cls: string, list: Shape[]) => list.length > 0 && <svg className={cls} viewBox="-104 -104 208 208">{alive(list, '')}</svg>;
  return (
    <span className="rank-aura" style={{ '--ra-light': RANK_LOOK[tier].light, '--ra-glow': a.glow } as CSSProperties} aria-hidden>
      <i className="ra-glow" />{layer('ra-halo', a.halo)}{layer('', a.far)}{layer('', a.near)}{layer('ra-lit', a.lit)}{layer('ra-drift', a.drift)}
    </span>
  );
});
