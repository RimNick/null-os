import { add, burst, glow, in3, out3, pulse, rays, rgba, rnd, seg, shock, type Stage } from '../finish/engine';
import type { Beats } from './plan';

const MAX_PIXELS = 1_600_000, GREEN = '#baff86', GOLD = '#ffd98a', HEAT = '#ff8a5c';
/** tan(7deg): the lean of the seam. Same as --lean in faceoff.css. */
const LEAN = 0.1228;

/** Everything made of light in the face-off, at `t` seconds: the slash, the sparks where strips land, the clash. */
export function paintSparks(cv: HTMLCanvasElement, c: CanvasRenderingContext2D, t: number, b: Beats, pack: boolean, lands: number[], clash: number) {
  const cw = cv.clientWidth, ch = cv.clientHeight;
  const k = Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, cw * ch))), w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  const tall = h > w, seam = pack && !tall ? 0.37 : 0.5;
  /** A point on the seam, `q` from its start (0) to its end (1). */
  const on = (q: number) => (tall ? { x: w * q, y: h * 0.5 + (0.5 - q) * w * LEAN } : { x: w * seam + (0.5 - q) * h * LEAN, y: h * q });
  const mid = on(tall ? 0.5 : clash), s = { c, w, h, t, x: mid.x, y: mid.y, S: Math.min(w, h) * 0.26 } as Stage;

  // Your card lands.
  const me = tall ? { x: w * 0.5, y: h * 0.8 } : { x: w * 0.5, y: h * 0.76 };
  burst(s, b.card, 34, [GREEN, '#ffffff', '#6fbf5a'], { ...me, reach: 3, fall: 0.4, len: 0.9, from: -Math.PI / 2, spread: 2.8, salt: 3 });

  // The slash: a blade of light down the seam, then sparks falling off it.
  const cut = seg(t, b.slash - 0.16, b.slash + 0.1), left = 1 - seg(t, b.slash + 0.1, b.slash + 0.75);
  if (cut > 0 && left > 0) {
    const p = on(Math.max(0, cut * 1.1 - 0.75 * left)), q = on(Math.min(1, cut * 1.1));
    add(c, () => { for (const [wd, a, col] of [[0.16, 0.14, GOLD], [0.06, 0.4, GOLD], [0.016, 1, '#ffffff']] as const) { c.strokeStyle = rgba(col, a * left); c.lineWidth = s.S * wd * (0.3 + 0.7 * left); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); } });
    glow(c, q.x, q.y, s.S * 1.3, GOLD, left * 0.8);
  }
  for (let i = 0; i < 9; i++) burst(s, b.slash - 0.14 + i * 0.026, 9, [GOLD, '#ffffff', HEAT], { ...on(i / 8), reach: 1.5, fall: 0.8, len: 0.8, salt: 20 + i });

  // Each rival hits the ground.
  if (!tall) lands.forEach((at, i) => { const x = w * (seam + (1 - seam) * ((i + 0.5) / lands.length)); burst(s, at, 14, ['#ffffff', HEAT, GOLD], { x, y: i % 2 ? h * 0.03 : h * 0.97, reach: 1.5, fall: i % 2 ? 0.8 : 0.1, len: 0.7, from: i % 2 ? Math.PI / 2 : -Math.PI / 2, spread: 2.4, salt: 40 + i }); });

  // The clash.
  const hit = t - b.versus;
  if (hit > -0.3 && hit < 0) glow(c, s.x, s.y, s.S * (2.4 - 1.8 * in3(1 + hit / 0.3)), GOLD, 0.5 * (1 + hit / 0.3));
  if (hit >= 0) {
    rays(c, s.x, s.y, 13, t * 0.12, s.S * (2 + 3.4 * out3(seg(hit, 0, 0.3))), GOLD, 0.34 * pulse(t, b.versus, 0.8) + 0.06);
    glow(c, s.x, s.y, s.S * 3.4, '#fff1c9', 0.85 * pulse(t, b.versus, 0.42));
    glow(c, s.x, s.y, s.S * 1.5, GOLD, 0.24 + 0.05 * Math.sin(t * 5));
    shock(s, b.versus, GOLD, 4.6); shock(s, b.versus + 0.09, HEAT, 3.1);
    burst(s, b.versus, 90, [GOLD, '#ffffff', HEAT, GREEN], { reach: 5.2, fall: 1.5, len: 1.5, size: 0.02 });
    // Embers keep rising along the seam until the sides part.
    add(c, () => { for (let i = 0; i < 26; i++) { const p = (hit * (0.16 + 0.2 * rnd(i, 5)) + rnd(i, 6)) % 1, o = on(tall ? rnd(i, 8) : 1 - p), r = s.S * (0.006 + 0.012 * rnd(i, 9)); c.fillStyle = rgba(rnd(i, 4) > 0.5 ? GOLD : HEAT, Math.sin(p * Math.PI) * 0.9 * seg(hit, 0, 0.4)); c.fillRect(o.x + (rnd(i, 7) - 0.5) * s.S * 0.9 + Math.sin(t * 2 + i) * s.S * 0.05, o.y - (tall ? p * s.S : 0), r * 2, r * 2); } });
  }
}
