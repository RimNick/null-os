import { add, burst, clamp, glow, in3, inOut, mix, motes, out3, pulse, rays, rgba, ring, rnd, seg, shock, slashes, TAU, type Stage } from './engine';
import { bundle, landed, landing, VAULT } from './vault-plan';

/**
 * The Seasonal Bank's vault: a steel wall with a round door. A pure function of time like the win and loss animations.
 * Paper money only, never coins or chips: the bank is not a casino.
 */
const GREEN = '#baff86', GOLD = '#edca77', PALE = '#fff3cf', INK = '#070b09';

/** Where the vault stands: the same numbers place the words above and below it (vault.css). */
export const vaultBox = (w: number, h: number) => ({ x: w / 2, y: h * 0.5, R: Math.min(h * 0.2, w * 0.24) });

const steel = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: string[]) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
};
const disc = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry = rx) => { c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); };
const bolt = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  disc(c, x, y + r * 0.25, r * 1.15); c.fillStyle = rgba('#000000', 0.55); c.fill();
  disc(c, x, y, r); c.fillStyle = steel(c, x - r, y - r, x + r, y + r, ['#aebab3', '#56625b', '#262e29']); c.fill();
};

/** One bank note around (0, 0), `u` long. `lit` 0 to 1 brightens it. */
function note(c: CanvasRenderingContext2D, u: number, flip: number, lit: number) {
  const hh = u * 0.25 * Math.max(0.12, Math.abs(flip)), front = flip >= 0;
  c.fillStyle = front ? '#8fcf66' : '#6fae4c'; c.fillRect(-u / 2, -hh, u, hh * 2);
  c.fillStyle = front ? '#2c5a22' : '#244c1c'; c.fillRect(-u / 2 + u * 0.035, -hh * 0.84, u * 0.93, hh * 1.68);
  c.fillStyle = front ? '#a8e67c' : '#7fbf5a'; c.fillRect(-u / 2 + u * 0.06, -hh * 0.72, u * 0.88, hh * 1.44);
  c.save(); c.scale(1, hh / (u * 0.25));
  disc(c, 0, 0, u * 0.15); c.fillStyle = '#23491b'; c.fill();
  slashes(c, 0, 0, u * 0.085, '#d8ffb6');
  c.fillStyle = '#3c7a2d'; for (const d of [-1, 1]) { c.fillRect(d * u * 0.31 - u * 0.075, -u * 0.1, u * 0.15, u * 0.028); c.fillRect(d * u * 0.31 - u * 0.075, u * 0.07, u * 0.15, u * 0.028); }
  c.restore();
  if (lit > 0) { c.fillStyle = rgba('#f4ffe6', lit * 0.45); c.fillRect(-u / 2, -hh, u, hh * 2); }
}

/** The room behind the door: dark steel rings going back, and the money piling up in the light. */
function inside(c: CanvasRenderingContext2D, x: number, y: number, R: number, fill: number, hot: number, t: number) {
  c.save(); disc(c, x, y, R); c.clip();
  c.fillStyle = '#050806'; c.fillRect(x - R, y - R, R * 2, R * 2);
  for (let i = 0; i < 5; i++) { const r = R * (1 - i * 0.1); disc(c, x, y - i * R * 0.012, r); c.fillStyle = steel(c, x, y - r, x, y + r, [['#0a0f0c', '#2c3831'], ['#0c120e', '#26312b'], ['#090d0b', '#1f2923'], ['#070b09', '#19221d'], ['#050806', '#121915']][i]); c.fill(); }
  glow(c, x, y - R * 0.1, R * 1.15, GOLD, 0.5 + hot * 0.4); glow(c, x, y + R * 0.2, R * 0.75, GREEN, 0.18 + fill * 0.25 + hot * 0.25);
  // Banded bundles, stacked from the floor up. They come in rows, so the pile never looks random.
  const u = R * 0.42, bh = R * 0.15, rows = [5, 4, 5, 4, 3], total = rows.reduce((a, b) => a + b, 0), have = fill * total;
  let k = 0;
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++, k++) {
      const p = clamp(have - k); if (p <= 0) continue;
      const bx = x + (i - (n - 1) / 2) * u * 1.04 + (rnd(k, 3) - 0.5) * u * 0.08, by = y + R * 0.78 - row * bh * 1.06 - (1 - out3(p)) * R * 0.22;
      c.globalAlpha = clamp(p * 2);
      c.fillStyle = '#1c3a15'; c.fillRect(bx - u / 2, by - bh, u, bh);
      c.fillStyle = steel(c, bx, by - bh, bx, by, ['#b6ef8b', '#6fae4c', '#3b6d2b']); c.fillRect(bx - u / 2, by - bh, u, bh * 0.93);
      c.fillStyle = rgba('#163010', 0.5); for (let q = 1; q < 5; q++) c.fillRect(bx - u / 2, by - bh + (q * bh) / 5, u, Math.max(0.5, bh * 0.045));
      c.fillStyle = steel(c, bx, by - bh, bx, by, [PALE, GOLD, '#8d7136']); c.fillRect(bx - u * 0.12, by - bh, u * 0.24, bh * 0.93);
      c.globalAlpha = 1;
    }
  });
  // The lip's shadow falls on everything behind it.
  const sh = c.createRadialGradient(x, y + R * 0.05, R * 0.6, x, y, R); sh.addColorStop(0, rgba('#000000', 0)); sh.addColorStop(1, rgba('#000000', 0.8)); c.fillStyle = sh; c.fillRect(x - R, y - R, R * 2, R * 2);
  if (fill > 0 && hot > 0) motes({ c, w: x * 2, h: y * 2, t, x, y, S: R } as Stage, 20, PALE, { a: 0.4 * hot, up: 0.2, size: 0.012 });
  c.restore();
}

