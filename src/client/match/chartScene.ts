import type { Candle } from '../../core/market/types';
import { avatarUrl } from '../components/Avatar';

/** The match chart's drama (looks only): how hot or how broken the last few candles are. Reads revealed candles only. */
export type Mood = 'calm' | 'up' | 'down' | 'rocket' | 'crash';
/** Candles that count as "right now", and the move over them that sets off the full show. */
const RECENT = 12, BIG = 0.05;

/** -1 (crash) to 1 (rocket): the move out of the recent low or high, as a share of a big move. */
export function heatOf(c: Candle[]): number {
  const near = c.slice(-RECENT);
  if (near.length < 3) return 0;
  const now = near[near.length - 1].close;
  const up = now / Math.min(...near.map((d) => d.low)) - 1, down = 1 - now / Math.max(...near.map((d) => d.high));
  return Math.max(-1, Math.min(1, (up - down) / BIG));
}
export const moodOf = (h: number): Mood => (h >= 0.9 ? 'rocket' : h <= -0.9 ? 'crash' : h > 0.25 ? 'up' : h < -0.25 ? 'down' : 'calm');

/** Someone else's trade, shown on the chart as their portrait. */
export type RivalMark = { id: string; name: string; avatar: string; time: number; price: number; buy: boolean };

const faces = new Map<string, HTMLImageElement>();
/** The portrait as an image, or null until it has decoded; `ready` then asks for one more frame. */
export function face(code: string, ready: () => void): HTMLImageElement | null {
  let im = faces.get(code);
  if (!im) { im = new Image(); im.onload = ready; im.src = avatarUrl(code); faces.set(code, im); }
  return im.complete && im.naturalWidth ? im : null;
}

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** A candle taking part in the show. `power` is 0..1 and is where its fire or damage should settle. */
export type Player = { key: number; x: number; top: number; w: number; h: number; move: number; power: number };
type Bit = { kind: 'flame' | 'smoke' | 'ember' | 'chunk' | 'dust'; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; spin: number; seed: number };
type Ring = { x: number; y: number; age: number; life: number; size: number; rgb: string };

/** Soft round sprites, drawn once. Fire is many of these added together, hot in the middle and cooling as it rises. */
const HEAT = ['255,206,112', '255,150,44', '255,92,20', '170,34,10'], SMOKE = '64,58,52', DUST = '150,84,84';
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(rgb: string): HTMLCanvasElement {
  let c = sprites.get(rgb);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const g2 = c.getContext('2d')!, g = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.35, `rgba(${rgb},0.55)`); g.addColorStop(1, `rgba(${rgb},0)`);
  g2.fillStyle = g; g2.fillRect(0, 0, 64, 64);
  sprites.set(rgb, c);
  return c;
}
const MAX_BITS = 900, rand = (a: number, z: number) => a + Math.random() * (z - a);

/**
 * Fire, sparks, falling pieces and impacts on the match chart. It keeps its own particles between frames, so effects start,
 * grow and die away instead of switching on and off. Looks only: nothing here reads or changes a price.
 */
export class Drama {
  private bits: Bit[] = [];
  private rings: Ring[] = [];
  private level = new Map<number, number>();
  private owed = new Map<string, number>();
  private last = 0;
  private jolt = 0;
  private joltAge = 1e9;

  clear() { this.bits = []; this.rings = []; this.level.clear(); this.owed.clear(); this.jolt = 0; }
  /** How far a candle's fire or damage has come, 0..1. */
  of(key: number) { return this.level.get(key) ?? 0; }
  get busy() { return this.bits.length > 0 || this.rings.length > 0 || this.joltAge < 0.45; }
  /** Where the picture is knocked to by the latest impact. */
  shake(): [number, number] {
    if (this.joltAge > 0.45) return [0, 0];
    const k = this.jolt * (1 - this.joltAge / 0.45) ** 2;
    return [Math.sin(this.joltAge * 71) * k * 0.6, Math.cos(this.joltAge * 58) * k];
  }

