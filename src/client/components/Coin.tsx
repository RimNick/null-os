import { memo } from 'react';
import { TOKEN_CELLS, tokenPixels, type TokenShape } from '../art/tokens';
import { ASSET_SPECS, MULTI_ASSET_SPECS } from '../../core/market/assets';

/**
 * NULL's own coin badge (provisional art): a coloured metal piece with the asset's initial. Not a project's real logo.
 * The shape says what it is (coins are round, stocks square, currencies six-sided, metals a cut ingot) and the colour
 * only tells assets apart: it never says anything about price.
 */
const TINT: Record<string, string> = {
  BTC: '#f0a03c', ETH: '#7f8ff0', SOL: '#a86bf0', BNB: '#e8c23e', XRP: '#8fa3b5', ADA: '#4a7de0', AVAX: '#e0605f', DOT: '#e05a9c', TRX: '#df5454', TON: '#41a5e0',
  NEAR: '#63d6a0', ATOM: '#6d74b8', SUI: '#5fb0ee', LTC: '#9aa8c4', BCH: '#6cc083', ETC: '#5aae86', XLM: '#a5b0c0', ARB: '#4f93d8', OP: '#e55a62', MATIC: '#8a5fe0',
  UNI: '#ee6bb0', AAVE: '#9a7be0', LINK: '#4a74e2', DOGE: '#d8b45a', SHIB: '#ee7f45', PEPE: '#5fae55', WIF: '#c99a78', BONK: '#f09a4a', FLOKI: '#dca444', RNDR: '#e2625f',
  XAU: '#e6bf58', XAG: '#b9c3cc', XPT: '#a4b6c9',
};
const KIND = new Map([...ASSET_SPECS, ...MULTI_ASSET_SPECS].map((a) => [a.symbol, a.assetClass ?? 'coin']));
const hue = (s: string) => { let h = 7; for (const c of s) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h % 360; };
export const coinTint = (symbol: string) => TINT[symbol] ?? `hsl(${hue(symbol)} 52% 62%)`;

const made = new Map<string, string>();
/** Each coin is drawn once and kept: 18 by 18 pixels, enlarged so that it also shrinks cleanly to list size. */
function picture(symbol: string, kind: string): string {
  const had = made.get(symbol); if (had) return had;
  const N = TOKEN_CELLS, px = tokenPixels(kind as TokenShape, coinTint(symbol), kind === 'forex' ? symbol.slice(0, 2) : symbol[0]);
  const c = document.createElement('canvas'); c.width = c.height = N * 4;
  const g = c.getContext('2d')!;
  for (let i = 0; i < N * N; i++) if (px[i * 4 + 3]) { g.fillStyle = `rgb(${px[i * 4]} ${px[i * 4 + 1]} ${px[i * 4 + 2]})`; g.fillRect((i % N) * 4, Math.floor(i / N) * 4, 4, 4); }
  const url = c.toDataURL('image/png'); made.set(symbol, url); return url;
}

export const Coin = memo(function Coin({ symbol, size = 28 }: { symbol: string; size?: number }) {
  return <img className="cn-badge" src={picture(symbol, KIND.get(symbol) ?? 'coin')} style={{ ['--cs' as string]: `${size}px` }} alt="" draggable={false} />;
});
