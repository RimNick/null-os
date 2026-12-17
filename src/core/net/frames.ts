/**
 * Server-side encoding of revealed market data. Uses only the MarketSession's
 * public reveal-only API (quote, stats, candles), so nothing past `tickIndex`
 * can be encoded: the guarantee is structural, not a filter.
 */
import type { MarketSession } from '../market/marketSession';
import { BAR_STRIDE, FLAG_ESTIMATED, FLAG_STALE, FRAME_STRIDE, f32ToB64, packFrame } from './protocol';

/** One Float64 frame for the current tick: tick bar + quote + stats for every asset. */
export function encodeFrame(m: MarketSession): Float64Array {
  const out = new Float64Array(m.assets.length * FRAME_STRIDE);
  const ts = m.config.tickSeconds;
  m.assets.forEach((a, i) => {
    const q = m.quote(a.symbol);
    const s = m.stats(a.symbol);
    const bar = m.candles(a.symbol, ts, 1)[0];
    const o = i * FRAME_STRIDE;
    out[o] = bar?.open ?? q.mid; out[o + 1] = bar?.high ?? q.mid; out[o + 2] = bar?.low ?? q.mid; out[o + 3] = bar?.close ?? q.mid; out[o + 4] = bar?.volume ?? 0;
    out[o + 5] = q.bid; out[o + 6] = q.ask; out[o + 7] = q.halfSpreadBps; out[o + 8] = q.tickVolume; out[o + 9] = q.depth1Pct;
    out[o + 10] = (q.estimated ? FLAG_ESTIMATED : 0) | (q.stale ? FLAG_STALE : 0);
    out[o + 11] = s.changeSession; out[o + 12] = s.change1h; out[o + 13] = s.volatility1h; out[o + 14] = s.volume24h; out[o + 15] = s.marketCap;
  });
  return out;
}
export const encodeFrameB64 = (m: MarketSession) => packFrame(encodeFrame(m));

/** Per-tick bars (Float32) for ticks [from, tickIndex] of the given asset indices, laid out [asset][tick][BAR_STRIDE]. */
export function encodeBars(m: MarketSession, from: number, symbols: string[] = m.assets.map((a) => a.symbol)): { barsFrom: number; bars: string } {
  const last = m.tickIndex;
  const start = Math.max(0, Math.min(from, last));
  const n = last - start + 1;
  const out = new Float32Array(symbols.length * n * BAR_STRIDE);
  symbols.forEach((sym, ai) => {
    const cs = m.candles(sym, m.config.tickSeconds, n);
    // candles() returns the most recent n tick bars ending at `last`.
    const offset = n - cs.length;
    for (let k = 0; k < cs.length; k++) {
      const c = cs[k];
      const o = (ai * n + offset + k) * BAR_STRIDE;
      out[o] = c.open; out[o + 1] = c.high; out[o + 2] = c.low; out[o + 3] = c.close; out[o + 4] = c.volume;
    }
  });
  return { barsFrom: start, bars: f32ToB64(out) };
}
