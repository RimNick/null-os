import type { CSSProperties, ReactNode } from 'react';
import type { RankTier } from '../../core/scoring/ranks';
import type { BannerId } from '../state/profile';
import { ACCENTS } from '../state/progression';
import type { BaseBannerId } from '../../core/cosmetics/items';
import { lootBanner, type LootBannerId } from '../../core/cosmetics/loot-items';
import { LOOT_LIGHT } from '../loot/banners';
import type { Stillness } from '../loot/LootBannerArt';
import { LivePicture } from './Avatar';
import { BANNER_STYLE, BannerArt, MetalGradient, RankFrame } from './art';
import { Particles } from './Particles';

type Cloth = { banner: BannerId; pattern?: string; accent?: string };
/** The banner's own hue at stage-light brightness: its darkest tones are too deep to light a room. */
const lightOf = (hex = '#1d3a1c') => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), k = 226 / Math.max(...c, 1); return `rgb(${c.map((v) => Math.round(v * k)).join(' ')})`; };
const accentOf = (id?: string) => ACCENTS.find((a) => a.id === id && a.id !== 'default')?.color;

/** A banner on its pole-less pennant, in the metal of a rank. Fills the width it is given. */
export function Pennant({ banner, pattern, accent, tier, uid, still = 'hover' }: Cloth & { tier: RankTier; uid: string; /** On a tile it moves only when pointed at. */ still?: Stillness }) {
  const gid = `pen-${uid}`;
  return (
    <span className="pennant">
      <BannerArt id={banner} uid={uid} pattern={pattern} accent={accentOf(accent)} still={still} />
      <svg className="pennant-edge" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
        <defs><MetalGradient id={gid} tier={tier} /></defs>
        <path d="M3 3H197V380L100 417L3 380Z" fill="none" stroke={`url(#${gid})`} strokeWidth="4" vectorEffect="non-scaling-stroke" />
      </svg>
      <RankFrame tier={tier} />
    </span>
  );
}

/**
 * The dressing room (0.3.41): your avatar under the lights, with your banner behind it. Collection and the avatar maker
 * share it, so everything you change shows on the same person in the same place. The light takes the banner's colour.
 */
export function Stage({ code, tier, view = 'figure', still, top, mark, children, ...cloth }: Cloth & {
  code: string; tier: RankTier; /** `portrait` shows the square picture with its own background and frame; `card` leaves the middle to `children`. */ view?: 'figure' | 'portrait' | 'card';
  still?: boolean; top?: ReactNode; /** Stands in the avatar's place. */ mark?: ReactNode; children?: ReactNode;
}) {
  const tint = accentOf(cloth.accent) ?? (lootBanner(cloth.banner) ? LOOT_LIGHT[cloth.banner as LootBannerId] : lightOf(BANNER_STYLE[cloth.banner as BaseBannerId]?.top));
  return (
    <div className={`stage ${view}`} style={{ '--stage': tint, '--metal': `var(--rank-${tier.toLowerCase()}, var(--silver))` } as CSSProperties}>
      <div className="stage-set" aria-hidden>
        <i className="stage-beam l" /><i className="stage-beam r" /><i className="stage-floor" />
      </div>
      {/* Outside the set, whose soft edges would be worked out again with every speck that moves. */}
      <Particles disabled={still} count={26} color="225,255,205" rise={0.08} />
      {/* You and the banner behind you, sized as one so the banner never outgrows you. */}
      {view !== 'card' && (
        <div className="stage-fig">
          <div className="stage-cloth" aria-hidden><i className="cloth-shadow" /><Pennant {...cloth} tier={tier} uid="stage" still={false} /></div>
          {view === 'figure' && (mark ?? <LivePicture key={code} className="stage-you" code={code} cut alt="Your avatar" draggable={false} />)}
          {view === 'portrait' && <LivePicture key={code} className="stage-you framed" code={code} alt="Your avatar with its background and frame" draggable={false} />}
          {top && <div className="stage-top">{top}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
