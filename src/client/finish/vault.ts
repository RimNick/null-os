import { place, render, type Base, type Frame, type Model, type V3 } from '../loot/chest3d';
import { clamp, glow, in3, inOut, mix, out3, pulse, rnd, seg, TAU } from './engine';
import { cash, DOOR, FOOT, HUB, MOUTH, PILE, PILES, safe, swing, WHEEL } from './vaultModel';
import { landed, landing, VAULT, wads } from './vault-plan';

/**
 * The money going into the Seasonal Bank: a pixel safe drawn like the chests, with smooth light around it. A function of time like the
 * win and loss animations. Paper money only, never coins or chips: the bank is not a casino.
 */
const GREEN = '#baff86', GOLD = '#edca77', WARM: V3 = [255, 190, 84], LIME: V3 = [186, 255, 134], YAW = -0.34;

type Pic = { img: HTMLCanvasElement; ox: number; oy: number };
type Kit = { N: number; model: Model; base: Base; frame: Frame; wad: Model; note: Model; pics: Map<string, Pic> };
let kit: Kit | null = null;
const picture = (s: { w: number; h: number; ox: number; oy: number; data: Uint8ClampedArray }): Pic => { const img = document.createElement('canvas'); img.width = s.w; img.height = s.h; const g = img.getContext('2d')!, d = g.createImageData(s.w, s.h); d.data.set(s.data); g.putImageData(d, 0, 0); return { img, ox: s.ox, oy: s.oy }; };
const pose = { yaw: YAW, open: 0, beat: 1, light: WARM, glow: LIME };

/** Screen pixels to a cell, and the safe's size in cells, for a canvas of this height and width. */
export function vaultSize(w: number, h: number) { const S = Math.min(h * 0.37, w * 0.34), cell = Math.max(1, Math.round(S / 165)); return { cell, N: Math.round(S / cell) }; }
/** Carve the safe and draw its still parts. Takes a moment, so it is done before the clock starts. */
export function readyVault(w: number, h: number): Kit {
  const { N } = vaultSize(w, h);
  if (kit?.N === N) return kit;
  const model = kit?.model ?? safe(), f: Frame = kit?.frame ?? { l: 0, r: 0, t: 0, b: 0 };
  if (!kit) for (const open of [0, 0.25, 0.5, 0.75, 1]) { const mv = swing(open, 0); for (const q of model.quads) for (const p of q.p) { const [x, y] = place(q.part ? mv(p, q.part, false) : p, YAW); f.l = Math.min(f.l, x - 0.01); f.r = Math.max(f.r, x + 0.01); f.t = Math.min(f.t, y - 0.01); f.b = Math.max(f.b, y + 0.01); } }
  const s = render(model, N, pose, undefined, f);
  kit = { N, model, frame: f, base: { frame: f, data: s.data, depth: s.depth }, wad: kit?.wad ?? cash('wad'), note: kit?.note ?? cash('note'), pics: new Map() };
  return kit;
}
/** The safe with its door at `open`, its wheel at `turn` and `piles` of cash inside. */
function safePic(k: Kit, open: number, turn: number, piles: number): Pic {
  const o = Math.round(open * 40) / 40, r = Math.round(turn / 0.08) * 0.08, key = `${o}|${r.toFixed(2)}|${piles}`, hit = k.pics.get(key);
  if (hit) return hit;
  const made = picture(render(k.model, k.N, { ...pose, move: swing(o, r), show: (p) => p === DOOR || p === WHEEL || (o > 0 && p - PILE < piles) }, k.base));
  k.pics.set(key, made);
  // Old poses go first; the cash in the air keeps its own few.
  if (k.pics.size > 260) for (const old of [...k.pics.keys()].filter((x) => x[0] !== '$').slice(0, 40)) k.pics.delete(old);
  return made;
}
const TURNS = 20;
/** One wad or note, `turn` of 20 through its tumble, at a size. */
function cashPic(k: Kit, kind: 'wad' | 'note', turn: number, size: number): Pic {
  const key = `$${kind}|${turn}|${size}`, hit = k.pics.get(key);
  if (hit) return hit;
  const a = (turn / TURNS) * TAU, ca = Math.cos(a), sa = Math.sin(a), b = 0.5 + Math.sin(a) * 0.5, cb = Math.cos(b), sb = Math.sin(b);
  // Over and over, and leaning a little as it goes. Shifted up so that it turns about the point it is drawn at.
  const move = ([x, y, z]: V3, _p: number, only: boolean): V3 => { const y1 = y * ca - z * sa, z1 = y * sa + z * ca; return [x * cb - y1 * sb, x * sb + y1 * cb + (only ? 0 : 0.3), z1]; };
  const made = picture(render(kind === 'wad' ? k.wad : k.note, Math.round(k.N * size), { ...pose, yaw: -0.2, move }));
  k.pics.set(key, made);
  return made;
}

