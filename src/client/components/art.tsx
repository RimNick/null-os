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

/** The NULL mark in a rank's metal. Shows a rank; players themselves are shown by their avatar. */
export function RankMark({ tier = 'NULL', size = 64 }: { tier?: RankTier; size?: number }) {
  const gid = `rank-${tier}`;
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden>
      <defs><MetalGradient id={gid} tier={tier} /></defs>
      <path d="M30 90L55 38H66L41 90Z M57 90L82 38H93L68 90Z" fill={`url(#${gid})`} fillRule="evenodd" />
    </svg>
  );
}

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

export function AchievementIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  const d: Record<string, string> = {
    trophy: 'M7 4H17V8A5 5 0 0 1 7 8Z M4 5H7V8A3 3 0 0 1 4 5Z M17 5H20A3 3 0 0 1 17 8Z M11 13H13V17H11Z M8 18H16V20H8Z',
    shield: 'M12 3L19 6V11C19 15 16 18.5 12 20C8 18.5 5 15 5 11V6Z',
    bolt: 'M13 2L5 13H11L10 22L19 10H13Z',
    candle: 'M10 6H14V18H10Z M11.5 2H12.5V6H11.5Z M11.5 18H12.5V22H11.5Z',
    crown: 'M4 18L3 7L8 11L12 5L16 11L21 7L20 18Z',
    eye: 'M2 12C5 6 19 6 22 12C19 18 5 18 2 12Z M12 9A3 3 0 1 0 12.1 9Z',
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={d[icon] ?? d.trophy} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Neutral thumbnail for Market Wire stories (identical styling regardless of story content). */
export function WireThumb({ kind }: { kind: string }) {
  const glyph: Record<string, string> = {
    macro: 'M6 30H34 M10 26V14 M17 26V10 M24 26V17 M31 26V12',
    exchange: 'M8 14H32L26 8 M32 26H8L14 32',
    onchain: 'M10 10H18V18H10Z M22 22H30V30H22Z M18 14H26V22',
    protocol: 'M14 10L6 20L14 30 M26 10L34 20L26 30',
    regulation: 'M20 6L33 12H7Z M10 14V28 M17 14V28 M23 14V28 M30 14V28 M6 31H34',
    liquidity: 'M20 6C26 15 30 20 30 25A10 10 0 0 1 10 25C10 20 14 15 20 6Z',
    listing: 'M8 10H32 M8 18H32 M8 26H24',
    markets: 'M6 28L14 18L21 23L33 10',
  };
  return (
    <svg className="wire-thumb" viewBox="0 0 40 40" aria-hidden>
      <rect width="40" height="40" rx="5" fill="#132017" />
      <path d={glyph[kind] ?? glyph.markets} stroke="#b5beb9" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Boss Battles: each boss's signature price line, the same shapes as the website's boss cards.
 * `m` is the main line, `x`/`y` are extra lines (a resistance level, a second asset, Kevin's benchmark).
 */
const BOSS_LINES: Record<string, { m: string; x?: string; y?: string }> = {
  bear: { m: 'M0 12 30 20 50 16 80 34 100 28 130 46 150 40 180 58 200 52 230 66 260 62 300 72' },
  bull: { m: 'M0 70 30 60 50 64 80 46 100 52 130 34 150 40 170 22 200 30 230 14 260 18 300 4' },
  whale: { m: 'M0 44 40 44 60 42 70 8 80 44 130 46 150 44 160 72 170 46 220 44 250 40 260 16 270 42 300 44' },
  phantom: { m: 'M0 56 40 48 80 40 110 30 130 30 150 8 165 30 190 52 220 60 260 64 300 70', x: 'M0 30H300' },
  mirage: { m: 'M0 40 40 36 80 42 120 30 160 40 200 24 240 36 300 22', x: 'M0 40 40 44 80 38 120 48 160 40 200 54 240 44 300 58' },
  hydra: { m: 'M0 20 80 22 100 50 150 54 300 58', x: 'M0 30 120 32 150 62 200 66 300 70', y: 'M0 12 170 14 200 42 300 48' },
  swan: { m: 'M0 22 40 20 80 24 120 20 160 22 180 20 186 72 200 64 230 60 260 66 300 62' },
  kevin: { m: 'M0 66 300 14', x: 'M0 66 30 58 60 62 90 44 120 50 150 36 180 42 210 24 240 30 270 18 300 10' },
};

export function BossLine({ id, color }: { id: string; color: string }) {
  const l = BOSS_LINES[id];
  if (!l) return null;
  return (
    <svg className="boss-line" viewBox="-4 0 308 80" preserveAspectRatio="none" aria-hidden>
      {l.x && <path d={l.x} fill="none" stroke={color} strokeOpacity={0.4} strokeWidth={1.6} strokeDasharray={id === 'phantom' ? '4 4' : undefined} />}
      {l.y && <path d={l.y} fill="none" stroke={color} strokeOpacity={0.4} strokeWidth={1.6} />}
      <path d={l.m} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