  private add(b: Partial<Bit> & Pick<Bit, 'kind' | 'x' | 'y' | 'life' | 'size'>) { if (this.bits.length < MAX_BITS) this.bits.push({ vx: 0, vy: 0, age: 0, spin: 0, seed: Math.random() * 99, ...b }); }
  /** Emits at a steady rate whatever the frame rate is. */
  private each(key: string, perSecond: number, dt: number, make: () => void) {
    let n = (this.owed.get(key) ?? Math.random()) + perSecond * dt;
    for (; n >= 1; n--) make();
    this.owed.set(key, n);
  }

  /** Moves everything on to `now` (ms). `hot` burn, `broken` crack; `u` is the size of the chart's candles, `floor` where pieces land. */
  step(now: number, hot: Player[], broken: Player[], heat: number, tip: { x: number; y: number }, u: number, floor: number) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!dt) return;
    const live = new Set<number>();
    const settle = (c: Player) => {
      live.add(c.key);
      const was = this.of(c.key), to = c.power, next = was + (to - was) * (1 - Math.exp(-dt / (to > was ? 0.16 : 0.35)));
      this.level.set(c.key, next < 0.01 && to === 0 ? 0 : next);
      return was < 0.12 && next >= 0.12 && to > 0.4;
    };
    for (const c of hot) {
      if (settle(c)) { // catches light: a ring and a spray of sparks
        this.rings.push({ x: c.x, y: c.top, age: 0, life: 0.55, size: u * (3 + Math.min(4, c.move * 90)), rgb: '255,200,110' });
        for (let k = 0; k < 16; k++) this.spark(c.x, c.top, u, 1.5);
      }
      const p = this.of(c.key), tall = u * (2 + Math.min(4.2, c.move * 110)) * p;
      if (p < 0.05) continue;
      this.each(`f${c.key}`, 120 * p, dt, () => {
        const off = rand(-1, 1), life = rand(0.4, 0.95);
        // Most of the fire stands on top; some licks up the sides.
        const side = Math.random() < 0.28, y = side ? c.top + rand(0, Math.min(c.h, u * 2.2)) : c.top + rand(-1, u * 0.35);
        this.add({ kind: 'flame', x: c.x + (side ? Math.sign(off) * c.w * 0.5 : off * c.w * 0.42), y, vx: side ? 0 : -off * u * 0.5, vy: (-tall / life) * rand(0.6, 1.15) * (side ? 0.55 : 1 - Math.abs(off) * 0.4), life, size: u * rand(0.5, 0.95) * (side ? 0.55 : 1) });
      });
      this.each(`s${c.key}`, 7 * p, dt, () => this.add({ kind: 'smoke', x: c.x + rand(-4, 4), y: c.top - tall, vx: rand(-26, -8), vy: rand(-50, -24), life: rand(1.1, 2), size: u * rand(0.8, 1.4) }));
      this.each(`e${c.key}`, 7 * p, dt, () => this.spark(c.x, c.top - tall * 0.4, u, 0.8));
    }
    if (heat > 0.6) this.each('tip', 26 * heat, dt, () => this.spark(tip.x, tip.y, u, 1));
    for (const c of broken) {
      if (settle(c)) { // the hit: the chart jolts, dust bursts out and pieces fly
        this.jolt = Math.min(11, 3 + c.move * 170); this.joltAge = 0;
        this.rings.push({ x: c.x, y: c.top + c.h * 0.6, age: 0, life: 0.6, size: u * (4 + Math.min(6, c.move * 90)), rgb: '255,120,110' });
        const n = Math.min(40, 14 + Math.round(c.h / 6));
        for (let k = 0; k < n; k++) this.chunk(c, u, 1);
        for (let k = 0; k < 9; k++) this.add({ kind: 'dust', x: c.x + rand(-1, 1) * c.w, y: c.top + rand(0.2, 1) * c.h, vx: rand(-60, 60), vy: rand(-24, 20), life: rand(0.8, 1.6), size: u * rand(1.2, 2.4) });
      }
      const p = this.of(c.key);
      if (p > 0.3) {
        this.each(`c${c.key}`, 5 * p, dt, () => this.chunk(c, u, 0.4));
        this.each(`d${c.key}`, 5 * p, dt, () => this.add({ kind: 'smoke', x: c.x + rand(-0.4, 0.4) * c.w, y: c.top + rand(0, 0.6) * c.h, vx: rand(-20, 14), vy: rand(-58, -26), life: rand(1.4, 2.6), size: u * rand(0.9, 1.7) }));
        this.each(`g${c.key}`, 6 * p, dt, () => this.spark(c.x, c.top + c.h * Math.random(), u, 0.45));
      }
    }
    for (const k of [...this.level.keys()]) if (!live.has(k)) this.level.delete(k);
    if (this.owed.size > 160) this.owed.clear();

    this.joltAge += dt;
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.life);
    for (const b of this.bits) {
      b.age += dt;
      if (b.kind === 'flame') { b.vx += Math.sin(now / 90 + b.seed * 7) * u * 14 * dt - b.vx * 2 * dt; b.vy *= 1 - 0.5 * dt; }
      else if (b.kind === 'ember') { b.vx += (Math.sin(now / 260 + b.seed) * 170 - 50 - b.vx * 1.2) * dt; b.vy += (Math.cos(now / 310 + b.seed * 3) * 90 + 34 - b.vy * 0.5) * dt; }
      else if (b.kind === 'chunk') { b.vy += 620 * dt; b.spin += b.seed * 0.12 * dt * Math.sign(b.vx || 1); if (b.y > floor - b.size && b.vy > 0) { b.y = floor - b.size; b.vy *= -0.34; b.vx *= 0.6; } }
      else { b.vx *= 1 - 1.2 * dt; b.vy *= 1 - 0.8 * dt; }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    this.bits = this.bits.filter((b) => b.age < b.life);
  }
  private spark(x: number, y: number, u: number, force: number) {
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.12), v = rand(60, 250) * force * (0.6 + u / 40);
    this.add({ kind: 'ember', x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.6, 1.7), size: rand(0.8, 2.1) * (0.7 + u / 60) });
  }
  private chunk(c: Player, u: number, force: number) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.add({ kind: 'chunk', x: c.x + side * c.w * rand(0.1, 0.5), y: c.top + c.h * Math.random(), vx: side * rand(30, 210) * force, vy: rand(-190, 10) * force, life: rand(1, 2.1), size: u * rand(0.1, 0.42) * (Math.random() < 0.2 ? 1.4 : 1), spin: rand(0, 6) });
  }

  /** Smoke and dust, behind the candles. */
  back(ctx: CanvasRenderingContext2D) {
    for (const b of this.bits) {
      if (b.kind !== 'smoke' && b.kind !== 'dust') continue;
      const k = b.age / b.life, r = b.size * (0.7 + k * 1.9);
      ctx.globalAlpha = (b.kind === 'smoke' ? 0.34 : 0.4) * Math.min(1, k * 6) * (1 - k);
      ctx.drawImage(sprite(b.kind === 'smoke' ? SMOKE : DUST), b.x - r, b.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
  /** Fire, sparks, pieces and impact rings, in front of them. */
  front(ctx: CanvasRenderingContext2D) {
    for (const b of this.bits) {
      if (b.kind !== 'chunk') continue;
      const k = b.age / b.life;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin + b.seed);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.4);
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, r = b.size * (0.65 + hash(b.seed + i) * 0.6); if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.moveTo(r, 0); }
      ctx.closePath(); ctx.fillStyle = hash(b.seed) > 0.5 ? '#c4656e' : '#8d434c'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,180,0.5)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bits) {
      const k = b.age / b.life;
      if (b.kind === 'flame') {
        const at = k * (HEAT.length - 0.01), i = Math.floor(at), r = b.size * (1.05 - k * 0.72);
        ctx.globalAlpha = 0.3 * Math.min(1, k * 7) * (1 - k * k);
        // Taller than wide, so the pieces run together into tongues.
        ctx.drawImage(sprite(HEAT[i]), b.x - r, b.y - r * 1.5, r * 2, r * 3);
      } else if (b.kind === 'ember') {
        const a = (1 - k) * (0.7 + 0.3 * Math.sin(b.age * 30 + b.seed)), g = b.size * 3.6;
        ctx.globalAlpha = a * 0.5; ctx.drawImage(sprite(HEAT[2]), b.x - g, b.y - g, g * 2, g * 2);
        ctx.globalAlpha = a; ctx.strokeStyle = k < 0.4 ? '#ffe9b8' : '#ffb055'; ctx.lineWidth = b.size; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.032, b.y - b.vy * 0.032); ctx.stroke();
      }
    }
    for (const r of this.rings) {
      const k = r.age / r.life, e = 1 - (1 - k) ** 3;
      const wave = r.size * e * 1.25, band = ctx.createRadialGradient(r.x, r.y, wave * 0.55, r.x, r.y, wave);
      band.addColorStop(0, `rgba(${r.rgb},0)`); band.addColorStop(0.72, `rgba(${r.rgb},0.5)`); band.addColorStop(1, `rgba(${r.rgb},0)`);
      ctx.globalAlpha = (1 - k) ** 1.4; ctx.fillStyle = band; ctx.fillRect(r.x - wave, r.y - wave, wave * 2, wave * 2);
      const g = r.size * (0.5 + e * 0.5); ctx.globalAlpha = 0.5 * (1 - k) ** 2; ctx.drawImage(sprite(r.rgb), r.x - g, r.y - g, g * 2, g * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

/** A falling candle that has come apart: uneven slabs that slide off each other, with the heat showing through the gaps. */
export function shattered(ctx: CanvasRenderingContext2D, x: number, top: number, w: number, h: number, seed: number, p: number, light: string, dark: string, t: number) {
  const n = Math.max(2, Math.min(9, Math.round(h / (w * 1.15))));
  const cut = (k: number): [number, number, number] => {
    if (k === 0) return [0, 0, 0];
    if (k === n) return [h, h, h];
    const y = (h * k) / n, j = Math.min(h / n, w) * 0.42;
    return [y + (hash(seed + k) - 0.5) * j * 2, y + (hash(seed + k * 3) - 0.5) * j, y + (hash(seed + k * 5) - 0.5) * j * 2];
  };
  const glow = 0.65 + 0.35 * Math.sin(t * 5 + seed);
  ctx.save();
  ctx.globalAlpha *= p;
  ctx.shadowColor = '#ff4a3a'; ctx.shadowBlur = 16 * glow;
  ctx.fillStyle = `rgb(255,${Math.round(110 + 70 * glow)},${Math.round(60 + 30 * glow)})`;
  ctx.beginPath(); ctx.roundRect(x - w * 0.36, top + 1, w * 0.72, Math.max(1, h - 2), 3); ctx.fill();
  ctx.restore();
  for (let k = 0; k < n; k++) {
    const a = cut(k), b = cut(k + 1), mid = (a[1] + b[1]) / 2, gap = Math.min(2.6, h / n / 6) * p;
    ctx.save();
    ctx.translate(x + (hash(seed * 2 + k) - 0.5) * w * 0.55 * p, top + mid + (k - n / 2) * 0.9 * p);
    ctx.rotate((hash(seed * 4 + k) - 0.5) * 0.34 * p);
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, light); g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w / 2, a[0] - mid + gap); ctx.lineTo(w * 0.08, a[1] - mid + gap); ctx.lineTo(w / 2, a[2] - mid + gap);
    ctx.lineTo(w / 2, b[2] - mid - gap); ctx.lineTo(w * 0.08, b[1] - mid - gap); ctx.lineTo(-w / 2, b[0] - mid - gap);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,206,0.4)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-w / 2, a[0] - mid + gap); ctx.lineTo(w * 0.08, a[1] - mid + gap); ctx.lineTo(w / 2, a[2] - mid + gap); ctx.stroke();
    ctx.restore();
  }
}
