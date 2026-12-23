import { add, air, body, burst, clamp, floor, glow, GRID, in3, inOut, mix, motes, out3, pixels, portrait, pulse, rgba, ring, rnd, seg, shock, TAU, type Scene, type Stage } from './engine';

const RED = '#bd737b', DEEP = '#5a1f28', BONE = '#d8d2c4', ICE = '#a9dcf2';
/** Dust thrown sideways along the floor. */
function dust(s: Stage, at: number, y: number, color = '#8c7f78', reach = 1.9, x = s.x) {
  const t = s.t - at; if (t <= 0 || t > 1.8) return;
  const { c, S } = s, k = out3(t / 1.8);
  for (let i = 0; i < 30; i++) { const sd = i % 2 ? 1 : -1, d = (0.35 + rnd(i, 61) * reach) * S * k, r = S * (0.09 + rnd(i, 62) * 0.15) * (0.5 + k); glow(c, x + sd * d, y - S * 0.22 * rnd(i, 63) * k, r * 2, color, 0.3 * (1 - t / 1.8)); }
}
const dim = (s: Stage, color = DEEP, a = 0.6) => air(s, color, a);

export const LOSSES: Record<string, Scene> = {
  rain: { hit: 0.95, still: 2.4, color: '#8fa6b8', draw(s) {
    const { c, w, h, t, x, y, S } = s, k = out3(seg(t, 0.1, 0.95)), wet = seg(t, 0.8, 1.5), fy = y + S * 0.64, cy = y - S * 1.0;
    dim(s, '#26343f', 0.85);
    add(c, () => { c.lineWidth = Math.max(1, S * 0.006); for (let i = 0; i < 150; i++) { const far = rnd(i, 1), p = (rnd(i, 2) + t * (1.5 + far)) % 1, rx = rnd(i, 3) * w * 1.1, ry = p * h * 1.2 - h * 0.1; c.strokeStyle = rgba('#8fa6b8', 0.22 * (0.4 + far) * wet); c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - S * 0.03, ry + S * (0.12 + far * 0.16)); c.stroke(); } });
    glow(c, x, fy, S * 1.7, '#8fa6b8', 0.3 * wet, 0.16);
    for (let i = 0; i < 6; i++) { const p = (t * 0.8 + i / 6) % 1; ring(c, x + (rnd(i + Math.floor(t * 0.8 + i / 6) * 7, 4) - 0.5) * S * 2.4, fy + S * 0.05, S * 0.3 * p, S * 0.01, '#c4d4e0', 0.5 * (1 - p) * wet, 0.22); }
    const sag = inOut(seg(t, 0.9, 1.6));
    portrait(s, { y: y + sag * S * 0.03 + Math.sin(t * 1.1) * S * 0.006, rot: sag * -0.045, grey: 0.75 * wet, tint: '#2b4457', tintA: 0.3 * wet, edge: '#7f93a3', a: seg(t, 0, 0.3) });
    add(c, () => { for (let i = 0; i < 70; i++) { const p = (rnd(i, 5) + t * 1.9) % 1, rx = x + (rnd(i, 6) - 0.5) * S * 1.55, ry = mix(cy + S * 0.12, fy, p); c.strokeStyle = rgba('#b8cfdf', 0.7 * wet); c.lineWidth = Math.max(1, S * 0.01); c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx, ry + S * 0.1); c.stroke(); if (p < 0.08) { c.fillStyle = rgba('#d5e6f2', 0.8 * wet); for (const d of [-1, 1]) c.fillRect(rx + d * S * (0.02 + p * 0.5), y - S * 0.52 - S * p * 0.7, S * 0.014, S * 0.014); } } });
    const bx = x + Math.sin(t * 0.8) * S * 0.05 + (1 - k) * -S * 3.6;
    const puff: Array<[number, number, number]> = [[-0.62, 0.05, 0.27], [-0.32, -0.1, 0.36], [0.05, -0.2, 0.44], [0.42, -0.08, 0.35], [0.68, 0.06, 0.25], [0, 0.08, 0.4], [-0.34, 0.09, 0.3], [0.36, 0.1, 0.3]];
    for (const [layer, col] of [[0.07, '#1a242c'], [0, '#3c4d59'], [-0.06, '#5b707e']] as const) for (const [px, py, r] of puff) { c.fillStyle = col; c.beginPath(); c.arc(bx + px * S + layer * S * 0.4, cy + py * S + layer * S, r * S * (1 - Math.abs(layer)) * (layer < 0 ? 0.82 : 1) * (1 + 0.02 * Math.sin(t * 1.5 + px * 9)), 0, TAU); c.fill(); }
  } },

  drop: { hit: 1.0, still: 1.5, color: RED, draw(s) {
    const { c, h, t, x, y, S } = s, T = 1, fall = in3(seg(t, 0.3, T)), fy = y + S * 0.56, sq = pulse(t, T, 0.3), step = S * 0.4;
    dim(s, DEEP, 0.75);
    c.save(); const sk = pulse(t, T, 0.45); c.translate(Math.sin(t * 70) * S * 0.035 * sk, Math.cos(t * 83) * S * 0.03 * sk);
    for (let i = 0; i < 9; i++) { const k = out3(seg(t, i * 0.06, 0.25 + i * 0.07)), top = -h * 0.02 + i * (fy / 9), cx = x - (9 - i) * step - S * 0.42, len = (fy / 9) * 1.35 * k; if (k <= 0) continue; c.globalAlpha = 0.25 + i * 0.07; c.fillStyle = RED; c.fillRect(cx - step * 0.33, top, step * 0.66, len); c.fillRect(cx - S * 0.008, top - S * 0.09, S * 0.016, len + S * 0.18); c.fillStyle = rgba('#ffffff', 0.16); c.fillRect(cx - step * 0.33, top, step * 0.12, len); c.globalAlpha = 1; }
    c.strokeStyle = rgba(RED, 0.55); c.lineWidth = Math.max(1, S * 0.012); c.beginPath(); c.moveTo(0, fy); c.lineTo(s.w, fy); c.stroke(); const g = c.createLinearGradient(0, fy, 0, fy + S * 1.2); g.addColorStop(0, rgba(RED, 0.16)); g.addColorStop(1, rgba(RED, 0)); c.fillStyle = g; c.fillRect(0, fy, s.w, S * 1.2);
    if (t < T) add(c, () => { for (let i = 0; i < 26; i++) { c.fillStyle = rgba('#ffb6bd', 0.28 * fall); c.fillRect(x + (rnd(i, 1) - 0.5) * S * 1.1, mix(-S, y, fall) - S * (0.6 + rnd(i, 2) * 1.8), S * 0.012, S * (0.4 + rnd(i, 3) * 0.8)); } });
    if (t > T) { const k = out3(seg(t, T, T + 0.25)); c.strokeStyle = rgba('#120608', 0.95); c.lineWidth = S * 0.018; for (let i = 0; i < 9; i++) { const a = Math.PI * (0.06 + (i / 8) * 0.88); let px = x + Math.cos(a) * S * 0.3, py = fy; c.beginPath(); c.moveTo(px, py); for (let j = 1; j <= 4; j++) { px += Math.cos(a + (rnd(i * 5 + j, 4) - 0.5) * 1.3) * S * 0.26 * k; py += Math.abs(Math.sin(a + (rnd(i * 5 + j, 5) - 0.5) * 0.9)) * S * 0.11 * k; c.lineTo(px, py); } c.stroke(); } }
    const tilt = t < T ? fall * 0.9 : 0.075 + pulse(t, T, 0.5) * Math.sin((t - T) * 24) * 0.09;
    portrait(s, { x, y: mix(-S * 0.9, y + S * 0.03, fall) + sq * S * 0.06, rot: tilt, sx: 1 + sq * 0.1, sy: 1 - sq * 0.13, grey: 0.35 * seg(t, T, T + 1), tint: DEEP, tintA: 0.22 * seg(t, T, T + 0.6), edge: RED });
    dust(s, T, fy, '#a88a86', 2.6); burst(s, T, 60, ['#ffb6bd', RED, BONE], { reach: 2.6, fall: 1.8, y: fy, from: -Math.PI / 2, spread: 3 });
    c.restore(); shock(s, T, RED, 3.4, 0.16, fy);
    motes(s, 34, RED, { up: -0.08, a: 0.5, from: 1 });
  } },

  lights: { hit: 1.35, still: 0.7, color: '#d9c08a', draw(s) {
    const { c, t, x, y, S } = s, T = 1.35, cyc = t < T ? t : T + 0.4 + ((t - T) % 4.2);
    const buzz = [0.42, 0.5, 0.86, 0.9, 0.98, 1.1, 1.16].filter((q) => t > q).length % 2 ? 0.25 : 1;
    const on = t < T ? buzz * seg(t, 0, 0.15) : cyc > T + 3.5 && cyc < T + 4.1 ? 0.3 * (rnd(Math.floor(t * 14), 1) > 0.45 ? 1 : 0.2) : 0;
    const sw = Math.sin(t * 1.9) * 0.12 * Math.exp(-t * 0.12), L = Math.max(S * 0.6, y - S * 1.05 + S * 0.2), bx = x + Math.sin(sw) * L, by = Math.cos(sw) * L, fy = y + S * 0.64;
    dim(s, '#2a2418', 0.35 + on * 0.5);
    const g = c.createLinearGradient(bx, by, x, fy); g.addColorStop(0, rgba('#ffe7ad', 0.5 * on)); g.addColorStop(1, rgba('#ffe7ad', 0.03 * on)); add(c, () => { c.fillStyle = g; c.beginPath(); c.moveTo(bx - S * 0.16, by); c.lineTo(bx + S * 0.16, by); c.lineTo(x + S * 1.3 - sw * S * 2, fy); c.lineTo(x - S * 1.3 - sw * S * 2, fy); c.fill(); });
    floor(s, '#ffe7ad', on * 0.6, fy, 1.8);
    portrait(s, { rot: 0.02 * seg(t, T, T + 1), grey: 0.5 * seg(t, T, T + 0.4), tint: '#04050a', tintA: mix(0.66, 0.05, on), edge: on > 0.5 ? '#ffe7ad' : '#4a4a52', edgeA: 0.35 + on * 0.6 });
    c.strokeStyle = '#2f332f'; c.lineWidth = S * 0.018; c.beginPath(); c.moveTo(x, -10); c.lineTo(bx, by - S * 0.16); c.stroke();
    c.save(); c.translate(bx, by); c.rotate(-sw); c.fillStyle = '#242b26'; c.beginPath(); c.moveTo(-S * 0.06, -S * 0.2); c.lineTo(S * 0.06, -S * 0.2); c.lineTo(S * 0.25, S * 0.0); c.lineTo(-S * 0.25, S * 0.0); c.closePath(); c.fill(); c.strokeStyle = rgba('#8a938c', 0.6); c.lineWidth = S * 0.01; c.stroke(); c.fillStyle = on > 0.05 ? '#fff4d1' : '#3a3a33'; c.beginPath(); c.arc(0, S * 0.02, S * 0.085, 0, Math.PI); c.fill(); c.restore();
    glow(c, bx, by + S * 0.05, S * 0.85, '#ffe7ad', on); glow(c, bx, by + S * 0.05, S * 0.3, '#ff9a4a', t > T ? pulse(t, T, 1.4) * 0.6 : 0);
    burst(s, T, 34, ['#ffe7ad', '#ff9a4a'], { x: bx, y: by + S * 0.05, reach: 1, fall: 2.6, len: 1.1 });
    c.strokeStyle = rgba('#b9b9b9', 0.22 * seg(t, T, T + 0.5) * (1 - seg(t, T + 2, T + 4))); c.lineWidth = S * 0.02; c.beginPath(); for (let i = 0; i < 14; i++) c.lineTo(bx + Math.sin(i * 0.7 - t * 2) * S * 0.012 * i, by + S * 0.05 - i * S * 0.05); c.stroke();
    motes(s, 34, '#ffe7ad', { up: -0.015, a: 0.5 * on });
  } },

  dust: { hit: 1.2, still: 1.9, color: '#b8ab98', draw(s) {
    const { t, S, c, x, y } = s, k = seg(t, 0.1, 2) * 0.52;
    dim(s, '#3b332b', 0.7); floor(s, '#b8ab98', 0.25, y + S * 0.62, 1.9);
    c.strokeStyle = rgba('#b8ab98', 0.28); c.lineWidth = Math.max(1, S * 0.012); c.strokeRect(x - S / 2, y - S / 2, S, S);
    pixels(s, (gx, gy, i) => {
      const edge = (0.5 - gx) * 0.72 + (gy + 0.5) * 0.2 + rnd(i, 1) * 0.2, d = (k - edge) / 0.3;
      if (d <= 0) return { x: gx, y: gy };
      const life = 1.5 + rnd(i, 3) * 1.3, start = 0.1 + (edge / 0.52) * 1.9, age = t - start, q = age < life ? age / life : null;
      if (q === null) { const p = (t * 0.16 + rnd(i, 4)) % 1; return rnd(i, 5) > 0.86 ? { x: gx + p * 2.6, y: gy - p * 0.7 + Math.sin(p * 8 + i) * 0.1, a: Math.sin(p * Math.PI) * 0.5, k: 0.8 } : null; }
      return { x: gx + q * (0.5 + 1.9 * q) * (0.7 + rnd(i, 6) * 0.7), y: gy - 0.35 * q * rnd(i, 7) - 0.25 * q * q + Math.sin(q * 6 + i) * 0.07 * q, a: 1 - q, k: 1 - q * 0.45 };
    });
    motes(s, 46, '#d8ccb8', { up: 0.01, a: 0.45, sway: 0.03 });
  } },

  crash: { hit: 1.0, still: 1.12, color: '#ff5d73', draw(s) {
    const { c, w, h, t, x, y, S, face } = s, T = 1, q = Math.floor(t * 16), wild = t < T ? seg(t, 0.25, T) : Math.max(pulse(t, T, 0.6), (t % 2.6) < 0.22 ? 0.5 : 0.06);
    dim(s, '#3b1220', 0.6);
    c.fillStyle = rgba('#ff5d73', 0.035); for (let i = 0; i < h; i += Math.max(4, S * 0.03)) c.fillRect(0, i, w, 1);
    const n = 20, b = S * 0.022; c.fillStyle = '#0a0709'; c.fillRect(x - S / 2 - b, y - S / 2 - b, S + b * 2, S + b * 2); c.imageSmoothingEnabled = false;
    const src = t > T ? face.grey : face.img;
    for (let i = 0; i < n; i++) { const off = rnd(i + q * 31, 1) < wild * 0.75 ? (rnd(i + q * 17, 2) - 0.5) * S * 0.55 * wild : 0, sy = (i / n) * GRID, yy = y - S / 2 + (i / n) * S, hh = S / n + 0.6; c.drawImage(src, 0, sy, GRID, GRID / n, x - S / 2 + off, yy, S, hh); if (wild > 0.1) add(c, () => { const sp = S * 0.045 * wild; c.globalAlpha = 0.3; c.drawImage(face.img, 0, sy, GRID, GRID / n, x - S / 2 + off - sp, yy, S, hh); c.drawImage(face.img, 0, sy, GRID, GRID / n, x - S / 2 + off + sp, yy, S, hh); c.globalAlpha = 1; }); }
    c.imageSmoothingEnabled = true;
    if (t > T) { c.fillStyle = rgba('#5a0f22', 0.34); c.fillRect(x - S / 2, y - S / 2, S, S); for (let i = 0; i < 130; i++) { const a = rnd(i + q * 13, 5); if (a < 0.5) continue; c.fillStyle = rgba('#ffd7dd', 0.2 * a); c.fillRect(x - S / 2 + rnd(i + q * 7, 6) * S * 0.98, y - S / 2 + rnd(i + q * 3, 7) * S * 0.98, S * 0.02, S * 0.012); } }
    for (let i = 0; i < 24; i++) { c.fillStyle = rgba('#000000', 0.24); c.fillRect(x - S / 2, y - S / 2 + (((i / 24) + t * 0.05) % 1) * S, S, S * 0.014); }
    for (let i = 0; i < 9; i++) if (rnd(i + q * 5, 8) < wild) { c.fillStyle = rgba(['#ff5d73', '#5de4ff', '#ffffff'][i % 3], 0.5); c.fillRect(x + (rnd(i + q, 9) - 0.5) * S * 2.3, y + (rnd(i + q, 10) - 0.5) * S * 1.3, S * (0.1 + rnd(i + q, 11) * 0.5), S * 0.022); }
    const line = seg(t, T, T + 0.16); if (line > 0 && line < 1) { glow(c, x, y, S * 1.6 * (1 - line * 0.6), '#ffd7dd', 1 - line, 0.08); }
    c.strokeStyle = rgba('#ff5d73', 0.85); c.lineWidth = b; c.strokeRect(x - S / 2 - b / 2, y - S / 2 - b / 2, S + b, S + b);
    if (t > T && (t * 1.4) % 1 < 0.62) { const u = S * 0.11, X = x + S * 0.36, Y = y - S * 0.36; c.fillStyle = '#ff5d73'; c.beginPath(); c.moveTo(X, Y - u); c.lineTo(X + u, Y + u * 0.75); c.lineTo(X - u, Y + u * 0.75); c.fill(); c.fillStyle = '#1a070c'; c.fillRect(X - u * 0.1, Y - u * 0.4, u * 0.2, u * 0.62); c.fillRect(X - u * 0.1, Y + u * 0.36, u * 0.2, u * 0.2); }
    shock(s, T, '#ff5d73', 3, 0.5);
  } },

  liquidated: { hit: 1.4, still: 2.5, color: '#5fb8d8', draw(s) {
    const { c, w, h, t, x, y, S } = s, k = inOut(seg(t, 0.1, 1.9)), lv = mix(h * 1.05, y - S * 0.3, k), sink = seg(t, 0.95, 2.4);
    dim(s, '#163a4d', 0.7);
    const wave = (off: number, amp: number, v: number) => { c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 48; i++) { const q = i / 48; c.lineTo(q * w, lv + off + Math.sin(q * (w / S) * 1.7 + t * v) * amp + Math.sin(q * (w / S) * 3.1 - t * v * 0.7) * amp * 0.5); } c.lineTo(w, h); c.closePath(); };
    wave(-S * 0.09, S * 0.05, 1.3); c.fillStyle = rgba('#1d5a75', 0.75); c.fill();
    const py = y + sink * S * 0.14 + Math.sin(t * 1.5) * S * 0.03, rot = Math.sin(t * 1.1) * 0.05 - sink * 0.16;
    portrait(s, { y: py, rot, a: seg(t, 0, 0.3), grey: sink * 0.35, edge: '#9ad4e8' });
    wave(0, S * 0.06, 1.8); const g = c.createLinearGradient(0, lv, 0, h); g.addColorStop(0, rgba('#3f9dbd', 0.5)); g.addColorStop(0.4, rgba('#17506a', 0.66)); g.addColorStop(1, rgba('#061821', 0.94)); c.fillStyle = g; c.fill();
    c.save(); wave(0, S * 0.06, 1.8); c.clip();
    add(c, () => { for (let i = 0; i < 7; i++) { const a = x + (i - 3) * S * 0.9 + Math.sin(t * 0.5 + i) * S * 0.2; const q = c.createLinearGradient(0, lv, 0, lv + S * 2.6); q.addColorStop(0, rgba('#9fe4f7', 0.07)); q.addColorStop(1, rgba('#9fe4f7', 0)); c.fillStyle = q; c.beginPath(); c.moveTo(a, lv); c.lineTo(a + S * 0.3, lv); c.lineTo(a + S * 0.95, lv + S * 2.6); c.lineTo(a + S * 0.3, lv + S * 2.6); c.fill(); }
      for (let i = 0; i < 48; i++) { const near = i < 26, p = (rnd(i, 1) + t * (0.24 + rnd(i, 2) * 0.3)) % 1, bx = x + (near ? (rnd(i, 3) - 0.5) * S * 0.9 : (rnd(i, 3) - 0.5) * S * 6) + Math.sin(t * 3 + i) * S * 0.03, by = mix(near ? py + S * 0.3 : h, lv, p), r = S * (0.012 + rnd(i, 4) * 0.034); c.strokeStyle = rgba('#d9f6ff', 0.75 * seg(t, 0.9, 1.4)); c.lineWidth = Math.max(0.8, S * 0.008); c.beginPath(); c.arc(bx, by, r, 0, TAU); c.stroke(); c.fillStyle = rgba('#ffffff', 0.55); c.fillRect(bx - r * 0.5, by - r * 0.5, r * 0.35, r * 0.35); } }); c.restore();
    add(c, () => { c.strokeStyle = rgba('#d9f6ff', 0.6); c.lineWidth = Math.max(1, S * 0.016); c.beginPath(); for (let i = 0; i <= 48; i++) { const q = i / 48; c.lineTo(q * w, lv + Math.sin(q * (w / S) * 1.7 + t * 1.8) * S * 0.06 + Math.sin(q * (w / S) * 3.1 - t * 1.26) * S * 0.03); } c.stroke(); });
  } },

  net: { hit: 0.85, still: 0.98, color: '#7fd89c', draw(s) {
    const { c, w, t, x, y, S } = s, T = 0.85, G = '#7fd89c', e = Math.max(0, t - T), rest = y + S * 0.6;
    dim(s, '#2b2f2a', 0.75); air(s, DEEP, 0.3);
    const fall = in3(seg(t, 0.2, T)), hop = Math.abs(Math.sin(e * 3.6)) * Math.exp(-e * 1.25), give = Math.cos(e * 7.2) * Math.exp(-e * 1.4) * (hop < 0.35 ? 1 : 0.3);
    const py = t < T ? mix(-S * 1.4, y, fall) : y - hop * S * 0.72 + Math.max(0, give) * S * 0.3 * (1 - hop), dip = t < T ? 0 : Math.max(0, py + S * 0.52 - rest) + S * 0.12 * (1 - Math.min(1, hop * 3));
    const L = Math.min(w * 0.44, S * 2.3), nx = 22, line = (u: number) => rest + dip * Math.exp(-((u * L) ** 2) / (S * S * 0.5)) + Math.sin(e * 16) * S * 0.02 * Math.exp(-e * 2) * (1 - u * u);
    for (const sd of [-1, 1]) { c.strokeStyle = rgba('#b5beb9', 0.6); c.lineWidth = Math.max(1.5, S * 0.022); c.beginPath(); c.moveTo(x + sd * L, rest); c.lineTo(x + sd * (L + S * 1.5), rest - S * 2.6); c.moveTo(x + sd * L, rest); c.lineTo(x + sd * (L + S * 2.6), rest + S * 0.9); c.stroke(); c.fillStyle = '#b5beb9'; c.beginPath(); c.arc(x + sd * L, rest, S * 0.045, 0, TAU); c.fill(); }
    const net = (front: boolean) => { const d = front ? S * 0.17 : -S * 0.13, a = front ? 0.95 : 0.4; c.strokeStyle = rgba(G, a); c.lineWidth = Math.max(1, S * 0.011); c.beginPath(); for (let r = 0; r <= 3; r++) for (let i = 0; i <= nx; i++) { const u = (i / nx) * 2 - 1, X = x + u * L, Y = line(u) + (d * r) / 3; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); } for (let i = 0; i <= nx; i++) { const u = (i / nx) * 2 - 1, v = Math.min(1, u + 2 / nx); c.moveTo(x + u * L, line(u)); c.lineTo(x + v * L, line(v) + d); c.moveTo(x + v * L, line(v)); c.lineTo(x + u * L, line(u) + d); } c.stroke(); if (front) { c.lineWidth = Math.max(1.5, S * 0.03); c.beginPath(); for (let i = 0; i <= nx; i++) { const u = (i / nx) * 2 - 1; c.lineTo(x + u * L, line(u)); } c.stroke(); } };
    net(false);
    if (t < T) add(c, () => { for (let i = 0; i < 20; i++) { c.fillStyle = rgba('#ffffff', 0.2 * fall); c.fillRect(x + (rnd(i, 1) - 0.5) * S, py - S * (0.6 + rnd(i, 2) * 1.5), S * 0.012, S * 0.6); } });
    portrait(s, { y: py, rot: t < T ? 0.7 * (1 - fall) + 0.1 : 0.1 * Math.cos(e * 3.6) * Math.exp(-e * 0.9) - 0.03, sy: 1 - Math.max(0, give) * 0.09 * (e < 0.3 ? 1 : 0), grey: 0.25, edge: '#cfd8d2' });
    net(true);
    burst(s, T, 34, [G, BONE], { reach: 1.8, y: rest, fall: 1.2 }); motes(s, 24, G, { up: 0.02, a: 0.35 });
  } },

  frozen: { hit: 1.25, still: 2.3, color: ICE, draw(s) {
    const { c, w, h, t, x, y, S } = s, k = out3(seg(t, 0.15, 1.35)), on = seg(t, 1.1, 1.4), R = S * 0.5;
    dim(s, '#1d4456', 0.85); glow(c, x, y, S * 1.7, ICE, 0.25 * k);
    const fern = (x0: number, y0: number, a: number, len: number, seed: number, wd: number, depth = 0) => { const L = len * clamp(k * 1.3 - depth * 0.25 - rnd(seed, 1) * 0.2); if (L <= 0) return; const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L; c.lineWidth = wd; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); if (depth < 2) for (let i = 1; i < 6; i++) for (const sd of [-1, 1]) fern(mix(x0, x1, i / 6), mix(y0, y1, i / 6), a + sd * 1.02, len * 0.42 * (1 - i / 8), seed * 7 + i, wd * 0.6, depth + 1); };
    c.strokeStyle = rgba(ICE, 0.3); c.lineCap = 'round';
    ([[0, 0, 0.72], [w, 0, Math.PI - 0.72], [0, h, -0.72], [w, h, Math.PI + 0.72]] as const).forEach(([a, b, q], i) => { for (let j = -1; j <= 1; j++) fern(a, b, q + j * 0.42, Math.min(w, h) * 0.52, i * 9 + j + 2, Math.max(1, S * 0.012), 0); });
    portrait(s, { x: x + (t < 1.15 ? Math.sin(t * 60) * S * 0.008 * seg(t, 0.3, 0.6) : 0), a: seg(t, 0, 0.25), grey: 0.6 * k, tint: '#6fc3e0', tintA: 0.36 * k, edge: ICE });
    c.save(); c.beginPath(); c.rect(x - R, y - R, S, S); c.clip(); c.strokeStyle = rgba('#eafaff', 0.75); [[-1, -1, 0.78], [1, -1, 2.36], [-1, 1, -0.78], [1, 1, -2.36]].forEach(([a, b, q], i) => { for (let j = -1; j <= 1; j++) fern(x + a * R, y + b * R, q + j * 0.5, S * 0.42, i * 5 + j + 40, Math.max(1, S * 0.011), 0); }); c.restore();
    const ice = (o: number, a: number) => { c.beginPath(); const n = 28; for (let i = 0; i <= n; i++) { const q = (i % n) / n, sd = Math.floor(q * 4), f = (q * 4) % 1, b = R + S * (o + rnd(i % n, 3) * 0.075) * k; const p = [[-b + f * 2 * b, -b], [b, -b + f * 2 * b], [b - f * 2 * b, b], [-b, b - f * 2 * b]][sd]; if (i) c.lineTo(x + p[0], y + p[1]); else c.moveTo(x + p[0], y + p[1]); } c.closePath(); c.fillStyle = rgba(ICE, a); c.strokeStyle = rgba('#eafaff', 0.7 * k); c.lineWidth = Math.max(1, S * 0.01); c.fill(); c.stroke(); };
    ice(0.06, 0.16); add(c, () => { c.fillStyle = rgba('#ffffff', 0.16 * on); c.beginPath(); c.moveTo(x - R * 0.9, y - R); c.lineTo(x - R * 0.45, y - R); c.lineTo(x - R, y + R * 0.3); c.lineTo(x - R, y - R * 0.6); c.fill(); c.beginPath(); c.moveTo(x - R * 0.25, y - R); c.lineTo(x - R * 0.12, y - R); c.lineTo(x - R, y + R * 0.95); c.lineTo(x - R, y + R * 0.72); c.fill(); });
    for (let i = 0; i < 13; i++) { const X = x - R * 1.06 + (i / 12) * R * 2.12, L = S * (0.09 + rnd(i, 5) * 0.24) * seg(t, 0.6 + rnd(i, 6) * 0.3, 1.5), b = S * 0.05; const g = c.createLinearGradient(0, y + R, 0, y + R + L); g.addColorStop(0, rgba('#d9f4ff', 0.9)); g.addColorStop(1, rgba(ICE, 0.35)); c.fillStyle = g; c.beginPath(); c.moveTo(X - b, y + R * 1.06); c.lineTo(X + b, y + R * 1.06); c.lineTo(X, y + R * 1.06 + L); c.fill(); }
    motes(s, 90, '#eafaff', { up: -0.09, a: 0.85, size: 0.013, sway: 0.03 }); shock(s, 1.25, ICE, 2.6); burst(s, 1.25, 46, ['#ffffff', ICE], { reach: 1.8 });
  } },

  shatter: { hit: 0.9, still: 1.35, color: '#c9d6dc', draw(s) {
    const { c, t, x, y, S, face } = s, T = 0.9, first = 0.45, cx = 0.12, cy = -0.1, n = 11, e = Math.max(0, t - T), go = out3(clamp(e / 0.7));
    dim(s, '#36404a', 0.65); air(s, DEEP, 0.3); floor(s, '#c9d6dc', 0.25, y + S * 0.66, 1.9);
    const ang = (i: number) => (((i % n) + n) % n) / n * TAU + (rnd(((i % n) + n) % n, 1) - 0.5) * 0.36, pt = (i: number, r: number) => [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r] as const, mid = (i: number) => 0.24 + rnd(((i % n) + n) % n, 2) * 0.13;
    if (t < T) {
      portrait(s, { a: seg(t, 0, 0.25), edge: '#c9d6dc' }); const k = t < first ? 0 : 0.45 + 0.55 * out3(seg(t, 0.68, 0.74));
      if (k) { c.save(); c.beginPath(); c.rect(x - S / 2, y - S / 2, S, S); c.clip(); c.lineWidth = Math.max(1, S * 0.01); c.strokeStyle = rgba('#f4fbff', 0.9); c.beginPath(); for (let i = 0; i < n; i++) { const [a, b] = pt(i, 1.2 * k * (0.5 + rnd(i, 3) * 0.5)); c.moveTo(x + cx * S, y + cy * S); c.lineTo(x + a * S, y + b * S); if (k > 0.9) { const [p, q] = pt(i, mid(i)), [u, v] = pt(i + 1, mid(i + 1)); c.moveTo(x + p * S, y + q * S); c.lineTo(x + u * S, y + v * S); } } c.stroke(); c.restore(); glow(c, x + cx * S, y + cy * S, S * 0.6, '#ffffff', pulse(t, first, 0.2) + pulse(t, 0.68, 0.2)); }
    } else for (let ringN = 1; ringN >= 0; ringN--) for (let i = 0; i < n; i++) {
      const id = i + ringN * n, a = (ang(i) + ang(i + 1) + (i === n - 1 ? TAU : 0)) / 2, drop = rnd(id, 4) > (ringN ? 0.62 : 0.9), push = (ringN ? 0.13 : 0.05) * go * (0.6 + rnd(id, 5)), fall = drop ? 2.4 * Math.max(0, e - rnd(id, 6) * 0.5) ** 2 : 0; if (fall > 3) continue;
      const float = Math.sin(t * 1.1 + id) * 0.008; c.save(); c.translate(x + (Math.cos(a) * push + cx) * S, y + (Math.sin(a) * push + fall + float + cy) * S); c.rotate((rnd(id, 7) - 0.5) * (0.22 * go + fall * 1.6)); c.translate(-cx * S, -cy * S); c.beginPath();
      const P = ringN ? [pt(i, mid(i)), pt(i, 1.5), pt(i + 1, 1.5), pt(i + 1, mid(i + 1))] : [[cx, cy] as const, pt(i, mid(i)), pt(i + 1, mid(i + 1))]; P.forEach(([a1, b1], j) => (j ? c.lineTo(a1 * S, b1 * S) : c.moveTo(a1 * S, b1 * S))); c.closePath(); c.save(); c.clip(); body(c, face, S, { grey: 0.55 * go, tint: rnd(id, 8) > 0.5 ? '#dff2fb' : '#10181d', tintA: 0.2 * go, edge: '#c9d6dc' }); c.restore(); c.save(); c.beginPath(); c.rect(-S * 0.52, -S * 0.52, S * 1.04, S * 1.04); c.clip(); c.beginPath(); P.forEach(([a1, b1], j) => (j ? c.lineTo(a1 * S, b1 * S) : c.moveTo(a1 * S, b1 * S))); c.closePath(); c.strokeStyle = rgba('#f4fbff', 0.75); c.lineWidth = Math.max(1, S * 0.009); c.stroke(); c.restore(); c.restore();
    }
    burst(s, T, 110, ['#ffffff', '#c9d6dc', '#8fb4c6'], { x: x + cx * S, y: y + cy * S, reach: 2.8, fall: 2.8, len: 1.4 }); shock(s, T, '#c9d6dc', 3); motes(s, 40, '#dfeaf0', { up: -0.06, a: 0.6, from: T });
  } },

  rug: { hit: 1.2, still: 0.92, color: '#c0565f', draw(s) {
    const { c, w, t, x, y, S } = s, fy = y + S * 0.54, pull = in3(seg(t, 0.55, 0.98)), T = 1.2, e = Math.max(0, t - T), sh = pulse(t, T, 0.4);
    dim(s, DEEP, 0.7); c.save(); c.translate(0, Math.sin(t * 80) * S * 0.025 * sh);
    c.fillStyle = '#d08a8f55'; c.fillRect(0, fy + S * 0.05, w, Math.max(1, S * 0.01)); const fg = c.createLinearGradient(0, fy, 0, fy + S * 0.9); fg.addColorStop(0, rgba('#7a4a40', 0.42)); fg.addColorStop(1, rgba('#7a4a40', 0)); c.fillStyle = fg; c.fillRect(0, fy + S * 0.05, w, S * 0.9);
    const L = S * 2.5, rx = x - L / 2 + pull * (w * 0.6 + L), n = 34; if (rx < w + 10) { const taut = seg(t, 0.4, 0.55), yAt = (i: number) => fy + S * 0.02 - Math.abs(Math.sin(i * 0.55 - t * 26)) * S * 0.09 * (pull > 0 && pull < 1 ? 1 : 0) * (1 - i / n); for (let i = 0; i < n; i++) { const X = rx + (i / n) * L, Y = yAt(i), W = L / n + 1; c.fillStyle = i % 6 < 3 ? '#a8404b' : '#7c2a35'; c.fillRect(X, Y, W, S * 0.1); c.fillStyle = '#edca77'; c.fillRect(X, Y + S * 0.012, W, S * 0.012); c.fillRect(X, Y + S * 0.078, W, S * 0.012); if (i % 6 === 4) { c.beginPath(); c.moveTo(X, Y + S * 0.05); c.lineTo(X + W, Y + S * 0.03); c.lineTo(X + W * 2, Y + S * 0.05); c.lineTo(X + W, Y + S * 0.07); c.fill(); } } for (const q of [0, 1]) for (let i = 0; i < 6; i++) { c.fillStyle = '#edca77'; c.fillRect(rx + q * L + (q ? 0 : -S * 0.06), yAt(q * n) + i * S * 0.018, S * 0.06, S * 0.008); } if (taut) { c.strokeStyle = rgba(BONE, 0.7); c.lineWidth = S * 0.014; c.beginPath(); c.moveTo(rx + L, fy + S * 0.06); c.lineTo(w + 10, fy - S * 0.1 * taut); c.stroke(); } }
    if (pull > 0 && pull < 1) add(c, () => { for (let i = 0; i < 18; i++) { c.fillStyle = rgba('#ffffff', 0.25); c.fillRect(rx - S * rnd(i, 1) * 1.8, fy - S * 0.1 + rnd(i, 2) * S * 0.2, S * 0.6, S * 0.01); } });
    const air2 = seg(t, 0.72, T), up = Math.sin(air2 * Math.PI) * S * 0.75, rot = air2 * -Math.PI / 2, wob = pulse(t, T, 0.6) * Math.sin(e * 22) * 0.05;
    portrait(s, { x: x - air2 * S * 0.1, y: y - up + sh * S * 0.03, rot: rot + wob, sx: 1 - sh * 0.08, sy: 1 + sh * 0.05, grey: 0.3 * seg(t, T, T + 1), tint: DEEP, tintA: 0.18 * seg(t, T, T + 1), edge: '#d08a8f' });
    dust(s, T, fy + S * 0.03, '#a88a80', 2); burst(s, T, 34, [BONE, '#c0565f'], { y: fy, reach: 1.9, fall: 1.4, from: -Math.PI / 2, spread: 3 }); c.restore();
    motes(s, 22, BONE, { up: -0.03, a: 0.35, from: T });
  } },

  shredder: { hit: 0.7, still: 2.1, color: BONE, draw(s) {
    const { c, t, x, y, S, face } = s, k = seg(t, 0.55, 2.3) * 0.6, slot = y + S * 0.1, buzz = k > 0 && k < 0.6 ? Math.sin(t * 120) * S * 0.006 : 0, top = slot - S * (1 - k) + S * (0.0), n = 13;
    dim(s, '#3a322a', 0.7); air(s, DEEP, 0.25); floor(s, BONE, 0.2, y + S * 1.05, 1.9);
    c.save(); c.beginPath(); c.rect(x - S, slot + S * 0.16, S * 2, S * 3); c.clip(); c.imageSmoothingEnabled = false;
    for (let i = 0; i < n; i++) { const u0 = i / n, len = S * k + S * 0.02 * Math.sin(i * 2.1) * (k > 0 ? 1 : 0), rows = 12, lean = (u0 + 0.5 / n - 0.5) * 0.5; for (let r = 0; r < rows; r++) { const f = r / rows, yy = slot + S * 0.16 + f * len, sw = Math.sin(t * 2.4 + i * 0.9 + f * 2.2) * S * 0.035 * f + lean * f * f * S * k; c.drawImage(face.img, u0 * GRID, (1 - k + f * k) * GRID, GRID / n, (k / rows) * GRID, x - S / 2 + u0 * S + sw, yy, S / n - S * 0.012, len / rows + 0.8); c.fillStyle = rgba('#000000', 0.12 + 0.1 * (i % 2) + 0.14 * f); c.fillRect(x - S / 2 + u0 * S + sw, yy, S / n - S * 0.012, len / rows + 0.8); } }
    c.imageSmoothingEnabled = true; c.restore();
    c.save(); c.beginPath(); c.rect(x - S, -10, S * 2, slot + 10 + S * 0.02); c.clip(); c.translate(x + buzz, top + S / 2 + mix(-S * 2.4, 0, out3(seg(t, 0, 0.45)))); body(c, face, S, { edge: BONE, grey: 0.25 }); c.restore();
    const W = S * 1.42, H = S * 0.24, g = c.createLinearGradient(0, slot - H * 0.2, 0, slot + H); g.addColorStop(0, '#5d6862'); g.addColorStop(0.2, '#39433d'); g.addColorStop(1, '#171e1a'); c.fillStyle = g; c.beginPath(); c.roundRect(x - W / 2 + buzz, slot - H * 0.2, W, H, S * 0.035); c.fill(); c.strokeStyle = rgba('#a6b2ab', 0.45); c.lineWidth = Math.max(1, S * 0.008); c.stroke(); c.fillStyle = '#070a08'; c.fillRect(x - S * 0.56 + buzz, slot - H * 0.04, S * 1.12, S * 0.026);
    glow(c, x + W * 0.42, slot + H * 0.5, S * 0.12, k > 0 && k < 0.6 ? '#ff5d5d' : '#7fd89c', 0.9); c.fillStyle = k > 0 && k < 0.6 ? '#ff8a8a' : '#a6f0bd'; c.fillRect(x + W * 0.42 - S * 0.012, slot + H * 0.5 - S * 0.012, S * 0.024, S * 0.024);
    for (let i = 0; i < 44; i++) { const at = 0.6 + rnd(i, 1) * 1.7, a = t - at; if (a < 0 || a > 2.2) continue; const px = face.px[Math.floor(rnd(i, 2) * 1600)] ?? BONE; c.save(); c.globalAlpha = 1 - a / 2.2; c.translate(x + (rnd(i, 3) - 0.5) * S * (1 + a * 0.9), slot + S * 0.2 + a * S * (0.4 + rnd(i, 4) * 0.4)); c.rotate(a * 5 * (rnd(i, 5) - 0.5)); c.fillStyle = px; c.fillRect(-S * 0.02, -S * 0.01, S * 0.04, S * 0.02 * Math.cos(a * 7 + i)); c.restore(); }
  } },

  hole: { hit: 1.3, still: 2.4, color: '#e89a5a', draw(s) {
    const { c, w, h, t, x, y, S } = s, on = out3(seg(t, 0.15, 1.1)), hx = 0.98, hy = -0.42, X = x + hx * S, Y = y + hy * S, R = S * 0.32 * on, k = seg(t, 0.7, 3.2) * 0.55, OR = '#e89a5a';
    dim(s, '#2b1d3d', 0.7);
    add(c, () => { for (let i = 0; i < 120; i++) { const sx = rnd(i, 1) * w, sy = rnd(i, 2) * h, d = Math.hypot(sx - X, sy - Y), b = 1 + (R * R * 3) / Math.max(R * R, d * d) * on; c.fillStyle = rgba('#dfe8ff', 0.5 * rnd(i, 3)); const z = S * 0.011; c.fillRect(X + (sx - X) * b, Y + (sy - Y) * b, z, z); } });
    glow(c, X, Y, R * 4.6, OR, 0.5); glow(c, X, Y, R * 2.4, '#ffd9a8', 0.5);
    const disc = (front: boolean) => { c.save(); c.translate(X, Y); c.rotate(-0.38); add(c, () => { for (let i = 0; i < 210; i++) { const r = R * (1.25 + rnd(i, 4) * 1.5), a = rnd(i, 5) * TAU + (t * 3.2) / (r / R) ** 1.5; if (Math.sin(a) > 0 !== front) continue; const br = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(a)); c.strokeStyle = rgba(r < R * 1.8 ? '#fff0d6' : OR, br * 0.8); c.lineWidth = Math.max(0.8, S * 0.013); c.beginPath(); c.ellipse(0, 0, r, r * 0.27, 0, a, a + 0.3); c.stroke(); } }); c.restore(); };
    disc(false); c.fillStyle = '#020203'; c.beginPath(); c.arc(X, Y, R, 0, TAU); c.fill(); ring(c, X, Y, R * 1.06, S * 0.022, '#ffe7c7', 0.95 * on);
    const lean = seg(t, 0.7, 1.6); c.save(); c.globalAlpha = seg(t, 0, 0.25); const b = S * 0.022;
    c.strokeStyle = rgba('#8a7a92', 0.35); c.lineWidth = b; c.strokeRect(x - S / 2, y - S / 2, S, S);
    pixels(s, (gx, gy, i) => { const d = Math.hypot(gx - hx, gy - hy), edge = (d - 0.35) / 1.55 + rnd(i, 6) * 0.14; if (k < edge) { const p = lean * 0.05 * Math.exp(-(d - 0.5) * 2.2); return { x: gx + (hx - gx) * p, y: gy + (hy - gy) * p }; }
      const loop = 0.7 + (edge / 0.55) * 2.5, age = t - loop, q = age / (1.1 + rnd(i, 7) * 0.7); if (q > 1) return null; const e2 = in3(clamp(q)), a0 = Math.atan2(gy - hy, gx - hx) + e2 * 5 + q * 0.8, r = d * (1 - e2 * 0.92); const f = clamp((d - r) * 2); return { x: hx + Math.cos(a0) * r, y: hy + Math.sin(a0) * r * mix(1, 0.6, f), k: 1 - q * 0.6, a: 1 - e2 * 0.6, color: q > 0.7 ? '#ffd9a8' : undefined }; });
    c.restore(); disc(true); shock(s, 1.3, OR, 2.6, 0.3);
  } },
};
