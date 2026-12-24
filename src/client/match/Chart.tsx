import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Candle, Headline } from '../../core/market/types';
import { isEntry, type Fill } from '../../core/trading/types';
import { fillLabel, fillMark } from './tradeWords';
import type { TradeTier } from '../../core/scoring/tiers';
import { price as fmtPrice, qty as fmtQty, signedPct, signedUsd, simTime, upDown } from '../format';
import { RollNum } from './fx';
import { earnRank, type Climb, type Earn } from './climb';
import { CityScene } from '../components/lobbyArt';
import { ExitGrips, type ChartExits, type ChartScale } from './ExitGrips';
import { isAbove, type ExitKind } from './exits';
import { Drama, face, heatOf, moodOf, shattered, type Player, type RivalMark } from './chartScene';

export type ChartIndicators = { ema20: boolean; ema50: boolean; bollinger: boolean; volume: boolean };
export type ChartStyle = 'candles' | 'line';
export type ChartMarker = { id: string; time: number; kind: 'entry' | 'exit'; price: number; quantity: number; reason: Fill['reason']; tier?: TradeTier; short?: true };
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
    .map((f) => ({ id: f.id, time: f.time, kind: isEntry(f) ? 'entry' : 'exit', price: f.price, quantity: f.quantity, reason: f.reason, tier: isEntry(f) ? undefined : exitTiers.get(f.time), short: f.short }));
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
const earnColor = (p: Palette, e: Earn) => ({ loss: p.down, even: p.silver, green: p.up, teal: p.emerald, purple: p.amethyst, gold: p.gold })[e];
const alpha = (c: string, a: number) => (c.startsWith('#') && c.length === 7 ? c + Math.round(a * 255).toString(16).padStart(2, '0') : c);

