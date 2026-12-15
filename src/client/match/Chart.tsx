import { useEffect, useRef, useState } from 'react';
import type { Candle, Headline } from '../../core/market/types';
import type { Fill } from '../../core/trading/types';
import type { TradeTier } from '../../core/scoring/tiers';
import { price as fmtPrice, simTime } from '../format';

export type ChartIndicators = { ema20: boolean; ema50: boolean; bollinger: boolean; volume: boolean };
export type ChartMarker = { time: number; kind: 'entry' | 'exit'; price: number; tier?: TradeTier };

const TIER_COLOR: Record<TradeTier, string> = { crimson: '#bd737b', silver: '#b5beb9', emerald: '#7fd89c', amethyst: '#bd8aff', gold: '#edca77' };

function ema(values: number[], n: number) {
  const k = 2 / (n + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : out[i - 1] + k * (v - out[i - 1])));
  return out;
}

export function markersFromFills(fills: Fill[], symbol: string, exitTiers: Map<number, TradeTier>): ChartMarker[] {
  return fills
    .filter((f) => f.symbol === symbol)
    .map((f) => ({ time: f.time, kind: f.side === 'buy' ? 'entry' : 'exit', price: f.price, tier: f.side === 'sell' ? exitTiers.get(f.time) : undefined }));
}

/**
 * Lightweight canvas candlestick chart (no third-party dependency).
 * Draws only data passed in, which the session restricts to revealed ticks.
 */
