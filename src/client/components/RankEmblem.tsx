import { memo, useId, type CSSProperties } from 'react';
import { RANK_TIERS, type RankTier } from '../../core/scoring/ranks';
import { divisionStones, rankEmblem, rankFrame, RANK_LOOK, type Shape } from '../art/rankEmblems';
import '../styles/rank.css';

const draw = (list: Shape[], id: string) => list.map((s, i) => <path key={i} d={s.d} fill={s.fill === 'url(#face)' ? `url(#${id}f)` : s.fill} opacity={s.op} stroke={s.stroke} strokeWidth={s.sw} strokeLinejoin="round" />);

/** The first emblems have little around the plate, so they are drawn a little larger. */
const ZOOM: Partial<Record<RankTier, number>> = { Iron: 1.28, Bronze: 1.24, Silver: 1.14 };

/**
 * The emblem of a rank (art/rankEmblems.ts). Shows a rank; players themselves are shown by their avatar.
 * Below 36 pixels only the plate and its mark are drawn, so it stays readable. `live` lets light run over it.
 */
export const RankMark = memo(function RankMark({ tier = 'NULL', size = 64, division = null, live = false, plain = size < 36 }: { tier?: RankTier; size?: number; division?: number | null; live?: boolean; plain?: boolean }) {
  const id = `rk${useId().replace(/\W/g, '')}`, e = rankEmblem(tier), L = RANK_LOOK[tier], half = 104 / (ZOOM[tier] ?? 1), top = division !== null ? 100 - half * 2 : -half - (tier === 'Iron' || tier === 'Bronze' ? -4 : 2);
  return (
    <svg className={`rank-mark ${live ? 'live' : ''}`} width={size} height={size} viewBox={plain ? '-64 -62 128 128' : `${-half} ${top} ${half * 2} ${half * 2}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stopColor={L.face[2]} /><stop offset="0.5" stopColor={L.face[1]} /><stop offset="1" stopColor={L.face[0]} /></linearGradient>
        {e.glow > 0 && <radialGradient id={`${id}g`}><stop offset="0.2" stopColor={L.light} stopOpacity={e.glow} /><stop offset="0.6" stopColor={L.light} stopOpacity={e.glow * 0.28} /><stop offset="1" stopColor={L.light} stopOpacity="0" /></radialGradient>}
        {live && <clipPath id={`${id}c`}><path d={e.plate} /></clipPath>}
        {live && <linearGradient id={`${id}s`}><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.6" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>}
      </defs>
      {!plain && <>
        {e.glow > 0 && <circle className="rk-glow" r="103" fill={`url(#${id}g)`} />}
        {e.halo.length > 0 && <g className="rk-halo">{draw(e.halo, id)}</g>}
        {draw(e.wings, id)}
        {e.lit.length > 0 && <g className="rk-lit">{draw(e.lit, id)}</g>}
      </>}
      {draw(e.body, id)}
      {live && <g clipPath={`url(#${id}c)`}><path className="rk-sheen" d="M-24 -80H10L-16 80H-50Z" fill={`url(#${id}s)`} /></g>}
      {!plain && e.drift.length > 0 && <g className="rk-drift">{draw(e.drift, id)}</g>}
      {!plain && division !== null && draw(divisionStones(tier, division), id)}
    </svg>
  );
});

/**
 * What the rank adds to a card's outline: brackets, a crest and a glow that grow with the tier. Lies over a box whose
 * outline is already drawn; `--rf` sets the size of the metalwork (the width of the crest).
 */
export const RankFrame = memo(function RankFrame({ tier, className = '' }: { tier: RankTier; className?: string }) {
  const f = rankFrame(tier), id = 'rf';
  return (
    <span className={`rank-frame ${className}`} style={{ '--rf-light': RANK_LOOK[tier].light, '--rf-glow': f.glow } as CSSProperties} aria-hidden>
      {f.glow > 0 && <i className="rf-glow" />}
      {f.side.length > 0 && <><svg className="rf-side l" viewBox="-50 -50 100 100">{draw(f.sideL, id)}</svg><svg className="rf-side r" viewBox="-50 -50 100 100">{draw(f.side, id)}</svg></>}
      <svg className="rf-corner l" viewBox="-60 -60 120 120">{draw(f.left, id)}</svg><svg className="rf-corner r" viewBox="-60 -60 120 120">{draw(f.right, id)}</svg>
      {f.top.length > 0 && <svg className="rf-top" viewBox="-100 -75 200 100">{draw(f.top, id)}</svg>}
    </span>
  );
});

/**
 * The wings and halo of a rank on their own, to stand behind the player. Below Gold there is only light: short fins would
 * look like ears. Each moving part is its own layer, so turning the halo never redraws the wings.
 */
export const RankAura = memo(function RankAura({ tier }: { tier: RankTier }) {
  const e = rankEmblem(tier), bare = RANK_TIERS.indexOf(tier) < RANK_TIERS.indexOf('Gold');
  const layer = (cls: string, list: Shape[]) => list.length > 0 && <svg className={cls} viewBox="-104 -106 208 208">{draw(list, '')}</svg>;
  return (
    <span className="rank-aura" style={{ '--ra-light': RANK_LOOK[tier].light, '--ra-glow': 0.12 + e.glow * 0.6 } as CSSProperties} aria-hidden>
      <i className="ra-glow" />
      {!bare && <>{layer('ra-halo', e.halo)}{layer('', e.wings)}{layer('ra-lit', e.lit)}{layer('ra-drift', e.drift)}</>}
    </span>
  );
});
