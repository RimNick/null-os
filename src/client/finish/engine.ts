import { decodeAvatar, DEFAULT_AVATAR, movesIn, renderAvatar } from '../../core/avatar/avatar';
import { LIVE_FPS, LOOP } from '../../core/avatar/live';

/**
 * Drawing kit for the win and loss animations (0.3.38). Every scene is a pure function of time: the same second always
 * gives the same picture, so a scene can be paused, shown as a still thumbnail, or tested frame by frame. Sizes are in
 * units of the avatar's side `S`, so one scene fits a full screen and a small preview.
 */
export type Stage = {
  c: CanvasRenderingContext2D;
  w: number; h: number;
  /** Seconds since the scene began. */
  t: number;
  /** Centre and side of the avatar at rest. */
  x: number; y: number; S: number;
  face: Face;
};
export type Scene = {
  /** Second at which the moment lands: the title appears and the sound plays then. */
  hit: number;
  /** Second that makes the best still picture. */
  still: number;
  color: string;
  draw: (s: Stage) => void;
};

export const GRID = 40;
export type Face = { img: HTMLCanvasElement; grey: HTMLCanvasElement; px: Array<string | null>; /** The portrait at a second of its loop, when something on it moves. */ at?: (t: number) => HTMLCanvasElement };
const faces = new Map<string, Face>();
export function faceOf(code: string): Face {
  const hit = faces.get(code);
  if (hit) return hit;
  const look = decodeAvatar(code) ?? DEFAULT_AVATAR, px = renderAvatar(look);
  const img = document.createElement('canvas'), grey = document.createElement('canvas');
  img.width = img.height = grey.width = grey.height = GRID;
  const a = img.getContext('2d')!, b = grey.getContext('2d')!;
  px.forEach((col, i) => { if (col) { a.fillStyle = col; a.fillRect(i % GRID, Math.floor(i / GRID), 1, 1); } });
  b.drawImage(img, 0, 0);
  b.globalCompositeOperation = 'saturation'; b.fillStyle = '#808080'; b.fillRect(0, 0, GRID, GRID);
  const f: Face = { img, grey, px };
  if (movesIn(look)) {
    const drawn: HTMLCanvasElement[] = [img];
    f.at = (t) => {
      const n = ((Math.floor(t * LIVE_FPS) % LOOP) + LOOP) % LOOP;
      if (!drawn[n]) {
        const one = drawn[n] = document.createElement('canvas'); one.width = one.height = GRID;
        const g = one.getContext('2d')!;
        renderAvatar(look, { frame: n }).forEach((col, i) => { if (col) { g.fillStyle = col; g.fillRect(i % GRID, Math.floor(i / GRID), 1, 1); } });
      }
      return drawn[n];
    };
  }
  if (faces.size > 60) faces.clear();
  faces.set(code, f);
  return f;
}

// ---------- numbers ----------
export const TAU = Math.PI * 2;
/** Steady 0–1 value for particle `i` (the same on every frame). */
export const rnd = (i: number, salt = 0) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(salt + 11, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Progress from second `a` to second `b`, 0–1. */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const out3 = (k: number) => 1 - (1 - k) ** 3;
export const in3 = (k: number) => k ** 3;
export const inOut = (k: number) => k * k * (3 - 2 * k);
export const back = (k: number) => Math.max(0, 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); // never a hair below zero: a negative radius throws
export const bounce = (k: number) => { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) { k -= 1.5 / d; return n * k * k + 0.75; } if (k < 2.5 / d) { k -= 2.25 / d; return n * k * k + 0.9375; } k -= 2.625 / d; return n * k * k + 0.984375; };
/** A bump that jumps to 1 at `at` and fades over `len` seconds. */
export const pulse = (t: number, at: number, len: number) => (t < at ? 0 : Math.max(0, 1 - (t - at) / len));

