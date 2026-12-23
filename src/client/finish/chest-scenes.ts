import { add, air, back, body, bounce, burst, clamp, flame, floor, glow, in3, mix, motes, out3, portrait, pulse, rays, rgba, ring, rnd, seg, shock, slashes, TAU, wash, type Scene, type Stage } from './engine';

/** Win and loss animations that only come from chests (0.3.43). Drawn with the same kit as the others. */
const GREEN = '#baff86', GOLD = '#edca77', PALE = '#fff3cf', BONE = '#cfd8d2';
const idle = (s: Stage, from: number) => Math.sin((s.t - from) * 1.5) * s.S * 0.012 * seg(s.t, from, from + 1);
const poly = (c: CanvasRenderingContext2D, pts: Array<[number, number]>) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };

/** The portal behind the avatar: a turning whirl inside a ring of stones. */
function gate(s: Stage, R: number, open: number) {
  const { c, t, x, y, S } = s;
  if (open <= 0.01) return;
  const r = R * open;
  c.save(); c.beginPath(); c.ellipse(x, y, r * 0.84, r, 0, 0, TAU); c.clip();
  c.fillStyle = '#0b0820'; c.fillRect(x - r, y - r, r * 2, r * 2);
  glow(c, x, y, r * 1.15, '#6a3be0', 0.9); glow(c, x, y, r * 0.55, '#c9f0ff', 0.85);
  add(c, () => {
    c.lineCap = 'round';
    for (let i = 0; i < 74; i++) {
      const a0 = rnd(i, 1) * TAU, p = (rnd(i, 2) + t * (0.16 + rnd(i, 3) * 0.2)) % 1, col = ['#8a5cff', '#5fd0ff', '#d8b8ff', '#ffffff'][i % 4];
      c.strokeStyle = rgba(col, Math.sin(p * Math.PI) * 0.75); c.lineWidth = S * (0.006 + 0.028 * p); c.beginPath();
      for (let q = 0; q < 8; q++) { const k = p + q * 0.02, rr = r * (0.08 + k * 0.98), a = a0 + t * 0.5 - k * 4.4; if (q) c.lineTo(x + Math.cos(a) * rr * 0.84, y + Math.sin(a) * rr); else c.moveTo(x + Math.cos(a) * rr * 0.84, y + Math.sin(a) * rr); }
      c.stroke();
    }
  });
  c.restore();
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - Math.PI / 2, lit = seg(t, 0.15 + (i / n) * 0.75, 0.3 + (i / n) * 0.75), wd = (TAU / n) * 0.44, at = (rr: number, b: number): [number, number] => [x + Math.cos(b) * rr * 0.86, y + Math.sin(b) * rr];
    poly(c, [at(r * 0.98, a - wd), at(r * 1.19, a - wd * 0.92), at(r * 1.19, a + wd * 0.92), at(r * 0.98, a + wd)]);
    const g = c.createLinearGradient(...at(r * 1.2, a), ...at(r * 0.96, a)); g.addColorStop(0, '#4a5570'); g.addColorStop(0.5, '#262d42'); g.addColorStop(1, '#121627'); c.fillStyle = g; c.fill();
    c.strokeStyle = rgba('#aebbe6', 0.4); c.lineWidth = Math.max(1, S * 0.007); c.stroke();
    const [rx, ry] = at(r * 1.085, a); glow(c, rx, ry, S * 0.13, '#7fd8ff', lit * (0.75 + 0.25 * Math.sin(t * 3 + i))); c.save(); c.translate(rx, ry); c.rotate(a + Math.PI / 2); slashes(c, 0, 0, S * 0.032, rgba('#e6fbff', 0.2 + lit * 0.8)); c.restore();
  }
  ring(c, x, y, r * 0.98, S * 0.03, '#bfeaff', 0.75 * open);
}

