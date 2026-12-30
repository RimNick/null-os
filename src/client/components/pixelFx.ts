/**
 * Particle effects drawn by the graphics card, with PixiJS (0.3.65). Everything stays pixel art: small square-cornered
 * sprites on a coarse grid, never blurred. PixiJS is loaded only when an effect is first needed, and a computer without WebGL
 * simply goes without: every scene must also work on its own. Decorative only. Callers skip it for calm effects and reduced motion.
 */
export type PixelFx = {
  /** Shards and sparks thrown up from a point, falling back and bouncing on the floor. `force` 1 throws about half the height of the screen. */
  burst: (x: number, y: number, count: number, colors: string[], force?: number, floor?: number) => void;
  /** Sparks drawn in towards a point from `reach` pixels away. */
  gather: (x: number, y: number, count: number, color: string, reach: number) => void;
  destroy: () => void;
};

/** The sprites, one character a cell. Greys, because each particle is tinted. A shard turns through its four pictures. */
const ART = [
  ['...wl...', '..wwll..', '.wwwlll.', 'wwwwllll', 'mmmmdddd', '.mmmddd.', '..mmdd..', '...md...'],
  ['...wl...', '..wwll..', '..wwll..', '.wwwlll.', '.mmmddd.', '..mmdd..', '..mmdd..', '...md...'],
  ['...wl...', '...wl...', '...wl...', '..wwll..', '..mmdd..', '...md...', '...md...', '...md...'],
  ['...lw...', '..llww..', '..llww..', '.lllwww.', '.dddmmm.', '..ddmm..', '..ddmm..', '...dm...'],
  ['........', '........', '..wwww..', '..wwww..', '..wwww..', '..wwww..', '........', '........'],
];
const TONE: Record<string, string> = { w: '#ffffff', l: '#d2d2d2', m: '#9a9a9a', d: '#626262' };
const CELL = 8, SPARK = 4, MAX = 2600;

/** The turning shard (four pictures) and the spark, for any effect that throws them. */
export function shardPictures(P: typeof import('pixi.js')) {
  const sheet = document.createElement('canvas'); sheet.width = CELL * ART.length; sheet.height = CELL;
  const g = sheet.getContext('2d')!;
  ART.forEach((rows, i) => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (TONE[ch]) { g.fillStyle = TONE[ch]; g.fillRect(i * CELL + x, y, 1, 1); } })));
  const base = P.Texture.from(sheet); base.source.scaleMode = 'nearest';
  return { base, pictures: ART.map((_, i) => new P.Texture({ source: base.source, frame: new P.Rectangle(i * CELL, 0, CELL, CELL) })) };
}

type Bit = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; spin: number; shard: boolean; floor: number; to?: { x: number; y: number; x0: number; y0: number } };

export async function pixelFx(host: HTMLElement): Promise<PixelFx | null> {
  try {
    // The program forbids code made from text (Content-Security-Policy), and this part of PixiJS lets it work without.
    const P = await import('pixi.js'); // @ts-expect-error it has no types of its own
    await import('pixi.js/unsafe-eval');
    const app = new P.Application();
    await app.init({ resizeTo: host, preference: 'webgl', backgroundAlpha: 0, antialias: false, resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true, autoStart: false, sharedTicker: false });
    const cv = app.canvas; cv.className = 'pixel-fx'; cv.setAttribute('aria-hidden', 'true'); host.append(cv);

    const { base, pictures: pic } = shardPictures(P);
    const box = new P.ParticleContainer({ dynamicProperties: { position: true, vertex: true, uvs: true, color: true, rotation: false }, texture: pic[0] });
    app.stage.addChild(box);

    const bits: Bit[] = [], sprites: InstanceType<typeof P.Particle>[] = [];
    const add = (b: Bit, color: string) => {
      if (bits.length >= MAX) return;
      const s = new P.Particle({ texture: pic[b.shard ? 0 : SPARK], x: b.x, y: b.y, anchorX: 0.5, anchorY: 0.5, tint: color, scaleX: b.size, scaleY: b.size });
      bits.push(b); sprites.push(s); box.addParticle(s);
    };
    const step = () => {
      const dt = Math.min(0.05, app.ticker.elapsedMS / 1000), G = app.screen.height * 1.5;
      let n = 0;
      for (let i = 0; i < bits.length; i++) {
        const b = bits[i], s = sprites[i]; b.age += dt;
        if (b.age >= b.life) continue;
        const k = Math.max(0, b.age / b.life);
        if (b.to) { const q = k * k * k; b.x = b.to.x0 + (b.to.x - b.to.x0) * q; b.y = b.to.y0 + (b.to.y - b.to.y0) * q; }
        else if (b.age > 0) {
          b.vy += G * dt * (b.shard ? 1 : 0.55); b.vx *= 1 - dt * (b.shard ? 0.35 : 1.4); b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.shard && b.y > b.floor && b.vy > 0) { b.y = b.floor; b.vy *= -0.42; b.vx *= 0.6; b.spin *= 0.5; if (b.vy > -40) { b.vy = 0; b.vx = 0; b.spin = 0; } }
        }
        // Whole cells only, so the bits step across the same coarse grid as the rest of the art.
        const grid = 2;
        s.x = Math.round(b.x / grid) * grid; s.y = Math.round(b.y / grid) * grid;
        s.texture = pic[b.shard ? Math.floor(Math.abs(b.age * b.spin)) % SPARK : SPARK];
        s.alpha = b.age < 0 ? 0 : b.to ? Math.min(1, k * 4) : k > 0.75 ? Math.ceil((1 - k) * 16) / 4 : 1;
        bits[n] = b; sprites[n] = s; n++;
      }
      if (n < bits.length) { bits.length = n; sprites.length = n; box.particleChildren.length = 0; box.particleChildren.push(...sprites); box.update(); }
      app.render();
      if (!n) app.ticker.stop();
    };
    app.ticker.add(step);
    const go = () => { if (!app.ticker.started) { app.ticker.start(); } };
    const near = Math.random;
    return {
      burst(x, y, count, colors, force = 1, floor = app.screen.height * 0.9) {
        const H = app.screen.height;
        for (let i = 0; i < count; i++) {
          const shard = i % 3 !== 0, a = -Math.PI / 2 + (near() + near() - 1) * 1.15, v = H * force * (0.55 + near() * 0.85);
          add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: -near() * 0.22, life: shard ? 1.9 + near() * 1.5 : 0.7 + near() * 1.1, size: shard ? 2 + Math.floor(near() * 3) : 1 + Math.floor(near() * 2), spin: 9 + near() * 13, shard, floor: floor + near() * H * 0.05 }, colors[i % colors.length]);
        }
        go();
      },
      gather(x, y, count, color, reach) {
        for (let i = 0; i < count; i++) {
          const a = near() * Math.PI * 2, d = reach * (0.55 + near() * 0.6), x0 = x + Math.cos(a) * d, y0 = y + Math.sin(a) * d * 0.8;
          add({ x: x0, y: y0, vx: 0, vy: 0, age: -near() * 0.9, life: 0.5 + near() * 0.3, size: 1 + Math.floor(near() * 2), spin: 0, shard: false, floor: 0, to: { x, y, x0, y0 } }, color);
        }
        go();
      },
      destroy() { app.ticker.stop(); app.destroy({ removeView: true }, { children: true }); pic.forEach((t) => t.destroy()); base.destroy(true); },
    };
  } catch { return null; }
}
