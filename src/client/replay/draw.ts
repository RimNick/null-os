import type { MatchMode } from '../../core/match/match';
import { beats, playhead, pnlAt, priceAt, samples, type ReplayClip } from '../../core/scoring/replay';
import { SLASH_A, SLASH_B } from '../components/Logo';
import { coinTint } from '../components/Coin';
import { price as fmtPrice, signedPct, signedUsd } from '../format';
import { drawBar, drawEdge } from '../match/bars';
import { drawLight, lightAt, trackOf } from '../match/light';
import { CLOSED_BY, positionTag } from '../match/tradeWords';

/**
 * One frame of a trade replay, `t` seconds in. The picture depends on nothing but the clip and `t`, so the player, its
 * slider and the saved video all show the same thing, at any frame rate. It has the look of the match chart: solid green
 * and red bars on an empty ground, a light running over their tops and a neon number.
 */
export const VIEW = { w: 1920, h: 1080 };
export type Who = { name: string; portrait: CanvasImageSource | null };
export type Look = { up: string; hot: string; down: string; barDown: string; bg: string; text: string; dim: string };
export const LOOK: Look = { up: '#baff86', hot: '#ffe23d', down: '#bd737b', barDown: '#ff4757', bg: '#060a08', text: '#e6ece8', dim: '#8b988f' };
const FONT = '"Chakra Petch", "Segoe UI", system-ui, sans-serif';
/** Ready before the first frame, or the numbers would be drawn in a stand-in font. */
export const fontsReady = () => Promise.all(['500 40px "Chakra Petch"', '600 40px "Chakra Petch"'].map((f) => document.fonts.load(f))).then(() => undefined, () => undefined);

const MODE: Record<MatchMode, string> = { ranked: 'Ranked', casual: 'Casual', standing: 'Last Trader Standing', winner: 'Winner Takes All', custom: 'Custom match', bots: 'Match against bots', personal: 'Personal Trading', boss: 'Boss Battle' };
export const modeName = (m: MatchMode) => MODE[m] ?? 'Match';
/** Always on the picture: a saved clip leaves the game, so it has to say by itself that no real money was made. */
export const honesty = (c: ReplayClip) => (c.market === 'historical' ? `Paper trading, no real money. Real past prices${c.source ? ` from ${c.source}` : ''}, estimated trades.` : 'Paper trading, no real money. Simulated market.');
/** "4:10" of match time. */
export const heldFor = (c: ReplayClip) => { const s = Math.max(1, Math.round(c.heldMs / 1000 / c.speed)); return s < 60 ? `${s} seconds` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} minutes`; };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const out = (v: number) => 1 - (1 - clamp(v)) ** 3;
const pop = (v: number) => { const t = clamp(v); return 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2; };
function mix(a: string, b: string, k: number) {
  const at = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * clamp(k)).toString(16).padStart(2, '0')).join('')}`;
}
const alpha = (c: string, a: number) => c + Math.round(clamp(a) * 255).toString(16).padStart(2, '0');

const PLOT = { x: 70, right: 1690, top: 190, bottom: 930 }, HEAD = 1330, CANDLES = 48, GAP = (HEAD - PLOT.x) / CANDLES;
/** The number hangs over this many candles, and needs this much room above them. */
const UNDER = 13, ROOM = 270;

type Scale = { lo: number; hi: number; over: number };
/** The scale for one moment: what is on screen, the price paid, and free space for the number. */
function scaleAt(c: ReplayClip, u: number): Scale {
  const from = Math.max(0, Math.floor(u - CANDLES * c.per)), to = Math.floor(u), now = priceAt(c, u);
  let hi = now, lo = now, over = now;
  for (let i = from; i <= to; i++) {
    const h = c.bars[i * 4 + 1];
    hi = Math.max(hi, h); lo = Math.min(lo, c.bars[i * 4 + 2]);
    if (i >= u - UNDER * c.per) over = Math.max(over, h);
  }
  if (u >= c.fills[0].u) { hi = Math.max(hi, c.entry); lo = Math.min(lo, c.entry); }
  const pad = (hi - lo) * 0.1 || hi * 0.004;
  hi += pad; lo -= pad;
  const f = ROOM / (PLOT.bottom - PLOT.top);
  return { lo, hi: Math.max(hi, (over - f * lo) / (1 - f)), over };
}
/** Averaged over the last half second, so the scale glides without having to remember the frame before. */
function glide(c: ReplayClip, t: number): Scale {
  const n = 12, sum = { lo: 0, hi: 0, over: 0 };
  for (let k = 0; k < n; k++) { const s = scaleAt(c, playhead(c, t - k * 0.045)); sum.lo += s.lo / n; sum.hi += s.hi / n; sum.over += s.over / n; }
  const now = priceAt(c, playhead(c, t));
  return { lo: Math.min(sum.lo, now), hi: Math.max(sum.hi, now), over: Math.max(sum.over, now) };
}
/** How fast the trade is gaining, 0 to 1, against what it made in all. */
function heat(c: ReplayClip, t: number) {
  const b = beats(c);
  if (t < b.go) return 0;
  const d = 0.6, gain = (pnlAt(c, playhead(c, t)) - pnlAt(c, playhead(c, Math.max(b.go, t - d)))) / c.pnl, fair = d / (b.sell - b.go);
  return clamp(gain / fair / 2.6);
}
const heatNow = (c: ReplayClip, t: number) => { let s = 0; for (let k = 0; k < 8; k++) s += heat(c, t - k * 0.06); return s / 8; };