export function CandleChart(props: {
  candles: Candle[];
  timeframeSec: number;
  indicators: ChartIndicators;
  markers: ChartMarker[];
  headlines: Headline[];
  sessionOpen: number;
  flash?: { time: number; tier: TradeTier } | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [candleW, setCandleW] = useState(8);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, e.contentRect.width), h: Math.max(160, e.contentRect.height) }));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  const axisW = 74;
  const axisH = 22;
  const plotW = size.w - axisW;
  const count = Math.max(10, Math.floor(plotW / candleW));
  const data = props.candles.slice(-count);
  const hoverCandle = hover !== null ? data[hover] : data[data.length - 1];

  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    if (!data.length) return;
    const volH = props.indicators.volume ? (size.h - axisH) * 0.16 : 0;
    const priceH = size.h - axisH - volH - 8;
    const closes = props.candles.map((d) => d.close);
    const offset = props.candles.length - data.length;
    const e20 = props.indicators.ema20 ? ema(closes, 20).slice(offset) : null;
    const e50 = props.indicators.ema50 ? ema(closes, 50).slice(offset) : null;
    let bb: { up: number; lo: number }[] | null = null;
    if (props.indicators.bollinger) {
      bb = data.map((_, i) => {
        const gi = i + offset;
        const win = closes.slice(Math.max(0, gi - 19), gi + 1);
        const m = win.reduce((a, b) => a + b, 0) / win.length;
        const sd = Math.sqrt(win.reduce((a, b) => a + (b - m) ** 2, 0) / win.length);
        return { up: m + 2 * sd, lo: m - 2 * sd };
      });
    }
    let hi = -Infinity, lo = Infinity;
    for (const d of data) { hi = Math.max(hi, d.high); lo = Math.min(lo, d.low); }
    if (bb) for (const b of bb) { hi = Math.max(hi, b.up); lo = Math.min(lo, b.lo); }
    const pad = (hi - lo) * 0.08 || hi * 0.01;
    hi += pad; lo -= pad;
    const y = (p: number) => 8 + (1 - (p - lo) / (hi - lo)) * priceH;
    const x = (i: number) => i * candleW + candleW / 2;

    // grid + price axis
    ctx.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--font-mono');
    ctx.textBaseline = 'middle';
    for (let g = 0; g <= 5; g++) {
      const p = lo + ((hi - lo) * g) / 5;
      const yy = y(p);
      ctx.strokeStyle = 'rgba(186,255,134,0.05)';
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.fillStyle = '#66736b';
      ctx.fillText(fmtPrice(p), plotW + 8, yy);
    }
    // time axis
    ctx.textBaseline = 'alphabetic';
    const every = Math.max(1, Math.round(90 / candleW));
    data.forEach((d, i) => {
      if (i % every) return;
      ctx.fillStyle = '#66736b';
      ctx.fillText(simTime(d.time).slice(0, 5), x(i) - 14, size.h - 6);
    });
    // session open line
    const tfMs = props.timeframeSec * 1000;
    const openIdx = data.findIndex((d) => d.time >= props.sessionOpen);
    if (openIdx > 0) {
      ctx.strokeStyle = 'rgba(237,202,119,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x(openIdx) - candleW / 2, 0); ctx.lineTo(x(openIdx) - candleW / 2, size.h - axisH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(237,202,119,0.7)';
      ctx.fillText('MATCH OPEN', x(openIdx) + 4, size.h - axisH - volH - 6);
    }
    // bollinger
    if (bb) {
      ctx.fillStyle = 'rgba(189,138,255,0.06)';
      ctx.beginPath();
      bb.forEach((b, i) => (i ? ctx.lineTo(x(i), y(b.up)) : ctx.moveTo(x(i), y(b.up))));
      for (let i = bb.length - 1; i >= 0; i--) ctx.lineTo(x(i), y(bb[i].lo));
      ctx.closePath(); ctx.fill();
    }
    // volume
    if (volH) {
      const vmax = Math.max(...data.map((d) => d.volume));
      data.forEach((d, i) => {
        const h = (d.volume / vmax) * volH;
        ctx.fillStyle = d.close >= d.open ? 'rgba(186,255,134,0.18)' : 'rgba(189,115,123,0.2)';
        ctx.fillRect(x(i) - candleW * 0.35, size.h - axisH - h, candleW * 0.7, h);
      });
    }
    // candles
    data.forEach((d, i) => {
      const up = d.close >= d.open;
      ctx.strokeStyle = ctx.fillStyle = up ? '#baff86' : '#bd737b';
      ctx.beginPath(); ctx.moveTo(x(i), y(d.high)); ctx.lineTo(x(i), y(d.low)); ctx.stroke();
      const top = y(Math.max(d.open, d.close));
      const h = Math.max(1, Math.abs(y(d.open) - y(d.close)));
      const bw = Math.max(1, candleW * 0.62);
      if (up) ctx.fillRect(x(i) - bw / 2, top, bw, h);
      else ctx.fillRect(x(i) - bw / 2, top, bw, h);
    });
    const line = (vals: number[] | null, color: string) => {
      if (!vals) return;
      ctx.strokeStyle = color; ctx.lineWidth = 1.2;
      ctx.beginPath();
      vals.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
      ctx.stroke(); ctx.lineWidth = 1;
    };
    line(e20, '#edca77');
    line(e50, '#bd8aff');
    // event markers (neutral silver, identical for every story)
    const first = data[0].time;
    for (const h of props.headlines) {
      if (h.time < first) continue;
      const i = Math.min(data.length - 1, Math.floor((h.time - first) / tfMs));
      ctx.strokeStyle = 'rgba(181,190,185,0.28)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x(i), 22); ctx.lineTo(x(i), size.h - axisH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#b5beb9';
      ctx.beginPath(); ctx.moveTo(x(i), 24); ctx.lineTo(x(i) + 5, 30); ctx.lineTo(x(i), 36); ctx.lineTo(x(i) - 5, 30); ctx.closePath(); ctx.fill();
    }
    // trade markers
    for (const m of props.markers) {
      if (m.time < first) continue;
      const i = Math.min(data.length - 1, Math.floor((m.time - first) / tfMs));
      const yy = y(m.price);
      const color = m.kind === 'entry' ? '#baff86' : m.tier ? TIER_COLOR[m.tier] : '#b5beb9';
      ctx.fillStyle = color;
      ctx.strokeStyle = '#090e0b';
      ctx.beginPath();
      if (m.kind === 'entry') { ctx.moveTo(x(i), yy + 4); ctx.lineTo(x(i) + 6, yy + 13); ctx.lineTo(x(i) - 6, yy + 13); }
      else { ctx.moveTo(x(i), yy - 4); ctx.lineTo(x(i) + 6, yy - 13); ctx.lineTo(x(i) - 6, yy - 13); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // last price tag
    const last = data[data.length - 1];
    ctx.fillStyle = last.close >= last.open ? '#baff86' : '#bd737b';
    ctx.fillRect(plotW + 2, y(last.close) - 9, axisW - 4, 18);
    ctx.fillStyle = '#090e0b';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmtPrice(last.close), plotW + 8, y(last.close));
    ctx.strokeStyle = 'rgba(186,255,134,0.25)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(0, y(last.close)); ctx.lineTo(plotW, y(last.close)); ctx.stroke();
    ctx.setLineDash([]);
    if (hover !== null && data[hover]) {
      ctx.strokeStyle = 'rgba(230,236,232,0.18)';
      ctx.beginPath(); ctx.moveTo(x(hover), 0); ctx.lineTo(x(hover), size.h - axisH); ctx.stroke();
    }
  }, [data, size, candleW, props.indicators, props.markers, props.headlines, hover, props.candles, props.sessionOpen, props.timeframeSec]);

  return (
    <div
      ref={wrap}
      className="chart-wrap"
      onWheel={(e) => setCandleW((w) => Math.max(3, Math.min(24, w + (e.deltaY < 0 ? 1 : -1))))}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const i = Math.floor((e.clientX - r.left) / candleW);
        setHover(i >= 0 && i < data.length ? i : null);
      }}
      onMouseLeave={() => setHover(null)}
    >
      <canvas ref={canvas} style={{ width: size.w, height: size.h }} />
      {hoverCandle && (
        <div className="chart-ohlc mono">
          <span className="faint">{simTime(hoverCandle.time)}</span> O <b>{fmtPrice(hoverCandle.open)}</b> H <b>{fmtPrice(hoverCandle.high)}</b> L <b>{fmtPrice(hoverCandle.low)}</b> C <b>{fmtPrice(hoverCandle.close)}</b>
        </div>
      )}
      {props.flash && <div key={props.flash.time} className={`chart-flash tier-${props.flash.tier}`} />}
    </div>
  );
}
