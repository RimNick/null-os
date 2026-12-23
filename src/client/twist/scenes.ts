import type { TwistId } from '../../core/match/twists';
import { add, back, body, bounce, burst, clamp, flame, glow, in3, inOut, mix, motes, out3, portrait, pulse, rays, rgba, ring, rnd, seg, shock, TAU, wash, type Face } from '../finish/engine';
import { all, ambience, at, candles, FONT, ME, mid, poly, sky, stars, text, type Crowd, type Draw, type Seat } from './kit';
import { PARTY } from './party';
export { ME, type Crowd, type Seat } from './kit';

/**
 * The scenario intros (the ones added in 0.3.43 are in party.ts). Like the win and loss animations they are pure functions of time, drawn with the same kit,
 * with everyone in the match on screen. `t` starts when the roll lands. The name and rule sit in the upper part of the
 * screen, so the action stays around the avatars. No scene flashes: brightness jumps happen at most once or twice.
 */
const NEWS = ['MARKETS ON EDGE', 'EXPERTS BAFFLED', 'COIN DOES THING', 'ANALYST SEEN RUNNING', 'SOURCES SAY "MAYBE"', 'MORE NEWS AFTER THIS NEWS', 'RUMOUR DENIES RUMOUR', 'CHART GOES SIDEWAYS, THEN NOT'];
const LIES: Array<[string, string]> = [['COIN TO TRIPLE', 'COIN TO TRIPE'], ['BUY NOW', 'BYE NOW'], ['TRUSTED SOURCE', 'SOMEONE\'S COUSIN'], ['CONFIRMED', 'MADE UP'], ['BIG NEWS', 'PIG NEWS'], ['INSIDER REVEALS', 'INSIDER GUESSES']];

/** A charging bull facing right, head down. (x, y) is the ground under its middle, `u` its height. */
function bull(c: CanvasRenderingContext2D, x: number, y: number, u: number, stride: number, color: string, edge: string) {
  c.save(); c.translate(x, y); c.scale(u, u); c.lineJoin = 'round'; c.lineCap = 'round';
  // Legs swing in pairs.
  c.strokeStyle = color; c.lineWidth = 0.11;
  for (const [hx, ph] of [[-0.62, 0], [-0.5, 1.9], [0.3, 2.6], [0.42, 0.8]] as const) { const a = Math.sin(stride + ph) * 0.62; c.beginPath(); c.moveTo(hx, -0.45); c.lineTo(hx + Math.sin(a) * 0.24, -0.22); c.lineTo(hx + Math.sin(a) * 0.3 - Math.max(0, Math.cos(stride + ph)) * 0.16, -0.02 - Math.max(0, Math.cos(stride + ph)) * 0.1); c.stroke(); }
  c.lineWidth = 0.045; c.beginPath(); c.moveTo(-0.78, -0.72); c.quadraticCurveTo(-1.05, -0.95 + Math.sin(stride) * 0.1, -1.18, -0.7); c.stroke();
  c.beginPath(); c.moveTo(-0.8, -0.7); c.bezierCurveTo(-0.6, -0.86, -0.2, -0.76, 0.05, -0.9); c.bezierCurveTo(0.25, -1.06, 0.5, -1.0, 0.64, -0.8); c.lineTo(0.92, -0.62); c.lineTo(1.0, -0.4); c.lineTo(0.9, -0.3); c.lineTo(0.7, -0.4); c.bezierCurveTo(0.6, -0.22, 0.35, -0.2, 0.2, -0.28); c.bezierCurveTo(-0.1, -0.2, -0.4, -0.3, -0.55, -0.32); c.bezierCurveTo(-0.8, -0.3, -0.88, -0.55, -0.8, -0.7); c.closePath(); c.fillStyle = color; c.fill(); c.strokeStyle = edge; c.lineWidth = 0.022; c.stroke();
  c.strokeStyle = '#f3ead0'; c.lineWidth = 0.06; c.beginPath(); c.moveTo(0.74, -0.72); c.quadraticCurveTo(0.86, -1.0, 1.14, -0.96); c.stroke(); c.beginPath(); c.moveTo(0.8, -0.68); c.quadraticCurveTo(1.0, -0.86, 1.2, -0.74); c.stroke();
  c.fillStyle = '#eafff0'; c.beginPath(); c.arc(0.82, -0.56, 0.028, 0, TAU); c.fill(); c.restore();
}
/** Whale facing right, centred on (0, 0), about 2 units long. */
function whale(c: CanvasRenderingContext2D, wag: number) {
  c.beginPath(); c.moveTo(1, 0.02);
  c.bezierCurveTo(0.98, -0.3, 0.5, -0.36, 0.1, -0.3); c.bezierCurveTo(-0.3, -0.24, -0.55, -0.1, -0.78, -0.03 + wag * 0.5);
  c.lineTo(-1.08, -0.24 + wag); c.lineTo(-0.96, 0.02 + wag); c.lineTo(-1.08, 0.2 + wag); c.lineTo(-0.76, 0.08 + wag * 0.5);
  c.bezierCurveTo(-0.5, 0.2, -0.1, 0.3, 0.3, 0.3); c.bezierCurveTo(0.8, 0.3, 1.02, 0.2, 1, 0.02); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(0.3, 0.22); c.lineTo(0.0, 0.56 - wag * 0.6); c.lineTo(0.08, 0.2); c.closePath(); c.fill();
}
/** One wing: feathers fanned from a shoulder. `open` 0–1, `side` -1 or 1. */
function wing(s: Crowd, x: number, y: number, side: -1 | 1, open: number, reach: number, edge: number) {
  const { c } = s;
  for (let i = 13; i >= 0; i--) {
    const k = i / 13, a = mix(1.45, mix(-0.75, 1.2, k), open), len = reach * mix(0.35, 1.05 - k * 0.45, open), wd = reach * 0.085;
    c.save(); c.translate(x + side * k * reach * 0.05, y + k * reach * 0.06); c.scale(side, 1); c.rotate(a);
    c.beginPath(); c.moveTo(0, -wd * 0.6); c.quadraticCurveTo(len * 0.6, -wd * 1.2, len, 0); c.quadraticCurveTo(len * 0.6, wd * 1.1, 0, wd * 0.6); c.closePath();
    c.fillStyle = i % 2 ? '#0b0709' : '#1c0f15'; c.fill(); c.strokeStyle = rgba(s.tone[0], edge * (0.25 + 0.4 * (1 - k))); c.lineWidth = Math.max(1, s.S * 0.012); c.stroke(); c.restore();
  }
}