/** Between two #rrggbb colours; anything else falls back to the nearer one. */
function mix(a: string, b: string, k: number): string {
  const t = Math.max(0, Math.min(1, k));
  if (![a, b].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return t < 0.5 ? a : b;
  const at = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** Ease out with a small overshoot, for things that pop in. */
const easeBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Round price steps (1, 2, 2.5 or 5 times a power of ten) so the axis reads 82,000 / 82,500 instead of 81,937.4. */
function priceStep(range: number, lines: number) {
  const raw = range / Math.max(1, lines);
  const mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
}

/** What is on screen right now. It chases the real data, so prices glide between ticks instead of jumping. */
type View = { lo: number; hi: number; close: number; high: number; low: number; vol: number; shift: number; /** Free space above the prices. */ top: number; /** See heatOf. */ heat: number };
const SMOOTH_MS = 90;
/** Free space right of the newest candle, so its marker and price dot are never cut off. */
const EDGE = 16;
/** Row above the prices for the open/high/low/close line, so candles never run under it. */
const TOP_ROW = 34;
/** Height kept free above the price for the live profit number. */
const CLIMB_ROOM = 88;
const REVEAL_MS = 420;
const POP_MS = 420;

/**
 * Canvas candlestick / line chart (no third-party dependency). Draws only data passed in,
 * which the session restricts to revealed ticks. 0.3.29: the live candle, the price scale and the
 * arrival of a new candle are eased on the canvas (about 0.3 s behind at most, never ahead of the data);
 * the frame loop stops as soon as everything has settled. Fill effects are DOM overlays pinned to the canvas.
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
  /** The open trade on this coin (or the one just sold): its line glows from the entry and carries the live profit. */
  climb?: Climb | null;
  /** The match look: big candles over a dim city, fire and cracks on big moves. Everywhere else keeps the plain chart. */
  big?: boolean;
  /** Fire, sparks, breaking candles and the jolt. Off with the big-effects setting; the colours stay. */
  effects?: boolean;
  /** Other players' trades on this coin, already held back by the caller. */
  rivals?: RivalMark[];
  /** Extra space to keep free at the top, for a news banner lying over the chart (match look only). */
  headroom?: number;
  /** Your portrait, for your own trades (match look only). */
  me?: string;
  /** Your open trade's exits, when you may set them by hand on the chart. */
  exits?: ChartExits | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [zoom, setCandleW] = useState(0); // 0 = the usual size for this chart
  const big = !!props.big && !props.staticView;
  const [back, setBack] = useState(0); // candles scrolled back from the live edge
  const [hover, setHover] = useState<{ i: number; y: number } | null>(null);
  const drag = useRef<{ x: number; back: number } | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Array<ChartMarker & { born: number }>>([]);
  const style = props.style ?? 'candles';
  const freshRef = useRef(fresh);
  freshRef.current = fresh;
  const view = useRef<View | null>(null);
  const series = useRef<{ tf: number; time: number; open: number } | null>(null);
  const revealAt = useRef(0);
  /** When each marker and price level first appeared (0 = was already there, so no entrance). */
  const born = useRef(new Map<string, number>());
  const raf = useRef(0);
  const drama = useRef<Drama | null>(null);
  const lastFrame = useRef(0);
  const liveDot = useRef<HTMLSpanElement>(null);
  const climbEl = useRef<HTMLDivElement>(null);
  const fxEls = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  /** The scale as last drawn, and what is pinned to it (ExitGrips). */
  const scale = useRef<ChartScale | null>(null);
  const follow = useRef<(() => void) | null>(null);
  const [pull, setPull] = useState<ExitKind | null>(null);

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

  const wide = big && size.w > 1300;
  const TOP = TOP_ROW + (big ? props.headroom ?? 0 : 0);
  const axisW = wide ? 112 : 78;
  const axisH = wide ? 30 : 22;
  const plotW = size.w - axisW;
  const usualW = big ? Math.max(9, Math.min(24, Math.round(plotW / 112))) : 8;
  const candleW = zoom || usualW;
  /** The match look leaves open space ahead of the live price, so it has somewhere to go. */
  const edge = big ? Math.max(EDGE, Math.round(plotW * 0.085)) : EDGE;
  const effW = props.staticView ? Math.max(2, Math.min(14, (plotW - edge) / Math.max(10, props.candles.length))) : candleW;
  const count = Math.max(10, Math.floor((plotW - edge) / effW));
  const maxBack = Math.max(0, props.candles.length - count);
  const b = props.staticView ? 0 : Math.min(back, maxBack);
  const endIdx = props.candles.length - b;
  const offset = Math.max(0, endIdx - count);
  const data = useMemo(() => props.candles.slice(offset, endIdx), [props.candles, endIdx, offset]);

  const heat = big && b === 0 && style !== 'line' ? heatOf(props.candles) : 0;
  const mood = moodOf(heat);
  const climbing = !!props.climb && props.climb.pnl >= 0 && b === 0;
  const losing = big && !!props.climb && !climbing && b === 0;
  const exits = b === 0 && !props.staticView ? props.exits ?? null : null;
  const exitHi = Math.max(exits?.target ?? 0, exits?.stop ?? 0), exitLo = Math.min(exits?.target ?? Infinity, exits?.stop ?? Infinity);
  /** Which way an exit is being pulled: the chart opens up there so it has somewhere to go. */
  const reach = exits && pull ? (isAbove(pull, exits.short) ? 1 : -1) : 0;
  const layout = useMemo(() => {
    if (!data.length) return null;
    const volH = props.indicators.volume ? (size.h - axisH) * (big ? 0.1 : 0.16) : 0;
    const priceH = size.h - axisH - volH - TOP - 6;
    let hi = -Infinity, lo = Infinity;
    for (const d of data) { hi = Math.max(hi, d.high); lo = Math.min(lo, d.low); }
    const pad = (hi - lo) * 0.1 || hi * 0.01;
    hi += pad; lo -= pad;
    // Your exits stay in sight, unless they are so far off that the candles would shrink to nothing.
    const span = hi - lo;
    if (exitHi > hi) hi = Math.min(exitHi + span * 0.08, hi + span * 0.7);
    if (exitLo < lo) lo = Math.max(exitLo - span * 0.08, lo - span * 0.7);
    if (reach > 0) hi += span * 0.45; else if (reach < 0) lo -= span * 0.45;
    // Keep room above the price for the live profit while a trade is up.
    if (climbing) { const f = (wide ? 150 : CLIMB_ROOM) / priceH; hi = Math.max(hi, (data[data.length - 1].close - f * lo) / (1 - f)); }
    // The same below the price while it is down, so the loss keeps its place under the candles.
    else if (losing) { const f = (wide ? 130 : 76) / priceH; lo = Math.min(lo, (data[data.length - 1].close - f * hi) / (1 - f)); }
    const y = (p: number) => TOP + (1 - (p - lo) / (hi - lo)) * priceH;
    const x = (i: number) => i * effW + effW / 2;
    const tfMs = props.timeframeSec * 1000;
    const first = data[0].time;
    const idxOf = (t: number) => Math.floor((t - first) / tfMs);
    return { top: TOP, volH, priceH, hi, lo, y, x, tfMs, first, idxOf, invY: (py: number) => lo + (1 - (py - TOP) / priceH) * (hi - lo) };
  }, [data, size, effW, props.indicators.volume, props.timeframeSec, climbing, losing, big, wide, axisH, TOP, exitHi, exitLo, reach]);

  useLayoutEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(size.w * dpr), ch = Math.round(size.h * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const ctx = c.getContext('2d')!;
    cancelAnimationFrame(raf.current); raf.current = 0;
    if (!layout) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch); return; }
    const P = palette();
    const { volH, priceH, tfMs, first, idxOf } = layout;
    const closes = props.candles.map((d) => d.close);
    const e20 = props.indicators.ema20 ? ema(closes, 20).slice(offset, offset + data.length) : null;
    const e50 = props.indicators.ema50 ? ema(closes, 50).slice(offset, offset + data.length) : null;
    const bb = props.indicators.bollinger ? data.map((_, i) => {
      const gi = i + offset;
      const win = closes.slice(Math.max(0, gi - 19), gi + 1);
      const m = win.reduce((a, v) => a + v, 0) / win.length;
      const sd = Math.sqrt(win.reduce((a, v) => a + (v - m) ** 2, 0) / win.length);
      return { up: m + 2 * sd, lo: m - 2 * sd };
    }) : null;
    let vmax = 0;
    if (volH) for (const d of data) vmax = Math.max(vmax, d.volume);
    const plotBottom = size.h - axisH;
    const animate = !props.staticView && !props.reducedMotion;

    // ---- where the picture should end up, and where it starts from
    const real = data[data.length - 1];
    const target: View = { lo: layout.lo, hi: layout.hi, close: real.close, high: real.high, low: real.low, vol: real.volume, shift: 0, top: TOP, heat };
    const was = series.current;
    const kept = was && was.tf === props.timeframeSec ? props.candles.find((d) => d.time === was.time) : undefined;
    // A different coin or candle size: start fresh instead of gliding between unrelated prices.
    const restart = !view.current || !was || !kept || Math.abs(kept.open / was.open - 1) > 1e-6;
    const newest = props.candles[props.candles.length - 1];
    if (!animate || restart) {
      view.current = { ...target };
      if (restart) { drama.current?.clear(); born.current.clear(); revealAt.current = animate ? performance.now() : 0; }
    } else if (b === 0 && newest.time > was!.time) {
      const added = Math.round((newest.time - was!.time) / tfMs);
      // The window only slides once the plot is full; before that a new candle just appears on the right.
      view.current!.shift = data.length >= count ? Math.min(3, added) * effW + Math.min(effW, view.current!.shift) : 0;
      view.current!.close = view.current!.high = view.current!.low = real.open;
      view.current!.vol = 0;
    } else if (b !== 0) Object.assign(view.current!, { close: real.close, high: real.high, low: real.low, vol: real.volume, shift: 0 });
    series.current = { tf: props.timeframeSec, time: newest.time, open: newest.open };
    const stamp = (key: string) => { if (!born.current.has(key)) born.current.set(key, restart || !animate ? 0 : performance.now()); };
    const levels = props.levels ?? [];
    levels.forEach((lv) => stamp(`${lv.kind}:${lv.price}`));
    props.markers.forEach((m) => stamp(m.id));

    const redraw = () => { if (!raf.current) raf.current = requestAnimationFrame(frame); };
    const sec = () => (animate ? performance.now() / 1000 : 1);
    /** Match look: the past fades back, the newest candles are at full strength. */
    const fade = (i: number) => (big ? 0.4 + 0.6 * Math.min(1, Math.max(0, (i / Math.max(1, data.length - 1) - 0.1) / 0.62)) : 1);
    const draw = (now: number) => {
    const V = view.current!;
    const TOP = V.top, heat = V.heat, priceH = layout.priceH + layout.top - TOP;
    // Green ground, warming to gold in a rocket and turning red in a fall, without a jump in between.
    const tone = heat < 0 ? mix(P.up, P.down, -heat / 0.5) : mix(P.up, P.gold, (heat - 0.5) / 0.45);
    const age = (key: string, ms: number) => { const t0 = born.current.get(key) ?? 0; return t0 ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1; };
    const reveal = revealAt.current ? Math.min(1, Math.max(0, (now - revealAt.current) / REVEAL_MS)) : 1;
    const y = (p: number) => TOP + (1 - (p - V.lo) / (V.hi - V.lo)) * priceH;
    const x = (i: number) => i * effW + Math.floor(effW / 2) + 0.5 + V.shift;
    const shown = data.slice(0, -1).concat({ ...real, close: V.close, high: Math.max(V.high, V.close, real.open), low: Math.min(V.low, V.close, real.open), volume: V.vol });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const [jx, jy] = big && animate && drama.current ? drama.current.shake() : [0, 0];
    ctx.setTransform(dpr, 0, 0, dpr, jx * dpr, jy * dpr);
    ctx.globalAlpha = 1;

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

    if (big && style !== 'line') {
      // Light spilling from the live price, over the scale too so it has no edge.
      const lx = x(data.length - 1), ly = y(V.close), rad = priceH * (0.3 + 0.28 * Math.abs(heat));
      const spill = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
      spill.addColorStop(0, alpha(tone, 0.26 + 0.16 * Math.max(0, heat))); spill.addColorStop(0.4, alpha(tone, 0.09)); spill.addColorStop(1, alpha(tone, 0));
      ctx.fillStyle = spill; ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
    }
    /** Carries a fill on past the live price, thinning out to nothing at the scale. */
    const trail = (from: number, a: number, z: number) => {
      const steps = 32, x0 = Math.round(from), len = plotW - x0;
      for (let k = 0; k < steps; k++) { const sx = x0 + Math.round((len * k) / steps), ex = x0 + Math.round((len * (k + 1)) / steps); ctx.globalAlpha = (1 - (k + 0.5) / steps) ** 2; ctx.fillRect(sx, Math.min(a, z), ex - sx, Math.abs(z - a)); }
      ctx.globalAlpha = 1;
    };
    // grid + price axis: round prices that travel with the scale
    ctx.font = `${wide ? 14 : 11}px ${P.mono}`;
    ctx.textBaseline = 'middle';
    const tagY = y(V.close);
    const step = priceStep(V.hi - V.lo, priceH / (big ? 130 : 84));
    for (let p = Math.ceil(V.lo / step) * step; p <= V.hi; p += step) {
      const yy = Math.round(y(p)) + 0.5;
      if (yy < 8 || yy > plotBottom - volH - 4) continue;
      ctx.strokeStyle = P.grid;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      if (Math.abs(yy - tagY) < (wide ? 28 : 17) + (exits ? 24 : 0)) continue; // clear of the live price and the tabs on it
      ctx.fillStyle = P.axis;
      ctx.fillText(fmtPrice(p), plotW + 10, yy);
    }
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, plotW, size.h); ctx.clip();
    // time axis: whole times (12:00, 12:15) that stay put as candles arrive
    const tfMin = props.timeframeSec / 60;
    const everyMin = [5, 10, 15, 30, 60, 120, 240, 480].find((m) => m >= tfMin && m % tfMin === 0 && (m / tfMin) * effW >= (wide ? 190 : 84)) ?? 1440;
    const every = Math.max(1, Math.round(everyMin / tfMin));
    ctx.textAlign = 'center';
    data.forEach((d, i) => {
      const slot = Math.floor(d.time / tfMs);
      if (slot % every) return;
      if (!big) { ctx.strokeStyle = P.grid; ctx.beginPath(); ctx.moveTo(x(i), 0); ctx.lineTo(x(i), plotBottom); ctx.stroke(); }
      ctx.fillStyle = P.axis;
      if (x(i) > 20 && x(i) < plotW - 20) ctx.fillText(simTime(slot * tfMs).slice(0, 5), x(i), size.h - (wide ? 10 : 7));
    });
    ctx.textAlign = 'left';
    ctx.restore();
    ctx.save();
    // Everything on the plot is clipped to it; a new coin wipes in from the left.
    ctx.beginPath(); ctx.rect(0, 0, plotW * easeOut(reveal), plotBottom + 1); ctx.clip();
    // session open line
    const openIdx = data.findIndex((d) => d.time >= props.sessionOpen);
    if (openIdx > 0) {
      ctx.strokeStyle = big ? alpha(P.silver, 0.16) : alpha(P.gold, 0.4);
      ctx.setLineDash(big ? [] : [4, 4]);
      ctx.beginPath(); ctx.moveTo(x(openIdx) - effW / 2, 0); ctx.lineTo(x(openIdx) - effW / 2, plotBottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = big ? alpha(P.silver, 0.6) : alpha(P.gold, 0.75);
      ctx.font = `${wide ? 13 : 10}px ${P.mono}`;
      const lx = x(openIdx) + 4 + 70 > plotW ? x(openIdx) - effW / 2 - 72 : x(openIdx) + 4;
      ctx.fillText(big ? 'Start' : 'MATCH OPEN', lx, big ? plotBottom - volH - 14 : plotBottom - volH - 6);
    }
    // bollinger
    if (bb) {
      ctx.fillStyle = alpha(P.amethyst, 0.07);
      ctx.beginPath();
      bb.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v.up)) : ctx.moveTo(x(i), y(v.up))));
      for (let i = bb.length - 1; i >= 0; i--) ctx.lineTo(x(i), y(bb[i].lo));
      ctx.closePath(); ctx.fill();
    }
    // volume
    const bodyW = Math.max(1, Math.round((effW * (big ? 0.76 : 0.68) - 1) / 2) * 2 + 1);
    if (volH) {
      shown.forEach((d, i) => {
        const h = vmax > 0 ? (d.volume / vmax) * volH : 0;
        ctx.fillStyle = alpha(d.close >= d.open ? P.up : P.down, big ? 0.16 * fade(i) : 0.18);
        ctx.fillRect(x(i) - bodyW / 2, plotBottom - h, bodyW, h);
      });
    }
    // price
    if (style === 'line') {
      const col = V.close >= data[0].open ? P.up : P.down;
      const n = shown.length - 1;
      const trace = () => { ctx.beginPath(); shown.forEach((d, i) => (i ? ctx.lineTo(x(i), y(d.close)) : ctx.moveTo(x(i), y(d.close)))); };
      const grad = ctx.createLinearGradient(0, TOP, 0, plotBottom - volH);
      grad.addColorStop(0, alpha(col, 0.24)); grad.addColorStop(1, alpha(col, 0));
      trace();
      ctx.lineTo(x(n), plotBottom - volH); ctx.lineTo(x(0), plotBottom - volH); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      trace();
      ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1;
    } else if (big) {
      const n = shown.length - 1, floor = plotBottom;
      const seedOf = (time: number) => Math.round(time / tfMs) % 997;
      const hot = Math.max(0, heat), cold = Math.max(0, -heat);
      // The ground: the price as a mountain range, brightest under the newest candles.
      const ridge = (depth: number) => {
        const lift = (i: number) => depth * Math.min(1, (n - i) / 8); // the layers meet at the live price
        ctx.beginPath(); ctx.moveTo(x(0) - effW, floor);
        ctx.lineTo(x(0) - effW, y(shown[0].close) + lift(0));
        for (let i = 0; i < n; i++) { const mx = (x(i) + x(i + 1)) / 2, my = (y(shown[i].close) + y(shown[i + 1].close)) / 2; ctx.quadraticCurveTo(x(i), y(shown[i].close) + lift(i), mx, my + lift(i + 0.5)); }
        ctx.lineTo(end, y(shown[n].close));
      };
      const end = Math.round(x(n));
      const peak = y(Math.max(...shown.map((d) => d.close)));
      const down = ctx.createLinearGradient(0, peak, 0, floor);
      down.addColorStop(0, alpha(tone, 0.34)); down.addColorStop(0.55, alpha(tone, 0.13)); down.addColorStop(1, alpha(tone, 0.02));
      ridge(0); ctx.lineTo(end, floor); ctx.closePath(); ctx.fillStyle = down; ctx.fill(); trail(x(n), y(V.close), floor);
      ridge(0); ctx.strokeStyle = alpha(tone, 0.3); ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
      ridge(46); ctx.lineTo(end, floor); ctx.closePath(); ctx.fillStyle = alpha(P.bg, 0.34); ctx.fill(); trail(x(n), y(V.close), floor);
      const lx = x(n), ly = y(V.close);
      // Which candles burn or break, and how strongly. The effects ease in and out by themselves.
      const fx = animate && props.effects ? (drama.current ??= new Drama()) : null;
      const cast = (rise: boolean): Player[] => shown.slice(-16).map((d, k, near) => {
        const age = near.length - 1 - k, i = n - age, up = d.close >= d.open, move = Math.abs(d.close / d.open - 1);
        const on = up === rise && move >= 0.008 && age < 6 ? Math.max(0, ((rise ? hot : cold) - 0.55) / 0.45) * (1 - age * 0.14) : 0;
        return { key: seedOf(d.time) * 2 + (rise ? 0 : 1), x: x(i), top: y(Math.max(d.open, d.close)), w: bodyW, h: Math.abs(y(d.open) - y(d.close)), move, power: Math.min(1, on) };
      });
      fx?.step(performance.now(), cast(true), cast(false), heat, { x: lx, y: ly }, bodyW, floor);
      fx?.back(ctx);
      shown.forEach((d, i) => {
        const up = d.close >= d.open, col = up ? P.up : P.down, live = i === n;
        const w = live ? bodyW + Math.max(4, Math.round(bodyW * 0.34)) : bodyW;
        const top = y(Math.max(d.open, d.close)), h = Math.max(live ? 5 : 3, Math.abs(y(d.open) - y(d.close)));
        const act = i > n - 16 && fx ? fx.of(seedOf(d.time) * 2 + (up ? 0 : 1)) : 0;
        const warm = act * 0.55; // a burning candle keeps some of its own green
        ctx.globalAlpha = 1;
        ctx.fillStyle = P.bg; ctx.beginPath(); ctx.roundRect(x(i) - w / 2, top, w, h, Math.min(5, h / 2, w / 3)); ctx.fill();
        ctx.globalAlpha = fade(i);
        if (live || act > 0.02) { ctx.shadowColor = up ? mix(col, '#ff9a3c', warm) : col; ctx.shadowBlur = (live ? 22 : 14 * act) * dpr; }
        ctx.fillStyle = alpha(up ? mix(col, P.gold, warm) : col, 0.8);
        const ww = live ? 4 : Math.max(2, Math.round(bodyW / 7));
        ctx.beginPath(); ctx.roundRect(x(i) - ww / 2, y(d.high), ww, Math.max(1, y(d.low) - y(d.high)), ww / 2); ctx.fill();
        if (!up && act > 0.25 && h > 12) { ctx.shadowBlur = 0; shattered(ctx, x(i), top, w, h, seedOf(d.time), act, mix(col, '#ffffff', 0.18), mix(col, P.bg, 0.45), sec()); return; }
        const g = ctx.createLinearGradient(0, up ? top : top + h, 0, up ? top + h : top);
        g.addColorStop(0, live ? '#ffffff' : up ? mix(col, '#fff0c4', warm) : col); g.addColorStop(live ? 0.3 : 0.4, up ? mix(col, '#ffc65c', warm) : col); g.addColorStop(1, up ? mix(mix(col, P.bg, 0.38), '#e2621f', warm) : mix(col, P.bg, 0.4));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(x(i) - w / 2, top, w, h, Math.min(5, h / 2, w / 3)); ctx.fill();
        ctx.shadowBlur = 0;
      });
      ctx.globalAlpha = 1;
      fx?.front(ctx);
    } else {
      shown.forEach((d, i) => {
        const col = d.close >= d.open ? P.up : P.down;
        ctx.strokeStyle = alpha(col, 0.75);
        ctx.beginPath(); ctx.moveTo(x(i), y(d.high)); ctx.lineTo(x(i), y(d.low)); ctx.stroke();
        const top = y(Math.max(d.open, d.close));
        const h = Math.max(1, Math.abs(y(d.open) - y(d.close)));
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.roundRect(x(i) - bodyW / 2, top, bodyW, h, Math.min(1.5, h / 2, bodyW / 3)); ctx.fill();
      });
    }
    const line = (vals: number[] | null, color: string) => {
      if (!vals) return;
      ctx.strokeStyle = big ? alpha(color === P.gold ? P.silver : color, 0.3) : color; ctx.lineWidth = big ? 1.6 : 1.3;
      ctx.beginPath();
      vals.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
      ctx.stroke(); ctx.lineWidth = 1;
    };
    line(e20, P.gold);
    line(e50, P.amethyst);
    // event markers (neutral, the same for good and bad news): a small diamond, or a flagged line for big news
    ctx.font = `700 10px ${P.mono}`;
    for (const h of props.headlines) {
      if (h.time < first) continue;
      const i = Math.min(data.length - 1, Math.floor((h.time - first) / tfMs));
      const major = h.major === 'live';
      if (big) { newsBadge(ctx, x(i), plotBottom - 20, major, P, plotW, TOP); continue; }
      ctx.strokeStyle = major ? alpha(P.gold, 0.7) : alpha(P.silver, 0.18);
      ctx.setLineDash(major ? [] : [2, 3]);
      ctx.beginPath(); ctx.moveTo(x(i), 40); ctx.lineTo(x(i), plotBottom - 12); ctx.stroke();
      ctx.setLineDash([]);
      if (major) {
        ctx.fillStyle = P.gold;
        // The flag points left once the story is close to the live price, so it never covers it.
        const left = x(i) + 90 > plotW;
        ctx.beginPath(); ctx.roundRect(left ? x(i) - 38 : x(i), 40, 38, 16, left ? [4, 0, 0, 4] : [0, 4, 4, 0]); ctx.fill();
        ctx.fillStyle = P.bg; ctx.textBaseline = 'middle'; ctx.fillText('NEWS', x(i) + (left ? -32 : 6), 48.5); ctx.textBaseline = 'alphabetic';
      }
      ctx.fillStyle = major ? P.gold : P.silver;
      const dy = plotBottom - 7;
      ctx.beginPath(); ctx.moveTo(x(i), dy - 5); ctx.lineTo(x(i) + 5, dy); ctx.lineTo(x(i), dy + 5); ctx.lineTo(x(i) - 5, dy); ctx.closePath(); ctx.fill();
    }
    // reference levels: average entry, stop, target, resting limit. A new one draws itself out from its label.
    ctx.font = `600 10px ${P.mono}`;
    ctx.textBaseline = 'middle';
    for (const lv of levels) {
      if (lv.price < V.lo || lv.price > V.hi) continue;
      const k = easeOut(age(`${lv.kind}:${lv.price}`, POP_MS));
      const col = lv.kind === 'avg' ? P.text : lv.kind === 'stop' ? P.down : lv.kind === 'target' ? P.up : P.gold;
      const yy = Math.round(y(lv.price)) + 0.5;
      if (big && lv.kind === 'avg') continue; // the trade draws its own, from where you bought
      const tw = ctx.measureText(lv.label).width + 14;
      ctx.globalAlpha = k;
      ctx.strokeStyle = alpha(col, lv.kind === 'avg' ? 0.5 : 0.65);
      ctx.setLineDash(lv.kind === 'avg' ? [6, 4] : [3, 3]);
      ctx.beginPath(); ctx.moveTo(10 + tw, yy); ctx.lineTo(10 + tw + (plotW - tw - 10) * k, yy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.roundRect(10, yy - 9, tw, 18, 4);
      ctx.fillStyle = alpha(P.bg, 0.92); ctx.fill();
      ctx.strokeStyle = alpha(col, 0.6); ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillText(lv.label, 17, yy + 0.5);
      ctx.globalAlpha = 1;
    }
    // trade markers: B (buy) below the fill, S (sell) above it, coloured by tier on exits
    ctx.textAlign = 'center';
    for (const m of props.markers) {
      if (m.time < first || big) continue;
      const i = Math.floor((m.time - first) / tfMs);
      if (i > data.length - 1) continue;
      const t = age(m.id, POP_MS);
      const buy = m.kind === 'entry';
      const dir = buy !== !!m.short ? 1 : -1;
      ctx.save();
      ctx.translate(x(i), y(m.price));
      ctx.scale(easeBack(t), easeBack(t));
      ctx.globalAlpha = Math.min(1, t * 3);
      ctx.fillStyle = buy ? (m.short ? P.sell : P.buy) : tierColor(P, m.tier);
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, dir * 3); ctx.lineTo(5, dir * 10); ctx.lineTo(-5, dir * 10); ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, dir * 17, 8, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
      ctx.fillStyle = P.bg;
      ctx.font = `700 9px ${P.mono}`;
      ctx.fillText(fillMark(m), 0, dir * 17 + 0.5);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    // the climb: this trade's path from its entry price to now, in the colour of what it is earning
    const climb = props.climb;
    if (climb && b === 0) {
      const col = earnColor(P, climb.earn);
      const n = shown.length - 1;
      const start = Math.min(n, Math.max(0, idxOf(climb.from)));
      const base = y(climb.avg);
      if (big) {
        // The area you have won or lost, up from the price you paid, and one line for that price.
        const n0 = Math.max(0, start), tip = y(V.close);
        const g = ctx.createLinearGradient(0, base, 0, tip);
        g.addColorStop(0, alpha(col, 0.02)); g.addColorStop(1, alpha(col, 0.3));
        ctx.beginPath(); ctx.moveTo(x(n0), base);
        for (let i = n0; i <= n; i++) ctx.lineTo(x(i), y(shown[i].close));
        ctx.lineTo(Math.round(x(n)), y(V.close)); ctx.lineTo(Math.round(x(n)), base); ctx.closePath(); ctx.fillStyle = g; ctx.globalCompositeOperation = 'lighter'; ctx.fill(); trail(x(n), y(V.close), base); ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = alpha(P.text, 0.55); ctx.lineWidth = 1.5; ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.moveTo(x(n0), base); ctx.lineTo(plotW, base); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
        const label = `You paid ${fmtPrice(climb.avg)}`;
        ctx.font = `600 ${wide ? 14 : 11}px ${P.mono}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
        ctx.fillStyle = alpha(P.text, 0.85); ctx.fillText(label, plotW - 14, base + (climb.pnl >= 0 && base - y(V.close) < 44 ? 14 : -14)); // clear of the candles, and of portraits below the line ctx.textAlign = 'left';
      } else {
      const trace = () => {
        ctx.beginPath(); ctx.moveTo(x(start) - (idxOf(climb.from) < 0 ? 0 : bodyW / 2), idxOf(climb.from) < 0 ? y(shown[0].close) : base);
        for (let i = start; i <= n; i++) ctx.lineTo(x(i), y(shown[i].close));
      };
      const grad = ctx.createLinearGradient(0, base, 0, tagY);
      grad.addColorStop(0, alpha(col, 0.03)); grad.addColorStop(1, alpha(col, 0.34));
      trace(); ctx.lineTo(x(n), base); ctx.lineTo(x(start), base); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      trace();
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.shadowColor = col; ctx.shadowBlur = (6 + earnRank(climb.earn) * 3) * dpr;
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 1; ctx.lineCap = 'butt';
      }
    }
    if (big) {
      // Who traded here: small portraits for the others, a larger one for you. Bought below the price, sold above it.
      const size0 = wide ? 30 : 20, used: Array<[number, number]> = [];
      const pin = (code: string, i: number, price: number, buy: boolean, mine: boolean, below: boolean, note?: string) => {
        const im = face(code, redraw), sz = mine ? size0 * 1.5 : size0, px = x(i);
        const near = shown.slice(Math.max(0, i - 1), i + 2); // clear of the candles next to it as well
        let py = below ? Math.max(y(Math.min(...near.map((d) => d.low))), y(price)) + sz / 2 + 14 : Math.min(y(Math.max(...near.map((d) => d.high))), y(price)) - sz / 2 - 14;
        while (used.some(([ux, uy]) => Math.abs(ux - px) < sz * 1.05 && Math.abs(uy - py) < sz * 1.05)) py += (below ? 1 : -1) * 6;
        used.push([px, py]);
        if (note) used.push([px, py + (below ? 1 : -1) * (sz / 2 + 14)]); // nobody stands on your label
        const ring = buy ? P.buy : P.sell, edgeY = below ? py - sz / 2 : py + sz / 2;
        ctx.globalAlpha = mine ? 1 : 0.9;
        ctx.fillStyle = ring; ctx.beginPath(); ctx.moveTo(px - 5, edgeY); ctx.lineTo(px + 5, edgeY); ctx.lineTo(px, edgeY + (below ? -8 : 8)); ctx.closePath(); ctx.fill();
        if (mine) { ctx.shadowColor = ring; ctx.shadowBlur = 14 * dpr; }
        ctx.beginPath(); ctx.roundRect(px - sz / 2 - 2, py - sz / 2 - 2, sz + 4, sz + 4, 7); ctx.fill(); ctx.shadowBlur = 0;
        ctx.save(); ctx.beginPath(); ctx.roundRect(px - sz / 2, py - sz / 2, sz, sz, 5); ctx.clip();
        ctx.fillStyle = P.bg; ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
        ctx.imageSmoothingEnabled = false; if (im) ctx.drawImage(im, px - sz / 2, py - sz / 2, sz, sz);
        ctx.restore();
        if (note && py + sz / 2 + 22 < plotBottom) { ctx.font = `600 ${wide ? 14 : 11}px ${P.mono}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ring; ctx.fillText(note, px, py + (below ? 1 : -1) * (sz / 2 + 14)); ctx.textAlign = 'left'; }
        ctx.globalAlpha = 1;
      };
      const at = (t0: number) => Math.floor((t0 - first) / tfMs);
      for (const m of props.markers) { const i = at(m.time); if (i < 0 || i >= shown.length) continue; const isBuy = (m.kind === 'entry') !== !!m.short; pin(props.me ?? '', i, m.price, isBuy, true, isBuy, isBuy ? 'You bought' : 'You sold'); }
      for (const v of props.rivals ?? []) { const i = at(v.time); if (i >= 0 && i < shown.length) pin(v.avatar, i, v.price, v.buy, false, v.buy); }
    }
    // last price line + tag (the tag glides with the candle)
    const lastCol = V.close >= real.open ? P.up : P.down;
    ctx.strokeStyle = alpha(lastCol, big ? 0.7 : 0.45);
    ctx.setLineDash(big ? [] : [2, 3]);
    ctx.beginPath(); ctx.moveTo(big ? x(data.length - 1) : 0, tagY); ctx.lineTo(plotW, tagY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.fillStyle = lastCol;
    if (big) { ctx.shadowColor = lastCol; ctx.shadowBlur = 18 * dpr; }
    const tagH = wide ? 34 : 20;
    ctx.beginPath(); ctx.roundRect(plotW + 3, tagY - tagH / 2, axisW - 7, tagH, wide ? 6 : 4); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = P.bg;
    ctx.textBaseline = 'middle';
    ctx.font = `${big ? 700 : 600} ${wide ? 17 : 11}px ${P.mono}`;
    ctx.fillText(fmtPrice(real.close), plotW + 10, tagY + 0.5);
    // crosshair
    if (hover && data[hover.i]) {
      ctx.strokeStyle = alpha(P.text, 0.22);
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x(hover.i), 0); ctx.lineTo(x(hover.i), plotBottom); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, hover.y); ctx.lineTo(plotW, hover.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = alpha(P.text, 0.9);
      ctx.beginPath(); ctx.roundRect(plotW + 3, hover.y - 10, axisW - 7, 20, 4); ctx.fill();
      ctx.fillStyle = P.bg;
      ctx.font = `11px ${P.mono}`;
      ctx.fillText(fmtPrice(V.lo + (1 - (hover.y - TOP) / priceH) * (V.hi - V.lo)), plotW + 10, hover.y);
      const tl = simTime(data[hover.i].time).slice(0, 5);
      ctx.fillStyle = alpha(P.text, 0.9);
      ctx.beginPath(); ctx.roundRect(x(hover.i) - 22, plotBottom + 2, 44, axisH - 4, 4); ctx.fill();
      ctx.fillStyle = P.bg;
      ctx.fillText(tl, x(hover.i) - 16, plotBottom + axisH / 2);
    }
    // DOM overlays follow the same picture
    scale.current = { lo: V.lo, hi: V.hi, top: TOP, h: priceH, plotW, bottom: plotBottom, tagY, tagH };
    follow.current?.();
    if (climbEl.current) {
      // Above the price while the trade is up, below it while it is down, so the number stays off its own line.
      const below = losing ? true : !climbing ? tagY < plotBottom - volH - 70 : tagY < TOP + 70;
      climbEl.current.style.transform = `translate(${Math.min(plotW - 6, x(data.length - 1) + (big ? edge - 8 : 10))}px, ${tagY + (below ? 1 : -1) * (wide ? 44 : 30)}px)`;
      climbEl.current.classList.toggle('below', below);
    }
    if (liveDot.current) liveDot.current.style.transform = `translate(${x(data.length - 1)}px, ${tagY}px)`;
    for (const f of freshRef.current) {
      const el = fxEls.current.get(f.id);
      if (el) el.style.transform = `translate(${x(Math.min(data.length - 1, idxOf(f.time)))}px, ${y(f.price)}px)`;
    }
    };

    const settled = (now: number) => {
      const V = view.current!, px = priceH / (target.hi - target.lo);
      if (Math.abs(V.lo - target.lo) * px > 0.2 || Math.abs(V.hi - target.hi) * px > 0.2 || Math.abs(V.close - target.close) * px > 0.2
        || Math.abs(V.high - target.high) * px > 0.2 || Math.abs(V.low - target.low) * px > 0.2 || V.shift > 0.2 || Math.abs(V.top - target.top) > 0.2 || Math.abs(V.heat - target.heat) > 0.01 || Math.abs(V.vol - target.vol) > vmax * 0.01) return false;
      if (revealAt.current && now - revealAt.current < REVEAL_MS) return false;
      for (const t of born.current.values()) if (t && now - t < POP_MS) return false;
      return true;
    };
    const frame = (now: number) => {
      const V = view.current!;
      const k = 1 - Math.exp(-Math.min(64, Math.max(0, now - lastFrame.current)) / SMOOTH_MS);
      lastFrame.current = now;
      for (const key of Object.keys(target) as Array<keyof View>) V[key] += (target[key] - V[key]) * k;
      const done = settled(now);
      if (done) Object.assign(V, target);
      draw(now);
      raf.current = 0;
      // Fire and falling pieces keep moving while the big move lasts.
      if (!done || (animate && big && props.effects && (Math.abs(heat) > 0.55 || drama.current?.busy))) raf.current = requestAnimationFrame(frame);
    };
    const now = performance.now();
    if (animate && (!settled(now) || (big && props.effects && (Math.abs(heat) > 0.55 || drama.current?.busy)))) {
      // Coming out of rest: do not count the idle time as animation time.
      if (now - lastFrame.current > 100) lastFrame.current = now;
      draw(now);
      raf.current = requestAnimationFrame(frame);
    } else { Object.assign(view.current!, target); draw(now); }
  }, [data, layout, size, effW, count, props.indicators, props.markers, props.headlines, hover, props.candles, props.sessionOpen, props.levels, props.highlights, style, offset, props.themeKey, props.reducedMotion, fresh, props.climb, props.rivals, props.me, big, heat, props.headroom, props.effects, !exits]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoverCandle = hover !== null ? data[hover.i] : data[data.length - 1];
  const hoverMarker = hover && layout ? props.markers.find((m) => m.time >= layout.first && layout.idxOf(m.time) === hover.i) : undefined;
  const lastPt = layout && data.length ? { up: data[data.length - 1].close >= data[data.length - 1].open } : null;
  const prevClose = data.length > 1 ? data[data.length - 2].close : null;

  return (
    <div
      ref={wrap}
      className={`chart-wrap ${pull ? 'pulling' : ''} ${big ? `chart-big ${wide ? 'chart-wide' : ''} mood-${mood}` : ''}`}
      data-testid="chart"
      onWheel={(e) => { if (!props.staticView) setCandleW((w) => Math.max(3, Math.min(40, (w || usualW) + (e.deltaY < 0 ? 1 : -1)))); }}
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
      {big && <div className="chart-scene" aria-hidden><CityScene /></div>}
      {big && <div className="chart-dark" aria-hidden />}
      <canvas ref={canvas} style={{ width: size.w, height: size.h }} />
      {hoverCandle && (!props.staticView || hover) && (
        <div className="chart-ohlc mono">
          <span className="faint">{simTime(hoverCandle.time)}</span> O <b>{fmtPrice(hoverCandle.open)}</b> H <b>{fmtPrice(hoverCandle.high)}</b> L <b>{fmtPrice(hoverCandle.low)}</b> C <b className={hoverCandle.close >= hoverCandle.open ? 'up' : 'down'}>{fmtPrice(hoverCandle.close)}</b>
          {hover === null && prevClose !== null && <span className={hoverCandle.close >= prevClose ? 'up' : 'down'}> {signedPct(hoverCandle.close / prevClose - 1)}</span>}
        </div>
      )}
      {hoverMarker && hover && layout && (
        <div className="chart-tip mono" style={{ left: Math.max(4, Math.min(plotW - 180, layout.x(hover.i) + 12)), top: Math.max(8, layout.y(hoverMarker.price) - 44) }}>
          <b className={hoverMarker.kind === 'entry' ? 'buy-c' : 'sell-c'}>{fillLabel(hoverMarker).toUpperCase()}</b> {fmtQty(hoverMarker.quantity)} @ {fmtPrice(hoverMarker.price)}
          <div className="faint">{simTime(hoverMarker.time)}{hoverMarker.tier ? ` · ${hoverMarker.tier} tier` : ''}</div>
        </div>
      )}
      {!props.staticView && lastPt && b === 0 && !props.reducedMotion && (
        <span ref={liveDot} className={`chart-live ${lastPt.up ? 'up' : 'down'}`} data-chart-live aria-hidden />
      )}
      {layout && exits && <ExitGrips exits={exits} scale={scale} follow={follow} wrap={wrap} still={!!props.reducedMotion} onPull={setPull} />}
      {layout && b === 0 && props.climb && <ClimbRead at={climbEl} climb={props.climb} still={!!props.reducedMotion} />}
      {layout && fresh.map((f) => {
        if (f.time < layout.first) return null;
        const i = Math.min(data.length - 1, layout.idxOf(f.time));
        const buy = f.kind === 'entry';
        return (
          <div key={f.id} ref={(el) => { if (el) fxEls.current.set(f.id, el); else fxEls.current.delete(f.id); }} className={`chart-fill-fx ${buy !== !!f.short ? 'buy' : 'sell'} ${f.tier ? `tier-${f.tier}` : ''} ${layout.x(i) > plotW - 230 ? 'flip' : ''}`} aria-hidden>
            <span className="beam" />
            <span className="ring" /><span className="ring r2" />
            {Array.from({ length: 8 }, (_, k) => <i key={k} className="spark-bit" style={{ ['--a' as string]: `${k * 45 + 12}deg` }} />)}
            <span className="fx-label mono"><b>{fillLabel(f)}</b> {fmtQty(f.quantity)} @ {fmtPrice(f.price)}</span>
          </div>
        );
      })}
      {b > 0 && <button className="btn small chart-live-btn" onClick={() => setBack(0)}>Live ›</button>}
      {props.flash && <div key={props.flash.time} className={`chart-flash tier-${props.flash.tier}`} />}
    </div>
  );
}

