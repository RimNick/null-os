import type { Exclusion, Instrument } from '../types';

/**
 * Automatic eligibility rules for Binance spot pairs (no hardcoded coin list).
 * Every rule is a configurable default; every rejection is reported with a reason.
 */
export type EligibilityConfig = {
  /** Quote currencies in priority order. A base is taken from the first quote that has data. */
  quotes: string[];
  /** Exclude Binance leveraged tokens (BTCUP, ETHDOWN, ...). */
  excludeLeveraged: boolean;
  /** Exclude stablecoins and fiat bases (they do not move like crypto assets). */
  excludeStable: boolean;
  /** Wrapped/staked copies of other assets. */
  excludeNearDuplicates: boolean;
};

export const DEFAULT_ELIGIBILITY: EligibilityConfig = {
  quotes: ['USDT', 'FDUSD', 'USDC', 'BUSD'],
  excludeLeveraged: true,
  excludeStable: true,
  excludeNearDuplicates: true,
};

/** Underlyings of Binance's (now delisted) leveraged tokens. JUP, SUP... are NOT leveraged tokens. */
const LEVERAGED_UNDERLYINGS = new Set([
  'BTC', 'ETH', 'BNB', 'XRP', 'ADA', 'LINK', 'DOT', 'TRX', 'LTC', 'XTZ', 'EOS', 'FIL', 'SXP', 'UNI', 'YFI', 'AAVE', 'SUSHI', 'XLM', 'BCH', '1INCH',
]);
const LEVERAGED_SUFFIXES = ['UP', 'DOWN', 'BULL', 'BEAR'];

export const STABLE_OR_FIAT = new Set([
  'USDT', 'USDC', 'BUSD', 'TUSD', 'FDUSD', 'USDP', 'PAX', 'DAI', 'UST', 'USTC', 'USDS', 'USDSB', 'SUSD', 'USD1', 'USDE', 'RLUSD', 'XUSD', 'BFUSD', 'PYUSD', 'EURI', 'AEUR',
  'EUR', 'GBP', 'AUD', 'TRY', 'BRL', 'BIDR', 'IDRT', 'RUB', 'UAH', 'NGN', 'ZAR', 'BKRW', 'BVND', 'ARS', 'JPY', 'MXN', 'PLN', 'RON', 'COP', 'CZK',
]);

export const NEAR_DUPLICATES = new Set(['WBTC', 'WBETH', 'BETH', 'BNSOL', 'STETH', 'WETH']);

export function isLeveragedToken(base: string) {
  for (const s of LEVERAGED_SUFFIXES) {
    if (base.length > s.length && base.endsWith(s) && LEVERAGED_UNDERLYINGS.has(base.slice(0, -s.length))) return true;
  }
  return false;
}

/** Split a Binance spot symbol using the configured quotes (longest match first). */
export function splitSymbol(symbol: string, quotes: string[]): { base: string; quote: string } | null {
  const sorted = [...quotes].sort((a, b) => b.length - a.length);
  for (const q of sorted) {
    if (symbol.length > q.length && symbol.endsWith(q)) return { base: symbol.slice(0, -q.length), quote: q };
  }
  return null;
}

/**
 * Apply eligibility rules to raw provider symbols. Returns one candidate list per
 * base, in quote-priority order, so the loader can fall back to the next quote
 * when the preferred pair has no data for the window.
 */
export function selectCandidates(
  symbols: string[],
  cfg: EligibilityConfig = DEFAULT_ELIGIBILITY,
  providerId = 'binance-spot',
): { byBase: Map<string, Instrument[]>; excluded: Exclusion[] } {
  const excluded: Exclusion[] = [];
  const byBase = new Map<string, Instrument[]>();
  for (const sym of [...new Set(symbols)].sort()) {
    const parts = splitSymbol(sym, cfg.quotes);
    if (!parts) continue; // pairs quoted in BTC, ETH, TRY... are out of scope, not worth a report line each
    const { base, quote } = parts;
    if (!/^[A-Z0-9]+$/.test(base)) { excluded.push({ providerSymbol: sym, reason: 'quote_not_allowed', detail: 'Unrecognised symbol format' }); continue; }
    if (cfg.excludeLeveraged && isLeveragedToken(base)) { excluded.push({ providerSymbol: sym, reason: 'leveraged_token' }); continue; }
    if (cfg.excludeStable && STABLE_OR_FIAT.has(base)) { excluded.push({ providerSymbol: sym, reason: 'stablecoin_or_fiat' }); continue; }
    if (cfg.excludeNearDuplicates && NEAR_DUPLICATES.has(base)) { excluded.push({ providerSymbol: sym, reason: 'near_duplicate' }); continue; }
    const list = byBase.get(base) ?? [];
    list.push({ providerId, providerSymbol: sym, base, quote });
    byBase.set(base, list);
  }
  for (const list of byBase.values()) list.sort((a, b) => cfg.quotes.indexOf(a.quote) - cfg.quotes.indexOf(b.quote));
  return { byBase, excluded };
}