/** Colour of the live price `t` seconds in: light green, bright yellow while it races, red under the price paid. */
function toneAt(c: ReplayClip, t: number, look: Look) {
  const b = beats(c), sold = t >= b.sell, h = sold ? 1 : heatNow(c, t);
  const red = t >= b.buy && !sold ? smooth(0.5 - (pnlAt(c, playhead(c, t, b)) / c.pnl) * 60) : 0;
  return mix(mix(look.up, look.hot, smooth((h - 0.5) / 0.38)), look.barDown, red);
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, k] of [[0, 0.8], [0.08, 0.58], [0.18, 0.37], [0.3, 0.21], [0.45, 0.1], [0.62, 0.04], [0.8, 0.01], [1, 0]]) g.addColorStop(at, alpha(color, k * a));
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** The neon sign of the match chart: a pale tube with its colour spilling around it. Digits share one width, so it stands still while it counts. */
function neon(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, dpr: number, align: 'center' | 'right' = 'center') {
  ctx.font = `500 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = [...text].map((ch) => (ch >= '0' && ch <= '9' ? size * 0.66 : ctx.measureText(ch).width)), total = w.reduce((a, v) => a + v, 0);
  const put = () => { let at = align === 'center' ? x - total / 2 : x - total; [...text].forEach((ch, i) => { ctx.fillText(ch, at + w[i] / 2, y); at += w[i]; }); };
  ctx.save();
  ctx.shadowColor = color; ctx.fillStyle = color;
  ctx.shadowBlur = size * 0.62 * dpr; ctx.globalAlpha *= 0.75; put(); ctx.globalAlpha /= 0.75;
  ctx.shadowBlur = size * 0.2 * dpr; put();
  ctx.shadowBlur = size * 0.05 * dpr; ctx.fillStyle = mix(color, '#ffffff', 0.74); put();
  ctx.restore();
}

export function drawReplay(ctx: CanvasRenderingContext2D, c: ReplayClip, who: Who, t: number, look: Look = LOOK) {
  const scale = ctx.canvas.width / VIEW.w;
  const b = beats(c), u = playhead(c, t, b), per = c.per, now = priceAt(c, u), pnl = pnlAt(c, u);
  const buyU = c.fills[0].u, sellU = c.fills[c.fills.length - 1].u, open = t >= b.buy, sold = t >= b.sell;
  const S = glide(c, t), H = PLOT.bottom - PLOT.top;
  const y = (p: number) => PLOT.top + (1 - (p - S.lo) / (S.hi - S.lo)) * H;
  const x = (at: number) => HEAD + ((at - u) / per) * GAP;
  const tone = toneAt(c, t, look);
  const card = out((t - b.card) / 0.5);

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.setLineDash([]); ctx.lineJoin = 'round';
  ctx.fillStyle = look.bg; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const headY = y(now);

  // price scale
  ctx.font = `500 26px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const raw = (S.hi - S.lo) / 5, mag = 10 ** Math.floor(Math.log10(raw)), step = ([1, 2, 2.5, 5, 10].find((k) => k * mag >= raw) ?? 10) * mag;
  for (let p = Math.ceil(S.lo / step) * step; p <= S.hi; p += step) {
    ctx.fillStyle = 'rgba(186,255,134,0.055)'; ctx.fillRect(PLOT.x, y(p) - 1, PLOT.right - PLOT.x, 2);
    if (Math.abs(y(p) - headY) > 44) { ctx.fillStyle = alpha(look.dim, 0.75); ctx.fillText(fmtPrice(p), PLOT.right + 22, y(p)); }
  }

  ctx.save(); ctx.beginPath(); ctx.rect(PLOT.x, PLOT.top - 60, PLOT.right - PLOT.x, H + 110); ctx.clip();
  // what the trade has won or lost, up from the price paid
  const base = y(c.entry);
  if (open) {
    const end = Math.min(u, sellU), g = ctx.createLinearGradient(0, base, 0, headY === base ? base + 1 : headY);
    g.addColorStop(0, alpha(tone, 0.01)); g.addColorStop(1, alpha(tone, 0.12));
    ctx.beginPath(); ctx.moveTo(x(buyU), base); ctx.lineTo(x(buyU), y(priceAt(c, buyU)));
    for (let k = Math.ceil(buyU); k < end; k++) ctx.lineTo(x(k), y(c.bars[k * 4 + 3]));
    ctx.lineTo(x(end), y(priceAt(c, end))); ctx.lineTo(x(end), base); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  }
  // candles: the newest one is drawn by the price itself, so its right edge is always at the live price
  const litX: number[] = [], litTop: number[] = [], litBody: Array<[number, number]> = [], litColor: string[] = [];
  const n = samples(c), g0 = Math.max(0, Math.floor((u - (CANDLES + 1) * per) / per));
  for (let k = g0; k * per - 1 < u; k++) {
    const a = k * per, z = Math.min(a + per - 1, n - 1), done = Math.min(z, Math.floor(u)), live = u < z;
    if (a >= n) break;
    let hi = c.bars[a * 4], lo = hi;
    for (let i = a; i <= done; i++) { hi = Math.max(hi, c.bars[i * 4 + 1]); lo = Math.min(lo, c.bars[i * 4 + 2]); }
    const o = c.bars[a * 4], cl = live ? now : c.bars[z * 4 + 3];
    hi = Math.max(hi, cl, o); lo = Math.min(lo, cl, o);
    const x0 = x(a - 1) + GAP * 0.12, x1 = Math.max(x0 + 3, Math.min(x(z) - GAP * 0.12, HEAD)), w = x1 - x0, mid = (x0 + x1) / 2;
    ctx.globalAlpha = (open && z < buyU ? 0.5 + 0.5 * (1 - smooth((t - b.buy) / 0.5)) : 1) * smooth((x0 - PLOT.x + GAP) / (GAP * 5));
    drawBar(ctx, { x: mid, w, open: y(o), close: y(cl), high: y(hi), low: y(lo), up: cl >= o }, { up: look.up, down: look.barDown });
    if (open && z >= buyU && a <= sellU) {
      const top = y(Math.max(o, cl));
      litX.push(mid); litTop.push(live ? y(cl) : top); litBody.push([top, Math.max(2.5, y(Math.min(o, cl)) - top)]);
      litColor.push(live || z >= u - per ? tone : cl < c.entry !== !!c.short ? look.barDown : look.up);
    }
  }
  ctx.globalAlpha = 1;
  if (litX.length > 1) {
    // The same light as on the match chart, longer while the trade races. It sets off at fixed times, so any moment can be drawn by itself.
    const path = { xs: litX, tops: litTop, bodies: litBody, barW: GAP * 0.76, colors: litColor }, track = trackOf(path), since = t - b.buy, every = 1.15, stretch = 0.25 + 0.6 * heatNow(c, t), lights = [];
    for (let i = Math.max(0, Math.floor(since / every) - 2); i * every <= since && b.buy + i * every < b.sell; i++) { const l = lightAt((since - i * every) / every, track.span, stretch); if (l) lights.push(l); }
    drawLight(ctx, path, track, lights, { height: 80, size: 1.9, light: 0.95, core: 0.85 });
  }
  if (open) {
    ctx.strokeStyle = alpha(look.text, 0.5); ctx.lineWidth = 2.5; ctx.setLineDash([12, 10]);
    ctx.beginPath(); ctx.moveTo(x(buyU), base); ctx.lineTo(x(buyU) + (PLOT.right - x(buyU)) * out((t - b.buy) / 0.5), base); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();

  // live price
  ctx.strokeStyle = alpha(open ? tone : look.up, 0.55); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(HEAD, headY); ctx.lineTo(PLOT.right, headY); ctx.stroke();
  ctx.fillStyle = open ? tone : look.up; ctx.beginPath(); ctx.roundRect(PLOT.right + 6, headY - 26, 196, 52, 8); ctx.fill();
  ctx.fillStyle = look.bg; ctx.font = `600 30px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(fmtPrice(now), PLOT.right + 22, headY + 2);
  drawEdge(ctx, HEAD - GAP * 0.88, HEAD, headY, (white, a) => alpha(mix(open ? tone : look.up, '#ffffff', white), a), 1.9);

  // your trades: bought below the price, sold above it
  c.fills.forEach((f, i) => {
    if (u < f.u || !open || (i === c.fills.length - 1 && !sold)) return;
    const mine = i === 0 || i === c.fills.length - 1, buys = f.open !== !!c.short, dir = buys ? 1 : -1, px = x(f.u);
    if (px < PLOT.x + 40 || (i === c.fills.length - 1 && card >= 1)) return;
    const k = Math.floor(f.u);
    let edge = f.price;
    for (let j = Math.max(0, k - per); j <= Math.min(u, k + per); j++) edge = buys ? Math.min(edge, c.bars[j * 4 + 2]) : Math.max(edge, c.bars[j * 4 + 1]);
    const age = i === 0 ? t - b.buy : i === c.fills.length - 1 ? t - b.sell : 1, s = mine ? 74 : 34, py = y(edge) + dir * (s / 2 + 26), ring = buys ? look.up : look.down;
    ctx.save(); ctx.globalAlpha = 1 - card; ctx.translate(px, py); const z = Math.max(0.01, pop(age / 0.35)); ctx.scale(z, z);
    ctx.fillStyle = ring;
    ctx.beginPath(); ctx.moveTo(-10, -dir * s / 2); ctx.lineTo(10, -dir * s / 2); ctx.lineTo(0, -dir * (s / 2 + 16)); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-s / 2 - 4, -s / 2 - 4, s + 8, s + 8, 12); ctx.fill();
    if (mine) {
      ctx.fillStyle = look.bg; ctx.fillRect(-s / 2, -s / 2, s, s);
      if (who.portrait) { ctx.imageSmoothingEnabled = false; ctx.drawImage(who.portrait, -s / 2, -s / 2, s, s); }
      if (i === 0) { ctx.fillStyle = ring; ctx.font = `600 30px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(c.short ? 'Bet down' : 'Bought', 0, dir * (s / 2 + 30)); }
    }
    ctx.restore();
  });

  // the number, over the newest candles
  if (open) {
    const hit = sold ? Math.sin(Math.PI * clamp((t - b.sell) / 0.5)) : 0, size = (92 + 22 * clamp(pnl / c.pnl)) * (1 + 0.16 * hit), ny = Math.max(PLOT.top + 40, y(S.over) - 104 - 80 * smooth((t - b.sell + 0.15) / 0.3)); // makes way for your portrait at the sale
    ctx.save(); ctx.globalAlpha = smooth((t - b.buy - 0.1) / 0.25) * (1 - card);
    neon(ctx, signedUsd(pnl), HEAD - 20, ny - 26, size, tone, scale);
    ctx.fillStyle = mix(tone, '#ffffff', 0.35); ctx.font = `600 38px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(`${sold ? `${closedWord(c)}  ` : ''}${signedPct(pnl / c.cost)}`, HEAD - 20, ny + 46);
    ctx.restore();
    if (sold && card < 1) burst(ctx, HEAD, headY, t - b.sell, look.hot, look.up);
  }

  header(ctx, c, who, look, 1);
  footer(ctx, c, look);
  if (card > 0) endCard(ctx, c, who, look, t - b.card, scale);
  // in from black, and out to it
  const dark = Math.max(1 - t / 0.35, (t - b.end + 0.35) / 0.35);
  if (dark > 0) { ctx.fillStyle = `rgba(0,0,0,${clamp(dark)})`; ctx.fillRect(0, 0, VIEW.w, VIEW.h); }
}

const closedWord = (c: ReplayClip) => (c.closedBy === 'order' ? (c.short ? 'Closed' : 'Sold') : CLOSED_BY[c.closedBy]);

function burst(ctx: CanvasRenderingContext2D, x: number, y: number, age: number, hot: string, up: string) {
  const k = clamp(age / 1), far = 1 - (1 - k) ** 3;
  if (k >= 1) return;
  ctx.save(); ctx.globalAlpha = 1 - k;
  ctx.strokeStyle = hot; ctx.lineWidth = 5 * (1 - k) + 1; ctx.beginPath(); ctx.arc(x, y, 20 + 230 * far, 0, 7); ctx.stroke();
  for (let i = 0; i < 30; i++) {
    const a = i * 0.2094 + (i % 3) * 0.09, d = (150 + (i % 5) * 62) * far;
    ctx.fillStyle = i % 3 ? hot : up; ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + 90 * k * k, 7 * (1 - k) + 1, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function coin(ctx: CanvasRenderingContext2D, symbol: string, x: number, y: number, r: number) {
  const tint = coinTint(symbol);
  ctx.save(); ctx.fillStyle = tint; ctx.globalAlpha = 0.28; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = tint; ctx.lineWidth = r * 0.1; ctx.beginPath(); ctx.arc(x, y, r * 0.95, 0, 7); ctx.stroke();
  ctx.fillStyle = tint; ctx.font = `600 ${r * 1.05}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(symbol[0], x, y + r * 0.06); ctx.restore();
}
const logo = typeof Path2D === 'undefined' ? null : new Path2D(`${SLASH_A} ${SLASH_B}`);
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  if (!logo) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 52, size / 52); ctx.translate(-30, -38); ctx.fillStyle = color; ctx.fill(logo); ctx.restore();
}