// ---------- light ----------
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(color: string) {
  let g = sprites.get(color);
  if (!g) {
    g = document.createElement('canvas'); g.width = g.height = 128;
    const c = g.getContext('2d')!, r = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, color); r.addColorStop(0.25, rgba(color, 0.5)); r.addColorStop(0.55, rgba(color, 0.14)); r.addColorStop(1, rgba(color, 0));
    c.fillStyle = r; c.fillRect(0, 0, 128, 128);
    sprites.set(color, g);
  }
  return g;
}
/** "#rrggbb" with an opacity. */
export const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${clamp(a).toFixed(3)})`; };
export function add(c: CanvasRenderingContext2D, fn: () => void) { const o = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; fn(); c.globalCompositeOperation = o; }
/** Soft light, added on top of what is there. */
export function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a = 1, squash = 1) {
  if (a <= 0.004 || r <= 0) return;
  const o = c.globalAlpha;
  c.globalAlpha = o * clamp(a);
  add(c, () => c.drawImage(sprite(color), x - r, y - r * squash, r * 2, r * 2 * squash));
  c.globalAlpha = o;
}
export function ring(c: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, color: string, a: number, squash = 1) {
  if (a <= 0.004 || r <= 0) return;
  add(c, () => { c.strokeStyle = rgba(color, a); c.lineWidth = Math.max(0.5, width); c.beginPath(); c.ellipse(x, y, r, r * squash, 0, 0, TAU); c.stroke(); });
}
/** A shock wave that starts at second `at`. */
export function shock(s: Stage, at: number, color: string, reach = 4, squash = 1, y = s.y, len = 0.9) {
  const k = seg(s.t, at, at + len);
  if (k <= 0 || k >= 1) return;
  ring(s.c, s.x, y, s.S * (0.4 + reach * out3(k)), s.S * 0.09 * (1 - k), color, (1 - k) * 0.8, squash);
  ring(s.c, s.x, y, s.S * (0.3 + reach * 0.72 * out3(k)), s.S * 0.03 * (1 - k), '#ffffff', (1 - k) * 0.5, squash);
}
/** Light rays turning slowly around a point. */
export function rays(c: CanvasRenderingContext2D, x: number, y: number, n: number, rot: number, len: number, color: string, a: number) {
  if (a <= 0.004) return;
  const g = c.createRadialGradient(x, y, 0, x, y, len);
  g.addColorStop(0, rgba(color, a)); g.addColorStop(0.35, rgba(color, a * 0.45)); g.addColorStop(1, rgba(color, 0));
  add(c, () => {
    c.fillStyle = g; c.beginPath();
    for (let i = 0; i < n; i++) { const b = rot + (i / n) * TAU, wd = (0.35 + 0.5 * rnd(i, 71)) * (Math.PI / n); c.moveTo(x, y); c.lineTo(x + Math.cos(b - wd) * len, y + Math.sin(b - wd) * len); c.lineTo(x + Math.cos(b + wd) * len, y + Math.sin(b + wd) * len); c.closePath(); }
    c.fill();
  });
}
/** Full-screen tint. Never a hard white flash: `a` stays low and scenes use at most two. */
export function wash(s: Stage, color: string, a: number) { if (a > 0.004) { s.c.fillStyle = rgba(color, a); s.c.fillRect(0, 0, s.w, s.h); } }
/** Coloured air behind the scene. */
export function air(s: Stage, color: string, a: number, y = s.y, r = 1) { glow(s.c, s.x, y, Math.max(s.w * 0.62, s.S * 3) * r, color, a, 0.72); }
/** A pool of light on the floor. */
export function floor(s: Stage, color: string, a: number, y = s.y + s.S * 0.62, r = 1.5) { glow(s.c, s.x, y, s.S * r, color, a, 0.18); }

// ---------- particles ----------
/** Sparks thrown from a point at second `at`, with a short tail. */
export function burst(s: Stage, at: number, n: number, colors: string[], o: { x?: number; y?: number; reach?: number; fall?: number; len?: number; size?: number; salt?: number; from?: number; spread?: number } = {}) {
  const t = s.t - at, len = o.len ?? 1.3;
  if (t <= 0 || t >= len) return;
  const { c, S } = s, x = o.x ?? s.x, y = o.y ?? s.y, reach = (o.reach ?? 2.4) * S, fall = (o.fall ?? 0.9) * S, salt = o.salt ?? 0;
  add(c, () => {
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const life = len * (0.55 + 0.45 * rnd(i, salt + 1)); if (t > life) continue;
      const a = (o.from ?? 0) + (rnd(i, salt + 2) - 0.5) * (o.spread ?? TAU), v = 0.25 + 0.75 * rnd(i, salt + 3);
      const at2 = (q: number) => { const k = out3(clamp(q / len)); return [x + Math.cos(a) * reach * v * k, y + Math.sin(a) * reach * v * k + fall * (q / len) ** 2] as const; };
      const [x1, y1] = at2(t), [x0, y0] = at2(Math.max(0, t - 0.07)), f = 1 - t / life;
      c.strokeStyle = rgba(colors[i % colors.length], f); c.lineWidth = Math.max(0.6, S * (o.size ?? 0.018) * (0.5 + f));
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }
  });
}
/** Specks drifting for as long as the scene is on screen. `up` > 0 rises, < 0 falls. */
export function motes(s: Stage, n: number, color: string, o: { up?: number; a?: number; size?: number; salt?: number; sway?: number; from?: number } = {}) {
  const { c, w, h, S, t } = s, up = o.up ?? 0.05, on = seg(t, o.from ?? 0, (o.from ?? 0) + 0.8);
  if (on <= 0) return;
  add(c, () => {
    for (let i = 0; i < n; i++) {
      const v = 0.5 + rnd(i, (o.salt ?? 0) + 4), y = 1 - ((((rnd(i, (o.salt ?? 0) + 5) + t * up * v) % 1) + 1) % 1);
      const x = rnd(i, (o.salt ?? 0) + 6) + Math.sin(t * v + i) * (o.sway ?? 0.008), r = S * (o.size ?? 0.01) * (0.5 + rnd(i, 7));
      c.fillStyle = rgba(color, on * (o.a ?? 0.5) * (0.4 + 0.6 * Math.abs(Math.sin(t * v + i * 2))) * Math.min(1, y * 5, (1 - y) * 5));
      c.fillRect(x * w - r, y * h - r, r * 2, r * 2);
    }
  });
}
/** Flame that rises from (x, y): layered soft sprites. `r` is its width. */
export function flame(s: Stage, x: number, y: number, r: number, height: number, i: number, a = 1, colors = ['#ff5a1f', '#ffa02e', '#ffe29a']) {
  const { c, t } = s;
  for (let k = 0; k < 5; k++) {
    const p = (t * (1.1 + rnd(i, 21) * 0.6) + k / 5 + rnd(i, 22)) % 1, f = Math.sin(p * Math.PI);
    glow(c, x + Math.sin(t * 5 + i * 1.7 + p * 4) * r * 0.35 * p, y - height * p, r * (1.1 - 0.75 * p), colors[p < 0.25 ? 2 : p < 0.6 ? 1 : 0], a * f * 0.55, 1.35);
  }
}

// ---------- the avatar ----------
export type Pose = { x?: number; y?: number; size?: number; rot?: number; sx?: number; sy?: number; a?: number; grey?: number; tint?: string; tintA?: number; edge?: string; edgeA?: number; shadow?: number };
/** The player's portrait as a framed tile. Every scene draws it, so the player is always in their own moment. */
export function portrait(s: Stage, p: Pose = {}) {
  const { c, face } = s, S = s.S * (p.size ?? 1), a = p.a ?? 1;
  if (a <= 0.004 || S < 1) return;
  c.save();
  c.translate(p.x ?? s.x, p.y ?? s.y); c.rotate(p.rot ?? 0); c.scale(p.sx ?? 1, p.sy ?? 1);
  c.globalAlpha *= a;
  if ((p.shadow ?? 1) > 0) { c.fillStyle = rgba('#000000', 0.38 * (p.shadow ?? 1)); c.fillRect(-S / 2 + S * 0.03, -S / 2 + S * 0.05, S, S); }
  body(c, face, S, p, s.t);
  c.restore();
}
/** Portrait drawn around (0, 0) in the current transform, for scenes that cut it up. */
export function body(c: CanvasRenderingContext2D, face: Face, S: number, p: Pose = {}, t = 0) {
  const b = Math.max(1, S * 0.022);
  c.fillStyle = '#0a100c'; c.fillRect(-S / 2 - b, -S / 2 - b, S + b * 2, S + b * 2);
  c.imageSmoothingEnabled = false;
  c.drawImage(face.at?.(t) ?? face.img, -S / 2, -S / 2, S, S);
  if (p.grey) { const o = c.globalAlpha; c.globalAlpha = o * clamp(p.grey); c.drawImage(face.grey, -S / 2, -S / 2, S, S); c.globalAlpha = o; }
  c.imageSmoothingEnabled = true;
  if (p.tint && p.tintA) { c.fillStyle = rgba(p.tint, p.tintA); c.fillRect(-S / 2, -S / 2, S, S); }
  c.strokeStyle = rgba(p.edge ?? '#b5beb9', p.edgeA ?? 0.9); c.lineWidth = b; c.strokeRect(-S / 2 - b / 2, -S / 2 - b / 2, S + b, S + b);
}
/** The portrait as loose pixels. `at` places pixel (gx, gy), measured in portrait sides from the centre; null hides it. */
export function pixels(s: Stage, at: (gx: number, gy: number, i: number) => { x: number; y: number; k?: number; a?: number; color?: string } | null) {
  const { c, S, face } = s, u = S / GRID;
  const o = c.globalAlpha;
  for (let i = 0; i < face.px.length; i++) {
    const col = face.px[i]; if (!col) continue;
    const gx = i % GRID, gy = Math.floor(i / GRID), q = at((gx + 0.5) / GRID - 0.5, (gy + 0.5) / GRID - 0.5, i);
    if (!q || (q.a ?? 1) <= 0.01) continue;
    const r = u * (q.k ?? 1) + 0.6;
    c.globalAlpha = o * (q.a ?? 1); c.fillStyle = q.color ?? col;
    c.fillRect(s.x + q.x * S - r / 2, s.y + q.y * S - r / 2, r, r);
  }
  c.globalAlpha = o;
}
/** The two NULL slashes, centred. */
export function slashes(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  for (const d of [-0.42, 0.42]) { c.beginPath(); c.moveTo(x + (d - 0.45) * r, y + r); c.lineTo(x + (d + 0.12) * r, y - r); c.lineTo(x + (d + 0.42) * r, y - r); c.lineTo(x + (d - 0.15) * r, y + r); c.closePath(); c.fill(); }
}
