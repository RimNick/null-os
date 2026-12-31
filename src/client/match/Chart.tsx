import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Candle, Headline } from '../../core/market/types';
import { isEntry, type Fill } from '../../core/trading/types';
import { fillLabel, fillMark } from './tradeWords';
import type { TradeTier } from '../../core/scoring/tiers';
import { price as fmtPrice, qty as fmtQty, signedPct, signedUsd, simTime, upDown } from '../format';
import { RollNum } from './fx';
import { earnRank, RARITY_NAME, type Climb, type Earn } from './climb';
import { ExitGrips, type ChartExits, type ChartScale } from './ExitGrips';
import { isAbove, type ExitKind } from './exits';
import { drawEdge } from './bars';
import { placeRead, type Box } from './readout';
import { drawBlock, drawHalo, drawHead, drawLand, drawVolume, flash, run, running, snap, TURN_MS } from './litBars';
import type { GraphFx } from './graphFx';
import { face, holdRange, isFalling, paceOf, trendAt, type Range, type RivalMark, type Trend } from './chartScene';
import { drawAward, RIBBON_LOOKS, type Award } from './ribbon';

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
let lastPalette: { key: string; colours: ReturnType<typeof readPalette> } | null = null;
/** The colours only change with the theme, which is set on <html>. Reading them makes the browser work out every pending style at once, so it is not done on every price. */
function palette() {
  const key = Array.from(document.documentElement.attributes, (a) => `${a.name}=${a.value}`).join('|');
  if (lastPalette?.key !== key) lastPalette = { key, colours: readPalette() };
  return lastPalette.colours;
}
function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  return {
    barUp: v('--bar-up', v('--up', '#baff86')), barDown: v('--bar-down', v('--down', '#ff4757')),
    up: v('--up', '#baff86'), hot: v('--glow-hot', '#ffe23d'), down: v('--down', '#bd737b'), grid: v('--chart-grid', 'rgba(186,255,134,0.05)'),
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

/** Width of a bar's body, for the space each candle has. Always odd, so it is even around its wick. */
/** Letter height of the live number for what the trade is earning; the same sizes as `.climb` in polish.css. */
const readSize = (earn: Climb['earn'], wide: boolean, low: boolean) => (wide ? [48, 54, 60, 72] : low ? [28, 28, 34, 34] : [36, 40, 44, 50])[Math.max(0, earnRank(earn) - earnRank('green'))] ?? 50;
const barWidth = (effW: number, big: boolean) => Math.max(1, Math.round((effW * (big ? 0.76 : 0.68) - 1) / 2) * 2 + 1);

/** Round price steps (1, 2, 2.5 or 5 times a power of ten) so the axis reads 82,000 / 82,500 instead of 81,937.4. */
function priceStep(range: number, lines: number) {
  const raw = range / Math.max(1, lines);
  const mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
}

/** What is on screen right now. It chases the real data, so prices glide between ticks instead of jumping. */
type View = { lo: number; hi: number; close: number; high: number; low: number; vol: number; shift: number; /** Free space above the prices. */ top: number; /** How bright the glow at the live price is, 0..1. */ glow: number; /** How red it is, 0..1: the trade is losing, or the market is falling. */ red: number; /** The price is going down, 0..1: the colour of the moving bar. */ fall: number; /** Where the live number hangs: see `anchor` and `lift`. */ over: number; lift: number };
const SMOOTH_MS = 90;
/** In the match look the bar glides all the way from one price to the next, and the scale opens up just as gently. */
const GLIDE_MS = 300;
const GLIDES = new Set<keyof View>(['close', 'high', 'low', 'over', 'lo', 'hi']);
/** The glow follows more slowly than the price, so it swells and dims instead of flickering. */
const GLOW_MS = 420;
/** From light green to bright yellow: starts on a quick climb and is all the way there when the price skyrockets. */
const hotness = (glow: number) => { const t = Math.max(0, Math.min(1, (glow - 0.5) / 0.38)); return t * t * (3 - 2 * t); };
/** Free space right of the newest candle, so its marker and price dot are never cut off. */
const EDGE = 16;
/** Row above the prices for the open/high/low/close line, so candles never run under it. */
const TOP_ROW = 34;
/** Height kept free above the price for the live profit number. */
const CLIMB_ROOM = 104;
/** Bars before your buy that stay in sight while you trade, and the least the scale covers then (share of the price). */
const LEAD_IN = 6, CLOSEST = 0.012;
const REVEAL_MS = 420;
const POP_MS = 420;

/**
 * Canvas candlestick / line chart (no third-party dependency). Draws only data passed in,
 * which the session restricts to revealed ticks. 0.3.29: the live candle, the price scale and the
 * arrival of a new candle are eased on the canvas (a moment behind, never ahead of the data);
 * the frame loop stops as soon as everything has settled. Fill effects are DOM overlays pinned to the canvas.
 */
export function CandleChart(props: {
  candles: Candle[];
  timeframeSec: number;
  indicators: ChartIndicators;
  markers: ChartMarker[];
  headlines: Headline[];
  sessionOpen: number;
  style?: ChartStyle;
  levels?: ChartLevel[];
  highlights?: ChartHighlight[];
  /** Results recap: fixed view, no live pulse, fit everything. */
  staticView?: boolean;
  reducedMotion?: boolean;
  themeKey?: string;
  /** The open trade on this coin (or the one just sold): its line glows from the entry and carries the live profit. */
  climb?: Climb | null;
  /** The match look: big candles on an empty ground and one glow at the live price. Everywhere else keeps the plain chart. */
  big?: boolean;
  /** Other players' trades on this coin, already held back by the caller. */
  rivals?: RivalMark[];
  /** Extra space to keep free at the top, for a news banner lying over the chart (match look only). */
  headroom?: number;
  /** Your portrait, for your own trades (match look only). */
  me?: string;
  /** The trade you just closed on this coin: the light runs in the colour of its rarity (match look only). `calm`: without sparks. */
  award?: Award | null;
  calm?: boolean;
  onAwardDone?: () => void;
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
  const lastFrame = useRef(0);
  const liveDot = useRef<HTMLSpanElement>(null);
  const climbEl = useRef<HTMLDivElement>(null);
  const fxEls = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // The light behind the match graph. Without it (calm effects, reduced motion, no WebGL) the candles and the land under them stay.
  /** When the newest bar began and when your trade did, on the screen's own clock. */
  const turned = useRef(-1e9), readAt = useRef<{ id: string | number; to: number; y: number; at: number } | null>(null), entered = useRef<{ from: number; at: number } | null>(null), glowBox = useRef<HTMLDivElement>(null), glow = useRef<GraphFx | null>(null);
  const [lively, setLively] = useState(false), moves = big && !props.calm && !props.reducedMotion;
  useEffect(() => {
    if (!moves) return;
    let gone = false;
    void import('./graphFx').then((m) => (gone || !glowBox.current ? null : m.graphFx(glowBox.current))).then((f) => { if (gone) f?.destroy(); else { glow.current = f; setLively(!!f); } });
    return () => { gone = true; glow.current?.destroy(); glow.current = null; setLively(false); };
  }, [moves]);
  /** The scale as last drawn, and what is pinned to it (ExitGrips). */
  const scale = useRef<ChartScale | null>(null);
  const follow = useRef<(() => void) | null>(null);
  /** The range held while a trade is open, and the zoom it belongs to. */
  const held = useRef<{ key: string; range: Range } | null>(null);
  const trend = useRef<Trend | null>(null);
  /** When the light of the trade just closed was lit. */
  const lit = useRef<{ id: string; at: number } | null>(null);
  const [pull, setPull] = useState<ExitKind | null>(null);
  /** Where a trade is on the chart as last drawn. */
  const spot = useRef<((m: ChartMarker) => { x: number; y: number }) | null>(null);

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
    // The scale is read a moment later, once the chart has moved to the live price.
    const buys = add.filter((m) => m.kind === 'entry'), m = add[add.length - 1];
    setTimeout(() => { const at = spot.current?.(m); if (!at || !glow.current) return; const P = palette(), win = m.tier && m.tier !== 'crimson'; glow.current.burst(at.x, at.y, buys.length ? [P.buy, mix(P.buy, '#ffffff', 0.7), P.buy] : win ? [tierColor(P, m.tier), P.gold, '#ffffff'] : [P.sell, P.silver], buys.length ? 0.8 : win ? 1.25 : 0.5); }, 60);
    setTimeout(() => setFresh((f) => f.filter((x) => x.born !== born)), 1900);
  }, [props.markers, props.reducedMotion, props.staticView]);

  const wide = big && size.w > 1300;
  /** A low chart (small windows): the live number is smaller, so the candles keep their height. */
  const low = big && size.h < 420;
  const TOP = TOP_ROW + (big ? props.headroom ?? 0 : 0);
  // Wide enough for the longest price on it: a price above 100,000 has more figures. It only changes with the number of figures.
  const figures = Math.max(9, fmtPrice(Math.max(...props.candles.slice(-60).map((d) => d.high))).length), axisW = Math.max(wide ? 112 : 78, Math.ceil(figures * (wide ? 10.3 : 6.7)) + (wide ? 20 : 18));
  const axisH = wide ? 30 : 22;
  const plotW = size.w - axisW;
  const usualW = big ? Math.max(14, Math.min(36, Math.round(plotW / 52))) : 8;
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

  const climbing = !!props.climb && props.climb.pnl >= 0 && b === 0;
  const losing = big && !!props.climb && !climbing && b === 0;
  // How fast the price is going your way, and the colour of how well it is going: your trade's, or the market's without one.
  const lastFill = props.markers[props.markers.length - 1];
  const pace = useMemo(() => (big ? paceOf(props.candles) : 0), [big, props.candles]);
  const speed = Math.max(0, props.climb && !props.climb.ended && lastFill?.short ? -pace : pace);
  const red = props.climb ? +(props.climb.earn === 'loss') : +(pace < -0.12);
  const exits = b === 0 && !props.staticView ? props.exits ?? null : null;
  const exitHi = Math.max(exits?.target ?? 0, exits?.stop ?? 0), exitLo = Math.min(exits?.target ?? Infinity, exits?.stop ?? Infinity);
  /** Which way an exit is being pulled: the chart opens up there so it has somewhere to go. */
  const reach = exits && pull ? (isAbove(pull, exits.short) ? 1 : -1) : 0;
  /** While a trade is open the price scale closes in on it: only the bars from shortly before your buy on have to fit. */
  const focus = useMemo(() => {
    if (!big || !props.climb || b !== 0 || props.staticView || !data.length) return data;
    const at = Math.floor((props.climb.from - data[0].time) / (props.timeframeSec * 1000));
    return data.slice(Math.max(0, Math.min(at, data.length - 1) - LEAD_IN));
  }, [big, data, props.climb?.from, !props.climb, b, props.staticView, props.timeframeSec]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The price the live number keeps clear of: the highest candle it hangs over, or the lowest one while the trade is down. */
  const anchor = useMemo(() => {
    const near = focus.slice(-Math.ceil((wide ? 400 : 270) / effW));
    return !near.length ? 0 : big && climbing ? Math.max(...near.map((d) => d.high)) : losing ? Math.min(...near.map((d) => d.low)) : near[near.length - 1].close;
  }, [focus, effW, wide, big, climbing, losing]);
  /** Portraits hang over the candles too (sales above, purchases below), so the number makes room for them. */
  const lift = useMemo(() => {
    if (!big || !data.length || !(climbing || losing)) return 0;
    const since = data[Math.max(0, data.length - Math.ceil((wide ? 400 : 270) / effW))].time;
    const hit = (props.rivals ?? []).some((v) => v.time >= since && v.buy === losing) || props.markers.some((m) => m.time >= since && ((m.kind === 'entry') !== !!m.short) === losing);
    return hit ? (wide ? 46 : 32) : 0;
  }, [data, effW, wide, big, climbing, losing, props.rivals, props.markers]);
  const layout = useMemo(() => {
    if (!data.length) return null;
    const volH = props.indicators.volume ? (size.h - axisH) * (big ? 0.1 : 0.16) : 0;
    const priceH = size.h - axisH - volH - TOP - 6;
    let hi = -Infinity, lo = Infinity;
    for (const d of focus) { hi = Math.max(hi, d.high); lo = Math.min(lo, d.low); }
    if (focus !== data) {
      const paid = props.climb!.avg, wing = Math.max(0, paid * CLOSEST - (hi - lo)) / 2; // your price stays in sight, and small wobbles stay small
      hi = Math.max(hi + wing, paid); lo = Math.min(lo - wing, paid);
    }
    const pad = (hi - lo) * 0.1 || hi * 0.01;
    hi += pad; lo -= pad;
    // Your exits stay in sight, unless they are so far off that the candles would shrink to nothing.
    const span = hi - lo;
    if (exitHi > hi) hi = Math.min(exitHi + span * 0.08, hi + span * 0.7);
    if (exitLo < lo) lo = Math.max(exitLo - span * 0.08, lo - span * 0.7);
    if (reach > 0) hi += span * 0.45; else if (reach < 0) lo -= span * 0.45;
    // Keep room above the price for the live profit while a trade is up.
    if (climbing) { const f = Math.min(0.45, ((wide ? 158 : big && !low ? CLIMB_ROOM : 88) + lift) / priceH); hi = Math.max(hi, (anchor - f * lo) / (1 - f)); }
    // The same below the price while it is down, so the loss keeps its place under the candles.
    else if (losing) { const f = Math.min(0.45, ((wide ? 196 : low ? 108 : 142) + lift) / priceH); lo = Math.min(lo, (anchor - f * hi) / (1 - f)); }
    const key = big && props.climb && b === 0 && !props.staticView ? `${props.climb.id}:${effW}:${count}` : null;
    if (!key) held.current = null;
    else if (!reach) { held.current = { key, range: holdRange(held.current?.key === key ? held.current.range : null, { lo, hi }) }; ({ lo, hi } = held.current.range); }
    const y = (p: number) => TOP + (1 - (p - lo) / (hi - lo)) * priceH;
    const x = (i: number) => i * effW + effW / 2;
    const tfMs = props.timeframeSec * 1000;
    const first = data[0].time;
    const idxOf = (t: number) => Math.floor((t - first) / tfMs);
    return { top: TOP, volH, priceH, hi, lo, y, x, tfMs, first, idxOf, invY: (py: number) => lo + (1 - (py - TOP) / priceH) * (hi - lo) };
  }, [data, focus, size, effW, props.indicators.volume, props.timeframeSec, climbing, losing, big, wide, low, axisH, TOP, exitHi, exitLo, reach, anchor, lift, props.climb?.id, b, count, props.staticView]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(size.w * dpr), ch = Math.round(size.h * dpr);
    const resized = c.width !== cw || c.height !== ch; // a canvas is empty after this
    if (resized) { c.width = cw; c.height = ch; }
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
    const target: View = { lo: layout.lo, hi: layout.hi, close: real.close, high: real.high, low: real.low, vol: real.volume, shift: 0, top: TOP, glow: speed, red, fall: 0, over: anchor, lift };
    const was = series.current;
    const kept = was && was.tf === props.timeframeSec ? props.candles.find((d) => d.time === was.time) : undefined;
    // A different coin or candle size: start fresh instead of gliding between unrelated prices.
    const restart = !view.current || !was || !kept || Math.abs(kept.open / was.open - 1) > 1e-6;
    const newest = props.candles[props.candles.length - 1];
    trend.current = trendAt(restart ? null : trend.current, newest.time, newest.close);
    target.fall = +isFalling(trend.current, newest.open);
    if (!animate || restart) {
      view.current = { ...target }; turned.current = -1e9;
      if (restart) { born.current.clear(); revealAt.current = animate ? performance.now() : 0; }
    } else if (b === 0 && newest.time > was!.time) {
      const added = Math.round((newest.time - was!.time) / tfMs);
      // The window only slides once the plot is full; before that a new candle just appears on the right.
      view.current!.shift = data.length >= count ? Math.min(3, added) * effW + Math.min(effW, view.current!.shift) : 0;
      view.current!.close = view.current!.high = view.current!.low = real.open;
      view.current!.vol = 0; turned.current = performance.now();
    } else if (b !== 0) Object.assign(view.current!, { close: real.close, high: real.high, low: real.low, vol: real.volume, shift: 0 });
    series.current = { tf: props.timeframeSec, time: newest.time, open: newest.open };
    const stamp = (key: string) => { if (!born.current.has(key)) born.current.set(key, restart || !animate ? 0 : performance.now()); };
    const levels = props.levels ?? [];
    levels.forEach((lv) => stamp(`${lv.kind}:${lv.price}`));
    props.markers.forEach((m) => stamp(m.id));

    const award = big && b === 0 ? props.award ?? null : null;
    if (!award) lit.current = null;
    else if (lit.current?.id !== award.id) lit.current = { id: award.id, at: performance.now() };
    /** Up or down over the last few bars: the colour of the light, which should not turn with every price. */
    const moodUp = newest.close >= props.candles[Math.max(0, props.candles.length - 6)].open;
    const redraw = () => { if (!raf.current) raf.current = requestAnimationFrame(frame); };
    /** Match look: what came before your trade steps back. Without a trade, only the oldest candles do. */
    const from = props.climb && b === 0 ? idxOf(props.climb.from) : null;
    if (from === null) entered.current = null; else if (entered.current?.from !== props.climb!.from) entered.current = { from: props.climb!.from, at: performance.now() };
    const fade = (i: number) => (!big ? 1 : from !== null ? (i < from ? 0.5 : 1) : 0.5 + 0.5 * Math.min(1, i / Math.max(1, data.length * 0.5)));
    const draw = (now: number) => {
    const V = view.current!;
    const TOP = V.top, priceH = layout.priceH + layout.top - TOP;
    const hot = hotness(V.glow), tone = mix(mix(P.up, P.hot, hot), P.barDown, V.red);
    const age = (key: string, ms: number) => { const t0 = born.current.get(key) ?? 0; return t0 ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1; };
    const reveal = revealAt.current ? Math.min(1, Math.max(0, (now - revealAt.current) / REVEAL_MS)) : 1;
    const y = (p: number) => TOP + (1 - (p - V.lo) / (V.hi - V.lo)) * priceH;
    const x = (i: number) => i * effW + Math.floor(effW / 2) + 0.5 + V.shift;
    const shown = data.slice(0, -1).concat({ ...real, close: V.close, high: Math.max(V.high, V.close, real.open), low: Math.min(V.low, V.close, real.open), volume: V.vol });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

    // grid + price axis: round prices that travel with the scale
    ctx.font = `${wide ? 14 : 11}px ${P.mono}`;
    ctx.textBaseline = 'middle';
    const tagY = y(V.close);
    const climb = props.climb;
    // Where the big number stands: above the price while the trade is up, below it while it is down, so it stays off its own line.
    const readBelow = losing ? true : !climbing ? tagY < plotBottom - volH - 70 : tagY < TOP + 70 || (big && !!props.headroom && y(V.over) - 30 - V.lift - 60 < TOP - 14); // or it would hide behind the news
    const readH = wide ? 82 : 60, readX = Math.min(plotW - 6, x(data.length - 1) + (big ? edge - 8 : 10)); // its two lines, always whole inside the chart
    let readY = y(V.over) + (readBelow ? 1 : -1) * ((wide ? 44 : 30) + V.lift);
    if (big && readBelow && climbing) readY = Math.max(readY, y(Math.min(...shown.slice(-Math.ceil(150 / effW)).map((d) => d.low))) + 12); // under a rising price: clear of the candles it came from
    const readW = !climb ? 0 : big ? Math.max(climb.ended ? (wide ? 200 : 140) : wide ? 130 : 90, signedUsd(climb.pnl).length * readSize(climb.earn, wide, low) * 0.62) : 0;
    if (big && climb && b === 0) {
      // Clear of the candles beside it, the fire at the live price, the volume and the line of prices at the top.
      const n = shown.length - 1, reachX = readX - readW - 8, inWay: Box[] = [];
      for (let i = n; i >= 0 && x(i) + effW / 2 > reachX; i--) { const hiY = y(shown[i].high), loY = y(shown[i].low); inWay.push([x(i) - effW / 2, hiY - 2, x(i) + effW / 2, loY + 2]); }
      const fire = wide ? 46 : 34; inWay.push([x(n) - effW, tagY - (V.fall > 0.5 ? 12 : fire), plotW, tagY + (V.fall > 0.5 ? fire : 12)]);
      const free = placeRead(readBelow ? readY : readY - readH, readAt.current?.id === climb.id ? readAt.current.to : null, readH, reachX, readX, props.headroom ? TOP - 8 : wide ? 40 : 36, plotBottom - Math.max(volH, wide ? 58 : low ? 26 : 38) - 4, inWay);
      const last = readAt.current;
      if (last?.id !== climb.id || !animate) readAt.current = { id: climb.id, to: free, y: free, at: now };
      else { last.y += (free - last.y) * (1 - Math.exp(-Math.min(64, Math.max(0, now - last.at)) / 90)); last.to = free; last.at = now; if (Math.abs(free - last.y) < 0.5) last.y = free; }
      readY = readAt.current!.y + (readBelow ? 0 : readH);
    } else { readAt.current = null; readY = readBelow ? Math.min(readY, plotBottom - readH) : readY; }
    // Everything written on the chart claims its box, so no two of them end up on top of each other.
    const hits = (p: Box, q: Box) => p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1];
    const taken: Box[] = [], solid: Box[] = []; // solid: the big number and the price you paid, which nothing may cover
    if (big && climb && b === 0) {
      solid.push(readBelow ? [readX - readW, readY, readX, readY + readH] : [readX - readW, readY - readH, readX, readY]);
      taken.push(...solid);
    }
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
      const ly = big ? plotBottom - volH - 14 : plotBottom - volH - 6, at: Box = [lx - 2, ly - 10, lx + 44, ly + 4];
      if (!big || !solid.some((q) => hits(q, at))) { ctx.fillText(big ? 'Start' : 'MATCH OPEN', lx, ly); if (big) taken.push(at); }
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
    const bodyW = barWidth(effW, big);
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
      const bars = shown.map((d, i) => ({ x: x(i), w: bodyW, open: y(d.open), close: y(d.close), high: y(d.high), low: y(d.low), up: d.close >= d.open }));
      const n = shown.length - 1, live = b === 0, moody = moodUp ? P.barUp : P.barDown;
      drawLand(ctx, bars.map((q) => [q.x, q.close] as [number, number]), effW, plotBottom, moody);
      ctx.globalCompositeOperation = 'lighter';
      bars.forEach((q, i) => { if (from !== null && i >= from) drawHalo(ctx, q, q.up ? P.barUp : P.barDown, i === n && live ? 22 : 16); });
      ctx.globalCompositeOperation = 'source-over';
      if (!volH) { const most = Math.max(...shown.map((d) => d.volume)) || 1; shown.forEach((d, i) => drawVolume(ctx, x(i), bodyW, plotBottom, d.volume / most, bars[i].up ? P.barUp : P.barDown, wide ? 58 : low ? 26 : 38)); }
      // What came before your trade stands back; the bar still moving takes the colour of the climb or the fall.
      const since = moves && live ? now - turned.current : 1e9, mine = moves && from !== null && entered.current ? now - entered.current.at : -1;
      bars.forEach((q, i) => {
        const now_ = i === n && live, lit_ = i === n - 1 ? flash(since) : 0;
        drawBlock(ctx, q, now_ ? mix(mix(P.barUp, P.hot, hot), P.barDown, V.fall) : q.up ? P.barUp : P.barDown, { back: now_ ? 0 : 1 - fade(i), white: Math.max(lit_ * 0.55, from !== null && i >= from ? run(i - from, n - from + 1, mine) * 0.35 : 0), wide: now_ ? snap(since) : 1 + lit_ * 0.15 });
      });
      ctx.globalAlpha = 1;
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
      if (big) {
        const at: Box = [x(i) - 13, plotBottom - 33, x(i) + 13, plotBottom - 7];
        if (!solid.some((q) => hits(q, at))) { newsBadge(ctx, x(i), plotBottom - 20, major, P, plotW, TOP); taken.push(at); }
        continue;
      }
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
    if (climb && b === 0) {
      const col = big ? tone : earnColor(P, climb.earn);
      const n = shown.length - 1;
      const start = Math.min(n, Math.max(0, idxOf(climb.from)));
      const base = y(climb.avg);
      if (big) {
        // The area you have won or lost, up from the price you paid, and one line for that price.
        const n0 = Math.max(0, start), tip = y(V.close);
        const g = ctx.createLinearGradient(0, base, 0, tip);
        g.addColorStop(0, alpha(col, 0.01)); g.addColorStop(1, alpha(col, 0.12));
        ctx.beginPath(); ctx.moveTo(x(n0), base);
        for (let i = n0; i <= n; i++) ctx.lineTo(x(i), y(shown[i].close));
        ctx.lineTo(x(n), base); ctx.closePath(); ctx.fillStyle = g;
        ctx.globalCompositeOperation = 'destination-over'; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; // behind the bars
        ctx.strokeStyle = alpha(P.text, 0.55); ctx.lineWidth = 1.5; ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.moveTo(x(n0), base); ctx.lineTo(plotW, base); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
        const label = `You paid ${fmtPrice(climb.avg)}`;
        ctx.font = `600 ${wide ? 14 : 11}px ${P.mono}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
        const lw = ctx.measureText(label).width, box = (r: number, m: number): Box => [r - lw - 4, m - 9, r + 4, m + 9];
        // Over or under its line, at the end of it or beside the big number: wherever it hides least, and close to the end when that is even.
        const beside = solid.length ? solid[0][0] - 12 : plotW - 14, near = climb.pnl >= 0 && base - y(V.close) < 44 ? 14 : -14;
        const hides = (q: Box) => solid.reduce((a, o) => a + (hits(o, q) ? 1e4 : 0), 0) + (q[1] < TOP - 10 || q[3] > plotBottom ? 1e4 : 0)
          + shown.reduce((a, d, k) => (x(k) + bodyW / 2 < q[0] || x(k) - bodyW / 2 > q[2] ? a : a + (y(d.high) < q[3] && y(d.low) > q[1] ? 1 : 0)), 0);
        const [lx, ly] = [[plotW - 14, base + near], [plotW - 14, base - near], [beside, base + near], [beside, base - near]].reduce((a, q) => (hides(box(q[0], q[1])) < hides(box(a[0], a[1])) ? q : a)) as [number, number];
        solid.push(box(lx, ly)); taken.push(box(lx, ly));
        ctx.fillStyle = alpha(P.bg, 0.72); ctx.beginPath(); ctx.roundRect(lx - lw - 4, ly - 9, lw + 8, 18, 4); ctx.fill();
        ctx.fillStyle = alpha(P.text, 0.85); ctx.fillText(label, lx, ly); // clear of the candles, and of portraits below the line
        ctx.textAlign = 'left';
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
      const size0 = wide ? 30 : 20, used: Array<[number, number]> = [], notes: Array<{ text: string; px: number; py: number; ring: string }> = [];
      const pin = (code: string, i: number, price: number, buy: boolean, mine: boolean, under: boolean, note?: string) => {
        const im = face(code, redraw), sz = mine ? size0 * 1.5 : size0, px = x(i);
        const near = shown.slice(Math.max(0, i - 1), i + 2); // clear of the candles next to it as well
        const stand = (down: boolean) => {
          let v = down ? Math.max(y(Math.min(...near.map((d) => d.low))), y(price)) + sz / 2 + 14 : Math.min(y(Math.max(...near.map((d) => d.high))), y(price)) - sz / 2 - 14;
          while (used.some(([ux, uy]) => Math.abs(ux - px) < sz * 1.05 && Math.abs(uy - v) < sz * 1.05)) v += (down ? 1 : -1) * 6;
          return v;
        };
        const inside = (v: number) => v - sz / 2 - 3 >= 0 && v + sz / 2 + 3 <= plotBottom;
        // A portrait that would be cut off by the edge of the graph stands on the other side of its price instead.
        const below = inside(stand(under)) || !inside(stand(!under)) ? under : !under, py = stand(below);
        used.push([px, py]);
        const spot: Box = [px - sz / 2 - 3, py - sz / 2 - 3, px + sz / 2 + 3, py + sz / 2 + 3];
        const covered = solid.some((q) => hits(q, spot)); // under the big number or the price you paid: only the arrow stays
        if (note && !covered) used.push([px, py + (below ? 1 : -1) * (sz / 2 + 14)]); // nobody stands on your label
        const ring = buy ? P.buy : P.sell, edgeY = below ? py - sz / 2 : py + sz / 2;
        ctx.globalAlpha = mine ? 1 : 0.9;
        ctx.fillStyle = ring; ctx.beginPath(); ctx.moveTo(px - 5, edgeY); ctx.lineTo(px + 5, edgeY); ctx.lineTo(px, edgeY + (below ? -8 : 8)); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
        if (covered) return;
        taken.push(spot);
        ctx.globalAlpha = mine ? 1 : 0.9;
        ctx.beginPath(); ctx.roundRect(px - sz / 2 - 2, py - sz / 2 - 2, sz + 4, sz + 4, 7); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.roundRect(px - sz / 2, py - sz / 2, sz, sz, 5); ctx.clip();
        ctx.fillStyle = P.bg; ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
        ctx.imageSmoothingEnabled = false; if (im) ctx.drawImage(im, px - sz / 2, py - sz / 2, sz, sz);
        ctx.restore();
        if (note && !(low && losing && below) && py + sz / 2 + 22 < plotBottom) notes.push({ text: note, px, py: py + (below ? 1 : -1) * (sz / 2 + 14), ring });
        ctx.globalAlpha = 1;
      };
      const at = (t0: number) => Math.floor((t0 - first) / tfMs);
      for (const m of props.markers) { const i = at(m.time); if (i < 0 || i >= shown.length) continue; const isBuy = (m.kind === 'entry') !== !!m.short; pin(props.me ?? '', i, m.price, isBuy, true, isBuy, isBuy ? 'You bought' : 'You sold'); }
      for (const v of props.rivals ?? []) { const i = at(v.time); if (i >= 0 && i < shown.length) pin(v.avatar, i, v.price, v.buy, false, v.buy); }
      // Your labels last, the newest first, and only where there is room for them.
      ctx.font = `600 ${wide ? 14 : 11}px ${P.mono}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const n of notes.reverse()) {
        const w = ctx.measureText(n.text).width / 2 + 3, box: Box = [n.px - w, n.py - 8, n.px + w, n.py + 8];
        if (box[0] < 0 || taken.some((q) => hits(q, box))) continue;
        taken.push(box); ctx.fillStyle = n.ring; ctx.fillText(n.text, n.px, n.py);
      }
      ctx.textAlign = 'left';
    }
    // last price line + tag (the tag glides with the candle)
    const lastCol = V.close >= real.open ? (big ? P.barUp : P.up) : big ? P.barDown : P.down;
    // The moving bar is solid light, and so is the bar you sold on while its rarity shows.
    if (big && b === 0 && style !== 'line') drawHead(ctx, x(data.length - 1), bodyW, tagY, plotW, mix(mix(P.barUp, P.hot, hot), P.barDown, V.fall), wide ? 1.5 : 1);
    if (award && lit.current) {
      const i = Math.max(0, Math.min(data.length - 1, idxOf(award.time))), d = shown[i], ends = [y(d.close), y(d.open)], up = !lastFill?.short;
      // It starts at the end your portrait hangs over, and stretches away from it.
      drawAward(ctx, { x: x(i), w: bodyW, price: up ? Math.min(...ends) : Math.max(...ends), open: up ? Math.max(...ends) : Math.min(...ends) }, RIBBON_LOOKS[award.rarity], now - lit.current.at, { scale: wide ? 1.4 : 1, longest: priceH * 0.35, calm: !!props.calm, still: !!props.reducedMotion });
    }
    if (big && b === 0 && style === 'line') drawEdge(ctx, x(data.length - 1) - bodyW / 2, x(data.length - 1) + bodyW / 2, tagY, (white, a) => alpha(mix(tone, '#ffffff', white), a), wide ? 1.5 : 1);
    ctx.strokeStyle = alpha(lastCol, big ? 0.7 : 0.45);
    ctx.setLineDash(big ? [] : [2, 3]);
    if (!big || style === 'line') { ctx.beginPath(); ctx.moveTo(big ? x(data.length - 1) : 0, tagY); ctx.lineTo(plotW, tagY); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.restore();
    ctx.fillStyle = lastCol;
    const tagH = wide ? 34 : 20;
    ctx.beginPath(); ctx.roundRect(plotW + 3, tagY - tagH / 2, axisW - 7, tagH, wide ? 6 : 4); ctx.fill();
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
    glow.current?.set({ w: plotW, h: plotBottom, x: x(data.length - 1), y: tagY, barW: bodyW, mood: moodUp ? P.barUp : P.barDown, live: mix(mix(P.barUp, P.hot, hot), P.barDown, V.fall), falling: V.fall > 0.5, heat: Math.min(1, Math.abs(pace) * 1.1), on: b === 0 });
    spot.current = (m) => ({ x: x(Math.max(0, Math.min(data.length - 1, idxOf(m.time)))), y: y(m.price) });
    // DOM overlays follow the same picture
    scale.current = { lo: V.lo, hi: V.hi, top: TOP, h: priceH, plotW, bottom: plotBottom, tagY, tagH };
    follow.current?.();
    if (climbEl.current) {
      climbEl.current.style.transform = `translate(${readX}px, ${readY}px)`;
      climbEl.current.classList.toggle('below', readBelow);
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
        || Math.abs(V.high - target.high) * px > 0.2 || Math.abs(V.low - target.low) * px > 0.2 || V.shift > 0.2 || Math.abs(V.top - target.top) > 0.2 || Math.abs(V.glow - target.glow) > 0.01 || Math.abs(V.red - target.red) > 0.01 || Math.abs(V.fall - target.fall) > 0.01 || Math.abs(V.over - target.over) * px > 0.2 || Math.abs(V.lift - target.lift) > 0.2 || Math.abs(V.vol - target.vol) > vmax * 0.01) return false;
      if (revealAt.current && now - revealAt.current < REVEAL_MS) return false;
      for (const t of born.current.values()) if (t && now - t < POP_MS) return false;
      if (readAt.current && Math.abs(readAt.current.y - readAt.current.to) > 0.5) return false;
      if (moves && style !== 'line' && (now - turned.current < TURN_MS || (entered.current && running(now - entered.current.at)))) return false;
      return true;
    };
    const frame = (now: number) => {
      const V = view.current!;
      const dt = Math.min(64, Math.max(0, now - lastFrame.current)), k = 1 - Math.exp(-dt / SMOOTH_MS), slow = 1 - Math.exp(-dt / GLOW_MS), glide = 1 - Math.exp(-dt / GLIDE_MS);
      lastFrame.current = now;
      for (const key of Object.keys(target) as Array<keyof View>) V[key] += (target[key] - V[key]) * (key === 'glow' || key === 'red' ? slow : key === 'fall' ? glide : big && GLIDES.has(key) ? glide : k);
      const done = !animate || settled(now), shining = !!award && now - lit.current!.at < RIBBON_LOOKS[award.rarity].ms;
      if (done) Object.assign(V, target);
      draw(now);
      raf.current = 0;
      if (award && !shining) props.onAwardDone?.();
      if (!done || shining) raf.current = requestAnimationFrame(frame);
    };
    const now = performance.now();
    if (animate && !settled(now)) {
      // Coming out of rest: do not count the idle time as animation time.
      if (now - lastFrame.current > 100) lastFrame.current = now;
      // The next frame draws it, before the screen shows anything. Drawing here as well did the whole chart twice for every price.
      if (resized) draw(now);
      raf.current = requestAnimationFrame(frame);
    } else { Object.assign(view.current!, target); draw(now); if (award) raf.current = requestAnimationFrame(frame); }
  }, [data, layout, size, effW, count, props.indicators, props.markers, props.headlines, hover, props.candles, props.sessionOpen, props.levels, props.highlights, style, offset, props.themeKey, props.reducedMotion, fresh, props.climb, props.rivals, props.me, big, speed, red, anchor, lift, props.headroom, !exits, props.award, props.calm, lively]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoverCandle = hover !== null ? data[hover.i] : data[data.length - 1];
  const hoverMarker = hover && layout ? props.markers.find((m) => m.time >= layout.first && layout.idxOf(m.time) === hover.i) : undefined;
  const lastPt = layout && data.length ? { up: data[data.length - 1].close >= data[data.length - 1].open } : null;
  const prevClose = data.length > 1 ? data[data.length - 2].close : null;

  return (
    <div
      ref={wrap}
      style={{ '--price-scale': `${axisW}px` } as CSSProperties}
      className={`chart-wrap ${pull ? 'pulling' : ''} ${lively ? 'chart-lit' : ''} ${big ? `chart-big ${wide ? 'chart-wide' : low ? 'chart-low' : ''}` : ''}`}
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
      {moves && <div ref={glowBox} className="graph-fx" aria-hidden />}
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
      {layout && b === 0 && props.climb && <ClimbRead at={climbEl} climb={props.climb} still={!!props.reducedMotion} big={big} />}
      {layout && fresh.map((f) => {
        if (f.time < layout.first) return null;
        const i = Math.min(data.length - 1, layout.idxOf(f.time));
        const buy = f.kind === 'entry';
        return (
          <div key={f.id} ref={(el) => { if (el) fxEls.current.set(f.id, el); else fxEls.current.delete(f.id); }} className={`chart-fill-fx ${buy !== !!f.short ? 'buy' : 'sell'} ${f.tier ? `tier-${f.tier}` : ''} ${layout.x(i) > plotW - 230 ? 'flip' : ''}`} aria-hidden>
            <span className="beam" />
            <span className="ring" /><span className="ring r2" />
            {Array.from({ length: 8 }, (_, k) => <i key={k} className="spark-bit" style={{ ['--a' as string]: `${k * 45 + 12}deg` }} />)}
            {!big && <span className="fx-label mono"><b>{fillLabel(f)}</b> {fmtQty(f.quantity)} @ {fmtPrice(f.price)}</span>}
          </div>
        );
      })}
      {b > 0 && <button className="btn small chart-live-btn" onClick={() => setBack(0)}>Live ›</button>}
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
function ClimbRead({ at, climb, still, big }: { at: RefObject<HTMLDivElement>; climb: Climb; still: boolean; big: boolean }) {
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
          <RollNum value={climb.pnl} format={signedUsd} disabled={still} cells={big} className="climb-usd mono" />
          <span className="climb-ret mono">{climb.ended ? `${climb.rarity && climb.rarity !== 'common' ? `${RARITY_NAME[climb.rarity]} trade` : 'Closed'} · ` : ''}{climb.tag ? signedPct(climb.ret, 1) : upDown(climb.ret, 2)}</span>
        </div>
      </div>
    </>
  );
}