/** A story on the time line: a small page for ordinary news, a lit beacon for a market event. The same for good and bad news. */
function newsBadge(ctx: CanvasRenderingContext2D, x: number, y: number, major: boolean, P: Palette, plotW: number, top: number) {
  const s = major ? 15 : 10;
  if (major) {
    const g = ctx.createLinearGradient(0, y, 0, top + 40);
    g.addColorStop(0, alpha(P.gold, 0.34)); g.addColorStop(1, alpha(P.gold, 0));
    ctx.fillStyle = g; ctx.fillRect(x - 1.5, top + 40, 3, y - top - 40);
  }
  ctx.fillStyle = major ? P.gold : alpha(P.silver, 0.16);
  ctx.beginPath(); ctx.roundRect(Math.min(plotW - s * 2, x - s), y - s, s * 2, s * 2, 5); ctx.fill();
  if (!major) { ctx.strokeStyle = alpha(P.silver, 0.45); ctx.lineWidth = 1; ctx.stroke(); }
  const cx = Math.min(plotW - s * 2, x - s) + s;
  if (major) { ctx.fillStyle = P.bg; ctx.beginPath(); ctx.moveTo(cx + 3, y - 10); ctx.lineTo(cx - 6, y + 2); ctx.lineTo(cx - 0.5, y + 2); ctx.lineTo(cx - 3, y + 10); ctx.lineTo(cx + 6, y - 2); ctx.lineTo(cx + 0.5, y - 2); ctx.closePath(); ctx.fill(); }
  else { ctx.fillStyle = P.silver; ctx.fillRect(cx - 5, y - 5, 4, 4); ctx.fillRect(cx + 1, y - 5, 4, 1.4); ctx.fillRect(cx + 1, y - 2.4, 4, 1.4); ctx.fillRect(cx - 5, y + 0.8, 10, 1.4); ctx.fillRect(cx - 5, y + 3.6, 7, 1.4); }
}