function header(ctx: CanvasRenderingContext2D, c: ReplayClip, who: Who, look: Look, a: number) {
  ctx.save(); ctx.globalAlpha = a; ctx.textBaseline = 'middle';
  coin(ctx, c.symbol, 112, 92, 40);
  ctx.textAlign = 'left'; ctx.fillStyle = look.text; ctx.font = `600 54px ${FONT}`; ctx.fillText(c.symbol, 176, 94);
  const w = ctx.measureText(c.symbol).width, tag = positionTag(c);
  ctx.fillStyle = look.dim; ctx.font = `500 32px ${FONT}`; ctx.fillText([tag, modeName(c.mode)].filter(Boolean).join('  '), 176 + w + 26, 97);
  ctx.textAlign = 'right'; ctx.fillStyle = look.text; ctx.font = `600 38px ${FONT}`; ctx.fillText(who.name, who.portrait ? 1756 : 1850, 95);
  if (who.portrait) { ctx.imageSmoothingEnabled = false; ctx.drawImage(who.portrait, 1776, 54, 76, 76); }
  ctx.restore();
}
function footer(ctx: CanvasRenderingContext2D, c: ReplayClip, look: Look) {
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  mark(ctx, 72, 1006, 34, look.up); ctx.fillStyle = look.text; ctx.font = `600 36px ${FONT}`; ctx.fillText('NULL', 130, 1025);
  ctx.textAlign = 'right'; ctx.fillStyle = look.dim; ctx.font = `500 28px ${FONT}`; ctx.fillText(honesty(c), 1850, 1025);
}

