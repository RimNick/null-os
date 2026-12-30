import { add, air, back, burst, clamp, flame, floor, glow, in3, inOut, mix, motes, out3, pixels, portrait, pulse, rays, rgba, ring, rnd, seg, shock, slashes, TAU, wash, type Scene, type Stage } from './engine';
import { art } from '../components/pixelArt';

const GREEN = '#baff86', GOLD = '#edca77', PALE = '#fff3cf', AME = '#bd8aff', SILVER = '#b5beb9';
const PARTY = [GREEN, GOLD, AME, '#8fc7e8', '#fafff5'];
/** The gentle float every winner settles into. */
const idle = (s: Stage, from: number) => Math.sin((s.t - from) * 1.5) * s.S * 0.012 * seg(s.t, from, from + 1);

/** The crown stands on (x, y) and is 18 `u` wide. Its glint plays by the clock. */
export function crown(s: Stage, x: number, y: number, u: number) {
  const a = art('crown'), W = 18 * u, H = (W * a.h) / a.w, f = Math.floor(s.t * 10) % 32, smooth = s.c.imageSmoothingEnabled;
  s.c.imageSmoothingEnabled = false;
  s.c.drawImage(a.canvas, (f < a.frames ? f : a.frames - 1) * a.w, 0, a.w, a.h, x - W / 2, y - H, W, H);
  s.c.imageSmoothingEnabled = smooth;
}

function confetti(s: Stage, at: number, side: -1 | 1, n: number, salt: number) {
  const { c, w, h, S } = s, t = s.t - at; if (t <= 0) return;
  const x0 = side < 0 ? s.x - Math.min(w * 0.42, S * 3.4) : s.x + Math.min(w * 0.42, S * 3.4), y0 = Math.min(h * 1.02, s.y + S * 2.2), k = 1.9, d = (1 - Math.exp(-k * t)) / k;
  glow(c, x0, y0, S * 1.2, PALE, pulse(t, 0, 0.25) * 0.8);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 - side * (0.12 + rnd(i, salt) * 0.62), v = S * (4.4 + rnd(i, salt + 1) * 5.4), vt = S * (0.42 + rnd(i, salt + 2) * 0.35);
    const x = x0 + Math.cos(a) * v * d + Math.sin(t * (1.5 + rnd(i, 3)) + i) * S * 0.12 * Math.min(1, t), y = y0 + Math.sin(a) * v * d + vt * (t - d) * 1.6;
    if (y > h + 20 || t > 9) continue;
    const flip = Math.cos(t * (5 + rnd(i, 4) * 7) + i), wd = S * (0.03 + rnd(i, 5) * 0.03);
    c.save(); c.translate(x, y); c.rotate(i + t * (rnd(i, 6) - 0.5) * 5); c.scale(1, flip);
    c.fillStyle = PARTY[i % PARTY.length]; c.globalAlpha *= 0.95;
    if (i % 5 === 0) { c.beginPath(); c.arc(0, 0, wd * 0.62, 0, TAU); c.fill(); } else c.fillRect(-wd, -wd * 0.5, wd * 2, wd);
    if (flip < 0) { c.fillStyle = rgba('#000000', 0.28); c.fillRect(-wd, -wd * 0.5, wd * 2, wd); }
    c.restore();
  }
}

function bolt(s: Stage, x0: number, y0: number, x1: number, y1: number, salt: number, a: number, width: number, color = '#d9c6ff') {
  if (a <= 0.01) return;
  const { c, S } = s, n = 13, path = (jag: number, sx: number) => { c.beginPath(); for (let i = 0; i <= n; i++) { const k = i / n, o = i === 0 || i === n ? 0 : (rnd(i, salt + sx) - 0.5) * jag; if (i) c.lineTo(mix(x0, x1, k) + o, mix(y0, y1, k)); else c.moveTo(x0, y0); } };
  add(c, () => {
    c.lineJoin = 'round';
    for (const [m, col, al] of [[5, AME, 0.18], [2.2, color, 0.5], [0.8, '#ffffff', 1]] as const) { path(S * 0.5, 0); c.strokeStyle = rgba(col, a * al); c.lineWidth = width * m; c.stroke(); }
    for (let b = 0; b < 4; b++) { const k = 0.25 + b * 0.17, bx = mix(x0, x1, k) + (rnd(Math.round(k * n), salt) - 0.5) * S * 0.5, by = mix(y0, y1, k), dx = (rnd(b, salt + 9) - 0.5) * S * 1.8; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + dx * 0.4, by + S * 0.16); c.lineTo(bx + dx * 0.6, by + S * 0.3); c.lineTo(bx + dx, by + S * 0.55); c.strokeStyle = rgba(color, a * 0.55); c.lineWidth = width * 0.6; c.stroke(); }
  });
}

/** One firework: sparks that open, hang and fall, each with a tail. */
function shell(s: Stage, at: number, x: number, y: number, color: string, salt: number, size = 1) {
  const { c, S, h } = s, up = s.t - at + 0.7;
  if (up > 0 && up < 0.7) { const k = out3(up / 0.7), yy = mix(h * 1.05, y, k); glow(c, x + Math.sin(up * 20) * S * 0.01, yy, S * 0.1, PALE, 0.9); add(c, () => { c.strokeStyle = rgba(PALE, 0.35); c.lineWidth = S * 0.012; c.beginPath(); c.moveTo(x, yy); c.lineTo(x, yy + S * 0.5 * (1 - k) + S * 0.1); c.stroke(); }); }
  const t = s.t - at, len = 1.7; if (t <= 0 || t > len) return;
  const f = 1 - t / len, n = 64;
  glow(c, x, y, S * 1.7 * size, color, pulse(t, 0, 0.6) * 0.6);
  add(c, () => {
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(i, salt) * 0.12, v = (i % 3 === 0 ? 0.62 : 1) * (0.92 + rnd(i, salt + 1) * 0.14) * S * 1.35 * size;
      const p = (q: number) => { const k = 1 - Math.exp(-3.4 * Math.max(0, q)); return [x + Math.cos(a) * v * k, y + Math.sin(a) * v * k + S * 0.28 * q * q] as const; };
      const [x1, y1] = p(t), [x0, y0] = p(t - 0.16 * f - 0.03), tw = t > 0.8 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 22 + i * 3)) : 1;
      c.strokeStyle = rgba(i % 3 === 0 ? PALE : color, f * tw); c.lineWidth = S * 0.02 * (0.35 + f * 0.65);
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
  });
}