export const SCENES: Record<TwistId, Draw> = {
  ...PARTY,
  double_trouble(s) {
    const { c, w, h, t, S } = s, O = s.main, M = mid(s), snap = 1.68;
    ambience(s, 0.5);
    // Behind them the price swings, then swings twice as hard, then twice that.
    const amp = S * (0.22 + 0.24 * back(seg(t, 0.75, 1.0)) + 0.5 * back(seg(t, snap, snap + 0.3))), wave = (x: number) => (Math.sin(x / (S * 1.15) + t * 3.2) + 0.5 * Math.sin(x / (S * 0.47) - t * 4.1)) * amp * 0.75, cy = s.y - S * 0.1, on = seg(t, 0, 0.35);
    c.strokeStyle = 'rgba(200,220,210,0.09)'; c.lineWidth = 1; for (let i = -5; i <= 5; i++) { const y = cy + i * amp * 0.45; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (const d of [0, 1]) { const g = c.createLinearGradient(0, cy, 0, cy + (d ? 1 : -1) * amp * 1.3); g.addColorStop(0, rgba(s.tone[d], 0.05)); g.addColorStop(1, rgba(s.tone[d], 0.5)); c.save(); c.beginPath(); c.rect(0, d ? cy : 0, w, d ? h : cy); c.clip(); c.fillStyle = g; c.beginPath(); c.moveTo(0, cy); for (let i = 0; i <= 120; i++) c.lineTo((i / 120) * w * on, cy + wave((i / 120) * w)); c.lineTo(w * on, cy); c.closePath(); c.fill(); c.strokeStyle = s.tone[d]; c.lineWidth = S * 0.045; c.beginPath(); for (let i = 0; i <= 120; i++) c.lineTo((i / 120) * w * on, cy + wave((i / 120) * w)); c.stroke(); c.restore(); }
    // Everyone splits in two, snaps back together, and then has to ride it.
    const d = 0.16 * Math.sin(seg(t, 0.15, 0.7) * Math.PI) + 0.46 * (t < 1.5 ? back(seg(t, 0.8, 1.1)) : 1 - in3(seg(t, 1.5, snap))), ride = seg(t, snap, snap + 0.3);
    for (const side of [-1, 1]) all(s, (i, p) => ({ dx: side * d, dy: Math.sin(t * 9 + i) * d * 0.12 + (clamp(wave(p.x) / S, -0.55, 0.16)) * ride, rot: side * d * 0.14 + clamp((wave(p.x + S * 0.3) - wave(p.x - S * 0.3)) / S, -0.6, 0.6) * 0.5 * ride, a: d > 0.01 ? 0.82 : side > 0 ? 1 : 0, tint: s.tone[side < 0 ? 0 : 1], tintA: Math.min(0.4, d), edge: O, shadow: 0.5 }));
    s.seats.forEach((p, i) => { burst(at(s, p), snap, 16, [O, ...s.tone], { reach: 1.1, salt: i * 7, len: 0.8 }); });
    const y = Math.min(h * 0.915, s.ground + S * 0.62), q = seg(t, snap, snap + 0.14); text(c, '×1', s.x, y, S * 0.5, O, 0.7 * on * (1 - seg(t, 0.72, 0.8))); text(c, '×2', s.x, y, S * mix(1.5, 0.72, back(seg(t, 0.78, 1))), O, seg(t, 0.78, 0.86)); shock({ ...M, y }, snap, O, 1.6, 0.3, y); if (q) glow(c, s.x, y, S * 1.6, O, 0.35 * pulse(t, snap, 0.6));
    shock(M, snap, O, 5, 0.45);
  },
  rollercoaster(s) {
    const { c, w, h, t, S } = s, B = s.main, on = inOut(seg(t, 0, 0.5));
    ambience(s, 0.5);
    const track = (x: number) => s.y + (Math.sin((x / w) * TAU * 1.6 + 0.7 + t * 1.1) * 0.85 + Math.sin((x / w) * TAU * 3.1 + t * 0.7) * 0.25) * S * 0.75 * on + S * 0.62;
    c.strokeStyle = rgba(B, 0.18); c.lineWidth = Math.max(1, S * 0.02); c.beginPath(); for (let x = -((t * 60) % (S * 0.6)); x < w; x += S * 0.6) { c.moveTo(x, track(x)); c.lineTo(x, h); } c.stroke();
    for (const [o, wd, a] of [[0, 0.16, 0.18], [0, 0.05, 1], [0.13, 0.025, 0.5]] as const) { c.strokeStyle = rgba(B, a); c.lineWidth = S * wd; c.beginPath(); for (let x = 0; x <= w; x += 8) { const y = track(x) + o * S; if (x) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
    all(s, (_, p) => { const y = track(p.x), sl = Math.atan2(track(p.x + 6) - track(p.x - 6), 12), row = (p.y - s.y) / S; return { dx: Math.sin(sl) * 0.6, dy: (y - s.y) / S - Math.cos(sl) * 0.6 + Math.min(0, row) * 1.1, rot: sl, edge: B }; });
    motes(mid(s), 40, s.tone[0], { up: 0.02, sway: 0.03, a: 0.5 });
  },
  breaking_news(s) {
    const { c, w, h, t, S } = s, W = s.main, R = '#22332b', k = out3(seg(t, 0, 0.45)), top = s.ground + S * 0.28, bh = Math.min(S * 0.42, h - top - S * 0.3);
    ambience(s, 0.55);
    c.strokeStyle = rgba(W, 0.16); c.lineWidth = Math.max(1, S * 0.012);
    const gy = h * 0.62, gr = Math.min(w * 0.42, h * 0.62);
    for (let i = 0; i < 9; i++) { const q = Math.cos((((i / 9) + t * 0.05) % 1) * Math.PI); c.beginPath(); c.ellipse(s.x, gy, Math.abs(q) * gr, gr, 0, 0, TAU); c.stroke(); }
    for (let i = 1; i < 6; i++) { const y = -1 + i / 3; c.beginPath(); c.ellipse(s.x, gy + y * gr, Math.sqrt(1 - y * y) * gr, gr * 0.07, 0, 0, TAU); c.stroke(); }
    // Every headline comes spinning in, and everyone jumps.
    const drops = [0.55, 1.3, 2.05], jump = drops.reduce((q, a) => q + pulse(t, a + 0.2, 0.45), 0), py = Math.min(...s.seats.map((p) => p.y)) - S * 1.02;
    add(c, () => { for (const d of [-1, 1]) for (const o of [0, 1]) { const x = s.x + d * w * (0.34 + o * 0.12), a = Math.sin(t * 1.5 + o * 2 + d) * 0.4, L = h * 1.3, g = c.createLinearGradient(x, h, x + Math.sin(a) * L, h - L); g.addColorStop(0, rgba(s.tone[d < 0 ? 0 : 1], 0.3 * k)); g.addColorStop(1, rgba(s.tone[d < 0 ? 0 : 1], 0)); c.fillStyle = g; poly(c, [[x - S * 0.1, h], [x + S * 0.1, h], [x + Math.sin(a + 0.09) * L, h - L], [x + Math.sin(a - 0.09) * L, h - L]]); c.fill(); } });
    drops.forEach((a, i) => {
      const q = out3(seg(t, a - 0.25, a + 0.2)), off = in3(seg(t, a + 0.55, a + 0.85)); if (!q || off >= 1) return;
      const bw = S * 2.7, ph = S * 0.98; c.save(); c.translate(s.x + (i - 1) * S * 0.25, mix(h * 0.5, py, q) + off * h * 0.7); c.rotate((1 - q) * 9 + (i - 1) * 0.07 + off * 0.9); c.scale(q, q); c.globalAlpha = Math.min(1, q * 2) * (1 - off * 0.6);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(-bw / 2 + S * 0.05, -ph / 2 + S * 0.06, bw, ph); c.fillStyle = '#ece8dc'; c.fillRect(-bw / 2, -ph / 2, bw, ph); c.fillStyle = '#20241f'; c.fillRect(-bw / 2 + S * 0.1, -ph / 2 + S * 0.2, bw - S * 0.2, S * 0.018);
      text(c, 'THE DAILY COIN', 0, -ph / 2 + S * 0.115, S * 0.12, '#20241f'); text(c, ['IT MOVED!', 'IT MOVED BACK!', 'NOBODY KNOWS!'][i], 0, -ph / 2 + S * 0.38, S * 0.26, '#141814');
      c.fillStyle = s.tone[i % 2]; c.fillRect(-bw / 2 + S * 0.12, S * 0.06, S * 0.72, S * 0.34); c.strokeStyle = '#ffffff'; c.lineWidth = S * 0.035; c.beginPath(); for (let j = 0; j < 6; j++) c.lineTo(-bw / 2 + S * (0.18 + j * 0.12), S * (0.23 + (i % 2 ? 1 : -1) * (j * 0.04 - 0.1) + (j % 2) * 0.05)); c.stroke();
      c.fillStyle = 'rgba(32,36,31,0.5)'; for (let j = 0; j < 10; j++) c.fillRect(-bw / 2 + S * (0.96 + (j % 2) * 0.82), S * (0.08 + Math.floor(j / 2) * 0.07), S * (0.74 - (j % 3) * 0.06), S * 0.026); c.restore();
    });
    // Each person gets a studio screen.
    all(s, (i, p) => { const q = back(seg(t, 0.12 + i * 0.05, 0.42 + i * 0.05)); return { size: q, dy: (1 - q) * 0.3 - jump * 0.16, edge: W, rot: Math.sin(t * 2 + i) * 0.012 + jump * 0.12 * (p.x < s.x ? 1 : -1) }; });
    s.seats.forEach((p, i) => { const q = out3(seg(t, 0.4 + i * 0.05, 0.6 + i * 0.05)); c.fillStyle = R; c.fillRect(p.x - S * 0.5, p.y + S * 0.34, S * 0.5 * q, S * 0.18); c.fillStyle = rgba('#ff5a5a', q * (0.6 + 0.4 * Math.sin(t * 6))); c.beginPath(); c.arc(p.x - S * 0.42, p.y + S * 0.43, S * 0.035, 0, TAU); c.fill(); text(c, 'LIVE', p.x - S * 0.2, p.y + S * 0.435, S * 0.13, W, q); });
    c.fillStyle = W; c.fillRect(0, top, w * k, bh); c.fillStyle = R; c.fillRect(0, top, Math.min(w * 0.24, S * 2.6) * k, bh);
    text(c, 'BREAKING', Math.min(w * 0.12, S * 1.3), top + bh * 0.54, bh * 0.52, W, k);
    c.save(); c.beginPath(); c.rect(Math.min(w * 0.24, S * 2.6), top, w * k, bh); c.clip(); c.font = `700 ${bh * 0.48}px ${FONT}`;
    let x = w * 0.5 - t * S * 2.6; for (let i = 0; i < NEWS.length * 2; i++) { const str = `${NEWS[i % NEWS.length]}   //   `; text(c, str, x, top + bh * 0.54, bh * 0.48, '#101a16', 1, 'left'); x += c.measureText(str).width; }
    c.restore();
  },
  happy_hour(s) {
    const { c, w, t, S } = s, Y = s.main, P = s.tone[0];
    // The sign warms up with one soft stutter.
    const on = t < 0.25 ? seg(t, 0.12, 0.25) * 0.5 : t < 0.5 ? mix(0.5, 0.25, seg(t, 0.25, 0.5)) : mix(0.25, 1, inOut(seg(t, 0.5, 0.85)));
    ambience(s, 0.65 * on); glow(c, s.x, s.y - S * 0.8, w * 0.4, Y, 0.3 * on, 0.45);
    const top = Math.min(...s.seats.map((p) => p.y)) - S * 0.86, bw = Math.min(w * 0.8, S * 4.4), bh = S * 0.5;
    for (const [lw, a, col] of [[0.12, 0.2, Y], [0.045, 0.9, Y], [0.014, 1, '#ffffff']] as const) { c.strokeStyle = rgba(col, a * (0.15 + 0.85 * on)); c.lineWidth = S * lw; c.beginPath(); c.roundRect(s.x - bw / 2, top - bh / 2, bw, bh, bh / 2); c.stroke(); }
    c.save(); c.shadowColor = P; c.shadowBlur = S * 0.25 * on; text(c, 'NO FEES', s.x, top + S * 0.015, S * 0.34, on > 0.4 ? '#f2fff6' : '#4a6152', 0.35 + 0.65 * on); c.restore();
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { const q = (t * 1.6 - i * 0.22) % 1, x = s.x + side * (bw / 2 + S * (0.75 - i * 0.22)); c.strokeStyle = rgba(P, on * (0.35 + 0.65 * Math.max(0, Math.sin(q * Math.PI)))); c.lineWidth = S * 0.05; c.beginPath(); c.moveTo(x + side * S * 0.08, top - S * 0.12); c.lineTo(x - side * S * 0.06, top); c.lineTo(x + side * S * 0.08, top + S * 0.12); c.stroke(); }
    all(s, (i) => ({ rot: Math.sin(t * 4 + i * 0.9) * 0.07 * on, dy: -Math.abs(Math.sin(t * 4 + i * 0.9)) * 0.07 * on, tint: '#120c04', tintA: 0.6 * (1 - on), edge: Y }));
    // The bar, and a glass of something green for everyone. Cheers at 1.7 seconds.
    const cheers = 1.7, bar = s.ground - S * 0.08; c.fillStyle = '#0d1f16'; c.fillRect(0, bar, w, s.h); c.fillStyle = rgba(Y, 0.12 + 0.5 * on); c.fillRect(0, bar, w, S * 0.035); const g = c.createLinearGradient(0, bar, 0, bar + S * 0.5); g.addColorStop(0, rgba(P, 0.22 * on)); g.addColorStop(1, rgba(P, 0)); c.fillStyle = g; c.fillRect(0, bar, w, S * 0.5);
    for (let i = 0; i < 9; i++) { const x = ((i + 0.5) / 9) * w; c.strokeStyle = 'rgba(180,200,190,0.35)'; c.lineWidth = S * 0.015; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, S * 0.42); c.stroke(); c.fillStyle = '#1d3a2b'; c.beginPath(); c.moveTo(x - S * 0.26, S * 0.6); c.quadraticCurveTo(x, S * 0.24, x + S * 0.26, S * 0.6); c.closePath(); c.fill(); glow(c, x, S * 0.62, S * 1.1, '#fff0c0', 0.5 * on * (0.85 + 0.15 * Math.sin(t * 3 + i * 2)), 0.7); }
    s.seats.forEach((p, i) => {
      const slide = back(seg(t, 0.55 + i * 0.05, 0.95 + i * 0.05)), up = Math.sin(clamp(seg(t, cheers - 0.4, cheers + 0.5)) * Math.PI), side = i % 2 ? -1 : 1, x = p.x + S * 0.27 + (1 - slide) * w * 0.5 + up * side * S * 0.1, y = p.y + S * 0.32 - up * S * 0.55, u = S * 0.36; if (slide <= 0) return;
      c.save(); c.translate(x, y); c.rotate(side * 0.3 * up); c.fillStyle = 'rgba(214,240,226,0.24)'; poly(c, [[-u * 0.34, -u * 0.6], [u * 0.34, -u * 0.6], [u * 0.25, u * 0.6], [-u * 0.25, u * 0.6]]); c.fill();
      const lq = c.createLinearGradient(0, -u * 0.4, 0, u * 0.55); lq.addColorStop(0, '#b6ffb0'); lq.addColorStop(1, '#1f9d58'); c.fillStyle = lq; poly(c, [[-u * 0.3, -u * 0.36], [u * 0.3, -u * 0.36], [u * 0.22, u * 0.53], [-u * 0.22, u * 0.53]]); c.fill(); c.fillStyle = '#f4fff4'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc((k - 1.5) * u * 0.17, -u * 0.38, u * 0.1, 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(240,255,246,0.8)'; c.lineWidth = Math.max(1, S * 0.014); poly(c, [[-u * 0.34, -u * 0.6], [u * 0.34, -u * 0.6], [u * 0.25, u * 0.6], [-u * 0.25, u * 0.6]]); c.stroke(); c.strokeStyle = i % 2 ? '#ff7a8f' : '#ffd45c'; c.lineWidth = u * 0.09; c.beginPath(); c.moveTo(-u * 0.05, u * 0.3); c.lineTo(u * 0.3, -u * 0.95); c.stroke(); c.restore();
      burst(at(s, p), cheers, 12, ['#d8ffd2', P, Y], { x, y: y - u * 0.5, reach: 0.9, from: -Math.PI / 2, spread: 2.2, fall: 1.6, salt: i * 5, len: 0.8 });
    });
    // Bubbles.
    for (let i = 0; i < 46; i++) { const q = (rnd(i, 1) + t * (0.12 + rnd(i, 2) * 0.16)) % 1, r = S * (0.02 + rnd(i, 3) * 0.05); ring(c, rnd(i, 4) * w + Math.sin(t * 2 + i) * S * 0.08, s.h * (1.05 - q * 1.1), r, S * 0.012, Y, on * 0.6 * Math.sin(q * Math.PI)); }
  },
  moon_season(s) {
    const { c, w, h, t, S } = s, C = s.main, up = out3(seg(t, 0, 1.5)), r = Math.min(h * 0.42, w * 0.34), my = mix(h + r, s.y - S * 0.15, up);
    sky(s, [[0, 'rgba(6,9,20,0.6)'], [1, 'rgba(26,34,62,0.85)']]); stars(s, 110, 0.7); ambience(s, 0.4 * up);
    glow(c, s.x, my, r * 2.1, C, 0.55);
    const g = c.createRadialGradient(s.x - r * 0.35, my - r * 0.4, r * 0.1, s.x, my, r); g.addColorStop(0, '#fbfcff'); g.addColorStop(0.7, '#c9d1e4'); g.addColorStop(1, '#8b96b4');
    c.fillStyle = g; c.beginPath(); c.arc(s.x, my, r, 0, TAU); c.fill();
    for (let i = 0; i < 13; i++) { const a = rnd(i, 1) * TAU, d = Math.sqrt(rnd(i, 2)) * 0.82 * r, q = r * (0.04 + rnd(i, 3) * 0.11); c.fillStyle = 'rgba(112,124,156,0.42)'; c.beginPath(); c.arc(s.x + Math.cos(a) * d, my + Math.sin(a) * d, q, 0, TAU); c.fill(); c.fillStyle = 'rgba(235,240,252,0.35)'; c.beginPath(); c.arc(s.x + Math.cos(a) * d + q * 0.18, my + Math.sin(a) * d + q * 0.18, q * 0.8, 0, TAU); c.fill(); }
    all(s, (i) => ({ dy: -0.12 * up * (1 + Math.sin(t * 1.8 + i * 0.8)), rot: Math.sin(t * 1.1 + i) * 0.05 * up, tint: '#070b18', tintA: 0.55 * (1 - up), edge: C }));
    // Coins popping off towards the moon.
    s.seats.forEach((p, i) => { for (let k = 0; k < 2; k++) { const a = 0.8 + rnd(i * 2 + k, 9) * 1.1, q = seg(t, a, a + 1); if (q <= 0 || q >= 1) return; const x = mix(p.x, s.x + (rnd(i, 8) - 0.5) * r, q), y = p.y - S * 0.6 - out3(q) * h * 0.34; glow(c, x, y, S * 0.3, s.tone[0], 0.9 * (1 - q)); c.fillStyle = rgba('#eaffdb', 1 - q); c.beginPath(); c.arc(x, y, S * 0.06, 0, TAU); c.fill(); } });
  },
  crash_course(s) {
    const { c, w, h, t, S } = s, R = s.tone[0], hit = 0.55, k = seg(t, hit, hit + 0.35), drop = seg(t, 0.95, 1.5), fy = s.ground + S * 0.1;
    c.save(); const sh = pulse(t, hit, 0.6) + pulse(t, 1.45, 0.5) + pulse(t, 2.25, 0.5); c.translate(Math.sin(t * 60) * S * 0.035 * sh, Math.cos(t * 53) * S * 0.035 * sh);
    candles(s, -1, R, 0.2, 1.2); ambience(s, 0.5);
    // The price comes down through the ceiling and into the floor.
    const px = (q: number) => mix(w * 0.04, s.x, q), py = (q: number) => mix(h * 0.42, fy, q ** 3) - Math.abs(Math.sin(q * 11)) * S * 0.42 * (1 - q), run = seg(t, 0, hit); c.lineJoin = 'round'; for (const [lw, a, col] of [[0.24, 0.2, R], [0.085, 1, R], [0.03, 1, '#ffd9d2']] as const) { c.strokeStyle = rgba(col, a * (1 - seg(t, 1.6, 2.2) * 0.6)); c.lineWidth = S * lw; c.beginPath(); for (let i = 0; i <= 40 * run; i++) c.lineTo(px(i / 40), py(i / 40)); c.stroke(); } glow(c, px(run), py(run), S * 1.1, R, 0.9 * (1 - seg(t, hit, hit + 0.8)));
    for (let i = 0; i < 22; i++) { const q = seg(t, hit, hit + 1.5); if (!q || q >= 1) break; const d = (rnd(i, 21) - 0.5) * 2; glow(c, s.x + d * w * 0.5 * out3(q), fy - S * (0.1 + rnd(i, 22) * 0.7 * q), S * (0.4 + q * 0.9), '#8c6a64', 0.32 * (1 - q), 0.7); }
    const n = 9, after = in3(seg(t, 2.05, 2.3)), slab = (i: number) => ({ dy: in3(clamp(drop * 1.25 - rnd(i, 3) * 0.25)) * (0.25 + rnd(i, 4) * 0.5) + after * (rnd(i, 14) - 0.6) * 0.3, rot: (rnd(i, 5) - 0.5) * 0.36 * drop * (1 - 1.7 * after * rnd(i, 15)) + Math.sin(t * 4 + i * 2) * 0.02 * drop });
    for (let i = 0; i < n; i++) { const q = slab(i), x0 = (i / n) * w, bw = w / n; c.save(); c.translate(x0 + bw / 2, fy + q.dy * S); c.rotate(q.rot * 0.6); c.fillStyle = '#2a1416'; c.fillRect(-bw / 2 + 1, 0, bw - 2, h); c.save(); c.beginPath(); c.rect(-bw / 2 + 1, 0, bw - 2, S * 0.2); c.clip(); c.fillStyle = '#17120c'; c.fillRect(-bw / 2, 0, bw, S * 0.2); c.fillStyle = '#d9a53a'; for (let x = -bw; x < bw; x += S * 0.36) { poly(c, [[x, S * 0.2], [x + S * 0.18, S * 0.2], [x + S * 0.38, 0], [x + S * 0.2, 0]]); c.fill(); } c.restore(); c.fillStyle = rgba(R, 0.75); c.fillRect(-bw / 2 + 1, 0, bw - 2, Math.max(2, S * 0.03)); c.restore(); }
    c.strokeStyle = rgba('#ffd0c8', 0.8 * k * (1 - drop)); c.lineWidth = S * 0.025; for (let i = 0; i < n; i++) { let x = ((i + 0.5) / n) * w, y = fy; c.beginPath(); c.moveTo(x, y); for (let j = 1; j < 6 * k; j++) { x += (rnd(i * 9 + j, 6) - 0.5) * S * 0.4; y += S * 0.16; c.lineTo(x, y); } c.stroke(); }
    all(s, (_, p) => { const q = slab(Math.min(n - 1, Math.floor((p.x / w) * n))); return { dy: q.dy - 0.18 * Math.sin(seg(t, hit, hit + 0.35) * Math.PI), rot: q.rot, edge: s.main }; });
    for (let i = 0; i < 5; i++) burst(mid(s), hit + i * 0.05, 14, [R, '#ffb49a', '#7a4a44'], { x: ((i + 0.5) / 5) * w, y: fy, reach: 1.7, from: -Math.PI / 2, spread: 2, fall: 1.6, salt: i * 5 });
    c.restore();
  },
  fake_news(s) {
    const { c, w, h, t, S } = s, L = s.main, X = s.tone[0], G = (salt: number) => rnd(Math.floor(t * 7), salt);
    ambience(s, 0.45);
    LIES.forEach(([a, b], i) => {
      const side = i % 2 ? 1 : -1, x = s.x + side * w * (0.3 + 0.06 * rnd(i, 2)), y = h * (0.12 + (i / LIES.length) * 0.8) + Math.sin(t + i) * S * 0.06, turn = 0.6 + i * 0.17, lie = t > turn, q = pulse(t, turn - 0.12, 0.3), sz = Math.min(S * 0.3, w * 0.034);
      c.save(); c.translate(x, y); c.rotate(side * 0.05); c.globalAlpha = seg(t, i * 0.05, 0.2 + i * 0.05) * 0.5;
      if (q > 0) { text(c, lie ? b : a, S * 0.06 * q, 0, sz, X, 0.8); text(c, lie ? b : a, -S * 0.06 * q, 0, sz, L, 0.8); }
      text(c, lie ? b : a, 0, 0, sz, lie ? X : '#e8eef5'); c.restore();
    });
    // Portraits slip sideways in strips, then settle.
    const mess = Math.max(pulse(t, 0.35, 0.5), pulse(t, 1.25, 0.45));
    s.seats.forEach((p, i) => {
      if (mess < 0.05) { portrait(at(s, p), { edge: p.me ? ME : L }); return; }
      for (let k = 0; k < 6; k++) { const dx = (G(i * 6 + k) - 0.5) * S * 0.45 * mess; c.save(); c.beginPath(); c.rect(p.x - S * 1.2, p.y - S * 0.54 + (k * S * 1.08) / 6, S * 2.4, (S * 1.08) / 6 + 0.5); c.clip(); c.translate(p.x + dx, p.y); body(c, p.face, S, { edge: L, tint: k % 2 ? X : L, tintA: 0.22 * mess }); c.restore(); }
    });
    s.seats.forEach((p, i) => { const k = seg(t, 1.5 + i * 0.05, 1.68 + i * 0.05); if (!k) return; c.save(); c.translate(p.x, p.y + S * 0.12); c.rotate(-0.24); c.scale(mix(2.2, 1, out3(k)), mix(2.2, 1, out3(k))); c.globalAlpha = k; c.fillStyle = 'rgba(16,6,8,0.78)'; c.fillRect(-S * 0.42, -S * 0.15, S * 0.84, S * 0.3); c.strokeStyle = X; c.lineWidth = S * 0.03; c.strokeRect(-S * 0.42, -S * 0.15, S * 0.84, S * 0.3); text(c, 'FAKE', 0, S * 0.015, S * 0.24, X); c.restore(); });
  },
  bull_run(s) {
    const { c, w, h, t, S } = s, G = s.tone[0], run = seg(t, 0.25, 2.3), sh = Math.sin(clamp(run) * Math.PI);
    c.save(); c.translate(0, Math.sin(t * 38) * S * 0.028 * sh);
    ambience(s, 0.55); candles(s, 1, G, 0.22, 1.4);
    const span = w + S * 9;
    const herd = (row: number, n: number, y: number, k: number, col: string, size: number) => { for (let i = 0; i < n; i++) { const x = -S * 2 - i * S * 2.1 - rnd(i, row) * S * 0.5 + run * span * k, hop = Math.abs(Math.sin(t * 11 + i * 1.7 + row)) * S * 0.1; if (x < -S * 3 || x > w + S) continue; bull(c, x, y - hop, S * size, t * 15 + i * 2, col, rgba(G, 0.8)); glow(c, x - S * 0.1, y, S * 0.5, '#9fbf9c', 0.22, 0.4); } };
    herd(1, 5, s.y + S * 0.2, 1, '#123a25', 1.15);
    all(s, (i, p) => { const near = clamp(1 - Math.abs(-S * 3 + run * span * 0.95 - p.x) / (S * 3)); return { dy: -near * Math.abs(Math.sin(t * 11 + i)) * 0.42, rot: Math.sin(t * 15 + i * 2) * 0.13 * near, edge: s.main }; });
    herd(2, 5, Math.min(h * 0.99, s.ground + S * 0.95), 1.14, '#1c6a40', 1.2);
    motes(mid(s), 50, '#c9e8c4', { up: 0.1, a: 0.5 * sh + 0.1, size: 0.016 });
    c.restore();
  },
  boost_party(s) {
    ambience(s, 0.35); const { c, w, h, t, S } = s, P = [s.main, s.tone[0], '#e3ccff', '#b8ffd2'], on = seg(t, 0, 0.5), beat = Math.abs(Math.sin(t * 6));
    for (let i = 0; i < 6; i++) { const x = (i + 0.5) / 6 * w, a = Math.sin(t * 1.3 + i * 1.9) * 0.55, L = h * 1.4; const g = c.createLinearGradient(x, 0, x + Math.sin(a) * L, L * Math.cos(a)); g.addColorStop(0, rgba(P[i % 4], 0.42 * on)); g.addColorStop(1, rgba(P[i % 4], 0)); add(c, () => { c.fillStyle = g; poly(c, [[x - 4, 0], [x + 4, 0], [x + Math.sin(a + 0.13) * L, Math.cos(a + 0.13) * L], [x + Math.sin(a - 0.13) * L, Math.cos(a - 0.13) * L]]); c.fill(); }); }
    glow(c, s.x, s.ground + S * 0.3, w * 0.5, P[0], 0.5 * on, 0.25);
    // Light from a mirror ball sliding over the room.
    add(c, () => { for (let i = 0; i < 60; i++) { const x = ((rnd(i, 1) + t * 0.07) % 1) * w, y = rnd(i, 2) * h; c.fillStyle = rgba(P[i % 4], 0.28 * on); c.beginPath(); c.ellipse(x, y, S * 0.09, S * 0.05, 0.3, 0, TAU); c.fill(); } });
    all(s, (i) => { const b = Math.sin(t * 6 + (i % 2) * Math.PI); return { dy: -Math.max(0, b) * 0.2 * on, rot: b * 0.12 * on, sy: 1 + b * 0.05 * on, sx: 1 - b * 0.05 * on, edge: P[i % 4], tint: P[i % 4], tintA: 0.14 * beat * on }; });
    ['2x', '5x', '10x', '20x'].forEach((x, i) => { const a = 0.5 + i * 0.35, k = back(seg(t, a, a + 0.25)), last = i === 3; if (t < a) return; text(c, x, s.x + (i - 1.5) * Math.min(w * 0.2, S * 1.7), s.ground + S * 0.62, S * (last ? 0.62 : 0.34) * k * (last ? 1 + beat * 0.08 : 1), last ? '#ffffff' : P[i], last ? 1 : 0.85); });
  },
  falling_sky(s) {
    const { c, w, h, t, S } = s, B = s.main, crack = seg(t, 0.2, 0.7);
    sky(s, [[0, 'rgba(14,8,34,0.95)'], [1, 'rgba(36,20,62,0.8)']]); stars(s, 120, 0.8, 4); ambience(s, 0.4);
    c.strokeStyle = rgba('#e6d9ff', 0.85 * crack * (1 - seg(t, 1.2, 2))); c.lineWidth = Math.max(1, S * 0.018);
    for (let i = 0; i < 9; i++) { let x = s.x + (rnd(i, 1) - 0.5) * w * 0.2, y = 0; const a = (i / 8 - 0.5) * 2.4; c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 9 * crack; j++) { x += Math.sin(a) * w * 0.07 + (rnd(i * 10 + j, 2) - 0.5) * S * 0.5; y += Math.cos(a) * h * 0.075; c.lineTo(x, y); } c.stroke(); }
    const shard = (i: number, front: boolean) => {
      const a = 0.65 + rnd(i, 3) * 1.6, q = t - a; if (q < 0) return;
      const x = rnd(i, 4) * w + (rnd(i, 5) - 0.5) * S * q, y = -S * 0.8 + q * q * h * (front ? 0.95 : 0.6) + q * h * 0.12, r = S * (front ? 0.5 : 0.34) * (0.6 + rnd(i, 6)); if (y > h + r * 2) return;
      c.save(); c.translate(x, y); c.rotate(q * (rnd(i, 7) - 0.5) * 5 + i); poly(c, [[-r, -r * 0.3], [-r * 0.1, -r * 0.9], [r * 0.9, -r * 0.2], [r * 0.3, r * 0.8], [-r * 0.6, r * 0.5]]);
      const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#5b3a9e'); g.addColorStop(1, '#170c36'); c.fillStyle = g; c.fill(); c.strokeStyle = rgba('#d5bcff', 0.85); c.lineWidth = Math.max(1, S * 0.016); c.stroke();
      c.fillStyle = '#ffffff'; for (let k = 0; k < 3; k++) c.fillRect((rnd(i * 3 + k, 8) - 0.5) * r, (rnd(i * 3 + k, 9) - 0.5) * r, S * 0.018, S * 0.018); c.restore();
    };
    for (let i = 0; i < 16; i++) shard(i, false);
    all(s, (i) => { const f = seg(t, 0.8, 1.2); return { sy: 1 - 0.1 * f, dy: 0.07 * f, dx: Math.sin(t * 17 + i * 2) * 0.03 * f, tint: '#160a30', tintA: 0.25, edge: B }; });
    // Umbrellas. They help as much as you would think.
    s.seats.forEach((p, i) => {
      const o = back(seg(t, 0.55 + rnd(i, 41) * 0.2, 0.85 + rnd(i, 41) * 0.2)), knock = [0, 1, 2].reduce((q, k) => q + pulse(t, 1.05 + k * 0.62 + rnd(i * 3 + k, 42) * 0.5, 0.32), 0), r = S * 0.66, x = p.x, y = p.y - S * (0.62 - 0.1 * knock); if (o <= 0) return;
      c.save(); c.translate(x, y); c.rotate(Math.sin(t * 3 + i) * 0.05 + knock * 0.14 * (i % 2 ? 1 : -1)); c.scale(Math.max(0.12, o), 1); c.strokeStyle = '#e9ddff'; c.lineWidth = S * 0.03; c.beginPath(); c.moveTo(0, -r * 0.55); c.lineTo(0, r * 0.2); c.stroke();
      const cols = [['#8d5cff', '#f1eaff'], ['#ff6f7d', '#fff0ee'], ['#46b7d9', '#ecfbff'], ['#ffc14a', '#fff6df']][i % 4]; for (let k = 0; k < 6; k++) { const a = -1 + k / 3, b = a + 1 / 3; c.fillStyle = cols[k % 2]; c.beginPath(); c.moveTo(0, -r * 0.62); c.quadraticCurveTo(a * r * 0.86, -r * 0.55, a * r, 0); c.quadraticCurveTo(((a + b) / 2) * r, -r * 0.1, b * r, 0); c.quadraticCurveTo(b * r * 0.86, -r * 0.55, 0, -r * 0.62); c.fill(); } c.fillStyle = '#e9ddff'; c.fillRect(-S * 0.015, -r * 0.72, S * 0.03, S * 0.08); c.restore();
      for (let k = 0; k < 3; k++) burst(at(s, p), 1.05 + k * 0.62 + rnd(i * 3 + k, 42) * 0.5, 9, ['#d5bcff', '#ffffff', '#8d5cff'], { y: p.y - S * 1.02, reach: 0.8, from: -Math.PI / 2, spread: 2.6, fall: 1.2, salt: i * 9 + k, len: 0.6 });
    });
    for (let i = 20; i < 30; i++) shard(i, true);
  },
  whale_wars(s) {
    const { c, w, h, t, S } = s, T = s.main, on = seg(t, 0, 0.5);
    sky(s, [[0, `rgba(66,44,128,${0.75 * on})`], [0.5, `rgba(28,20,70,${0.9 * on})`], [1, `rgba(8,6,24,${0.96 * on})`]]);
    ambience(s, 0.38 * on);
    add(c, () => { for (let i = 0; i < 9; i++) { const x = ((i + 0.5) / 9) * w + Math.sin(t * 0.6 + i) * S * 0.5, g = c.createLinearGradient(0, 0, 0, h * 0.85); g.addColorStop(0, rgba(T, 0.2 * on)); g.addColorStop(1, rgba(T, 0)); c.fillStyle = g; poly(c, [[x, 0], [x + S * 0.5, 0], [x - S * 0.7, h], [x - S * 1.7, h]]); c.fill(); } });
    const L = Math.max(w * 0.42, S * 4), k = seg(t, 0.2, 3.2), wx = mix(-L * 1.1, w + L * 0.75, k), wy = s.y - S * 0.35 + Math.sin(t * 1.5) * S * 0.2, wag = Math.sin(t * 3.4) * 0.14;
    c.save(); c.translate(wx, wy); c.scale(L, L); c.rotate(Math.sin(t * 1.5) * 0.04); c.fillStyle = 'rgba(12,8,30,0.95)'; whale(c, wag); c.fillStyle = rgba(T, 0.95); c.beginPath(); c.arc(0.74, -0.02, 0.014, 0, TAU); c.fill(); c.strokeStyle = rgba(T, 0.3); c.lineWidth = 0.006; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(0.92 - i * 0.02, 0.13 + i * 0.022); c.quadraticCurveTo(0.6, 0.18 + i * 0.022, 0.25 + i * 0.03, 0.14 + i * 0.024); c.stroke(); } c.restore();
    // Its wake lifts and turns everyone it passes.
    all(s, (i, p) => { const d = (wx - p.x) / L, f = Math.exp(-((d - 0.35) ** 2) * 5); return { dy: Math.sin(t * 1.7 + i) * 0.06 - f * 0.34, dx: f * 0.24, rot: f * 0.42 + Math.sin(t * 1.2 + i) * 0.04, tint: '#2a1a5c', tintA: 0.22, edge: T }; });
    for (let i = 0; i < 60; i++) { const q = (rnd(i, 1) + t * (0.14 + rnd(i, 2) * 0.2)) % 1; ring(c, rnd(i, 3) * w + Math.sin(t * 2 + i) * S * 0.1, h * (1.05 - q * 1.1), S * (0.015 + rnd(i, 4) * 0.05), S * 0.01, '#e3d2ff', 0.55 * on * Math.sin(q * Math.PI)); }
  },
  meme_mania(s) {
    const { c, w, h, t, S } = s, P = [s.main, s.tone[0], '#ffe3c4', '#c4ffda'], go = seg(t, 0.2, 0.7), home = inOut(seg(t, 3.0, 3.6)), m = go * (1 - home);
    ambience(s, 0.5);
    add(c, () => { for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + t * 0.25; c.fillStyle = rgba(P[i % 2 ? 0 : 1], 0.06); poly(c, [[s.x, s.y], [s.x + Math.cos(a) * w, s.y + Math.sin(a) * w], [s.x + Math.cos(a + 0.22) * w, s.y + Math.sin(a + 0.22) * w]]); c.fill(); } });
    const W = ['WOW', 'TO THE MOON', 'MUCH GAIN', 'HODL', 'SO COIN', 'VERY CHART']; W.forEach((x, i) => { const a = 0.4 + i * 0.4, k = seg(t, a, a + 0.25), out = seg(t, a + 1, a + 1.3); text(c, x, w * (0.12 + 0.76 * rnd(i, 1)), h * (0.5 + 0.42 * rnd(i, 2)), S * 0.26 * back(k), P[(i + 1) % 4], k * (1 - out) * 0.9); });
    // Bouncing off the walls, each at its own speed, then back into line.
    const tri = (x: number) => Math.abs((((x % 2) + 2) % 2) - 1);
    all(s, (i, p) => { const vx = 0.55 + rnd(i, 3) * 0.6, vy = 0.8 + rnd(i, 4) * 0.8, x = mix(S * 0.6, w - S * 0.6, tri(1 + p.x / w + t * vx * (i % 2 ? 1 : -1))), y = mix(h * 0.52 + S * 0.3, h - S * 0.7, tri(rnd(i, 5) * 2 + t * vy)); return { dx: ((x - p.x) / S) * m, dy: ((y - p.y) / S) * m, rot: Math.sin(t * 3 + i) * 1.1 * m, size: 1 + Math.sin(t * 7 + i * 2) * 0.16 * m, edge: P[i % 4] }; });
    for (let i = 0; i < 5; i++) burst(mid(s), 0.6 + i * 0.5, 34, P, { x: w * (0.15 + 0.7 * rnd(i, 6)), y: h * (0.5 + 0.3 * rnd(i, 7)), reach: 1.8, salt: i * 9 });
  },
  black_swan(s) {
    const { c, w, h, t, S } = s, R = s.tone[0], dark = inOut(seg(t, 0, 0.6)), sweep = inOut(seg(t, 1.35, 1.95)), open = seg(t, 2.3, 2.9);
    wash(mid(s), '#020102', 0.9 * dark);
    if (t < 1.6) { // silence, and one feather
      const q = seg(t, 0.3, 1.5), x = s.x + Math.sin(q * 7) * S * 0.7, y = mix(h * 0.3, s.y - S * 0.2, q); c.save(); c.globalAlpha = Math.sin(clamp(q * 1.05) * Math.PI); c.translate(x, y); c.rotate(Math.cos(q * 7) * 0.8); c.fillStyle = '#1b1419'; c.strokeStyle = rgba(R, 0.9); c.lineWidth = Math.max(1, S * 0.012); c.beginPath(); c.moveTo(-S * 0.3, 0); c.quadraticCurveTo(0, -S * 0.12, S * 0.3, 0); c.quadraticCurveTo(0, S * 0.12, -S * 0.3, 0); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-S * 0.4, 0); c.lineTo(S * 0.28, 0); c.stroke(); c.restore();
    }
    ambience(s, 0.6 * open);
    all(s, (i) => ({ a: 1, tint: '#050203', tintA: mix(0.15 + 0.72 * dark, 0.12, open), grey: 0.9 * (1 - open * 0.6), dy: -0.05 * open * Math.sin(t * 2 + i), edge: s.main, edgeA: mix(0.25, 1, open) }));
    if (sweep > 0) {
      // The wings close over everyone, then lift away and stay as a frame.
      const cover = sweep * (1 - open), y = s.y - S * 0.2, reach = Math.max(w * 0.66, h);
      c.save(); c.globalAlpha = Math.min(1, sweep * 2) * mix(1, 0.6, open);
      for (const side of [-1, 1] as const) wing(s, s.x + side * mix(w * 0.52, S * 0.05, cover), mix(y - h * 0.32, y, cover), side === 1 ? 1 : -1, mix(0.9, 0.62, cover) * sweep, reach * mix(0.7, 1, cover), 1);
      c.restore();
      if (cover > 0) { c.fillStyle = rgba('#050306', cover ** 3 * 0.94); c.fillRect(0, 0, w, h); const e = seg(t, 1.9, 2.05) * (1 - seg(t, 2.25, 2.4)); for (const d of [-1, 1]) { glow(c, s.x + d * S * 0.42, y, S * 0.5, R, e); c.fillStyle = rgba('#ffd6dc', e); c.beginPath(); c.ellipse(s.x + d * S * 0.42, y, S * 0.13, S * 0.045, d * 0.35, 0, TAU); c.fill(); } }
    }
    for (let i = 0; i < 22; i++) { const q = t - 2.3 - rnd(i, 1) * 0.9; if (q < 0) continue; const x = rnd(i, 2) * w + Math.sin(q * 2 + i) * S * 0.4, y = -S * 0.2 + q * h * 0.45; c.save(); c.translate(x, y); c.rotate(Math.sin(q * 2.4 + i) * 1.1); c.fillStyle = i % 3 ? '#0d090b' : R; c.globalAlpha = 0.85; c.beginPath(); c.ellipse(0, 0, S * 0.17, S * 0.045, 0, 0, TAU); c.fill(); c.restore(); }
  },
  supernova(s) {
    const { c, w, h, t, S } = s, G = s.main, N = s.tone[0], cy = s.y - S * 0.1, pull = in3(seg(t, 0.3, 1.7)), boom = 2.0, k = seg(t, boom, boom + 1.1);
    sky(s, [[0, 'rgba(8,5,16,0.95)'], [1, 'rgba(22,12,26,0.95)']]); stars(s, 150, 0.8 * (1 - pull * 0.6), 8);
    const r = t < 1.7 ? S * (1.3 + 0.08 * Math.sin(t * 9)) * (1 - pull * 0.94) : t < boom ? S * 0.06 : 0;
    if (r > 0) { glow(c, s.x, cy, r * 3.2, '#ff8a3d', 0.75); glow(c, s.x, cy, r * 1.9, G, 1); c.fillStyle = '#fff6da'; c.beginPath(); c.arc(s.x, cy, r * 0.55, 0, TAU); c.fill(); }
    if (t < 1.8) add(c, () => { for (let i = 0; i < 130; i++) { const q = (rnd(i, 1) + t * (0.5 + pull)) % 1, a = rnd(i, 2) * TAU + q * 1.6, d = (1 - q) * w * 0.5; c.fillStyle = rgba(i % 3 ? G : '#ff8a3d', q * 0.8 * seg(t, 0.1, 0.6)); c.fillRect(s.x + Math.cos(a) * d, cy + Math.sin(a) * d * 0.6, S * 0.025, S * 0.025); } });
    if (t >= boom) {
      wash(mid(s), '#fff0c4', 0.5 * (1 - seg(t, boom, boom + 0.7)));
      rays(c, s.x, cy, 18, t * 0.12, Math.max(w, h), G, 0.5 * (0.35 + 0.65 * (1 - k))); glow(c, s.x, cy, w * 0.7, G, 0.8 - 0.35 * k, 0.75);
      for (const [d, col, reach] of [[0, '#ffffff', 9], [0.12, G, 7], [0.3, N, 6]] as const) shock({ ...mid(s), y: cy }, boom + d, col, reach, 0.6, cy, 1.5);
      burst(mid(s), boom, 150, [G, '#fff3cf', N, N], { y: cy, reach: 7, len: 2.6, size: 0.03, fall: 0.4 });
    }
    // Drawn in by the collapse, thrown back by the blast, then home.
    all(s, (i, p) => { const q = t - boom, off = t < boom ? -0.35 * pull : q > 0 ? 0.55 * Math.sin(Math.min(1, q / 0.8) * Math.PI) * (1 - q * 0.3) : 0, vx = (p.x - s.x) / S || 0.01; return { dx: vx * clamp(off, -0.4, 0.5), dy: t < boom ? pull * Math.sin(t * 22 + i) * 0.03 : -0.25 * Math.max(0, off), rot: (t < boom ? pull * 0.35 : clamp(off, 0, 1) * 0.9) * Math.sign(vx), size: t < boom ? 1 - 0.35 * pull : back(seg(t, boom, boom + 0.5)) * 0.35 + 0.65, tint: t < boom ? '#120a06' : G, tintA: t < boom ? 0.15 + 0.5 * pull : 0.3 * (1 - k), edge: G }; });
    if (t > boom) { ambience(s, 0.5 * k); motes(mid(s), 90, G, { up: -0.05, a: 0.8, size: 0.014, from: boom }); }
  },
  moonshot(s) {
    const { c, w, h, t, S } = s, lift = 1.0, apex = 3.0, land = 3.9, hue = (k: number) => [s.main, s.tone[0], '#fff3cf', s.tone[1]][k % 4], rise = inOut(seg(t, 1.5, apex - 0.25)), fall = seg(t, apex, land), n = s.seats.length, my = s.y - S * 0.85;
    sky(s, [[0, 'rgba(8,7,20,0.95)'], [1, 'rgba(38,30,24,0.85)']]); stars(s, 120, 0.7, 12); ambience(s, 0.5);
    // The moon swells ahead of them, and shrinks again on the way back.
    const mr = S * (0.25 + 1.35 * rise) * (1 - 0.75 * inOut(fall)), mx = s.x, rush = seg(t, 1.1, 1.5) * (1 - seg(t, apex - 0.35, apex - 0.05)), plunge = seg(t, apex + 0.1, apex + 0.3) * (1 - seg(t, land - 0.25, land));
    if (t > 0.9) { const a = seg(t, 0.9, 1.4); c.save(); c.globalAlpha = a; glow(c, mx, my, mr * 2.1, '#fff1c4', 0.45); const g = c.createRadialGradient(mx - mr * 0.4, my - mr * 0.45, mr * 0.1, mx, my, mr); g.addColorStop(0, '#fffbe9'); g.addColorStop(0.7, '#e2d5a8'); g.addColorStop(1, '#8a7a52'); c.fillStyle = g; c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill(); for (let i = 0; i < 9; i++) { const q = rnd(i, 21) * TAU, d = Math.sqrt(rnd(i, 22)) * 0.78; c.fillStyle = 'rgba(120,104,62,0.38)'; c.beginPath(); c.arc(mx + Math.cos(q) * d * mr, my + Math.sin(q) * d * mr, mr * (0.05 + rnd(i, 23) * 0.1), 0, TAU); c.fill(); } c.restore(); }
    // The sky streams past, down while they climb and up while they fall.
    add(c, () => { for (let i = 0; i < 110; i++) { const v = 1.2 + rnd(i, 2) * 2, q = (rnd(i, 3) + (plunge ? 40 - t * v * 1.3 : t * v * 0.9)) % 1.2, y = q * h * 1.2 - h * 0.15; c.fillStyle = rgba(plunge ? s.tone[1] : hue(i), 0.6 * Math.max(rush, plunge)); c.fillRect(rnd(i, 1) * w, y, S * 0.022, S * (0.4 + rnd(i, 4) * 1.3)); } });
    const order = s.seats.map((p, i) => ({ p, i }));
    for (const { p, i } of order) {
      const lag = Math.abs(i - (n - 1) / 2) / Math.max(1, n), u = out3(seg(t, lift + lag * 0.25, lift + 0.7 + lag * 0.25)), shake = seg(t, 0.35, lift) * (1 - seg(t, lift, 1.4)) + 0.35 * rush, spread = i - (n - 1) / 2, a = Math.PI * (0.94 - 0.88 * (n > 1 ? i / (n - 1) : 0.5));
      // Up in a wedge, out into an arc round the moon, and straight back down.
      const fx = mix(p.x, s.x + (p.x - s.x) * 0.92, u), fy = p.y - u * S * (0.75 - lag * 1.1), ax = mx + Math.cos(a) * Math.min(S * 3.1, w * 0.4), ay = my + S * 0.35 + Math.sin(a) * S * 1.15, x0 = mix(fx, ax, rise), y0 = mix(fy, ay, rise), f = seg(t, apex + lag * 0.12, land + lag * 0.12), hang = Math.sin(seg(t, apex - 0.3, apex + 0.05) * Math.PI) * 0.1;
      const x = mix(x0, p.x, inOut(f)) + Math.sin(t * 58 + i) * S * 0.025 * shake, y = mix(y0 - hang * S, p.y, bounce(f)), sz = mix(1, 0.74, rise * (1 - inOut(f))), burn = seg(t, 0.45, 0.8) * (1 - seg(t, apex - 0.55 + rnd(i, 31) * 0.3, apex - 0.45 + rnd(i, 31) * 0.3)), rot = rise * (1 - f) * spread * 0.05 + (f > 0 && f < 1 ? Math.sin(f * 10 + i) * 0.5 * (1 - f) : 0);
      if (burn > 0) { const L = S * (0.6 + 1.5 * u) * burn, g = c.createLinearGradient(0, y, 0, y + L * 1.8); g.addColorStop(0, rgba(hue(i), 0.6 * u)); g.addColorStop(1, rgba(hue(i), 0)); c.fillStyle = g; c.fillRect(x - S * 0.24 * sz, y + S * 0.4 * sz, S * 0.48 * sz, L * 1.6); flame(at(s, p), x, y + S * 1.02 * sz, S * 0.42 * sz, S * 0.62 * sz, i, burn); }
      glow(c, p.x, p.y + S * 0.7, S, '#d9d3e6', 0.35 * seg(t, 0.35, lift) * (1 - seg(t, lift, 1.5)) + 0.35 * pulse(t, lift, 1), 0.45);
      if (burn < 0.5 && t > 2 && f < 1) for (let k = 0; k < 3; k++) { const q = (t * 1.6 + k / 3) % 1; glow(c, x + (rnd(k, 5) - 0.5) * S * 0.2, y - S * 0.4 + S * q * (f ? -1.1 : 1.1), S * 0.28 * (0.5 + q), '#8f8a96', 0.35 * (1 - q)); }
      portrait(at(s, p), { x, y, size: sz, rot, sy: 1 + 0.1 * rush, sx: 1 - 0.06 * rush, edge: p.me ? ME : hue(i) });
      if (f > 0) burst(at(s, p), apex + lag * 0.12 + (land - apex) / 2.75, 12, [hue(i), '#ffffff'], { y: p.y + S * 0.5, reach: 0.9, from: -Math.PI / 2, spread: 2.6, salt: i * 3, len: 0.7 });
      const oh = seg(t, apex - 0.28, apex - 0.18) * (1 - seg(t, apex + 0.1, apex + 0.2)); text(c, '!', x, y - S * 0.62, S * 0.34, '#ffffff', oh);
    }
  },
};

