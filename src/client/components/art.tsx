import type { EmblemId } from '../art/emblems';
import { Emblem } from './Reward';
import type { BannerId } from '../state/profile';
import type { BaseBannerId } from '../../core/cosmetics/items';
import { lootBanner, type LootBannerId } from '../../core/cosmetics/loot-items';
import { seasonBanner, type SeasonBannerId } from '../../core/season/items';
import { baseBanner } from '../loot/banners-base';
import { LootBannerArt, PixelBanner, type Stillness } from '../loot/LootBannerArt';
import type { RankTier } from '../../core/scoring/ranks';

/**
 * PROVISIONAL ORIGINAL VECTOR ART. Replaceable by commissioned assets:
 * swap the components below or point them at files in /assets.
 */
export const RANK_METAL: Record<RankTier, [string, string, string]> = {
  Iron: ['#4a4844', '#8b8781', '#3a3835'],
  Bronze: ['#6b4429', '#c99368', '#5a3720'],
  Silver: ['#7d8681', '#e3e8e5', '#6a726e'],
  Gold: ['#8a6a2c', '#f5dc9a', '#7a5a22'],
  Platinum: ['#3f7d72', '#b8efe3', '#346a60'],
  Diamond: ['#4b5f8f', '#cfdcff', '#3e507a'],
  Master: ['#5d3f8c', '#dcc2ff', '#4e3477'],
  Grandmaster: ['#7a3b42', '#ecb2b9', '#652f35'],
  NULL: ['#3d6b22', '#e1ffc9', '#2f5619'],
};

export function MetalGradient({ id, tier }: { id: string; tier: RankTier }) {
  const [a, b, c] = RANK_METAL[tier];
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={a} />
      <stop offset="0.45" stopColor={b} />
      <stop offset="0.55" stopColor={b} />
      <stop offset="1" stopColor={c} />
    </linearGradient>
  );
}

export { RankAura, RankFrame, RankMark } from './RankEmblem';

export const BANNER_STYLE: Record<BaseBannerId, { top: string; bottom: string; accent: string; pattern: 'lines' | 'grid' | 'rays' | 'waves' | 'none' }> = {
  obsidian: { top: '#101914', bottom: '#060907', accent: 'rgba(186,255,134,0.07)', pattern: 'lines' },
  verdant: { top: '#1d3a1c', bottom: '#0a120b', accent: 'rgba(186,255,134,0.14)', pattern: 'rays' },
  meridian: { top: '#17231f', bottom: '#080c0a', accent: 'rgba(181,190,185,0.12)', pattern: 'grid' },
  ember: { top: '#3a1a1d', bottom: '#0d0707', accent: 'rgba(237,202,119,0.14)', pattern: 'rays' },
  aurora: { top: '#251a3a', bottom: '#0a0812', accent: 'rgba(189,138,255,0.16)', pattern: 'waves' },
};

/** A banner's background. Chest banners are full pictures of their own, so pattern and accent do not apply to them. */
export function BannerArt({ id, pattern, accent, still, plain }: { id: BannerId; uid?: string; pattern?: string; accent?: string; /** Never move, or only when pointed at. */ still?: Stillness; /** No shade under the text. */ plain?: boolean }) {
  if (lootBanner(id) || seasonBanner(id)) return <LootBannerArt id={id as LootBannerId | SeasonBannerId} still={still} plain={plain} />;
  const base = (id in BANNER_STYLE ? id : 'obsidian') as BaseBannerId, color = accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : undefined;
  return <PixelBanner name={`${base}|${pattern ?? ''}|${color ?? ''}`} art={baseBanner(base, pattern, color)} still={still} plain={plain} />;
}

/** Neutral thumbnail for Market Wire stories (identical styling regardless of story content). */
const WIRE_MARK: Record<string, EmblemId> = { macro: 'globe', exchange: 'swap', onchain: 'blocks', protocol: 'chip', regulation: 'court', liquidity: 'drop', listing: 'bell', markets: 'paper' };
export function WireThumb({ kind }: { kind: string }) {
  return <span className="wire-thumb" aria-hidden><Emblem id={WIRE_MARK[kind] ?? 'paper'} small /></span>;
}