const off = (i: number, salt: number, span: number) => (rnd(i, salt) - 0.5) * span;
/** Square sparks, on the same grid as the pixels. */
function chips(c: CanvasRenderingContext2D, cell: number, t: number, at: number, x: number, y: number, n: number, reach: number, o: { salt: number; up?: number; len?: number; colors: string[]; flat?: number; big?: number }) {
  const e = t - at, len = o.len ?? 0.6;
  if (e <= 0 || e >= len) return;
  for (let i = 0; i < n; i++) {
    const life = len * (0.5 + 0.5 * rnd(i, o.salt)); if (e > life) continue;
    const a = rnd(i, o.salt + 1) * TAU, v = reach * (0.3 + 0.7 * rnd(i, o.salt + 2)) * out3(e / len), q = (rnd(i, o.salt + 3) > 0.6 ? 2 : 1) * (o.big ?? 1) * cell;
    const px = x + Math.cos(a) * v, py = y + Math.sin(a) * v * (o.flat ?? 1) - (o.up ?? 0) * v + reach * 0.9 * (e / len) ** 2 * (o.up ? 1 : 0.35);
    c.globalAlpha = clamp((1 - e / life) * 2); c.fillStyle = o.colors[i % o.colors.length]; c.fillRect(Math.round(px / cell) * cell, Math.round(py / cell) * cell, q, q);
  }
  c.globalAlpha = 1;
}