/** While the names roll: everyone drops into line and waits, looking up at the reel a little more as it slows. */
export function drawWaiting(s: Crowd, sec: number) {
  const { S } = s;
  s.seats.forEach((p, i) => { const k = seg(sec, 0.05 + i * 0.05, 0.45 + i * 0.05); if (k > 0) glow(s.c, p.x, p.y + S * 0.6, S * 0.9, p.me ? '#baff86' : '#8fa398', 0.3 * k, 0.2); });
  all(s, (i) => { const k = seg(sec, 0.05 + i * 0.05, 0.5 + i * 0.05), wait = seg(sec, 1.4, 2.7); return { dy: -(1 - bounce(k)) * 3 - Math.abs(Math.sin(sec * 5 + i * 0.6)) * 0.05 * wait, a: Math.min(1, k * 4), rot: (1 - k) * (rnd(i, 1) - 0.5) }; });
}

/** Where everyone stands: teams side by side, in as many rows as the screen needs. */
export function lineUp(w: number, h: number, people: Array<{ face: Face; name: string; me: boolean; team: number }>): { seats: Seat[]; S: number; y: number; ground: number } {
  const n = people.length, perRow = w > h * 1.2 ? (n > 8 ? Math.ceil(n / 2) : n) : Math.min(n, 4), rows = Math.ceil(n / perRow);
  const gap = 1.24, S = Math.min(h * (rows > 1 ? 0.13 : 0.18), (w * 0.88) / (perRow * gap)), rowH = S * 1.5, y = h * 0.69;
  const seats = people.map((p, i) => { const r = Math.floor(i / perRow), inRow = Math.min(perRow, n - r * perRow); return { x: w / 2 + ((i % perRow) - (inRow - 1) / 2) * S * gap, y: y + (r - (rows - 1) / 2) * rowH, face: p.face, name: p.name, me: p.me }; });
  return { seats, S, y, ground: y + ((rows - 1) / 2) * rowH + S * 0.5 };
}