/** The face of the door, drawn flat around (0, 0). `turn` is the wheel, `out` how far the bolts reach. */
function doorFace(c: CanvasRenderingContext2D, R: number, turn: number, out: number, heat: number) {
  disc(c, 0, 0, R); c.fillStyle = steel(c, -R, -R, R, R, ['#93a19a', '#4d5a53', '#2b352f', '#5b6861', '#1d2521']); c.fill();
  disc(c, 0, 0, R * 0.93); c.fillStyle = steel(c, -R, -R, R, R, ['#252d29', '#3a4640', '#1a211d']); c.fill();
  disc(c, 0, 0, R * 0.9); c.fillStyle = steel(c, -R * 0.7, -R, R * 0.7, R, ['#74827a', '#434f49', '#38433d', '#2a332e', '#46524b']); c.fill();
  // Turned steel: fine rings that catch the light in two opposite wedges.
  add(c, () => { for (let i = 0; i < 14; i++) for (const a of [-2.25, 0.9]) { c.strokeStyle = rgba('#dbe8e0', 0.05 + 0.05 * rnd(i, 1)); c.lineWidth = R * 0.02; c.beginPath(); c.arc(0, 0, R * (0.36 + i * 0.038), a - 0.32, a + 0.32); c.stroke(); } });
  for (let i = 0; i < 8; i++) {
    c.save(); c.rotate((i / 8) * TAU + TAU / 16);
    const from = R * 0.58, to = R * mix(0.84, 0.99, out), wd = R * 0.085;
    c.fillStyle = INK; c.fillRect(from - R * 0.02, -wd * 0.75, R * 0.32, wd * 1.5);
    c.fillStyle = steel(c, 0, -wd / 2, 0, wd / 2, ['#e9d9a6', '#c39d4c', '#6d5424']); c.fillRect(from, -wd / 2, to - from, wd);
    c.restore();
  }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; bolt(c, Math.cos(a) * R * 0.965, Math.sin(a) * R * 0.965, R * 0.02); }
  disc(c, 0, 0, R * 0.52); c.fillStyle = INK; c.fill();
  disc(c, 0, 0, R * 0.5); c.fillStyle = steel(c, -R / 2, -R / 2, R / 2, R / 2, ['#5e6b64', '#2c3630', '#1b221e']); c.fill();
  c.save(); c.rotate(turn);
  for (let i = 0; i < 5; i++) {
    c.save(); c.rotate((i / 5) * TAU);
    c.fillStyle = steel(c, 0, -R * 0.03, 0, R * 0.03, ['#fff0c4', '#d3ac58', '#7a5d28']); c.fillRect(R * 0.1, -R * 0.03, R * 0.36, R * 0.06);
    disc(c, R * 0.47, 0, R * 0.055); c.fillStyle = steel(c, R * 0.42, -R * 0.05, R * 0.52, R * 0.05, ['#fff3cf', '#c39d4c', '#5f4820']); c.fill();
    c.restore();
  }
  c.strokeStyle = steel(c, -R * 0.36, -R * 0.36, R * 0.36, R * 0.36, ['#fff0c4', '#c39d4c', '#6d5424', '#d3ac58']); c.lineWidth = R * 0.05; disc(c, 0, 0, R * 0.36); c.stroke();
  c.restore();
  disc(c, 0, 0, R * 0.17); c.fillStyle = '#0c120e'; c.fill(); c.strokeStyle = '#8f9d95'; c.lineWidth = R * 0.018; c.stroke();
  glow(c, 0, 0, R * 0.3, GREEN, 0.25 + heat * 0.7); slashes(c, 0, 0, R * 0.085, GREEN);
}
/** The back of the open door: ribs and rods. */
function doorBack(c: CanvasRenderingContext2D, R: number) {
  disc(c, 0, 0, R); c.fillStyle = steel(c, -R, 0, R, 0, ['#2a332e', '#59665f', '#39443e']); c.fill();
  disc(c, 0, 0, R * 0.8); c.fillStyle = '#161d19'; c.fill();
  for (let i = 0; i < 8; i++) { c.save(); c.rotate((i / 8) * TAU + TAU / 16); c.fillStyle = '#a88645'; c.fillRect(R * 0.2, -R * 0.035, R * 0.66, R * 0.07); c.restore(); }
  disc(c, 0, 0, R * 0.26); c.fillStyle = '#4b5851'; c.fill();
}