/** Paints second `t`. `gain` sets how much of it is wads. `from` is where the money leaves: height and width in canvas pixels. */
export function paintVault(c: CanvasRenderingContext2D, w: number, h: number, t: number, gain: number, from: { y: number; wide: number }) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
  const k = readyVault(w, h), { cell } = vaultSize(w, h), S = k.N * cell, n = landed(t), last = n > 0 ? landing(n - 1) : -9;
  const X = Math.round(w / 2 - S * 0.02), Y = Math.round(h * 0.765 - k.frame.b * S), at = (p: V3): [number, number] => { const [a, b] = place(p, YAW); return [X + a * S, Y + b * S]; };
  const open = inOut(seg(t, VAULT.open, VAULT.wide)) * (1 - in3(seg(t, VAULT.shut, VAULT.slam))), hit = pulse(t, VAULT.slam, 0.32), hot = t < VAULT.slam ? pulse(t, last, 0.14) : 0, after = seg(t, VAULT.slam, VAULT.slam + 0.3);
  const turn = -4.4 * inOut(seg(t, 0.08, VAULT.open + 0.1)) + 5 * out3(seg(t, VAULT.slam, VAULT.slam + 0.7)), done = after * (0.45 + 0.55 * Math.exp(-Math.max(0, t - VAULT.slam) * 1.8));
  // Whole cells only, so the pixels stay on their grid: a knock for each wad, a jolt when the door hits.
  const jx = Math.round(Math.sin(t * 90) * 2.4 * hit) * cell, jy = Math.round(hot > 0.5 ? 1 : 0) * cell + Math.round(hit * 2) * cell, [mx, my] = at(MOUTH), [fx, fy] = at(FOOT), [hx, hy] = at(HUB);
  c.save(); c.globalAlpha = seg(t, 0, 0.22);
  // The room: a lamp above, and the light the safe throws on the floor.
  glow(c, X, Y - S * 0.1, S * 2.5, '#385c2a', 0.42 + done * 0.15);
  c.save(); c.translate(fx, fy + S * 0.02); c.scale(1, 0.34); const sh = c.createRadialGradient(0, 0, S * 0.2, 0, 0, S * 1.02); sh.addColorStop(0, 'rgba(0,0,0,0.85)'); sh.addColorStop(0.62, 'rgba(0,0,0,0.5)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = sh; c.beginPath(); c.arc(0, 0, S * 1.05, 0, TAU); c.fill(); c.restore();
  glow(c, fx + S * 0.1, fy + S * 0.16, S * 1.25, GOLD, 0.34 * open + 0.16 * hot + 0.3 * done, 0.26);
  const pic = safePic(k, open, turn, t >= VAULT.slam ? 0 : Math.ceil((n / VAULT.notes) * PILES));
  c.imageSmoothingEnabled = false; c.drawImage(pic.img, X - pic.ox * cell + jx, Y - pic.oy * cell + jy, pic.img.width * cell, pic.img.height * cell);
  glow(c, mx, my, S * 0.62, '#ffbe54', 0.26 * open + 0.3 * hot); glow(c, hx + jx, hy, S * (0.2 + 0.25 * done), GREEN, (1 - open) * 0.3 + done * 0.75);
  // The money, out of the number and into the round door.
  for (let i = VAULT.notes - 1; i >= 0; i--) {
    const p = (t - (landing(i) - VAULT.flight)) / VAULT.flight; if (p <= 0 || p >= 1) continue;
    const side = i % 2 ? 1 : -1, x0 = w / 2 + off(i, 1, from.wide * 0.9), y0 = from.y + off(i, 2, S * 0.06), x1 = mx + off(i, 3, S * 0.24), y1 = my + off(i, 4, S * 0.16), cx = mx + side * S * (0.35 + rnd(i, 5) * 0.75), cy = mix(y0, y1, 0.4);
    const where = (q: number): [number, number, number] => { const e = mix(q, in3(q), 0.5), u = 1 - e; return [u * u * x0 + 2 * u * e * cx + e * e * x1, u * u * y0 + 2 * u * e * cy + e * e * y1, e]; }, [px, py, e] = where(p);
    const size = e < 0.35 ? 1.45 : e < 0.7 ? 1.15 : 0.85, m = cashPic(k, rnd(i, 8) < wads(gain) ? 'wad' : 'note', Math.floor(((p * (0.8 + rnd(i, 6) * 0.7) + rnd(i, 7)) % 1) * TURNS), size);
    // A few loose cells left behind it.
    for (let q = 1; q < 7; q++) { const [a, b] = where(Math.max(0, p - q * 0.045)); c.globalAlpha = 0.5 * (1 - q / 7) * clamp(p * 5); c.fillStyle = q % 2 ? '#86ca70' : GOLD; c.fillRect(Math.round((a + off(i * 7 + q, 9, S * 0.07)) / cell) * cell, Math.round((b + off(i * 7 + q, 10, S * 0.05)) / cell) * cell, cell, cell); }
    c.globalAlpha = clamp(p * 8) * clamp((1 - p) * 9); c.drawImage(m.img, Math.round(px / cell - m.ox) * cell, Math.round(py / cell - m.oy) * cell, m.img.width * cell, m.img.height * cell); c.globalAlpha = 1;
  }
  for (let i = Math.max(0, n - 10); i < n; i++) chips(c, cell, t, landing(i), mx, my, 6, S * 0.36, { salt: i * 5, len: 0.34, up: 0.25, colors: ['#fff0c4', GOLD, '#b4e893'] });
  // The door is home: chips off the frame, dust along the floor, and the mark lights up.
  chips(c, cell, t, VAULT.slam, hx, hy, 70, S * 0.95, { salt: 401, big: 2, len: 0.75, up: 0.15, colors: ['#ffffff', GOLD, '#fff0c4', '#b4e893'] });
  chips(c, cell, t, VAULT.slam, fx, fy + S * 0.1, 60, S * 1.15, { salt: 502, big: 2, len: 0.9, flat: 0.16, colors: ['#5a7a63', '#39503f', '#7fa58d'] });
  c.restore();
}
