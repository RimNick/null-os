import { useMemo } from 'react';
import type { Candle } from '../../core/market/types';
import { rsi as rsiCalc, sma } from '../../core/learn/indicators';

export type ChartMarker = { i: number; kind: 'buy' | 'sell' | 'note'; label?: string };
export type ChartLevel = { price: number; label: string; kind: 'support' | 'resistance' | 'stop' | 'target' | 'entry' };

/**
 * Lightweight teaching chart (Academy lessons, drills, Coach). Candles with optional 20-candle average, RSI pane,
 * volume bars, horizontal levels and buy/sell markers. `visible` hides candles after a point (drills hide the future);
 * candles from `revealFrom` are drawn as just-revealed (animated in).
 */
export function CandleChart(props: {
  candles: Candle[];
  visible?: number;
  revealFrom?: number;
  showSma?: boolean;
  showRsi?: boolean;
  showVolume?: boolean;
  levels?: ChartLevel[];
  markers?: ChartMarker[];
  /** Shade a candle range, e.g. the reveal window. */
  shade?: [number, number];
  height?: number;
  /** Keep the y-range fixed to all candles (so revealing does not rescale). */
  fixedRange?: boolean;
  reducedMotion?: boolean;
}) {
  const { candles } = props;
  const n = candles.length;
  const vis = Math.min(n, props.visible ?? n);
  const W = 900, H = props.height ?? 320;
  const rsiH = props.showRsi ? 70 : 0;
  const volH = props.showVolume ? 46 : 0;
  const priceH = H - rsiH - volH - 18;
  const closes = useMemo(() => candles.map((c) => c.close), [candles]);
  const avg = useMemo(() => (props.showSma ? sma(closes, 20) : []), [closes, props.showSma]);
  const rs = useMemo(() => (props.showRsi ? rsiCalc(closes) : []), [closes, props.showRsi]);
  const rangeSet = props.fixedRange ? candles : candles.slice(0, vis);
  let lo = Math.min(...rangeSet.map((c) => c.low)), hi = Math.max(...rangeSet.map((c) => c.high));
  for (const l of props.levels ?? []) if (Number.isFinite(l.price)) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); }
  const pad = (hi - lo) * 0.08 || hi * 0.01;
  lo -= pad; hi += pad;
  const step = W / n;
  const x = (i: number) => i * step + step / 2;
  const y = (p: number) => 8 + (1 - (p - lo) / (hi - lo)) * priceH;
  const bw = Math.max(1.5, step * 0.62);
  const maxVol = Math.max(1, ...candles.slice(0, vis).map((c) => c.volume));
  const volTop = 8 + priceH + 6;
  const rsiTop = volTop + volH + (volH ? 4 : 6);
  const ry = (v: number) => rsiTop + (1 - v / 100) * (rsiH - 8);
  const fmt = (p: number) => (p >= 100 ? p.toFixed(1) : p >= 1 ? p.toFixed(3) : p.toPrecision(3));
  // Labels at the right edge keep a line's height apart, however close their prices are.
  const labels = (props.levels ?? []).filter((l) => Number.isFinite(l.price)).map((l) => ({ l, at: y(l.price) + (l.kind === 'stop' ? 15 : -5) })).sort((a, b) => a.at - b.at);
  labels.forEach((t, k) => { if (k) t.at = Math.max(t.at, labels[k - 1].at + 17); });
  return (
    <svg className="cc" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Price chart">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={8 + f * priceH} y2={8 + f * priceH} className="cc-grid" />)}
      {props.shade && <rect x={x(props.shade[0]) - step / 2} y={0} width={(props.shade[1] - props.shade[0] + 1) * step} height={H} className="cc-shade" />}
      {props.showVolume && candles.slice(0, vis).map((c, i) => (
        <rect key={`v${i}`} x={x(i) - bw / 2} width={bw} y={volTop + volH - (c.volume / maxVol) * volH} height={(c.volume / maxVol) * volH} className={c.close >= c.open ? 'cc-vol up' : 'cc-vol down'} />
      ))}
      {candles.slice(0, vis).map((c, i) => {
        const up = c.close >= c.open;
        const fresh = props.revealFrom !== undefined && i >= props.revealFrom;
        return (
          <g key={i} className={`cc-c ${up ? 'up' : 'down'} ${fresh ? 'fresh' : ''}`} style={fresh && !props.reducedMotion ? { animationDelay: `${(i - props.revealFrom!) * 45}ms` } : undefined}>
            <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} />
            <rect x={x(i) - bw / 2} width={bw} y={y(Math.max(c.open, c.close))} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} />
          </g>
        );
      })}
      {props.showSma && <polyline className="cc-sma" points={avg.slice(0, vis).map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).filter(Boolean).join(' ')} />}
      {labels.map(({ l, at }, k) => (
        <g key={`l${k}`} className={`cc-level ${l.kind}`}>
          <line x1={0} x2={W} y1={y(l.price)} y2={y(l.price)} />
          <text x={W - 6} y={at} textAnchor="end">{l.label} {fmt(l.price)}</text>
        </g>
      ))}
      {(props.markers ?? []).filter((m) => m.i < vis).map((m, k) => {
        const c = candles[m.i];
        const below = m.kind === 'buy';
        const yy = below ? Math.min(H - 16, y(c.low) + 14) : Math.max(26, y(c.high) - 14);
        return (
          <g key={`m${k}`} className={`cc-mark ${m.kind}`}>
            {m.kind === 'note' ? <circle cx={x(m.i)} cy={y(c.high) - 10} r={4} /> : <path d={below ? `M${x(m.i)} ${yy - 10} l-6 8 h12 z` : `M${x(m.i)} ${yy + 10} l-6 -8 h12 z`} />}
            {m.label && <text x={Math.min(x(m.i), W - 4)} y={below ? yy + 12 : m.kind === 'note' ? y(c.high) - 18 : yy - 4} textAnchor={x(m.i) > W - 30 ? 'end' : 'middle'}>{m.label}</text>}
          </g>
        );
      })}
      {props.showRsi && <>
        <rect x={0} y={rsiTop} width={W} height={rsiH - 8} className="cc-rsi-bg" />
        <line x1={0} x2={W} y1={ry(70)} y2={ry(70)} className="cc-rsi-band" />
        <line x1={0} x2={W} y1={ry(30)} y2={ry(30)} className="cc-rsi-band" />
        <polyline className="cc-rsi" points={rs.slice(0, vis).map((v, i) => (v == null ? '' : `${x(i)},${ry(v)}`)).filter(Boolean).join(' ')} />
        <text x={6} y={rsiTop + 12} className="cc-rsi-label">RSI 14 · 70 / 30</text>
      </>}
      {vis < n && <line x1={x(vis - 1) + step / 2} x2={x(vis - 1) + step / 2} y1={0} y2={H} className="cc-now" />}
    </svg>
  );
}