/** A cast-iron anvil with its base at (0, 0), `u` wide. */
function anvil(c: CanvasRenderingContext2D, u: number) {
  const P = (pts: Array<[number, number]>) => poly(c, pts.map(([a, b]) => [a * u, b * u])), g = c.createLinearGradient(0, -u * 0.62, 0, 0);
  g.addColorStop(0, '#8b9791'); g.addColorStop(0.16, '#57635d'); g.addColorStop(0.5, '#2f3834'); g.addColorStop(1, '#161c19');
  P([[-0.36, -0.62], [0.4, -0.62], [0.4, -0.43], [0.22, -0.36], [0.16, -0.27], [0.16, -0.19], [0.34, -0.08], [0.34, 0], [-0.34, 0], [-0.34, -0.08], [-0.16, -0.19], [-0.16, -0.27], [-0.24, -0.37], [-0.42, -0.42], [-0.64, -0.53], [-0.7, -0.6], [-0.36, -0.58]]);
  c.fillStyle = g; c.fill(); c.strokeStyle = '#070a09'; c.lineWidth = u * 0.018; c.lineJoin = 'round'; c.stroke();
  c.fillStyle = rgba('#e9f2ee', 0.75); c.fillRect(-0.355 * u, -0.612 * u, 0.745 * u, 0.018 * u); c.fillStyle = rgba('#e9f2ee', 0.2); c.fillRect(-0.33 * u, -0.078 * u, 0.66 * u, 0.012 * u);
  c.fillStyle = '#0b0f0d'; c.fillRect(0.27 * u, -0.62 * u, 0.045 * u, 0.02 * u);
  slashes(c, 0.02 * u, -0.485 * u, 0.062 * u, rgba('#0b0f0d', 0.85)); slashes(c, 0.016 * u, -0.49 * u, 0.062 * u, rgba('#aebab4', 0.5));
}

