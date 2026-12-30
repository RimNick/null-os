import { onBeat } from '../pace';
import { CELL } from './litBars';
import { shardPictures } from '../components/pixelFx';

/**
 * The light behind the match graph (0.3.65), drawn by the graphics card with PixiJS: a glow and slow shafts of light at the live price, a
 * floor of lines, fire on the way up and embers on the way down, and the burst when you trade. It lies behind the candles, so it never
 * covers a price, a portrait or your profit. It has one dot for every four on the screen, enlarged, which suits the art and costs little.
 * Left out with calm effects, reduced motion and without WebGL.
 */
export type GraphState = {
  /** The plot in screen pixels, and where the live price is on it. */
  w: number; h: number; x: number; y: number; barW: number;
  /** Colour of the market's mood over the last few bars, and of the moving bar. */
  mood: string; live: string;
  falling: boolean;
  /** 0 calm to 1 skyrocketing or crashing. */
  heat: number;
  /** False while scrolled back: the live price is not on the screen. */
  on: boolean;
};
export type GraphFx = { set: (s: GraphState) => void; burst: (x: number, y: number, colors: string[], power: number) => void; destroy: () => void };

const FIRE = 90, EMBERS = 44, RAYS = 9, MOST = 420;
const rnd = (i: number, s: number) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(s + 11, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const parts = (c: string) => { const n = /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0xbaff86; return [n >> 16, (n >> 8) & 255, n & 255]; };
const join = (c: number[]) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
const lift = (c: number[], to: number[], k: number) => c.map((v, i) => v + (to[i] - v) * k);
/**
 * The mood turns over about a second, however often the price does: a flickering background tires the eyes. The old colour goes dark
 * before the new one comes up, because halfway between green and red lies brown. `k` runs from 1 (as it should be) down to 0 and back.
 */
export type Mood = { color: string; k: number };
export const turn = (was: Mood, to: string, dt: number): Mood => (was.color === to ? { color: to, k: Math.min(1, was.k + dt / 0.6) } : was.k - dt / 0.4 > 0 ? { color: was.color, k: was.k - dt / 0.4 } : { color: to, k: 0 });
/** Colours of the fire from its heart to its tips, out of the moving bar's own colour, so every colour theme keeps its meaning. */
export function fireOf(live: number[], falling: boolean): number[] { const warm = falling ? [255, 170, 70] : [255, 236, 130]; return [lift(live, [255, 255, 240], 0.85), lift(lift(live, warm, 0.7), [255, 255, 255], 0.25), lift(live, warm, 0.4), live, live.map((v) => v * 0.45)].map(join); }

export async function graphFx(host: HTMLElement): Promise<GraphFx | null> {
  try {
    const P = await import('pixi.js'); // @ts-expect-error it has no types of its own
    await import('pixi.js/unsafe-eval');
    const r = new P.WebGLRenderer();
    await r.init({ width: 16, height: 16, backgroundAlpha: 0, antialias: false, resolution: 1, powerPreference: 'low-power' });
    const cv = r.canvas as HTMLCanvasElement; host.append(cv);
    const made: Array<{ destroy: (all?: boolean) => void }> = [];
    /** A picture drawn once in white and tinted afterwards. */
    const paint = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); const t = P.Texture.from(c); made.push(t); return t; };
    const fadeTo = (g: CanvasGradient, stops: Array<[number, number]>) => { for (const [k, a] of stops) g.addColorStop(k, `rgba(255,255,255,${a})`); return g; };
    const round = paint(128, 128, (g) => { g.fillStyle = fadeTo(g.createRadialGradient(64, 64, 0, 64, 64, 64), [[0, 1], [0.35, 0.38], [0.7, 0.09], [1, 0]]); g.fillRect(0, 0, 128, 128); });
    const shaft = paint(160, 48, (g) => { for (const q of [1, 0.75, 0.5, 0.25]) { g.fillStyle = fadeTo(g.createLinearGradient(0, 0, 160, 0), [[0, 0.3], [1, 0]]); g.beginPath(); g.moveTo(0, 24); g.lineTo(160, 24 - 24 * q); g.lineTo(160, 24 + 24 * q); g.fill(); } });
    const rise = paint(4, 64, (g) => { g.fillStyle = fadeTo(g.createLinearGradient(0, 0, 0, 64), [[0, 0], [1, 1]]); g.fillRect(0, 0, 4, 64); });
    const edge = paint(64, 4, (g) => { g.fillStyle = fadeTo(g.createLinearGradient(0, 0, 64, 0), [[0, 0], [1, 1]]); g.fillRect(0, 0, 64, 4); });
    const dot = P.Texture.WHITE, shards = shardPictures(P); made.push(...shards.pictures, shards.base);

    const stage = new P.Container(), light = (t: InstanceType<typeof P.Texture>, a = 0.5) => { const s = new P.Sprite(t); s.blendMode = 'add'; s.anchor.set(a); stage.addChild(s); return s; };
    const wash = light(rise, 0), wide = light(round), rays = Array.from({ length: RAYS }, () => { const s = light(shaft); s.anchor.set(0, 0.5); return s; });
    const floor = new P.Graphics(); floor.blendMode = 'add'; stage.addChild(floor);
    const rungs = Array.from({ length: 8 }, () => light(dot, 0));
    const erase = new P.Sprite(edge); erase.blendMode = 'erase'; stage.addChild(erase);
    const hot = light(round), rings = new P.Graphics(); rings.blendMode = 'add'; stage.addChild(rings);
    const pulses = [0, 1, 2].map(() => light(dot));
    const flames = new P.ParticleContainer({ texture: dot, dynamicProperties: { position: true, vertex: true, uvs: false, color: true, rotation: false } }), bits = Array.from({ length: FIRE + EMBERS }, () => new P.Particle({ texture: dot, anchorX: 0.5, anchorY: 0.5 }));
    flames.addParticle(...bits); stage.addChild(flames);
    type Shard = { x: number; y: number; vx: number; vy: number; age: number; life: number; spin: number; s: InstanceType<typeof P.Particle> };
    const fly = new P.ParticleContainer({ texture: shards.pictures[0], dynamicProperties: { position: true, vertex: true, uvs: true, color: true, rotation: false } }); stage.addChild(fly);
    // Rings and shards fade out before the price scale too, in steps rather than at a cut.
    const rim = new P.Sprite(edge); rim.blendMode = 'erase'; stage.addChild(rim);
    let flying: Shard[] = [], waves: Array<{ x: number; y: number; t0: number; color: number; power: number }> = [];

    let s: GraphState | null = null, mood: Mood = { color: '', k: 0 }, heat = 0, W = 0, H = 0, then = 0, seen = 1;
    const place = (n: InstanceType<typeof P.Sprite>, x: number, y: number, w: number, h: number) => { n.position.set(x, y); n.setSize(w, h); };
    const lay = () => {
      W = Math.max(8, Math.ceil(s!.w / CELL)); H = Math.max(8, Math.ceil(s!.h / CELL)); r.resize(W, H); cv.style.width = `${W * CELL}px`; cv.style.height = `${H * CELL}px`;
      const F = Math.round(H * 0.79), mid = W * 0.62; floor.clear();
      // Each line in steps, fainter towards the back.
      for (let i = -16; i <= 16; i++) for (let k = 0; k < 6; k++) { const at = (q: number): [number, number] => [mid + i * (13 + 46 * q), F + (H - F) * q]; floor.moveTo(...at(k / 6)).lineTo(...at((k + 1) / 6)).stroke({ width: 1, color: 0xffffff, alpha: 0.03 + 0.24 * (k / 5) }); }
      place(erase, W - 60, 0, 60, H); place(rim, W - 26, 0, 26, H); place(wash, 0, H * 0.35, W, H * 0.65);
    };
    const draw = (now: number) => {
      // Thirty pictures a second suit the art, and leave the rest of the time to the candles.
      if (!s || document.hidden || now - then < 30) return;
      const dt = Math.min(0.1, (now - then) / 1000), t = now / 1000; then = now;
      if (Math.ceil(s.w / CELL) !== W || Math.ceil(s.h / CELL) !== H) lay();
      mood = turn(mood, s.mood, dt); heat += (s.heat - heat) * (1 - Math.exp(-dt / 0.4)); seen += ((s.on ? 1 : 0) - seen) * (1 - Math.exp(-dt / 0.15));
      const m = join(parts(mood.color)), up = mood.k * mood.k * (3 - 2 * mood.k), x = s.x / CELL, y = s.y / CELL, R = Math.max(W, H), live = parts(s.live), dir = s.falling ? 1 : -1;
      wash.tint = wide.tint = floor.tint = m; floor.alpha = up; wash.alpha = (0.1 + heat * 0.07) * up; wide.alpha = (0.2 + heat * 0.16) * up * (0.35 + 0.65 * seen); place(wide, x, y, R * 1.3, R * 1.3);
      rays.forEach((n, i) => { const L = R * 0.62 * (0.7 + rnd(i, 22) * 0.5); n.tint = m; n.alpha = (0.16 + heat * 0.3) * seen * up; n.rotation = (i / RAYS) * Math.PI * 2 + t * 0.08; place(n, x, y, L, L * (0.12 + rnd(i, 21) * 0.17)); });
      const F = Math.round(H * 0.79); rungs.forEach((n, i) => { const k = ((i + ((t * 0.35) % 1)) / 8) ** 2.1; n.tint = m; n.alpha = k * 0.3 * up; place(n, 0, Math.round(F + k * (H - F)), W, 1); });
      hot.tint = join(live); hot.alpha = (0.42 + heat * 0.3) * seen; place(hot, x, y, 120 + heat * 60, 120 + heat * 60);
      pulses.forEach((n, i) => { const k = (t * 0.45 + i / 3) % 1; n.tint = 0xffffff; n.alpha = Math.sin(k * Math.PI) * 0.9 * seen; place(n, Math.round(x + (W - x) * k), Math.round(y), 5, 4); });
      const C = fireOf(live, s.falling), w = s.barW / CELL, tall = 9 + heat * 26;
      bits.forEach((n, i) => {
        const fire = i < FIRE, k = (rnd(i, 2) + t * (fire ? 0.7 + rnd(i, 3) * 0.7 : 0.25 + rnd(i, 3) * 0.35)) % 1, shown = seen > 0.5 && rnd(i, 9) < 0.35 + heat * 0.65;
        const size = fire ? (k < 0.2 ? 4 : k < 0.45 ? 3 : k < 0.7 ? 2 : 1) : k < 0.4 ? 2 : 1;
        n.scaleX = n.scaleY = size / dot.width; n.tint = C[fire ? Math.min(4, Math.floor(k * 5.4)) : 1 + (i % 3)]; n.alpha = shown ? (fire ? (k > 0.8 ? 0.6 : 1) : 1 - k) : 0;
        n.x = Math.round(x + (rnd(i, 4) - 0.5) * (fire ? (w + 4) * (1 - k * 0.75) : w + (40 + heat * 70) * k) + (fire ? Math.sin(t * 6 + i) * 1.5 * k : 0));
        n.y = Math.round(y + dir * k * (fire ? tall * (0.5 + rnd(i, 5)) : (24 + heat * 50) * (0.5 + rnd(i, 5))));
      });
      rings.clear(); waves = waves.filter((q) => now - q.t0 < 900);
      for (const q of waves) { const k = (now - q.t0) / 900, e = Math.sqrt(k); for (const [size, width, a] of [[115, 3, 0.55], [82, 1, 0.8]]) rings.ellipse(q.x, q.y, size * e * q.power, size * e * q.power * 0.55).stroke({ width, color: q.color, alpha: (1 - k) * a }); if (k < 0.5) rings.circle(q.x, q.y, 10 * q.power * (1 - k * 2)).fill({ color: 0xffffff, alpha: 0.5 * (1 - k * 2) }); }
      if (flying.length) {
        for (const b of flying) { b.age += dt; b.vy += 190 * dt; b.vx *= 1 - dt * 1.6; b.x += b.vx * dt; b.y += b.vy * dt; b.s.x = Math.round(b.x); b.s.y = Math.round(b.y); b.s.texture = shards.pictures[Math.floor(b.age * b.spin) % 4]; const k = b.age / b.life; b.s.alpha = k > 0.7 ? Math.max(0, Math.ceil((1 - k) * 13) / 4) : 1; }
        const left = flying.filter((b) => b.age < b.life); if (left.length < flying.length) { flying = left; fly.particleChildren.length = 0; fly.particleChildren.push(...left.map((b) => b.s)); fly.update(); }
      }
      r.render(stage);
    };
    const stop = onBeat(draw, true);
    return {
      set(n) { s = n; },
      burst(x, y, colors, power) {
        waves.push({ x: x / CELL, y: y / CELL, t0: performance.now(), color: join(parts(colors[0])), power });
        for (let i = 0; i < 110 * power && flying.length < MOST; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 3.8, v = (60 + Math.random() * 300) * (0.6 + power * 0.4), size = Math.random() < 0.5 ? 0.5 : 1;
          const p = new P.Particle({ texture: shards.pictures[0], anchorX: 0.5, anchorY: 0.5, scaleX: size, scaleY: size, tint: join(parts(colors[i % colors.length])) }); fly.addParticle(p);
          flying.push({ x: x / CELL, y: y / CELL, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.8 + Math.random() * 0.9, spin: 8 + Math.random() * 12, s: p });
        }
      },
      destroy() { stop(); cv.remove(); stage.destroy({ children: true }); r.destroy(); for (const m of made) m.destroy(true); },
    };
  } catch { return null; }
}