/** The door on its hinge. `ang` 0 is shut; past a quarter turn you see its back. */
function door(c: CanvasRenderingContext2D, x: number, y: number, R: number, ang: number, turn: number, out: number, heat: number) {
  const cos = Math.cos(ang), sin = Math.sin(ang), hx = x - R * 1.02, near = 1 + 0.1 * sin, cx = hx + cos * R * 1.02, thick = R * 0.2 * sin;
  const sx = Math.max(0.015, Math.abs(cos));
  // The edge: slices from the far side to the near one.
  const far = cos >= 0 ? 1 : 0, n = 16;
  if (sin > 0.02) for (let i = 0; i <= n; i++) {
    const q = far ? i / n : 1 - i / n, ex = cx + (1 - q) * thick;
    disc(c, ex, y, R * sx, R * near * (0.93 + 0.07 * q)); c.fillStyle = i % 5 === 0 ? '#1a211d' : steel(c, ex, y - R, ex, y + R, ['#9aa8a0', '#4a5750', '#1e2622']); c.fill();
  }
  c.save(); c.translate(cx + (cos >= 0 ? 0 : thick), y); c.scale(sx, near);
  if (cos >= 0) doorFace(c, R, turn, out, heat); else doorBack(c, R * 0.95);
  // Turning away from the light darkens it.
  if (sin > 0) { disc(c, 0, 0, R); c.fillStyle = rgba('#000000', 0.4 * sin); c.fill(); }
  c.restore();
}

/** The steel wall and the round frame the door closes into. */
function wall(c: CanvasRenderingContext2D, x: number, y: number, R: number, heat: number) {
  const a = R * 1.32, L = x - a, T = y - a;
  c.fillStyle = rgba('#000000', 0.5); c.fillRect(L - R * 0.05, T + R * 0.06, a * 2 + R * 0.1, a * 2 + R * 0.05);
  c.fillStyle = steel(c, L, T, L + a * 2, T + a * 2, ['#56645c', '#303b35', '#1e2722', '#37443d']); c.fillRect(L, T, a * 2, a * 2);
  c.fillStyle = rgba('#e6f2ea', 0.28); c.fillRect(L, T, a * 2, Math.max(1, R * 0.012));
  c.strokeStyle = rgba(GREEN, 0.35 + heat * 0.5); c.lineWidth = Math.max(1, R * 0.01); c.strokeRect(L, T, a * 2, a * 2);
  c.strokeStyle = rgba('#000000', 0.5); c.strokeRect(L + R * 0.07, T + R * 0.07, a * 2 - R * 0.14, a * 2 - R * 0.14);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) bolt(c, x + dx * a * 0.87, y + dy * a * 0.87, R * 0.055);
  // Hinges, on the left.
  for (const d of [-0.5, 0.5]) { c.fillStyle = steel(c, 0, y + d * R - R * 0.13, 0, y + d * R + R * 0.13, ['#8d9b93', '#48554e', '#1c2420']); c.fillRect(x - R * 1.27, y + d * R - R * 0.13, R * 0.24, R * 0.26); }
  disc(c, x, y, R * 1.13); c.fillStyle = steel(c, x - R, y - R, x + R, y + R, ['#a3b1a9', '#47534c', '#1d2521', '#5f6d65']); c.fill();
  disc(c, x, y, R * 1.045); c.fillStyle = steel(c, x - R, y - R, x + R, y + R, ['#101612', '#39453e']); c.fill();
}

