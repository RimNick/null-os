import { useEffect, useMemo, useRef, useState } from 'react';
import type { Candle, Headline } from '../../core/market/types';
import type { Fill } from '../../core/trading/types';
import type { TradeTier } from '../../core/scoring/tiers';
import { price as fmtPrice, qty as fmtQty, signedPct, simTime } from '../format';

export type ChartIndicators = { ema20: boolean; ema50: boolean; bollinger: boolean; volume: boolean };
export type ChartStyle = 'candles' | 'line';
export type ChartMarker = { id: string; time: number; kind: 'entry' | 'exit'; price: number; quantity: number; reason: Fill['reason']; tier?: TradeTier };
/** Horizontal reference lines: your average entry and protective orders. */
export type ChartLevel = { price: number; kind: 'avg' | 'stop' | 'target' | 'limit'; label: string };
/** Shaded time ranges (results recap: best / worst trade). */
export type ChartHighlight = { from: number; to: number; kind: 'best' | 'worst'; label: string };

function ema(values: number[], n: number) {
  const k = 2 / (n + 1);
  const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : out[i - 1] + k * (v - out[i - 1])));
  return out;
}

export function markersFromFills(fills: Fill[], symbol: string, exitTiers: Map<number, TradeTier>): ChartMarker[] {
  return fills
    .filter((f) => f.symbol === symbol)
    .map((f) => ({ id: f.id, time: f.time, kind: f.side === 'buy' ? 'entry' : 'exit', price: f.price, quantity: f.quantity, reason: f.reason, tier: f.side === 'sell' ? exitTiers.get(f.time) : undefined }));
}

/** Theme-aware colours, read from CSS custom properties so every theme recolours the chart. */
function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    up: v('--up', '#baff86'), down: v('--down', '#bd737b'), grid: v('--chart-grid', 'rgba(186,255,134,0.05)'),
    axis: v('--text-faint', '#66736b'), text: v('--text', '#e6ece8'), bg: v('--bg', '#090e0b'),
    gold: v('--gold', '#edca77'), amethyst: v('--amethyst', '#bd8aff'), silver: v('--silver', '#b5beb9'), emerald: v('--emerald', '#7fd89c'),
    crimson: v('--crimson', '#bd737b'), buy: v('--buy', v('--up', '#baff86')), sell: v('--sell', v('--down', '#bd737b')),
    mono: v('--font-mono', 'monospace'),
  };
}
type Palette = ReturnType<typeof palette>;
const tierColor = (p: Palette, t?: TradeTier) => (t ? ({ crimson: p.crimson, silver: p.silver, emerald: p.emerald, amethyst: p.amethyst, gold: p.gold } as const)[t] : p.sell);
const alpha = (c: string, a: number) => (c.startsWith('#') && c.length === 7 ? c + Math.round(a * 255).toString(16).padStart(2, '0') : c);

/**
 * Canvas candlestick / line chart (no third-party dependency). Draws only data passed in,
 * which the session restricts to revealed ticks. Static drawing stays on the canvas; short
 * animations (new fills, live price pulse) are DOM overlays so the canvas is not redrawn per frame.
 */
