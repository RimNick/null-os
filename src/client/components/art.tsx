import type { EmblemId } from '../art/emblems';
import { Emblem } from './Reward';
import type { BannerId } from '../state/profile';
import type { BaseBannerId } from '../../core/cosmetics/items';
import { lootBanner, type LootBannerId } from '../../core/cosmetics/loot-items';
import { seasonBanner, type SeasonBannerId } from '../../core/season/items';
import { LootBannerArt } from '../loot/LootBannerArt';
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
export function BannerArt({ id, uid, pattern, accent, still }: { id: BannerId; uid: string; pattern?: string; accent?: string; /** Never move, even when the banner is an animated one. */ still?: boolean }) {
  if (lootBanner(id) || seasonBanner(id)) return <LootBannerArt id={id as LootBannerId | SeasonBannerId} still={still} />;
  const s = BANNER_STYLE[id as BaseBannerId] ?? BANNER_STYLE.obsidian;
  const gid = `bn-${uid}`;
  const pat = !pattern || pattern === 'default' ? s.pattern : pattern;
  const col = accent ? `color-mix(in srgb, ${accent} 22%, transparent)` : s.accent;
  const strong = accent ? `color-mix(in srgb, ${accent} 45%, transparent)` : s.accent;
  return (
    <svg className="banner-art" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={s.top} />
          <stop offset="1" stopColor={s.bottom} />
        </linearGradient>
        {accent && <radialGradient id={`${gid}-glow`} cx="50%" cy="22%" r="60%"><stop offset="0" stopColor={accent} stopOpacity="0.42" /><stop offset="1" stopColor={accent} stopOpacity="0" /></radialGradient>}
      </defs>
      <rect width="200" height="420" fill={`url(#${gid})`} />
      {accent && <rect width="200" height="420" fill={`url(#${gid}-glow)`} />}
      {pat === 'lines' && Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${-60 + i * 22} 420L${40 + i * 22} 0`} stroke={col} strokeWidth="1" />)}
      {pat === 'grid' && Array.from({ length: 12 }, (_, i) => <path key={i} d={`M0 ${i * 36}H200 M${i * 18} 0V420`} stroke={col} strokeWidth="0.6" />)}
      {pat === 'rays' && Array.from({ length: 11 }, (_, i) => <path key={i} d={`M100 90L${-40 + i * 28} 420`} stroke={col} strokeWidth="1.2" />)}
      {pat === 'waves' && Array.from({ length: 9 }, (_, i) => <path key={i} d={`M0 ${120 + i * 30} Q50 ${100 + i * 30} 100 ${120 + i * 30} T200 ${120 + i * 30}`} stroke={col} fill="none" strokeWidth="1" />)}
      {pat === 'chevrons' && Array.from({ length: 12 }, (_, i) => <path key={i} d={`M0 ${60 + i * 32} L100 ${30 + i * 32} L200 ${60 + i * 32}`} stroke={col} fill="none" strokeWidth="1.4" />)}
      {pat === 'circuit' && Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${20 + i * 18} 420V${300 - (i % 3) * 60}H${40 + i * 14}V${120 + (i % 4) * 30}`} stroke={col} fill="none" strokeWidth="1" />)}
      {pat === 'circuit' && Array.from({ length: 10 }, (_, i) => <circle key={`c${i}`} cx={40 + i * 14} cy={120 + (i % 4) * 30} r="2.2" fill={strong} />)}
      {pat === 'stars' && Array.from({ length: 46 }, (_, i) => <circle key={i} cx={(i * 73) % 200} cy={(i * 131) % 420} r={i % 5 === 0 ? 1.6 : 0.8} fill={strong} />)}
      {pat === 'candles' && Array.from({ length: 12 }, (_, i) => { const h = 30 + ((i * 37) % 60); const y0 = 380 - i * 22 - h / 2; return <g key={i}><path d={`M${10 + i * 16} ${y0 - 10}V${y0 + h + 10}`} stroke={col} /><rect x={6 + i * 16} y={y0} width="8" height={h} fill={col} /></g>; })}
    </svg>
  );
}

/** Neutral thumbnail for Market Wire stories (identical styling regardless of story content). */
const WIRE_MARK: Record<string, EmblemId> = { macro: 'globe', exchange: 'swap', onchain: 'blocks', protocol: 'chip', regulation: 'court', liquidity: 'drop', listing: 'bell', markets: 'paper' };
export function WireThumb({ kind }: { kind: string }) {
  return <span className="wire-thumb" aria-hidden><Emblem id={WIRE_MARK[kind] ?? 'paper'} small /></span>;
}