export const WINS: Record<string, Scene> = {
  spotlight: { hit: 1.05, still: 2.2, color: GREEN, draw(s) {
    const { c, w, h, t, x, y, S } = s, k = inOut(seg(t, 0.15, 1.05)), lit = seg(t, 0.95, 1.25), fy = y + S * 0.66;
    air(s, '#385c2a', 0.25 + lit * 0.5);
    const beams: Array<[number, number, string]> = [[-0.44, 1.9, GREEN], [0.44, -1.7, GREEN], [-0.17, -2.6, PALE], [0.17, 2.8, PALE]];
    beams.forEach(([bx, away, col], i) => {
      const sx = x + bx * w, sy = -h * 0.06, tx = x + away * S * (1 - k) + Math.sin(t * 0.7 + i * 2) * S * 0.06 * lit, wd = S * (i < 2 ? 0.78 : 0.62);
      const g = c.createLinearGradient(sx, sy, tx, fy); g.addColorStop(0, rgba(col, 0.42)); g.addColorStop(0.6, rgba(col, 0.13)); g.addColorStop(1, rgba(col, 0.05));
      add(c, () => { c.fillStyle = g; c.globalAlpha = seg(t, i * 0.08, 0.2 + i * 0.08) * (0.65 + lit * 0.35); c.beginPath(); c.moveTo(sx - S * 0.05, sy); c.lineTo(sx + S * 0.05, sy); c.lineTo(tx + wd, fy); c.lineTo(tx - wd, fy); c.closePath(); c.fill(); c.globalAlpha = 1; });
      glow(c, tx, fy, wd * 1.25, col, 0.32 * seg(t, 0.1, 0.4), 0.2);
      glow(c, sx, sy, S * 0.7, col, 0.8);
    });
    floor(s, GREEN, lit * 0.75, fy, 2.1);
    motes(s, 60, PALE, { up: 0.02, a: 0.55, size: 0.009 });
    shock(s, 1.05, GREEN, 3.4, 0.2, fy);
    portrait(s, { y: y + idle(s, 1.4), size: mix(0.94, 1, back(seg(t, 1, 1.4))), tint: '#050806', tintA: 0.86 * (1 - lit), edge: lit > 0 ? GREEN : '#26332a', edgeA: 0.35 + lit * 0.65 });
    burst(s, 1.05, 70, [GREEN, PALE], { reach: 2.6 });
    glow(c, x, y - S * 0.5, S * 1.2, PALE, pulse(t, 1.02, 0.5) * 0.5);
  } },

  candle: { hit: 1.15, still: 1.75, color: GREEN, draw(s) {
    const { c, w, h, t, x, y, S } = s, up = back(seg(t, 0.55, 1.2)), low = h + S * 0.6, py = mix(low, y, up) + idle(s, 1.5), bw = S * 0.92, top = py + S * 0.56;
    air(s, '#385c2a', 0.6);
    c.strokeStyle = rgba(GREEN, 0.07); c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 9; i++) { const gy = (i / 9) * h; c.moveTo(0, gy); c.lineTo(w, gy); } c.stroke();
    const step = S * 0.3, n = Math.min(40, Math.ceil(w / 2 / step) + 3); let v = 0;
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i, d = j % 4 === 2 ? 0.16 + rnd(j, 31) * 0.1 : -(0.1 + rnd(j, 31) * 0.2), o = v; v += d;
      // Counted back from the big candle, so the climb always ends at the avatar.
      const k = out3(seg(t, i * 0.02, 0.3 + i * 0.02)), cx = x - S * 0.72 - (i + 0.5) * step, y1 = y + S * 0.95 - o * S, y0 = y1 - d * S, up2 = d < 0, col = up2 ? GREEN : '#bd737b';
      if (k <= 0 || y1 > h + S) continue;
      c.globalAlpha = k * 0.55 * (1 - (i / n) * 0.75); c.fillStyle = col; c.fillRect(cx - S * 0.007, Math.min(y0, y1) - S * 0.09, S * 0.014, Math.abs(y1 - y0) + S * 0.17); c.fillRect(cx - step * 0.34, Math.min(y0, y1), step * 0.68, Math.max(2, Math.abs(y1 - y0))); c.globalAlpha = 1;
    }
    const sp = pulse(t, 0.6, 0.9);
    add(c, () => { for (let i = 0; i < 46; i++) { const lx = x + (rnd(i, 41) - 0.5) * S * 5, ly = ((rnd(i, 42) + t * (2.4 + rnd(i, 43))) % 1.2) * h * 1.2 - h * 0.1; c.fillStyle = rgba(i % 4 ? GREEN : PALE, sp * 0.3); c.fillRect(lx, ly, S * 0.012, S * (0.5 + rnd(i, 44))); } });
    glow(c, x, top + S * 0.6, S * 2.2, GREEN, 0.5 * seg(t, 0.5, 0.9));
    const g = c.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0); g.addColorStop(0, '#6fb544'); g.addColorStop(0.32, '#d9ffb8'); g.addColorStop(0.6, GREEN); g.addColorStop(1, '#5c9a38');
    c.fillStyle = g; c.fillRect(x - bw / 2, top, bw, h - top + 40);
    const f = c.createLinearGradient(0, top, 0, top + S * 1.5); f.addColorStop(0, 'rgba(9,14,11,0)'); f.addColorStop(0.45, 'rgba(9,14,11,0.72)'); f.addColorStop(1, 'rgba(9,14,11,0.9)'); c.fillStyle = f; c.fillRect(x - bw / 2, top, bw, h - top + 40);
    add(c, () => { const sh = ((t * 0.55) % 1.6) * (h - top) + top; const q = c.createLinearGradient(0, sh - S * 0.5, 0, sh + S * 0.5); q.addColorStop(0, rgba('#ffffff', 0)); q.addColorStop(0.5, rgba('#ffffff', 0.12)); q.addColorStop(1, rgba('#ffffff', 0)); c.fillStyle = q; c.fillRect(x - bw / 2, Math.max(top, sh - S * 0.5), bw, S); });
    const wk = seg(t, 1.1, 1.35); if (wk > 0) { add(c, () => { const q = c.createLinearGradient(0, py - S * 0.5, 0, py - S * 1.9); q.addColorStop(0, rgba(GREEN, 0.9)); q.addColorStop(1, rgba(GREEN, 0)); c.fillStyle = q; c.fillRect(x - S * 0.02, py - S * 0.5 - S * 1.4 * out3(wk), S * 0.04, S * 1.4 * out3(wk)); }); }
    portrait(s, { y: py, sy: 1 + 0.12 * pulse(t, 0.7, 0.45), sx: 1 - 0.07 * pulse(t, 0.7, 0.45), edge: GREEN });
    shock(s, 1.15, GREEN, 3.4);
    burst(s, 1.12, 90, [GREEN, PALE, '#7fd89c'], { reach: 3, from: -Math.PI / 2, spread: 2.6, y: y - S * 0.4 });
    motes(s, 46, GREEN, { up: 0.14, a: 0.7, from: 1 });
  } },

  confetti: { hit: 0.75, still: 1.9, color: GOLD, draw(s) {
    const { t, y, S } = s;
    air(s, '#5a4a22', 0.6); air(s, GREEN, 0.12);
    rays(s.c, s.x, y, 12, t * 0.12, Math.max(s.w * 0.5, S * 4), GOLD, 0.2 * seg(t, 0.6, 1.2));
    confetti(s, 0.7, -1, 120, 50); confetti(s, 0.7, 1, 120, 60);
    shock(s, 0.75, GOLD, 3);
    portrait(s, { y: y + idle(s, 1.3), size: back(seg(t, 0.35, 0.85)), rot: (1 - out3(seg(t, 0.35, 0.95))) * -0.5, edge: GOLD });
    confetti(s, 1.45, -1, 90, 80); confetti(s, 1.6, 1, 90, 90);
    const { c, w, h } = s, r = seg(t, 2.2, 4);
    for (let i = 0; i < 70; i++) { const v = 0.09 + rnd(i, 95) * 0.07, p = (rnd(i, 96) + t * v) % 1; c.save(); c.globalAlpha *= r * 0.8; c.translate((rnd(i, 97) + Math.sin(t + i) * 0.012) * w, p * h * 1.1 - h * 0.05); c.rotate(t * (rnd(i, 98) - 0.5) * 3 + i); c.scale(1, Math.cos(t * (3 + rnd(i, 99) * 4) + i)); c.fillStyle = PARTY[i % 5]; c.fillRect(-S * 0.035, -S * 0.018, S * 0.07, S * 0.036); c.restore(); }
  } },

  fireworks: { hit: 0.95, still: 1.45, color: AME, draw(s) {
    const { t, x, y, S, c, w } = s, X = Math.min(w * 0.4, S * 3), cyc = 5.2;
    air(s, '#1f2f4a', 0.7);
    motes(s, 60, '#dfe8ff', { up: 0, a: 0.5, size: 0.006, sway: 0 });
    const list: Array<[number, number, number, string, number]> = [[0.95, 0, -0.35, GOLD, 1.45], [1.3, -0.72, -0.35, GREEN, 1], [1.5, 0.74, -0.2, AME, 1.05], [2.05, -0.95, 0.35, '#8fc7e8', 0.8], [2.25, 0.98, 0.45, GOLD, 0.8], [2.8, -0.42, -0.75, AME, 1.05], [3.05, 0.5, -0.7, GREEN, 1.1], [3.8, -0.85, -0.1, GOLD, 1], [4.1, 0.85, -0.35, '#8fc7e8', 1], [4.9, 0.1, -0.85, GREEN, 1.1]];
    let light = 0, col = GOLD;
    for (let r = Math.max(0, Math.floor(t / cyc) - 1); r <= Math.floor(t / cyc) + 1; r++) list.forEach(([at, dx, dy, color, size], i) => { const a = at + r * cyc; shell(s, a, x + dx * X, y + dy * S * 1.35, color, i * 7 + r * 100, size); const p = pulse(t, a, 0.7); if (p > light) { light = p; col = color; } });
    floor(s, col, light * 0.7, y + S * 0.62, 2.6);
    portrait(s, { y: y + idle(s, 1.2), size: mix(0.6, 1, back(seg(t, 0.55, 1.1))), a: seg(t, 0.4, 0.7), edge: '#dfe8ff', tint: col, tintA: light * 0.2 });
    glow(c, x, y - S * 0.5, S * 0.9, col, light * 0.35);
  } },

  fire: { hit: 0.95, still: 1.8, color: '#ff9a3c', draw(s) {
    const { c, t, x, y, S } = s, k = inOut(seg(t, 0.25, 0.95)), R = S * 0.86, n = 46, roar = 1 + pulse(t, 0.95, 0.7) * 1.1;
    air(s, '#8a2f10', 0.35 + k * 0.4 + 0.04 * Math.sin(t * 9));
    floor(s, '#ff7a2a', k * 0.6, y + S, 2.6);
    motes(s, 90, '#ffb35c', { up: 0.24, a: 0.9, size: 0.012, sway: 0.02, from: 0.4 });
    for (let i = 0; i < n; i++) { const f = i / n; if (f > k) break; const a = -Math.PI / 2 + f * TAU; flame(s, x + Math.cos(a) * R, y + Math.sin(a) * R, S * 0.21, S * (0.34 + 0.2 * rnd(i, 8)) * roar, i, 0.95); }
    ring(c, x, y, R, S * 0.03, '#ffd58a', 0.55 * k);
    if (k < 1) glow(c, x + Math.cos(-Math.PI / 2 + k * TAU) * R, y + Math.sin(-Math.PI / 2 + k * TAU) * R, S * 0.5, '#fff0c4', 1);
    portrait(s, { y: y + idle(s, 1.2), size: mix(0.86, 1, back(seg(t, 0.8, 1.2))), edge: '#ffb35c', tint: '#ff7a2a', tintA: 0.1 + 0.05 * Math.sin(t * 11) });
    for (let i = 0; i < 12; i++) flame(s, x + (i / 11 - 0.5) * S * 1.35, y + S * 0.78, S * 0.17, S * 0.34, i + 60, k * 0.75);
    burst(s, 0.95, 110, ['#ffe29a', '#ffa02e', '#ff5a1f'], { reach: 3.4, fall: -0.4, len: 1.5 });
    shock(s, 0.95, '#ff9a3c', 3.6);
  } },

  thunder: { hit: 0.8, still: 0.86, color: '#cdb4ff', draw(s) {
    const { c, w, h, t, x, y, S } = s;
    air(s, '#33265c', 0.8);
    for (let i = 0; i < 26; i++) { const cx = ((rnd(i, 1) + t * 0.012 * (1 + rnd(i, 2))) % 1.2 - 0.1) * w, cy = h * (0.02 + rnd(i, 3) * 0.1), r = S * (0.7 + rnd(i, 4) * 0.8); c.globalAlpha = 0.5; c.fillStyle = i % 2 ? '#14101f' : '#1c1730'; c.beginPath(); c.ellipse(cx, cy, r, r * 0.42, 0, 0, TAU); c.fill(); c.globalAlpha = 1; }
    const strikes = [0.35, 0.8, 1.5]; for (let r = 0; r < 12; r++) strikes.push(4 + r * 3.4);
    let on = 0; strikes.forEach((at, i) => { const p = pulse(t, at, i === 1 ? 0.55 : 0.32); if (!p) return; const mine = i === 1 || i > 2 || i === 2, sx = x + (rnd(i, 5) - 0.5) * S * 2, side = i === 0 ? -1 : 1; const tx = mine && i !== 2 ? x : x + side * Math.min(w * 0.36, S * 2.6), ty = mine && i !== 2 ? y - S * 0.5 : y + S * 0.7; glow(c, sx, 0, S * 2.6, '#cdb4ff', p * 0.7); bolt(s, sx + (tx - x) * 0.7, -S * 0.1, tx, ty, i * 13, p, S * (i === 1 ? 0.035 : 0.022)); if (tx === x) on = Math.max(on, p); });
    wash(s, '#cdb4ff', pulse(t, 0.8, 0.35) * 0.2);
    floor(s, '#cdb4ff', 0.35 + on * 0.6, y + S * 0.62, 2.2);
    const jx = on > 0.45 ? (rnd(Math.floor(t * 40), 6) - 0.5) * S * 0.05 : 0;
    portrait(s, { x: x + jx, y: y + idle(s, 1.6), size: 1 + on * 0.05, a: seg(t, 0.05, 0.3), tint: t < 0.8 ? '#07060d' : '#cdb4ff', tintA: t < 0.8 ? 0.72 : on * 0.4, edge: '#cdb4ff', edgeA: t < 0.8 ? 0.3 : 1 });
    if (t > 0.8) add(c, () => { for (let i = 0; i < 6; i++) { const q = Math.floor(t * 9 + i * 3), live = rnd(q, i + 40); if (live < 0.62) continue; const a = rnd(q, i + 50) * TAU; c.strokeStyle = rgba('#e6d8ff', 0.85); c.lineWidth = S * 0.01; c.beginPath(); for (let j = 0; j < 6; j++) { const b = a + j * 0.13, r = S * (0.72 + (rnd(q + j, i) - 0.5) * 0.16); if (j) c.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); else c.moveTo(x + Math.cos(b) * r, y + Math.sin(b) * r); } c.stroke(); } });
    burst(s, 0.8, 90, ['#ffffff', '#cdb4ff', AME], { reach: 3, y: y - S * 0.4 });
    shock(s, 0.82, AME, 4, 0.22, y + S * 0.62);
  } },

  banners: { hit: 1.0, still: 2.3, color: GREEN, draw(s) {
    const { c, w, h, t, x, y, S } = s;
    air(s, '#385c2a', 0.7); rays(c, x, -h * 0.1, 9, Math.PI * 0.5 + Math.sin(t * 0.2) * 0.05, h * 1.5, GREEN, 0.1);
    const cols = [['#2c5a33', GREEN], ['#5a4617', GOLD], ['#3d2b5e', AME]], gap = Math.min(S * 1.02, (w * 0.5 - S * 0.75) / 3), W = gap * 0.78, L = Math.min(h * 0.72, S * 2.9);
    for (let i = 2; i >= 0; i--) for (const side of [-1, 1]) {
      const at = 0.25 + i * 0.18, k = back(seg(t, at, at + 0.75)); if (k <= 0) continue;
      const bx = x + side * (S * 0.98 + i * gap + W * 0.1), len = L * (1 - i * 0.09) * k, [dark, light] = cols[i], n = 26;
      for (let j = 0; j < n; j++) {
        const f = j / n, sway = Math.sin(t * 1.7 - f * 3.4 + i * 1.3 + (side < 0 ? 1 : 0)) * S * 0.05 * f, yy = -S * 0.06 + f * len, hh = len / n + 1, sh = Math.cos(t * 1.7 - f * 3.4 + i * 1.3 + (side < 0 ? 1 : 0));
        const X = bx - W / 2 + sway; c.fillStyle = dark; c.fillRect(X, yy, W, hh); c.fillStyle = rgba(light, 0.9); c.fillRect(X, yy, W * 0.045, hh); c.fillRect(X + W * 0.955, yy, W * 0.045, hh);
        c.fillStyle = sh > 0 ? rgba('#ffffff', sh * 0.1) : rgba('#000000', -sh * 0.28); c.fillRect(X, yy, W, hh);
      }
      const sw = Math.sin(t * 1.7 - 3.4 + i * 1.3 + (side < 0 ? 1 : 0)) * S * 0.05, by = len - S * 0.06; c.fillStyle = dark; c.beginPath(); c.moveTo(bx - W / 2 + sw, by - 1); c.lineTo(bx + W / 2 + sw, by - 1); c.lineTo(bx + W / 2 + sw, by + W * 0.32); c.lineTo(bx + sw, by); c.lineTo(bx - W / 2 + sw, by + W * 0.32); c.closePath(); c.fill();
      const em = Math.sin(t * 1.7 - 1.9 + i * 1.3 + (side < 0 ? 1 : 0)) * S * 0.028; c.globalAlpha = seg(t, at + 0.3, at + 0.8); slashes(c, bx + em, len * 0.56, W * 0.26, light); c.strokeStyle = rgba(light, 0.7); c.lineWidth = Math.max(1, W * 0.03); c.beginPath(); c.arc(bx + em, len * 0.56, W * 0.38, 0, TAU); c.stroke(); c.globalAlpha = 1;
      const e = c.createLinearGradient(0, 0, 0, h * 0.16); e.addColorStop(0, 'rgba(6,9,7,0.75)'); e.addColorStop(1, 'rgba(6,9,7,0)'); c.fillStyle = e; c.fillRect(bx - W * 0.7, -2, W * 1.4, h * 0.16);
    }
    floor(s, GREEN, 0.6 * seg(t, 0.8, 1.2), y + S * 0.62, 2);
    shock(s, 1, GREEN, 3.6, 0.22, y + S * 0.6);
    portrait(s, { y: mix(y + S * 1.4, y, back(seg(t, 0.5, 1.05))) + idle(s, 1.3), a: seg(t, 0.5, 0.7), edge: GREEN });
    burst(s, 1, 80, [GREEN, GOLD, PALE], { reach: 2.8, from: -Math.PI / 2, spread: 3.4 });
    motes(s, 50, GOLD, { up: -0.05, a: 0.7, from: 0.9 });
  } },

  crown: { hit: 1.2, still: 2.1, color: GOLD, draw(s) {
    const { c, t, x, y, S } = s, k = seg(t, 0.35, 1.2), land = seg(t, 1.18, 1.3), py = y + S * 0.13, u = (S * 0.86) / 16, dip = pulse(t, 1.2, 0.35) * S * 0.06;
    air(s, '#6b5220', 0.4 + land * 0.45);
    rays(c, x, py - S * 0.4, 16, t * 0.1, Math.max(s.w * 0.55, S * 4.2), GOLD, 0.34 * land);
    if (land < 1) { const g = c.createLinearGradient(0, 0, 0, py); g.addColorStop(0, rgba(PALE, 0.3)); g.addColorStop(1, rgba(GOLD, 0.06)); add(c, () => { c.globalAlpha = seg(t, 0, 0.3) * (1 - land); c.fillStyle = g; c.beginPath(); c.moveTo(x - S * 0.24, 0); c.lineTo(x + S * 0.24, 0); c.lineTo(x + S * 0.75, py + S * 0.5); c.lineTo(x - S * 0.75, py + S * 0.5); c.closePath(); c.fill(); c.globalAlpha = 1; }); }
    floor(s, GOLD, 0.35 + land * 0.5, py + S * 0.62, 2.2);
    portrait(s, { y: py + dip + idle(s, 1.6), a: seg(t, 0, 0.3), sy: 1 - pulse(t, 1.2, 0.3) * 0.05, tint: '#0d0a04', tintA: 0.45 * (1 - land), edge: GOLD, edgeA: 0.5 + land * 0.5 });
    const cy = mix(-S * 0.8, py - S * 0.46, in3(k)) + dip + idle(s, 1.6);
    glow(c, x, cy - S * 0.28, S * 0.95, GOLD, 0.5 + pulse(t, 1.2, 0.8) * 0.5);
    if (k > 0) { crown(s, x, cy, u); const g = ((t - 1.5) % 3.2) / 0.55; if (t > 1.5 && g < 1) { c.save(); c.beginPath(); c.rect(x - S * 0.42, cy - 7 * u, S * 0.84, 6 * u); c.clip(); add(c, () => { c.fillStyle = rgba('#ffffff', 0.4); c.beginPath(); const gx = x - S * 0.7 + g * S * 1.4; c.moveTo(gx, cy); c.lineTo(gx + S * 0.12, cy); c.lineTo(gx + S * 0.3, cy - S * 0.7); c.lineTo(gx + S * 0.18, cy - S * 0.7); c.fill(); }); c.restore(); } }
    shock(s, 1.2, GOLD, 4, 1, py - S * 0.4);
    burst(s, 1.2, 130, [GOLD, PALE, '#c99a3e'], { reach: 3.2, y: py - S * 0.5, len: 1.7 });
    motes(s, 80, GOLD, { up: -0.06, a: 0.85, size: 0.011, from: 1.2 });
  } },

  prism: { hit: 1.1, still: 2.0, color: AME, draw(s) {
    const { c, w, t, x, y, S } = s, k = out3(seg(t, 0.2, 1.1)), on = seg(t, 1.1, 1.5), R = S * 1.0, n = 12;
    air(s, '#3d2766', 0.75);
    if (on > 0) {
      const L = w, beam = c.createLinearGradient(x - L * 0.6, 0, x, 0); beam.addColorStop(0, rgba('#ffffff', 0)); beam.addColorStop(1, rgba('#ffffff', 0.75));
      add(c, () => { c.fillStyle = beam; c.beginPath(); const bx = x - L * 0.6; c.moveTo(bx, y - S * 1.55); c.lineTo(bx, y - S * 1.47); c.lineTo(x, y + S * 0.045); c.lineTo(x, y - S * 0.045); c.globalAlpha = on; c.fill();
        ['#ff6b7d', '#ffa45e', '#ffe27a', '#9dff8a', '#6fd3ff', '#8d8bff', '#d08bff'].forEach((col, i) => { const a0 = -0.05 + i * 0.075 + Math.sin(t * 0.8) * 0.02, g = c.createLinearGradient(x, 0, x + L * 0.6 * on, 0); g.addColorStop(0, rgba(col, 0.5)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.lineTo(x + L * 0.62, y + Math.tan(a0) * L * 0.62); c.lineTo(x + L * 0.62, y + Math.tan(a0 + 0.08) * L * 0.62); c.fill(); }); c.globalAlpha = 1; });
    }
    const vx = (i: number, r: number) => [Math.cos(-Math.PI / 2 + (i / n) * TAU) * r, Math.sin(-Math.PI / 2 + (i / n) * TAU) * r] as const;
    const shard = (i: number) => { const far = (1 - k) * S * (2.6 + rnd(i, 3) * 2), a = -Math.PI / 2 + ((i + 0.5) / n) * TAU, br = on * Math.sin(t * 1.6 + i) * S * 0.015; c.save(); c.translate(x + Math.cos(a) * (far + br), y + Math.sin(a) * (far + br)); c.rotate((1 - k) * (rnd(i, 4) - 0.5) * 9); const [ax, ay] = vx(i, R * (i % 2 ? 0.93 : 1.06)), [bx, by] = vx(i + 1, R * (i % 2 ? 1.06 : 0.93)), m = [Math.cos(a) * S * 0.66, Math.sin(a) * S * 0.66]; const lum = 0.5 + 0.5 * Math.sin(a * 2 + t * 0.9); const g = c.createLinearGradient(ax, ay, m[0], m[1]); g.addColorStop(0, rgba('#e9dcff', 0.75 * k)); g.addColorStop(0.5, rgba(AME, (0.35 + lum * 0.3) * k)); g.addColorStop(1, rgba('#5a35a0', 0.6 * k)); c.fillStyle = g; c.strokeStyle = rgba('#f3ebff', 0.8 * k); c.lineWidth = S * 0.009; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(bx * 0.72, by * 0.72); c.lineTo(ax * 0.72, ay * 0.72); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx * 0.72, by * 0.72); c.strokeStyle = rgba('#f3ebff', 0.3 * k); c.stroke(); c.restore(); };
    glow(c, x, y, S * 1.7, AME, 0.35 + on * 0.25);
    for (let i = 0; i < n; i++) shard(i);
    portrait(s, { y: y, size: mix(0.8, 0.96, back(seg(t, 0.9, 1.3))), a: seg(t, 0.1, 0.5), edge: '#e9dcff', tint: AME, tintA: 0.3 * (1 - on) + pulse(t, 1.1, 0.5) * 0.3 });
    for (let i = 0; i < 9; i++) { const p = (t * 0.6 + rnd(i, 9)) % 1, a = rnd(i, 10) * TAU, r = S * (0.75 + rnd(i, 11) * 0.35), q = Math.sin(p * Math.PI) * on, X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r; add(c, () => { c.fillStyle = rgba('#ffffff', q); const z = S * 0.075 * q; c.beginPath(); c.moveTo(X, Y - z); c.lineTo(X + z * 0.16, Y - z * 0.16); c.lineTo(X + z, Y); c.lineTo(X + z * 0.16, Y + z * 0.16); c.lineTo(X, Y + z); c.lineTo(X - z * 0.16, Y + z * 0.16); c.lineTo(X - z, Y); c.lineTo(X - z * 0.16, Y - z * 0.16); c.fill(); }); }
    shock(s, 1.1, AME, 3.6); burst(s, 1.1, 90, ['#f3ebff', AME, '#6fd3ff'], { reach: 3 });
    motes(s, 40, '#d9c2ff', { up: 0.04, a: 0.6 });
  } },

  supernova: { hit: 1.15, still: 2.0, color: GOLD, draw(s) {
    const { c, w, t, x, y, S } = s, pull = seg(t, 0, 1.05), T = 1.15, open = out3(seg(t, T, T + 0.7));
    air(s, '#4a2c12', 0.25 + open * 0.55); air(s, '#3a2f6b', 0.4);
    add(c, () => { for (let i = 0; i < 130; i++) { const st = ((rnd(i, 1) * w * 1.1) + (t * 4 * rnd(i, 2))) % (w * 1.1) - w * 0.05, sy = rnd(i, 3) * s.h; c.fillStyle = rgba('#dfe8ff', 0.25 + 0.4 * Math.abs(Math.sin(t + i))); const r = S * 0.007 * (0.5 + rnd(i, 4)); c.fillRect(st, sy, r * 2, r * 2); } });
    if (t < T + 0.1) {
      add(c, () => { c.lineCap = 'round'; for (let i = 0; i < 150; i++) { const p = clamp((pull * 1.7 - rnd(i, 5) * 0.7)); if (p <= 0 || p >= 1) continue; const at2 = (q: number) => { const r = S * (3.6 + rnd(i, 6)) * (1 - in3(q)), a = rnd(i, 7) * TAU + q * q * 5; return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.62] as const; }; const [a1, b1] = at2(p), [a0, b0] = at2(Math.max(0, p - 0.05)); c.strokeStyle = rgba(i % 3 ? '#ffcf7a' : '#c9b0ff', Math.min(1, p * 2)); c.lineWidth = S * 0.013; c.beginPath(); c.moveTo(a0, b0); c.lineTo(a1, b1); c.stroke(); } });
      const sz = mix(0.2, 1, in3(pull)) * (1 - seg(t, 1.0, T) * 0.75); glow(c, x, y, S * 1.5 * sz, GOLD, 0.9); glow(c, x, y, S * 0.7 * sz, '#ffffff', 1);
    }
    wash(s, PALE, pulse(t, T, 0.4) * 0.1); glow(c, x, y, S * 4.5, PALE, pulse(t, T, 0.6) * 0.6);
    if (t > T) {
      for (let i = 0; i < 9; i++) { const a = rnd(i, 8) * TAU, r = S * (0.7 + rnd(i, 9)) * open; glow(c, x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r, S * (1.1 + rnd(i, 10)), ['#ff8a4a', GOLD, '#8d6bff'][i % 3], 0.2 + 0.03 * Math.sin(t + i)); }
      const rx = S * 1.5 * open, tilt = -0.32, orb = (front: boolean) => { c.save(); c.translate(x, y + S * 0.05); c.rotate(tilt); add(c, () => { for (let i = 0; i < 230; i++) { const a = rnd(i, 11) * TAU + t * (0.45 + rnd(i, 12) * 0.25); if (Math.sin(a) > 0 !== front) continue; const r = rx * (0.8 + rnd(i, 13) * 0.42), z = S * (0.008 + rnd(i, 14) * 0.012); c.fillStyle = rgba(i % 4 ? GOLD : '#ffffff', 0.4 + 0.5 * rnd(i, 15)); c.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.24, z * 2, z * 1.4); } c.strokeStyle = rgba(GOLD, 0.25); c.lineWidth = S * 0.05; c.beginPath(); c.ellipse(0, 0, rx, rx * 0.24, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke(); }); c.restore(); };
      orb(false);
      portrait(s, { y: y + idle(s, 2), size: back(seg(t, T, T + 0.5)), edge: GOLD, tint: PALE, tintA: pulse(t, T, 0.7) * 0.8 });
      orb(true);
    }
    shock(s, T, GOLD, 5.5, 0.4, y, 1.2); shock(s, T + 0.08, '#c9b0ff', 4, 1, y, 1);
    burst(s, T, 150, [PALE, GOLD, '#ff8a4a', '#c9b0ff'], { reach: 4.4, fall: 0, len: 1.7 });
  } },

  timewarp: { hit: 1.25, still: 1.9, color: '#8fc7e8', draw(s) {
    const { c, t, x, y, S } = s, k = out3(seg(t, 0, 1.25)), spin = (1 - k) * -26, ICE = '#8fc7e8', on = seg(t, 1.2, 1.5);
    air(s, '#1d3f55', 0.75);
    [[1.02, 60, 0.5, 0.018], [1.34, 12, -0.32, 0.034], [1.72, 24, 0.2, 0.014]].forEach(([r0, n, v, wd], j) => { const R = S * r0 * (0.7 + 0.3 * out3(seg(t, j * 0.12, 0.5 + j * 0.12))), a = seg(t, j * 0.12, 0.4 + j * 0.12); ring(c, x, y, R, S * wd * 0.5, ICE, 0.55 * a); add(c, () => { for (let i = 0; i < n; i++) { const q = (i / n) * TAU + spin * v + (t - 1.25) * v * 0.12 * on, big = i % (n / 4) === 0; c.strokeStyle = rgba(big ? '#ffffff' : ICE, (big ? 0.95 : 0.5) * a); c.lineWidth = S * wd * (big ? 0.7 : 0.4); const r1 = R - S * (big ? 0.13 : 0.06); c.beginPath(); c.moveTo(x + Math.sin(q) * R, y - Math.cos(q) * R); c.lineTo(x + Math.sin(q) * r1, y - Math.cos(q) * r1); c.stroke(); } }); });
    const hand = (a: number, r0: number, r1: number, wd: number, col: string) => add(c, () => { for (let g = 0; g < 7; g++) { const q = a - g * 0.06 * (1 - k) * 4; c.strokeStyle = rgba(col, (g ? 0.16 : 0.95) * (1 - g / 8)); c.lineWidth = wd; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + Math.sin(q) * r0, y - Math.cos(q) * r0); c.lineTo(x + Math.sin(q) * r1, y - Math.cos(q) * r1); c.stroke(); } });
    hand(spin * 1.6, S * 0.8, S * 1.6, S * 0.03, '#ffffff'); hand(spin * 0.4, S * 0.8, S * 1.24, S * 0.05, ICE);
    for (let g = 6; g >= 1; g--) { const d = (1 - k) * g * S * 0.34; if (d > S * 0.01) for (const sd of [-1, 1]) portrait(s, { x: x + sd * d, a: 0.2 * (1 - g / 8) * seg(t, 0.05, 0.3), tint: ICE, tintA: 0.45, shadow: 0, edge: ICE }); }
    glow(c, x, y, S * 1.3, ICE, 0.25 + pulse(t, 1.25, 0.8) * 0.5);
    portrait(s, { y: y + idle(s, 1.7), size: 1 + pulse(t, 1.25, 0.35) * 0.07, a: seg(t, 0, 0.3), grey: 1 - on, edge: '#d5effc' });
    if (t < 1.3) { c.save(); c.globalAlpha = 0.18; c.fillStyle = '#05090c'; for (let i = 0; i < 12; i++) c.fillRect(x - S * 0.5, y - S * 0.5 + ((i / 12 + t * 2) % 1) * S, S, S * 0.02); c.restore(); }
    shock(s, 1.25, ICE, 4); burst(s, 1.25, 80, ['#ffffff', ICE, GREEN], { reach: 3, fall: 0 });
    add(c, () => { for (let i = 0; i < 70; i++) { const p = (rnd(i, 1) + t * 0.12 * (0.5 + rnd(i, 2)) + (1 - k)) % 1, a = rnd(i, 3) * TAU - t * 0.1, r = S * mix(3.4, 0.9, p); c.fillStyle = rgba(ICE, Math.sin(p * Math.PI) * 0.7); const z = S * 0.012; c.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, z, z); } });
  } },

  phoenix: { hit: 1.35, still: 2.1, color: '#ff9a3c', draw(s) {
    const { c, t, x, y, S } = s, form = seg(t, 0.2, 1.3), wing = back(seg(t, 1.05, 1.75)), flap = Math.sin(t * 2.2) * 0.07 * seg(t, 1.7, 2.4);
    air(s, '#7a2a12', 0.35 + form * 0.4);
    motes(s, 110, '#ffb35c', { up: 0.2, a: 0.95, size: 0.012, sway: 0.02 });
    for (let i = 0; i < 16; i++) flame(s, x + (i / 15 - 0.5) * S * 2.6, y + S * 1.05, S * 0.24, S * 0.45 * (1 + pulse(t, 1.35, 0.6)), i, (0.45 + 0.4 * rnd(i, 2)) * (1 - 0.6 * seg(t, 1.6, 2.6)));
    if (wing > 0) for (const sd of [-1, 1]) for (let f = 0; f < 9; f++) {
      const a = (0.95 - f * 0.17 + flap) * wing - 0.1, L = S * (1.95 - Math.abs(f - 2) * 0.13) * wing, ox = x + sd * S * 0.38, oy = y + S * (0.02 + f * 0.04);
      for (let q = 0; q < 13; q++) { const p = q / 12, r = p * L, b = a - p * p * 0.55, wob = Math.sin(t * 6 + q + f * 2) * S * 0.012 * p; const col = p < 0.3 ? '#ffe9a8' : p < 0.68 ? '#ffa02e' : '#ff5320'; glow(c, ox + sd * Math.cos(b) * r, oy - Math.sin(b) * r + wob, S * (0.19 - p * 0.09), col, 0.42 * (1 - p * 0.45)); }
      add(c, () => { c.strokeStyle = rgba('#ffdf96', 0.35); c.lineWidth = S * 0.012; c.beginPath(); for (let q = 0; q < 9; q++) { const p = q / 8, b = a - p * p * 0.55, r = p * L; if (q) c.lineTo(ox + sd * Math.cos(b) * r, oy - Math.sin(b) * r); else c.moveTo(ox, oy); } c.stroke(); });
    }
    glow(c, x, y, S * 1.2, '#ffa02e', 0.3 + pulse(t, 1.35, 0.7) * 0.6);
    if (form < 1) pixels(s, (gx, gy, i) => { const st = (0.5 - gy) * 0.5 + rnd(i, 1) * 0.28, k = out3(clamp((form * 1.25 - st) / 0.45)); if (k <= 0) return null; const e = 1 - k; return { x: gx + e * ((rnd(i, 2) - 0.5) * 2.6 + Math.sin(k * 7 + i) * 0.2), y: gy + e * (1.1 + rnd(i, 3) * 0.8), k: 0.6 + k * 0.4, a: Math.min(1, k * 2.5), color: k < 0.8 ? (rnd(i, 4) > 0.5 ? '#ffb35c' : '#ff6a2a') : undefined }; });
    else portrait(s, { y: y + idle(s, 1.6), size: 1 + pulse(t, 1.3, 0.4) * 0.07, edge: '#ffc46b', tint: '#ffb35c', tintA: pulse(t, 1.3, 0.5) * 0.6 });
    shock(s, 1.35, '#ff9a3c', 4); burst(s, 1.35, 120, ['#ffe9a8', '#ffa02e', '#ff5320'], { reach: 3.6, fall: -0.5, len: 1.7 });
  } },

  monument: { hit: 1.45, still: 2.2, color: GREEN, draw(s) {
    const { c, h, t, x, y, S } = s, u = S * 0.19, rows = 10, top = y + S * 0.54; let i = 0;
    air(s, '#385c2a', 0.6); rays(c, x, y, 10, t * 0.08, Math.max(s.w * 0.5, S * 4), GREEN, 0.18 * seg(t, 1.4, 1.9));
    glow(c, x, h, S * 4, GREEN, 0.25, 0.4);
    for (let r = rows - 1; r >= 0; r--) { const n = 5.5 + r; for (let j = 0; j < n - 0.5; j++, i++) {
      const at = 0.05 + (i / 100) * 0.95 + rnd(i, 1) * 0.06, k = seg(t, at, at + 0.34); if (k <= 0) continue;
      const tx = x + (j - (Math.floor(n) - 1) / 2 - 0.0) * u * 1.04, ty = top + (r + 0.5) * u * 0.92, e = 1 - out3(k), bx = tx + (rnd(i, 2) - 0.5) * S * 5 * e, by = ty - S * (2.5 + rnd(i, 3)) * e, z = u * 0.98;
      if (by > h + u) continue;
      const sheen = pulse(((t - 1.7) % 4 + 4) % 4, (j / n) * 0.7 + r * 0.03, 0.45) * (t > 1.7 ? 1 : 0), q = (rnd(i, 4) * 0.35 + 0.35) * (1 - r * 0.05);
      c.save(); c.translate(bx, by); c.rotate(e * (rnd(i, 5) - 0.5) * 6); c.fillStyle = '#16261a'; c.fillRect(-z / 2, -z * 0.44, z, z * 0.88); c.fillStyle = rgba(GREEN, q * 0.62 + sheen * 0.5); c.fillRect(-z / 2, -z * 0.44, z, z * 0.88); c.fillStyle = rgba('#ffffff', 0.28 + sheen * 0.4); c.fillRect(-z / 2, -z * 0.44, z, z * 0.09); c.fillStyle = rgba('#000000', 0.35); c.fillRect(-z / 2, z * 0.34, z, z * 0.1); c.restore();
      if (k > 0.9 && k < 1) glow(c, tx, ty, u, GREEN, 0.6);
    } }
    const fall = seg(t, 1.05, 1.45), py = mix(-S, y, in3(fall)), sq = pulse(t, 1.45, 0.28);
    portrait(s, { y: py + sq * S * 0.04 + idle(s, 1.9) * 0, sy: 1 - sq * 0.08, sx: 1 + sq * 0.05, edge: GREEN });
    shock(s, 1.45, GREEN, 3.4, 0.24, top); burst(s, 1.45, 90, [GREEN, PALE, SILVER], { reach: 2.8, y: top, from: -Math.PI / 2, spread: 3.3 });
    motes(s, 50, GREEN, { up: 0.07, a: 0.6, from: 1.4 });
  } },

  vault: { hit: 1.3, still: 2.1, color: GOLD, draw(s) {
    const { c, t, x, y, S } = s, R = S * 1.22, turn = inOut(seg(t, 0.2, 0.95)), open = inOut(seg(t, 1.0, 1.75)), bolts = inOut(seg(t, 0.75, 1.02));
    air(s, '#5a4617', 0.25 + open * 0.55);
    if (open > 0) rays(c, x, y, 14, t * 0.09, Math.max(s.w * 0.55, S * 4.5), GOLD, 0.42 * open);
    const rim = c.createLinearGradient(x - R, y - R, x + R, y + R); rim.addColorStop(0, '#8f9a93'); rim.addColorStop(0.45, '#39443d'); rim.addColorStop(0.55, '#5b665f'); rim.addColorStop(1, '#1b231e');
    c.fillStyle = rim; c.beginPath(); c.arc(x, y, R * 1.16, 0, TAU); c.fill(); c.fillStyle = '#0a0f0b'; c.beginPath(); c.arc(x, y, R * 1.0, 0, TAU); c.fill();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; c.fillStyle = '#131a15'; c.beginPath(); c.arc(x + Math.cos(a) * R * 1.08, y + Math.sin(a) * R * 1.08, R * 0.022, 0, TAU); c.fill(); }
    c.save(); c.beginPath(); c.arc(x, y, R, 0, TAU); c.clip(); glow(c, x, y, R * 1.7, GOLD, open); glow(c, x, y, R * 1.1, PALE, open * 0.8);
    add(c, () => { for (let i = 0; i < 60; i++) { const p = (rnd(i, 1) + t * 0.35) % 1, a = rnd(i, 2) * TAU; c.fillStyle = rgba(PALE, open * (1 - p) * 0.9); const z = S * 0.02 * (0.4 + p); c.fillRect(x + Math.cos(a) * R * p, y + Math.sin(a) * R * p, z, z); } }); c.restore();
    portrait(s, { y: y + idle(s, 2), size: mix(0.62, 1, back(seg(t, 1.15, 1.75))), a: seg(t, 1.02, 1.2), edge: GOLD, tint: PALE, tintA: 0.6 * (1 - seg(t, 1.2, 1.8)) });
    if (open < 1) for (const sd of [-1, 1]) {
      c.save(); c.beginPath(); c.arc(x, y, R, 0, TAU); c.clip(); const dx = sd * open * R * 1.08; c.beginPath(); c.rect(sd < 0 ? x - R * 2 + dx : x + dx, y - R, R * 2, R * 2); c.clip(); c.translate(x + dx, y);
      const g = c.createLinearGradient(-R, -R, R, R); g.addColorStop(0, '#79857d'); g.addColorStop(0.5, '#313b35'); g.addColorStop(1, '#5d6a62'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
      for (const [r, a] of [[0.93, 0.5], [0.74, 0.7], [0.7, 0.35], [0.36, 0.8]] as const) { c.strokeStyle = rgba(r === 0.74 ? GOLD : '#0c120e', a); c.lineWidth = R * 0.018; c.beginPath(); c.arc(0, 0, R * r, 0, TAU); c.stroke(); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, r0 = R * (0.8 - bolts * 0.1); c.save(); c.rotate(a); c.fillStyle = '#aab4ae'; c.fillRect(r0, -R * 0.035, R * 0.15, R * 0.07); c.fillStyle = rgba('#000000', 0.35); c.fillRect(r0, R * 0.01, R * 0.15, R * 0.025); c.restore(); }
      c.rotate(turn * TAU * 0.75); c.strokeStyle = GOLD; c.lineWidth = R * 0.05; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R * 0.56, Math.sin(a) * R * 0.56); c.stroke(); c.fillStyle = PALE; c.beginPath(); c.arc(Math.cos(a) * R * 0.56, Math.sin(a) * R * 0.56, R * 0.05, 0, TAU); c.fill(); }
      c.strokeStyle = '#c99a3e'; c.lineWidth = R * 0.035; c.beginPath(); c.arc(0, 0, R * 0.42, 0, TAU); c.stroke(); c.fillStyle = '#edca77'; c.beginPath(); c.arc(0, 0, R * 0.13, 0, TAU); c.fill(); c.rotate(-turn * TAU * 0.75); slashes(c, 0, 0, R * 0.065, '#1b231e'); c.restore();
    }
    if (t > 0.98 && open < 1) add(c, () => { c.fillStyle = rgba(PALE, 0.9 * (1 - open)); c.fillRect(x - S * 0.012 - open * R, y - R, S * 0.024, R * 2); });
    burst(s, 1.3, 110, [GOLD, PALE, '#c99a3e'], { reach: 3.6, len: 1.6 }); shock(s, 1.3, GOLD, 4);
    motes(s, 70, GOLD, { up: 0.07, a: 0.85, from: 1.3 });
  } },
};