export const CHEST_WINS: Record<string, Scene> = {
  portal: { hit: 1.35, still: 2.4, color: '#8fdcff', draw(s) {
    const { c, t, x, y, S } = s, T = 1.35, open = back(seg(t, 0.2, 0.95)), step = out3(seg(t, 0.95, T + 0.1));
    air(s, '#2a1f66', 0.35 + 0.45 * seg(t, 0.2, 1)); motes(s, 70, '#bfe6ff', { up: 0.015, a: 0.6, size: 0.008 });
    floor(s, '#7a6bff', 0.55 * seg(t, 0.4, 1), y + S * 1.12, 2.4);
    glow(c, x, y, S * 2.3, '#6a4bff', 0.45 * seg(t, 0.2, 0.9) + pulse(t, T, 0.8) * 0.4);
    rays(c, x, y, 14, t * 0.14, S * 3.3, '#8fb8ff', 0.22 * seg(t, T, T + 0.6));
    gate(s, S * 1.02, open);
    // Out of the far end of the tunnel: small and dark, then full size in front of the ring.
    if (step > 0) portrait(s, { y: y + idle(s, 1.8), size: mix(0.08, 1, step) + pulse(t, T, 0.3) * 0.08, a: seg(t, 0.95, 1.1), rot: (1 - step) * 0.9, tint: '#1a1040', tintA: 0.85 * (1 - seg(t, 1.1, T + 0.15)), edge: '#cfeeff' });
    if (t > T) for (let i = 0; i < 26; i++) { const p = (rnd(i, 11) + (t - T) * (0.2 + rnd(i, 12) * 0.22)) % 1, a = rnd(i, 13) * TAU, r = S * (0.9 + p * 1.5); glow(c, x + Math.cos(a + p) * r * 0.9, y + Math.sin(a + p) * r, S * 0.05, i % 3 ? '#8fdcff' : '#c9a6ff', Math.sin(p * Math.PI) * 0.9); }
    shock(s, T, '#8fdcff', 3.6); burst(s, T, 90, ['#ffffff', '#8fdcff', '#a98bff'], { reach: 3.1, fall: 0.3 });
  } },

  meteor: { hit: 1.15, still: 1.95, color: '#ffb052', draw(s) {
    const { c, w, h, t, x, y, S } = s, T = 1.15, e = t - T, fy = y + S * 0.68, fall = in3(seg(t, 0.1, T)), sh = pulse(t, T, 0.7), up = back(seg(t, T + 0.12, T + 0.62));
    c.save(); c.translate(Math.sin(t * 71) * S * 0.05 * sh, Math.cos(t * 83) * S * 0.04 * sh);
    air(s, '#4a1d0e', 0.5 + 0.35 * fall); wash(s, '#ff8a3a', 0.16 * pulse(t, T, 0.5));
    for (let i = 0; i < 70; i++) { const q = rnd(i, 1) * w, p = rnd(i, 2) * fy * 0.9; c.fillStyle = rgba('#fff1dc', 0.15 + 0.4 * rnd(i, 3)); c.fillRect(q, p, S * 0.009, S * 0.009); }
    // Smaller ones keep coming down behind.
    add(c, () => { c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const cyc = 2.2 + rnd(i, 4) * 2.4, p = ((t + rnd(i, 5) * cyc) % cyc) / 0.8; if (p > 1) continue; const gx = x + (rnd(i, 6) - 0.32) * w * 0.95, ex = gx - S * 1.6 * p, ey = mix(-S * 0.4, fy * (0.5 + rnd(i, 7) * 0.4), p), g = c.createLinearGradient(ex, ey, ex + S * 0.75, ey - S * 1.05); g.addColorStop(0, rgba('#ffe2a8', 0.8 * Math.sin(p * Math.PI))); g.addColorStop(1, rgba('#ff6a2a', 0)); c.strokeStyle = g; c.lineWidth = S * 0.025; c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex + S * 0.75, ey - S * 1.05); c.stroke(); } });
    // The ground, and the cracks the hit leaves in it.
    const gr = c.createLinearGradient(0, fy, 0, h); gr.addColorStop(0, rgba('#2a130b', 0.95)); gr.addColorStop(0.5, rgba('#120805', 0.85)); gr.addColorStop(1, rgba('#070403', 0.2)); c.fillStyle = gr; c.fillRect(-S, fy, w + S * 2, h - fy + S);
    c.fillStyle = rgba('#ff9a4a', 0.35 + 0.4 * sh); c.fillRect(-S, fy, w + S * 2, Math.max(1, S * 0.012));
    if (e > 0) {
      const k = out3(clamp(e / 0.5)), hot = 0.55 + 0.45 * Math.exp(-e * 0.7) + 0.08 * Math.sin(t * 5);
      add(c, () => { c.lineJoin = 'round'; for (const [m, col, a] of [[4, '#ff4a14', 0.3], [1.6, '#ff9a3a', 0.65], [0.6, '#fff0c0', 0.95]] as const) { c.strokeStyle = rgba(col, a * hot); c.lineWidth = S * 0.02 * m; c.beginPath(); for (let i = 0; i < 13; i++) { let a2 = (i / 12) * Math.PI, X = x + Math.cos(a2) * S * 0.5, Y = fy + Math.sin(a2) * S * 0.13; const len = S * (0.8 + rnd(i, 21) * 1.5) * k; c.moveTo(X, Y); for (let j = 1; j <= 6; j++) { a2 += (rnd(i * 7 + j, 22) - 0.5) * 0.8; X += Math.cos(a2) * (len / 6); Y += Math.abs(Math.sin(a2)) * (len / 6) * 0.34; c.lineTo(X, Y); } } c.stroke(); } });
      glow(c, x, fy + S * 0.05, S * 1.7, '#ff7a2a', 0.9 * hot, 0.24); c.fillStyle = '#140805'; c.beginPath(); c.ellipse(x, fy + S * 0.04, S * 0.86 * k, S * 0.15 * k, 0, 0, TAU); c.fill(); glow(c, x, fy + S * 0.06, S * 0.78 * k, '#ffb052', 0.95 * hot, 0.2);
      for (let i = 0; i < 17; i++) { const sd = i % 2 ? 1 : -1, d = (0.55 + rnd(i, 31) * 0.55) * k, u = S * (0.07 + rnd(i, 32) * 0.12), X = x + sd * d * S, Y = fy + S * 0.05 + rnd(i, 33) * S * 0.07; poly(c, [[X - u, Y], [X - u * 0.5, Y - u * (0.9 + rnd(i, 34))], [X + u * 0.4, Y - u * 0.8], [X + u, Y]]); c.fillStyle = i % 3 ? '#2b1710' : '#3a2015'; c.fill(); c.strokeStyle = rgba('#ff9a4a', 0.55); c.lineWidth = Math.max(1, S * 0.008); c.stroke(); }
      rays(c, x, fy, 11, t * 0.07 + 0.3, S * 3.6, '#ffb052', 0.26 * seg(e, 0.1, 0.8));
      for (let i = 0; i < 14; i++) flame(s, x + (i / 13 - 0.5) * S * 1.5, fy + S * 0.05, S * 0.19, S * (0.4 + 0.5 * Math.exp(-e * 0.8)), i, 0.85);
      portrait(s, { y: mix(fy + S * 0.3, y, up) + idle(s, 2), size: mix(0.75, 1, up), a: seg(e, 0.1, 0.25), tint: '#ff7a2a', tintA: 0.75 * Math.exp(-e * 2.4) + 0.06, edge: '#ffd08a' });
      for (let i = 0; i < 7; i++) flame(s, x + (i / 6 - 0.5) * S * 1.15, fy + S * 0.13, S * 0.15, S * 0.26, i + 40, 0.65);
    } else {
      const X = mix(x + S * 3.2, x, fall), Y = mix(y - S * 4.4, fy - S * 0.2, fall), a = Math.atan2(-(fy - S * 0.2 - y + S * 4.4), S * 3.2);
      for (let i = 26; i > 0; i--) { const k = i / 26; glow(c, X + Math.cos(a) * k * S * 2.7 + (rnd(i, 41) - 0.5) * S * 0.2 * k, Y + Math.sin(a) * k * S * 2.7 + (rnd(i, 42) - 0.5) * S * 0.2 * k, S * (0.62 - k * 0.42), k < 0.25 ? '#ffe7ae' : k < 0.6 ? '#ff9a3a' : '#e0400f', (1 - k) * 0.8); }
      c.save(); c.translate(X, Y); c.rotate(t * 5); poly(c, Array.from({ length: 11 }, (_, i): [number, number] => { const q = (i / 11) * TAU, r = S * (0.2 + rnd(i, 43) * 0.08); return [Math.cos(q) * r, Math.sin(q) * r]; })); c.fillStyle = '#3a1a10'; c.fill(); c.strokeStyle = '#ffd08a'; c.lineWidth = S * 0.02; c.stroke(); c.restore(); glow(c, X - Math.cos(a) * S * 0.12, Y - Math.sin(a) * S * 0.12, S * 0.42, '#fff3cf', 0.9); floor(s, '#ff9a4a', fall * 0.9, fy, 1.6);
    }
    shock(s, T, '#ffb052', 5, 0.2, fy, 1.1); shock(s, T + 0.08, '#ffe2a8', 3.6);
    burst(s, T, 170, ['#fff0c0', '#ffb052', '#ff5a1f'], { y: fy, reach: 4, fall: 2.6, len: 1.7, from: -Math.PI / 2, spread: 2.7, size: 0.024 });
    motes(s, 90, '#ffb35c', { up: 0.13, a: 0.9, size: 0.011, sway: 0.02, from: T }); c.restore();
  } },
};