/** The last seconds: what the trade made, large enough to read on a phone. */
function endCard(ctx: CanvasRenderingContext2D, c: ReplayClip, who: Who, look: Look, age: number, scale: number) {
  const k = out(age / 0.5), cx = VIEW.w / 2, rise = (1 - k) * 40;
  ctx.save(); ctx.globalAlpha = k * 0.9; ctx.fillStyle = look.bg; ctx.fillRect(0, 150, VIEW.w, 835);
  ctx.globalAlpha = k; glow(ctx, cx, 500, 700, look.hot, 0.24);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (who.portrait) { ctx.imageSmoothingEnabled = false; ctx.drawImage(who.portrait, cx - 90, 176 + rise, 180, 180); }
  neon(ctx, signedUsd(c.pnl), cx, 512 + rise, 190, look.hot, scale);
  ctx.fillStyle = look.text; ctx.font = `600 58px ${FONT}`;
  ctx.fillText(`${signedPct(c.ret, 1)} on ${c.symbol}${positionTag(c) ? `, ${positionTag(c)}` : ''}`, cx, 650 + rise);
  const facts: Array<[string, string]> = [[c.short ? 'Bet down at' : 'Bought at', fmtPrice(c.entry)], [c.closedBy === 'order' ? (c.short ? 'Closed at' : 'Sold at') : `${CLOSED_BY[c.closedBy]} at`, fmtPrice(c.exit)], ['Held for', heldFor(c)]];
  facts.forEach(([label, value], i) => {
    const fx = cx + (i - 1) * 430; ctx.globalAlpha = out((age - 0.25 - i * 0.12) / 0.4);
    ctx.fillStyle = look.dim; ctx.font = `500 32px ${FONT}`; ctx.fillText(label, fx, 770); ctx.fillStyle = look.text; ctx.font = `600 46px ${FONT}`; ctx.fillText(value, fx, 826);
  });
  ctx.restore();
}
