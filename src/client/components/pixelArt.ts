import { mix, Pen, ramp, SIZE } from '../../core/avatar/pen';

/**
 * Small pixel pictures outside the avatars (after 0.3.64): emote props, the winner's crown. They use the avatar's own pen, so
 * they get the same lamp from the left, the same steps of shade and the same soft outline. A picture may have several
 * drawings; they are laid side by side in one canvas, all cut to the same box.
 */
export type Drawing = (p: Pen, frame: number) => void;
export type Sheet = { canvas: HTMLCanvasElement; w: number; h: number; frames: number };

/** Every frame as 40 × 40 colours, shaded and outlined, with the box that holds all of them. No DOM, so tests can read it. */
export function cells(draw: Drawing, frames = 1, lights?: Drawing) {
  const px = Array.from({ length: frames }, (_, f) => {
    const p = new Pen(ramp('#b5beb9'), ramp('#b5beb9'));
    draw(p, f); p.shade().outline(); lights?.(p, f);
    return p.px;
  });
  let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
  for (const one of px) one.forEach((c, i) => { if (c) { const x = i % SIZE, y = Math.floor(i / SIZE); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } });
  return { px, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
export function sheet(draw: Drawing, frames = 1, lights?: Drawing): Sheet {
  const s = cells(draw, frames, lights), canvas = document.createElement('canvas');
  canvas.width = s.w * frames; canvas.height = s.h;
  const g = canvas.getContext('2d');
  if (g) s.px.forEach((one, f) => one.forEach((c, i) => { if (c) { g.fillStyle = c; g.fillRect((i % SIZE) - s.x + f * s.w, Math.floor(i / SIZE) - s.y, 1, 1); } }));
  return { canvas, w: s.w, h: s.h, frames };
}

// ---------- the pictures ----------
export type Art = { draw: Drawing; frames?: number; lights?: Drawing };
const GOLD = '#edca77', BLUE = '#7fd0ff';
/** A coin turning on its edge: full, narrow, thin, narrow. */
const COIN_W = [4, 3, 1, 3];
const scrap = (c: string): Art => ({ frames: 4, draw: (p, f) => { [() => p.rect(10, 10, 3, 3, c), () => p.rect(10, 11, 3, 2, mix(c, '#0a1420', 0.25)), () => p.rect(10, 11, 3, 1, mix(c, '#0a1420', 0.4)), () => p.rect(10, 10, 3, 2, mix(c, '#ffffff', 0.3))][f](); } });
export const ART = {
  drop: { draw: (p) => p.spr(10, 10, '__b__/_bbb_/bbbbb/bbbbb/bbbbb/_bbb_'.replace(/b/g, 'u')), lights: (p) => p.dot(11, 12, 'w').dot(11, 13, 'w').dot(13, 14, BLUE) },
  coin: {
    frames: 4, draw: (p, f) => { const r = COIN_W[f]; if (r === 1) p.rect(14, 10, 2, 9, 'G'); else { p.ell(14 + 0.5, 14, r + 0.4, 4.4, GOLD); } },
    lights: (p, f) => { if (f === 2) { p.rect(14, 11, 1, 7, GOLD); return; } const wide = f === 0; for (const [x, y] of (wide ? [[13, 12], [14, 12], [15, 12], [16, 12], [13, 13], [13, 14], [14, 14], [15, 14], [16, 14], [16, 15], [13, 16], [14, 16], [15, 16], [16, 16]] : [[14, 12], [15, 12], [14, 13], [14, 14], [15, 14], [15, 15], [14, 16], [15, 16]])) p.dot(x, y, '#8a6526'); p.dot(wide ? 12 : 13, 11, '#fffbe0'); },
  },
  bang: { draw: (p) => { p.poly([[10, 8], [14, 8], [13, 15], [11, 15]], '#ff6f78'); p.rect(11, 18, 3, 3, '#ff6f78'); }, lights: (p) => p.dot(11, 9, 'w').dot(11, 10, '#ffd0d3').dot(11, 18, 'w') },
  spark: { frames: 4, draw: () => undefined, lights: (p, f) => { const n = [3, 2, 1, 2][f]; for (let i = -3; i <= 3; i++) if (Math.abs(i) <= n) p.dot(12 + i, 12, Math.abs(i) > 1 ? 'g' : 'y').dot(12, 12 + i, Math.abs(i) > 1 ? 'g' : 'y'); p.dot(12, 12, 'w'); if (n === 2) p.dot(11, 11, 'g').dot(13, 11, 'g').dot(11, 13, 'g').dot(13, 13, 'g'); } },
  /** Dark glasses, with a shine that runs across the lenses. */
  shades: {
    frames: 8, draw: (p) => { p.rect(10, 10, 16, 2, '#2a3430'); p.spr(10, 12, 'xxxxxx____xxxxxx/xxxxxx____xxxxxx/_xxxx______xxxx_'); },
    lights: (p, f) => { p.rect(11, 10, 14, 1, '#66756e'); const x = 9 + f * 3; for (const [dx, y] of [[2, 11], [1, 12], [0, 13]]) for (const w of [0, 1]) { const at = x + dx + w; if ((at > 10 && at < 15) || (at > 20 && at < 25)) p.dot(at, y, w ? '#7fb4ff' : 'w'); } },
  },
  thumb: { draw: (p) => { p.rect(9, 17, 4, 9, '#3a6f9e'); p.poly([[15, 10], [17, 9], [18, 11], [18, 16], [14, 17]], '#f0c39a'); p.rect(13, 16, 9, 10, '#f0c39a'); }, lights: (p) => { for (const y of [18, 21, 23]) p.rect(17, y, 5, 1, '#a56a4c'); p.rect(16, 16, 1, 9, '#c98f69'); p.rect(12, 17, 1, 9, '#e8eee9'); } },
  /** Tears that run down: each drawing moves the bright drops one step. */
  tears: { frames: 4, draw: (p) => p.rect(10, 8, 2, 13, BLUE), lights: (p, f) => { for (let y = 8; y < 21; y++) { const k = (y - f + 40) % 4; p.dot(10, y, k === 0 ? 'w' : k === 1 ? '#bfe8ff' : BLUE).dot(11, y, k === 1 ? '#bfe8ff' : k === 3 ? '#3d8fd1' : '#62b4ee'); } } },
  scrapN: scrap('#baff86'), scrapG: scrap(GOLD), scrapR: scrap('#ff7f86'), scrapB: scrap(BLUE), scrapP: scrap('#c79bff'),
  /** The winner's crown. A glint walks over the band and the points light up in turn. */
  crown: {
    frames: 16,
    draw: (p) => {
      p.poly([[8, 22], [7, 12], [12, 17], [15, 9], [20, 16], [24, 9], [27, 17], [32, 12], [31, 22]], GOLD);
      p.rect(8, 22, 24, 4, '#d9ac4f');
      for (const [x, y] of [[7, 11], [15, 7], [24, 7], [32, 11]] as const) p.ell(x, y, 1.4, 1.4, '#fff0b8');
      p.ell(19.5, 13, 1.6, 1.6, '#fff0b8');
    },
    lights: (p, f) => {
      p.rect(8, 21, 24, 1, '#fff3c4').rect(8, 26, 24, 1, '#7a5520');
      for (const [x, c, l, d] of [[11, '#bd8aff', '#ecd9ff', '#6c479c'], [18, '#baff86', '#f0ffe4', '#5f9a3d'], [26, '#bd8aff', '#ecd9ff', '#6c479c']] as const) { p.rect(x, 22, 4, 3, c).dot(x, 22, l).dot(x + 1, 22, l).dot(x + 3, 24, d).dot(x + 2, 24, d); }
      const x = 6 + f * 3; for (let y = 12; y < 26; y++) for (const w of [0, 1]) { const at = x + w + ((26 - y) >> 2); if (at < SIZE && p.has(at, y) && ['#0', '#1', '#2'].every((s) => !p.px[y * SIZE + at].startsWith(s))) p.dot(at, y, mix(p.px[y * SIZE + at], '#ffffff', 0.55)); }
      const [tx, ty] = [[7, 11], [15, 7], [20, 13], [24, 7], [32, 11]][Math.floor(f / 3) % 5]; if (f % 3 === 1) p.dot(tx, ty, 'w').dot(tx - 1, ty, 'w').dot(tx + 1, ty, 'w').dot(tx, ty - 1, 'w').dot(tx, ty + 1, 'w');
    },
  },
} satisfies Record<string, Art>;
export type ArtName = keyof typeof ART;

const made = new Map<ArtName, Sheet & { url: string }>();
export function art(name: ArtName) {
  let s = made.get(name);
  if (!s) { const a: Art = ART[name], one = sheet(a.draw, a.frames, a.lights); made.set(name, s = { ...one, url: one.canvas.toDataURL?.() ?? '' }); }
  return s;
}