export const CHEST_LOSSES: Record<string, Scene> = {
  anvil: { hit: 1.0, still: 1.9, color: '#c9b48a', draw(s) {
    const { c, w, t, x, y, S } = s, T = 1, e = t - T, fy = y + S * 0.62, drop = in3(seg(t, 0.5, T)), sh = pulse(t, T, 0.55), flat = e < 0 ? 0 : 1 - 0.22 * Math.abs(Math.sin(e * 9)) * Math.exp(-e * 3.2);
    s.c.save(); c.translate(0, Math.sin(t * 77) * S * 0.045 * sh);
    air(s, '#141a17', 0.7); c.fillStyle = rgba('#0a0e0c', 0.5); c.fillRect(0, 0, w, s.h);
    floor(s, '#c9b48a', 0.3, fy + S * 0.03, 2.4); c.fillStyle = rgba('#c9b48a', 0.24); c.fillRect(0, fy, w, Math.max(1, S * 0.01));
    // A shadow that tightens before the hit, and somebody noticing it.
    const sd = e < 0 ? seg(t, 0.3, T) : 1; c.fillStyle = rgba('#000000', 0.6 * sd); c.beginPath(); c.ellipse(x, fy + S * 0.02, S * mix(1.5, 0.92, sd), S * 0.07, 0, 0, TAU); c.fill();
    const sy = mix(1, 0.2, flat > 0 ? flat : 0), sx = mix(1, 1.42, flat > 0 ? flat : 0), look = seg(t, 0.45, 0.6) * (e < 0 ? 1 : 0);
    portrait(s, { x: x + Math.sin(t * 66) * S * 0.012 * look, y: fy - (S * sy) / 2, sx, sy: sy * (1 - look * 0.06), grey: e < 0 ? 0.1 : 0.4, tint: '#0d120f', tintA: e < 0 ? 0.28 * sd : 0.12, edge: BONE, shadow: 0 });
    if (e > 0) { const k = out3(clamp(e / 0.35)); c.strokeStyle = rgba(BONE, 0.4); c.lineWidth = Math.max(1, S * 0.011); c.beginPath(); for (let i = 0; i < 12; i++) { const d = i % 2 ? 1 : -1; let X = x + d * S * 0.72, Y = fy + S * 0.02 + rnd(i, 1) * S * 0.03; c.moveTo(X, Y); for (let j = 0; j < 4; j++) { X += d * S * (0.08 + rnd(i * 5 + j, 2) * 0.22) * k; Y += (rnd(i * 5 + j, 3) - 0.2) * S * 0.07 * k; c.lineTo(X, Y); } } c.stroke(); }
    const U = S * 1.32, top = fy - S * sy + S * 0.01, ay = e < 0 ? mix(-S * 0.4, fy - S * 0.98, drop) : top, wob = e > 0 ? Math.sin(e * 15) * 0.07 * Math.exp(-e * 2.6) : -0.1 * (1 - drop);
    if (t > 0.45) { if (e < 0) add(c, () => { for (let i = 0; i < 12; i++) { c.fillStyle = rgba('#ffffff', 0.16 * drop); c.fillRect(x + (rnd(i, 5) - 0.5) * U, ay - U * (0.7 + rnd(i, 6) * 0.9), S * 0.012, S * 0.7); } }); c.save(); c.translate(x, ay); c.rotate(wob); anvil(c, U); c.restore(); }
    // Dust to both sides, then stars going round.
    if (e > 0) for (let i = 0; i < 34; i++) { const d = i % 2 ? 1 : -1, life = 0.7 + rnd(i, 7) * 0.8, k = clamp(e / life); if (k >= 1) continue; const X = x + d * S * (0.6 + out3(k) * (0.5 + rnd(i, 8) * 1.5)), Y = fy - S * 0.03 - Math.sin(k * Math.PI * 0.6) * S * 0.36 * rnd(i, 9), r = S * (0.07 + 0.17 * k); c.fillStyle = rgba('#a89c86', 0.3 * (1 - k)); c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); }
    if (e > 0.25) for (let i = 0; i < 5; i++) { const a = t * 2.6 + (i / 5) * TAU, z = Math.sin(a), k = seg(e, 0.25, 0.6), X = x + Math.cos(a) * S * 0.98, Y = top - U * 0.36 + z * S * 0.15, r = S * (0.055 + 0.018 * z) * k; glow(c, X, Y, r * 3, GOLD, 0.4 * k); c.save(); c.translate(X, Y); c.rotate(a); c.fillStyle = rgba(GOLD, 0.6 + 0.4 * z); c.beginPath(); for (let j = 0; j < 10; j++) { const q = (j / 10) * TAU, rr = j % 2 ? r * 0.44 : r; c.lineTo(Math.cos(q) * rr, Math.sin(q) * rr); } c.fill(); c.restore(); }
    shock(s, T, '#c9b48a', 3.2, 0.16, fy); burst(s, T, 46, [BONE, '#c9b48a'], { y: fy, reach: 2, fall: 1.5, from: -Math.PI / 2, spread: 2.9 }); c.restore();
  } },

  abducted: { hit: 1.5, still: 1.28, color: '#9dffb0', draw(s) {
    const z = s.S * 0.8; s = { ...s, S: z, y: s.y + z * 0.3 }; // room for the ship above
    const { c, w, t, x, y, S } = s, T = 1.5, fy = y + S * 0.72, come = out3(seg(t, 0.05, 0.6)), away = seg(t, T, T + 0.5), hov = Math.sin(t * 2.1) * S * 0.03, ux = x + (1 - come) * w * 0.7 + Math.sin(t * 0.8) * S * 0.14 * away, uy = y - S * 1.02 + hov - (1 - come) * S * 0.5, on = seg(t, 0.55, 0.7) * (1 - seg(t, T, T + 0.18)), lift = in3(seg(t, 0.78, T));
    air(s, '#0f2a2c', 0.75); for (let i = 0; i < 90; i++) { c.fillStyle = rgba('#dff5ff', (0.15 + 0.5 * rnd(i, 3)) * (0.7 + 0.3 * Math.sin(t * 2 + i))); c.fillRect(rnd(i, 1) * w, rnd(i, 2) * fy * 0.95, S * 0.009, S * 0.009); }
    const g = c.createLinearGradient(0, fy, 0, fy + S * 1.3); g.addColorStop(0, rgba('#1c3b30', 0.95)); g.addColorStop(1, rgba('#07100d', 0)); c.fillStyle = g; c.fillRect(0, fy, w, S * 1.3);
    // Tall grass, pulled towards the light.
    c.strokeStyle = '#2f5a45'; c.lineWidth = Math.max(1, S * 0.011); c.beginPath(); for (let i = 0; i < 120; i++) { const gx = ((i + rnd(i, 4)) / 120) * w, d = (ux - gx) / S, pull = on * Math.exp(-d * d * 0.8), gh = S * (0.05 + rnd(i, 5) * 0.08) * (1 + pull * 0.7); c.moveTo(gx, fy + S * 0.02); c.quadraticCurveTo(gx, fy - gh * 0.6, gx + Math.sin(t * 2 + i) * S * 0.012 + clamp(d, -1, 1) * pull * S * 0.05, fy - gh); } c.stroke();
    if (on > 0) { const flick = 0.85 + 0.15 * Math.sin(t * 31); add(c, () => { const q = c.createLinearGradient(0, uy, 0, fy); q.addColorStop(0, rgba('#d9ffe0', 0.7 * on * flick)); q.addColorStop(1, rgba('#7dffa0', 0.16 * on * flick)); c.fillStyle = q; poly(c, [[ux - S * 0.24, uy + S * 0.12], [ux + S * 0.24, uy + S * 0.12], [x + S * 0.92, fy + S * 0.05], [x - S * 0.92, fy + S * 0.05]]); c.fill(); }); glow(c, x, fy + S * 0.04, S * 1.25, '#9dffb0', 0.75 * on, 0.16); for (let i = 0; i < 6; i++) { const p = (t * 0.9 + i / 6) % 1; ring(c, mix(x, ux, p), mix(fy, uy + S * 0.14, p), S * mix(0.9, 0.24, p), S * 0.014, '#d9ffe0', on * 0.5 * Math.sin(p * Math.PI), 0.16); } for (let i = 0; i < 24; i++) { const p = (rnd(i, 6) + t * 0.7) % 1; c.fillStyle = rgba('#e9fff0', on * Math.sin(p * Math.PI)); c.fillRect(x + (rnd(i, 7) - 0.5) * S * 1.5 * (1 - p * 0.7), mix(fy, uy, p), S * 0.018, S * 0.018); } }
    if (t < T) portrait(s, { x: mix(x, ux, lift), y: mix(y, uy + S * 0.16, lift) - Math.sin(seg(t, 0.62, 0.8) * Math.PI) * S * 0.05, size: mix(1, 0.16, lift), rot: seg(t, 0.75, T) ** 2 * 5.4, a: seg(t, 0, 0.2) * (1 - seg(t, T - 0.06, T)), tint: '#9dffb0', tintA: 0.32 * on, edge: '#cfffd9', shadow: 1 - lift });
    else { const k = seg(t, T, T + 0.6); c.fillStyle = rgba('#050a08', 0.4 * k); c.beginPath(); c.ellipse(x, fy + S * 0.05, S * 0.52, S * 0.05, 0, 0, TAU); c.fill(); for (let i = 0; i < 8; i++) { const p = clamp((t - T) / 1.4 - rnd(i, 8) * 0.2); if (p <= 0 || p >= 1) continue; c.save(); c.translate(x + (rnd(i, 9) - 0.5) * S * 0.9 + Math.sin(p * 9 + i) * S * 0.08, mix(uy + S * 0.3, fy, p)); c.rotate(Math.sin(p * 9 + i)); c.fillStyle = rgba(i % 2 ? '#e8fff0' : GREEN, 0.9); c.fillRect(-S * 0.03, -S * 0.02, S * 0.06, S * 0.04); c.restore(); } }
    // The ship, with its new passenger looking out of the dome.
    c.save(); c.translate(ux, uy); c.rotate(Math.sin(t * 1.4) * 0.05 + (1 - come) * 0.25); const R = S * 0.98;
    glow(c, 0, R * 0.1, R * 1.25, '#7dffa0', 0.35, 0.4);
    c.save(); c.beginPath(); c.ellipse(0, -R * 0.1, R * 0.43, R * 0.45, 0, Math.PI, TAU); c.closePath(); c.fillStyle = '#0d2622'; c.fill(); c.clip(); glow(c, 0, -R * 0.1, R * 0.45, '#9dffb0', 0.5);
    if (t > T) { const k = bounce(seg(t, T + 0.05, T + 0.6)); c.save(); c.translate(0, mix(R * 0.3, -R * 0.26, k)); c.rotate(Math.sin(t * 7) * 0.05 * (1 - seg(t, T + 0.6, T + 2.4) * 0.5)); body(c, s.face, S * 0.36, { edge: '#cfffd9', edgeA: 0.8, tint: '#9dffb0', tintA: 0.12 }); c.restore(); } c.restore();
    c.strokeStyle = rgba('#e6fff0', 0.75); c.lineWidth = Math.max(1, S * 0.013); c.beginPath(); c.ellipse(0, -R * 0.1, R * 0.43, R * 0.45, 0, Math.PI, TAU); c.stroke(); c.strokeStyle = rgba('#ffffff', 0.45); c.lineWidth = S * 0.03; c.beginPath(); c.ellipse(0, -R * 0.1, R * 0.34, R * 0.36, 0, Math.PI * 1.12, Math.PI * 1.36); c.stroke();
    const hull = c.createLinearGradient(0, -R * 0.2, 0, R * 0.24); hull.addColorStop(0, '#e3eee9'); hull.addColorStop(0.42, '#8a9c95'); hull.addColorStop(0.6, '#4a5a54'); hull.addColorStop(1, '#1b2522'); c.fillStyle = hull; c.beginPath(); c.ellipse(0, 0, R, R * 0.21, 0, 0, TAU); c.fill(); c.strokeStyle = rgba('#0a0f0d', 0.8); c.lineWidth = Math.max(1, S * 0.012); c.stroke(); c.fillStyle = '#25312d'; c.beginPath(); c.ellipse(0, R * 0.13, R * 0.42, R * 0.1, 0, 0, TAU); c.fill(); glow(c, 0, R * 0.16, R * 0.4, '#d9ffe0', 0.4 + on * 0.6, 0.35);
    for (let i = 0; i < 11; i++) { const q = (i / 10 - 0.5) * 2, lit = 0.35 + 0.65 * Math.max(0, Math.sin(t * 6 - i * 0.9)), X = q * R * 0.84, Y = R * 0.035 + (1 - q * q) * R * 0.05; glow(c, X, Y, S * 0.1, i % 2 ? GOLD : '#9dffb0', lit); c.fillStyle = rgba(PALE, 0.4 + 0.6 * lit); c.beginPath(); c.arc(X, Y, S * 0.02, 0, TAU); c.fill(); } c.restore();
    motes(s, 24, '#bfffd0', { up: 0.03, a: 0.4 });
  } },
};