export function CandleChart(props: {
  candles: Candle[];
  timeframeSec: number;
  indicators: ChartIndicators;
  markers: ChartMarker[];
  headlines: Headline[];
  sessionOpen: number;
  flash?: { time: number; tier: TradeTier } | null;
  style?: ChartStyle;
  levels?: ChartLevel[];
  highlights?: ChartHighlight[];
  /** Results recap: fixed view, no live pulse, fit everything. */
  staticView?: boolean;
  reducedMotion?: boolean;
  themeKey?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [candleW, setCandleW] = useState(8);
  const [back, setBack] = useState(0); // candles scrolled back from the live edge
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  const drag = useRef<{ x: number; back: number } | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Array<ChartMarker & { born: number }>>([]);
  const style = props.style ?? 'candles';

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, e.contentRect.width), h: Math.max(160, e.contentRect.height) }));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  // New fills (after first render) get an entry animation.
  useEffect(() => {
    if (!seen.current) { seen.current = new Set(props.markers.map((m) => m.id)); return; }
    const add = props.markers.filter((m) => !seen.current!.has(m.id));
    if (!add.length) return;
    for (const m of add) seen.current.add(m.id);
    if (props.reducedMotion || props.staticView) return;
    const born = Date.now();
    setFresh((f) => [...f, ...add.map((m) => ({ ...m, born }))]);
    setBack(0);
    setTimeout(() => setFresh((f) => f.filter((x) => x.born !== born)), 1900);
  }, [props.markers, props.reducedMotion, props.staticView]);

  const axisW = 78;
  const axisH = 22;
  const plotW = size.w - axisW;
  const effW = props.staticView ? Math.max(2, Math.min(14, plotW / Math.max(10, props.candles.length))) : candleW;
  const count = Math.max(10, Math.floor(plotW / effW));
  const maxBack = Math.max(0, props.candles.length - count);
  const b = props.staticView ? 0 : Math.min(back, maxBack);
  const endIdx = props.candles.length - b;
  const offset = Math.max(0, endIdx - count);
  const data = useMemo(() => props.candles.slice(offset, endIdx), [props.candles, endIdx, offset]);

  const layout = useMemo(() => {
    if (!data.length) return null;
    const volH = props.indicators.volume ? (size.h - axisH) * 0.16 : 0;
    const priceH = size.h - axisH - volH - 14;
    let hi = -Infinity, lo = Infinity;
    for (const d of data) { hi = Math.max(hi, d.high); lo = Math.min(lo, d.low); }
    const pad = (hi - lo) * 0.1 || hi * 0.01;
    hi += pad; lo -= pad;
    const y = (p: number) => 10 + (1 - (p - lo) / (hi - lo)) * priceH;
    const x = (i: number) => i * effW + effW / 2;
    const tfMs = props.timeframeSec * 1000;
    const first = data[0].time;
    const idxOf = (t: number) => Math.floor((t - first) / tfMs);
    return { volH, priceH, hi, lo, y, x, tfMs, first, idxOf, invY: (py: number) => lo + (1 - (py - 10) / priceH) * (hi - lo) };
  }, [data, size, effW, props.indicators.volume, props.timeframeSec]);

  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    if (!layout) return;
    const P = palette();
    const { y, x, volH, tfMs, first, idxOf } = layout;
    const closes = props.candles.map((d) => d.close);
    const e20 = props.indicators.ema20 ? ema(closes, 20).slice(offset, offset + data.length) : null;
    const e50 = props.indicators.ema50 ? ema(closes, 50).slice(offset, offset + data.length) : null;
    const plotBottom = size.h - axisH;

    // highlights (behind everything)
    for (const h of props.highlights ?? []) {
      const i0 = Math.max(0, idxOf(h.from)), i1 = Math.min(data.length - 1, idxOf(h.to));
      if (i1 < 0 || i0 > data.length - 1) continue;
      const col = h.kind === 'best' ? P.up : P.down;
      ctx.fillStyle = alpha(col, 0.1);
      ctx.fillRect(x(i0) - effW / 2, 0, (i1 - i0 + 1) * effW, plotBottom);
      ctx.fillStyle = col;
      ctx.font = `600 10px ${P.mono}`;
      ctx.fillText(h.label.toUpperCase(), x(i0) - effW / 2 + 4, 16);
    }

    // grid + price axis
    ctx.font = `11px ${P.mono}`;
    ctx.textBaseline = 'middle';
    for (let g = 0; g <= 5; g++) {
      const p = layout.lo + ((layout.hi - layout.lo) * g) / 5;
      const yy = y(p);
      ctx.strokeStyle = P.grid;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.fillStyle = P.axis;
      ctx.fillText(fmtPrice(p), plotW + 8, yy);
    }
    ctx.textBaseline = 'alphabetic';
    const every = Math.max(1, Math.round(90 / effW));
    data.forEach((d, i) => {
      if ((i + offset) % every) return;
      ctx.strokeStyle = P.grid;
      ctx.beginPath(); ctx.moveTo(x(i), 0); ctx.lineTo(x(i), plotBottom); ctx.stroke();
      ctx.fillStyle = P.axis;
      ctx.fillText(simTime(d.time).slice(0, 5), x(i) - 14, size.h - 6);
    });
    // session open line
    const openIdx = data.findIndex((d) => d.time >= props.sessionOpen);
    if (openIdx > 0) {
      ctx.strokeStyle = alpha(P.gold, 0.4);
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x(openIdx) - effW / 2, 0); ctx.lineTo(x(openIdx) - effW / 2, plotBottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = alpha(P.gold, 0.75);
      ctx.font = `10px ${P.mono}`;
      const lx = x(openIdx) + 4 + 70 > plotW ? x(openIdx) - effW / 2 - 72 : x(openIdx) + 4;
      ctx.fillText('MATCH OPEN', lx, plotBottom - volH - 6);
    }
    // bollinger
    if (props.indicators.bollinger) {
      const bb = data.map((_, i) => {
        const gi = i + offset;
        const win = closes.slice(Math.max(0, gi - 19), gi + 1);
        const m = win.reduce((a, v) => a + v, 0) / win.length;
        const sd = Math.sqrt(win.reduce((a, v) => a + (v - m) ** 2, 0) / win.length);
        return { up: m + 2 * sd, lo: m - 2 * sd };
      });
      ctx.fillStyle = alpha(P.amethyst, 0.07);
      ctx.beginPath();
      bb.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v.up)) : ctx.moveTo(x(i), y(v.up))));
      for (let i = bb.length - 1; i >= 0; i--) ctx.lineTo(x(i), y(bb[i].lo));
      ctx.closePath(); ctx.fill();
    }
    // volume
    if (volH) {
      let vmax = 0;
      for (const d of data) vmax = Math.max(vmax, d.volume);
      data.forEach((d, i) => {
        const h = vmax > 0 ? (d.volume / vmax) * volH : 0;
        ctx.fillStyle = alpha(d.close >= d.open ? P.up : P.down, 0.22);
        ctx.fillRect(x(i) - effW * 0.35, plotBottom - h, effW * 0.7, h);
      });
    }
    // price
    if (style === 'line') {
      const last = data[data.length - 1];
      const col = last.close >= data[0].open ? P.up : P.down;
      const grad = ctx.createLinearGradient(0, 10, 0, plotBottom - volH);
      grad.addColorStop(0, alpha(col, 0.28)); grad.addColorStop(1, alpha(col, 0));
      ctx.beginPath();
      data.forEach((d, i) => (i ? ctx.lineTo(x(i), y(d.close)) : ctx.moveTo(x(i), y(d.close))));
      ctx.lineTo(x(data.length - 1), plotBottom - volH); ctx.lineTo(x(0), plotBottom - volH); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      ctx.beginPath();
      data.forEach((d, i) => (i ? ctx.lineTo(x(i), y(d.close)) : ctx.moveTo(x(i), y(d.close))));
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke(); ctx.lineWidth = 1;
    } else {
      const bw = Math.max(1, effW * 0.64);
      data.forEach((d, i) => {
        const up = d.close >= d.open;
        const col = up ? P.up : P.down;
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(x(i), y(d.high)); ctx.lineTo(x(i), y(d.low)); ctx.stroke();
        const top = y(Math.max(d.open, d.close));
        const h = Math.max(1, Math.abs(y(d.open) - y(d.close)));
        if (up && bw >= 4) {
          // hollow-bodied up candles read better on dark backgrounds
          ctx.fillStyle = alpha(col, 0.22);
          ctx.fillRect(x(i) - bw / 2, top, bw, h);
          ctx.strokeRect(x(i) - bw / 2 + 0.5, top + 0.5, bw - 1, Math.max(0, h - 1));
        } else {
          ctx.fillStyle = col;
          ctx.fillRect(x(i) - bw / 2, top, bw, h);
        }
      });
    }
    const line = (vals: number[] | null, color: string) => {
      if (!vals) return;
      ctx.strokeStyle = color; ctx.lineWidth = 1.3;
      ctx.beginPath();
      vals.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
      ctx.stroke(); ctx.lineWidth = 1;
    };
    line(e20, P.gold);
    line(e50, P.amethyst);
    // event markers (neutral silver, identical for every story)
    for (const h of props.headlines) {
      if (h.time < first) continue;
      const i = Math.min(data.length - 1, Math.floor((h.time - first) / tfMs));
      ctx.strokeStyle = alpha(P.silver, 0.3);
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x(i), 22); ctx.lineTo(x(i), plotBottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = P.silver;
      ctx.beginPath(); ctx.moveTo(x(i), 24); ctx.lineTo(x(i) + 5, 30); ctx.lineTo(x(i), 36); ctx.lineTo(x(i) - 5, 30); ctx.closePath(); ctx.fill();
    }
    // reference levels: average entry, stop, target, resting limit
    ctx.font = `10px ${P.mono}`;
    ctx.textBaseline = 'middle';
    for (const lv of props.levels ?? []) {
      if (lv.price < layout.lo || lv.price > layout.hi) continue;
      const col = lv.kind === 'avg' ? P.text : lv.kind === 'stop' ? P.down : lv.kind === 'target' ? P.up : P.gold;
      const yy = y(lv.price);
      ctx.strokeStyle = alpha(col, lv.kind === 'avg' ? 0.55 : 0.7);
      ctx.setLineDash(lv.kind === 'avg' ? [6, 3] : [3, 3]);
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.setLineDash([]);
      const tw = ctx.measureText(lv.label).width + 10;
      ctx.fillStyle = alpha(P.bg, 0.85);
      ctx.fillRect(plotW - tw - 6, yy - 8, tw, 16);
      ctx.strokeStyle = alpha(col, 0.7);
      ctx.strokeRect(plotW - tw - 6 + 0.5, yy - 7.5, tw - 1, 15);
      ctx.fillStyle = col;
      ctx.fillText(lv.label, plotW - tw - 1, yy);
    }
    // trade markers: B (buy) below the fill, S (sell) above it, coloured by tier on exits
    for (const m of props.markers) {
      if (m.time < first) continue;
      const i = Math.floor((m.time - first) / tfMs);
      if (i > data.length - 1) continue;
      const xx = x(i), yy = y(m.price);
      const buy = m.kind === 'entry';
      const col = buy ? P.buy : tierColor(P, m.tier);
      ctx.fillStyle = col;
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (buy) { ctx.moveTo(xx, yy + 3); ctx.lineTo(xx + 5, yy + 10); ctx.lineTo(xx - 5, yy + 10); }
      else { ctx.moveTo(xx, yy - 3); ctx.lineTo(xx + 5, yy - 10); ctx.lineTo(xx - 5, yy - 10); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      const by = buy ? yy + 18 : yy - 18;
      ctx.beginPath(); ctx.arc(xx, by, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = P.bg;
      ctx.font = `700 9px ${P.mono}`;
      ctx.textAlign = 'center';
      ctx.fillText(buy ? 'B' : m.reason === 'stop_loss' ? 'SL' : m.reason === 'take_profit' ? 'TP' : 'S', xx, by + 0.5);
      ctx.textAlign = 'left';
    }
    // last price tag + line
    const last = data[data.length - 1];
    const lastCol = last.close >= last.open ? P.up : P.down;
    ctx.strokeStyle = alpha(lastCol, 0.45);
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(0, y(last.close)); ctx.lineTo(plotW, y(last.close)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = lastCol;
    ctx.fillRect(plotW + 2, y(last.close) - 9, axisW - 4, 18);
    ctx.fillStyle = P.bg;
    ctx.font = `600 11px ${P.mono}`;
    ctx.fillText(fmtPrice(last.close), plotW + 8, y(last.close));
    // crosshair
    if (hover && data[hover.i]) {
      ctx.strokeStyle = alpha(P.text, 0.22);
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x(hover.i), 0); ctx.lineTo(x(hover.i), plotBottom); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, hover.y); ctx.lineTo(plotW, hover.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = alpha(P.text, 0.9);
      ctx.fillRect(plotW + 2, hover.y - 9, axisW - 4, 18);
      ctx.fillStyle = P.bg;
      ctx.font = `11px ${P.mono}`;
      ctx.fillText(fmtPrice(layout.invY(hover.y)), plotW + 8, hover.y);
      const tl = simTime(data[hover.i].time).slice(0, 5);
      ctx.fillStyle = alpha(P.text, 0.9);
      ctx.fillRect(x(hover.i) - 22, plotBottom + 2, 44, axisH - 4);
      ctx.fillStyle = P.bg;
      ctx.fillText(tl, x(hover.i) - 16, plotBottom + axisH / 2);
    }
  }, [data, layout, size, effW, props.indicators, props.markers, props.headlines, hover, props.candles, props.sessionOpen, props.levels, props.highlights, style, offset, props.themeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoverCandle = hover !== null ? data[hover.i] : data[data.length - 1];
  const hoverMarker = hover && layout ? props.markers.find((m) => m.time >= layout.first && layout.idxOf(m.time) === hover.i) : undefined;
  const lastPt = layout && data.length ? { x: layout.x(data.length - 1), y: layout.y(data[data.length - 1].close), up: data[data.length - 1].close >= data[data.length - 1].open } : null;
  const prevClose = data.length > 1 ? data[data.length - 2].close : null;

  return (
    <div
      ref={wrap}
      className="chart-wrap"
      data-testid="chart"
      onWheel={(e) => { if (!props.staticView) setCandleW((w) => Math.max(3, Math.min(28, w + (e.deltaY < 0 ? 1 : -1)))); }}
      onMouseDown={(e) => { if (!props.staticView) drag.current = { x: e.clientX, back: b }; }}
      onMouseUp={() => { drag.current = null; }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (drag.current) {
          const d = Math.round((e.clientX - drag.current.x) / effW);
          setBack(Math.max(0, Math.min(maxBack, drag.current.back + d)));
        }
        const i = Math.floor((e.clientX - r.left) / effW);
        const py = e.clientY - r.top;
        setHover(i >= 0 && i < data.length && e.clientX - r.left < plotW ? { i, y: py } : null);
      }}
      onMouseLeave={() => { setHover(null); drag.current = null; }}
      onDoubleClick={() => setBack(0)}
    >
      <canvas ref={canvas} style={{ width: size.w, height: size.h }} />
      {hoverCandle && (!props.staticView || hover) && (
        <div className="chart-ohlc mono">
          <span className="faint">{simTime(hoverCandle.time)}</span> O <b>{fmtPrice(hoverCandle.open)}</b> H <b>{fmtPrice(hoverCandle.high)}</b> L <b>{fmtPrice(hoverCandle.low)}</b> C <b className={hoverCandle.close >= hoverCandle.open ? 'up' : 'down'}>{fmtPrice(hoverCandle.close)}</b>
          {hover === null && prevClose !== null && <span className={hoverCandle.close >= prevClose ? 'up' : 'down'}> {signedPct(hoverCandle.close / prevClose - 1)}</span>}
        </div>
      )}
      {hoverMarker && hover && layout && (
        <div className="chart-tip mono" style={{ left: Math.max(4, Math.min(plotW - 180, layout.x(hover.i) + 12)), top: Math.max(8, layout.y(hoverMarker.price) - 44) }}>
          <b className={hoverMarker.kind === 'entry' ? 'buy-c' : 'sell-c'}>{hoverMarker.kind === 'entry' ? 'BUY' : hoverMarker.reason === 'stop_loss' ? 'STOP-LOSS' : hoverMarker.reason === 'take_profit' ? 'TAKE-PROFIT' : hoverMarker.reason === 'settlement' ? 'SETTLED' : 'SELL'}</b> {fmtQty(hoverMarker.quantity)} @ {fmtPrice(hoverMarker.price)}
          <div className="faint">{simTime(hoverMarker.time)}{hoverMarker.tier ? ` · ${hoverMarker.tier} tier` : ''}</div>
        </div>
      )}
      {!props.staticView && lastPt && b === 0 && !props.reducedMotion && (
        <span className={`chart-live ${lastPt.up ? 'up' : 'down'}`} style={{ left: lastPt.x, top: lastPt.y }} aria-hidden />
      )}
      {layout && fresh.map((f) => {
        if (f.time < layout.first) return null;
        const i = Math.min(data.length - 1, layout.idxOf(f.time));
        const buy = f.kind === 'entry';
        return (
          <div key={f.id} className={`chart-fill-fx ${buy ? 'buy' : 'sell'} ${layout.x(i) > plotW - 230 ? 'flip' : ''}`} style={{ left: layout.x(i), top: layout.y(f.price) }} aria-hidden>
            <span className="ring" /><span className="ring r2" />
            <span className="sweep" style={{ width: plotW }} />
            <span className="fx-label mono">{buy ? 'BUY' : 'SELL'} {fmtQty(f.quantity)} @ {fmtPrice(f.price)}</span>
          </div>
        );
      })}
      {b > 0 && <button className="btn small chart-live-btn" onClick={() => setBack(0)}>Live ›</button>}
      {props.flash && <div key={props.flash.time} className={`chart-flash tier-${props.flash.tier}`} />}
    </div>
  );
}
