import { clamp, glow, mix, portrait, rgba, rnd, type Face, type Pose, type Stage } from '../finish/engine';

/** What every scenario intro is drawn with: the crowd, the sky, words and the good or bad glow. */
export type Seat = { x: number; y: number; face: Face; name: string; me: boolean };
export type Crowd = Omit<Stage, 'face'> & { seats: Seat[]; /** The rarity's colour. */ main: string; /** Good or bad: left and right glow. */ tone: [string, string]; /** Bottom of the lowest row of avatars. */ ground: number };
/** Your own frame, in every scene. */
export const ME = '#baff86';
export type Draw = (s: Crowd) => void;

export const at = (s: Crowd, p: Seat): Stage => ({ c: s.c, w: s.w, h: s.h, t: s.t, x: p.x, y: p.y, S: s.S, face: p.face });
export const mid = (s: Crowd): Stage => at(s, { ...s.seats[0], x: s.x, y: s.y });
/** Everyone, each in a pose; dx and dy are in avatar sides. */
export function all(s: Crowd, pose: (i: number, p: Seat) => Pose & { dx?: number; dy?: number } = () => ({}), edge = '#b5beb9') {
  s.seats.forEach((p, i) => { const q = pose(i, p); portrait(at(s, p), { edge, ...q, ...(p.me ? { edge: ME } : {}), x: p.x + (q.dx ?? 0) * s.S, y: p.y + (q.dy ?? 0) * s.S }); });
}
export const FONT = "'NULL Display', 'Chakra Petch', 'Segoe UI', sans-serif";
export function text(c: CanvasRenderingContext2D, str: string, x: number, y: number, size: number, color: string, a = 1, align: CanvasTextAlign = 'center') {
  if (a <= 0.004) return;
  c.save(); c.globalAlpha *= clamp(a); c.font = `700 ${Math.max(1, size)}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(str, x, y); c.restore();
}
export function poly(c: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
/** Vertical colour fade over the whole screen. */
export function sky(s: Crowd, stops: Array<[number, string]>) { const g = s.c.createLinearGradient(0, 0, 0, s.h); for (const [k, v] of stops) g.addColorStop(k, v); s.c.fillStyle = g; s.c.fillRect(0, 0, s.w, s.h); }
export function stars(s: Crowd, n: number, a: number, salt = 0) { for (let i = 0; i < n; i++) { const r = 1 + rnd(i, salt + 3) * s.S * 0.012; s.c.fillStyle = rgba('#ffffff', a * (0.35 + 0.65 * rnd(i, salt + 4))); s.c.fillRect(rnd(i, salt + 1) * s.w, rnd(i, salt + 2) * s.h, r, r); } }

/** A sitting line of price candles, `dir` up or down. */
export function candles(s: Crowd, dir: 1 | -1, color: string, a: number, speed: number) {
  const { c, w, h, S, t } = s, step = S * 0.42, n = Math.ceil(w / step) + 2, off = (t * speed * S) % step, first = Math.floor((t * speed * S) / step);
  for (let i = -1; i < n; i++) {
    const j = i + first, k = i / n, y = h * (dir > 0 ? mix(0.95, 0.4, k) : mix(0.4, 0.95, k)) + (rnd(j, 5) - 0.5) * S * 0.7, len = S * (0.35 + rnd(j, 6) * 0.7), x = i * step - off + step;
    c.fillStyle = rgba(color, a * (0.5 + rnd(j, 7) * 0.5)); c.fillRect(x, y, step * 0.6, len); c.fillRect(x + step * 0.27, y - S * 0.15, step * 0.06, len + S * 0.3);
  }
}

/** The good or bad glow behind every scene. */
export function ambience(s: Crowd, a: number) { glow(s.c, s.w * 0.16, s.y, s.w * 0.5, s.tone[0], a, 0.8); glow(s.c, s.w * 0.84, s.y, s.w * 0.5, s.tone[1], a, 0.8); }