/** The live profit riding on the end of the trade's line. It grows with each colour step and bursts when you sell at a profit. */
function ClimbRead({ at, climb, still }: { at: RefObject<HTMLDivElement>; climb: Climb; still: boolean }) {
  const won = climb.ended && climb.pnl > 0;
  const best = useRef({ id: climb.id, rank: earnRank('green'), steps: 0 });
  if (best.current.id !== climb.id) best.current = { id: climb.id, rank: earnRank('green'), steps: 0 };
  const rank = earnRank(climb.earn);
  if (rank > best.current.rank) best.current = { id: climb.id, rank, steps: best.current.steps + 1 };
  const steps = best.current.steps;
  return (
    <>
      <div className={`climb-edge earn-${climb.earn}`} aria-hidden />
      <div ref={at} className={`climb earn-${climb.earn} ${climb.ended ? (won ? 'won' : 'ended') : ''}`} data-testid="climb">
        {!still && steps > 0 && !climb.ended && <i key={steps} className="climb-step" aria-hidden />}
        {!still && won && <span className="climb-burst" aria-hidden>{Array.from({ length: 20 }, (_, k) => <i key={k} style={{ ['--a' as string]: `${k * 18 + (k % 3) * 5}deg`, ['--d' as string]: `${70 + (k % 4) * 26}px` }} />)}</span>}
        <div className="climb-read" key={`${climb.id}:${steps}:${climb.ended}`}>
          <RollNum value={climb.pnl} format={signedUsd} disabled={still} className="climb-usd mono" />
          <span className="climb-ret mono">{climb.ended ? 'Closed · ' : ''}{climb.tag ? signedPct(climb.ret, 1) : upDown(climb.ret, 2)}</span>
        </div>
      </div>
    </>
  );
}