const at = (i: number, salt: number, span: number) => (rnd(i, salt) - 0.5) * span;
/** The notes in the air, from the number above into the vault. */
function flying(s: Stage, R: number, fromY: number, wide: number, per: number) {
  const { c, t, x, y } = s;
  for (let i = VAULT.notes - 1; i >= 0; i--) {
    const land = landing(i), p = (t - (land - VAULT.flight)) / VAULT.flight;
    if (p <= 0 || p >= 1) continue;
    const x0 = x + at(i, 1, wide), y0 = fromY + at(i, 2, R * 0.1), x1 = x + at(i, 3, R * 0.5), y1 = y + R * 0.25 + at(i, 4, R * 0.3);
    const side = i % 2 ? 1 : -1, mx = x + side * R * (0.6 + rnd(i, 5) * 1.5), my = mix(y0, y1, 0.42);
    const where = (q: number) => { const k = mix(q, in3(q), 0.55), u = 1 - k; return [u * u * x0 + 2 * u * k * mx + k * k * x1, u * u * y0 + 2 * u * k * my + k * k * y1, k] as const; };
    const [px, py, k] = where(p), size = R * mix(0.5, 0.24, k), spin = 5 + rnd(i, 6) * 6;
    // A streak of light behind each one, longer as it speeds up.
    add(c, () => { c.lineCap = 'butt'; for (let q = 0; q < 6; q++) { const [ax, ay] = where(Math.max(0, p - q * 0.035)), [bx, by] = where(Math.max(0, p - (q + 1) * 0.035)); c.strokeStyle = rgba(GREEN, 0.28 * (1 - q / 6) * clamp(p * 3)); c.lineWidth = size * 0.4 * (1 - q / 7); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); } });
    for (let b = per - 1; b >= 0; b--) {
      c.save(); c.globalAlpha = clamp(p * 7); c.translate(px + b * size * 0.07, py + b * size * 0.09);
      c.rotate(side * (0.5 - k) * 1.4 + at(i, 7, 1.1)); note(c, size, Math.cos(p * spin + i), clamp(1 - p * 2.5) * 0.8 + pulse(k, 0.8, 0.4) * 0.5); c.restore();
    }
  }
}

/** Paints second `t`. `gain` only sets how thick the bundles are. `from` is where the notes leave: height and width in canvas pixels. */
export function paintVault(c: CanvasRenderingContext2D, w: number, h: number, t: number, gain: number, from: { y: number; wide: number }) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  const { x, y, R } = vaultBox(w, h), n = landed(t), fill = n / VAULT.notes;
  const s = { c, w, h, t, x, y, S: R } as Stage; // no portrait in this one, so no face
  const swing = inOut(seg(t, VAULT.open, VAULT.wide)) * (1 - in3(seg(t, VAULT.shut, VAULT.slam)));
  const hit = pulse(t, VAULT.slam, 0.5), hot = n > 0 && t < VAULT.slam ? pulse(t, landing(n - 1), 0.16) : 0, after = seg(t, VAULT.slam, VAULT.slam + 0.35);
  // The wheel spins to unlock, and back again once the door is home.
  const turn = -4.4 * inOut(seg(t, 0.08, VAULT.open + 0.12)) + 5.6 * out3(seg(t, VAULT.slam, VAULT.slam + 0.7)), out = t < VAULT.slam ? 1 - seg(t, 0.1, VAULT.open) : seg(t, VAULT.slam + 0.05, VAULT.slam + 0.2);
  const heat = after * (0.5 + 0.5 * Math.exp(-(t - VAULT.slam) * 1.6));
  c.save();
  c.globalAlpha = seg(t, 0, 0.25);
  c.translate(Math.sin(t * 73) * R * 0.03 * hit, Math.cos(t * 81) * R * 0.035 * hit + (1 - out3(seg(t, 0, 0.35))) * R * 0.2);
  glow(c, x, y, R * 3.2, '#385c2a', 0.55 + hit * 0.25); glow(c, x, y, R * 2.5, GOLD, 0.1 + swing * 0.16 + heat * 0.22);
  rays(c, x, y, 16, t * 0.1, R * 3.4, GOLD, 0.1 * swing + 0.2 * heat);
  wall(c, x, y, R, heat);
  inside(c, x, y, R, fill, hot, t);
  if (swing > 0.001) glow(c, x, y, R * (1.5 + 0.12 * hot), GOLD, 0.22 * swing + 0.25 * hot);
  door(c, x, y, R, swing * 1.98, turn, out, heat);
  flying(s, R, from.y, from.wide, bundle(gain));
  // Each landing knocks a few sparks off the rim.
  for (let i = Math.max(0, n - 9); i < n; i++) burst(s, landing(i), 5, [PALE, GREEN, GOLD], { x: x + at(i, 3, R * 0.5), y: y + R * 0.2, reach: 1.1, fall: 0.3, len: 0.35, size: 0.014, salt: i * 9 });
  if (after > 0) {
    for (const k of [1.09, 1.0]) ring(c, x, y, R * k, R * 0.03, GOLD, heat * 0.8);
    shock(s, VAULT.slam, GOLD, 2.6);
    // The sparks come off the rim, where the door meets the frame.
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; burst(s, VAULT.slam, 6, [PALE, GOLD, GREEN], { x: x + Math.cos(a) * R * 1.06, y: y + Math.sin(a) * R * 1.06, from: a, spread: 1.3, reach: 1.7, fall: 0.8, len: 1.1, size: 0.018, salt: i * 13 }); }
  }
  c.restore();
}
