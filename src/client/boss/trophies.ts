import type { BossId } from '../../core/boss/bosses';
import { bossPixels } from './bosses';
import type { Pixels } from './sculpt';

const GOLD = ['#2e1d05', '#6b4710', '#a87420', '#dcae4e', '#f6dc96', '#fffbe0'], STONE = ['#0c110e', '#18201c', '#242e29', '#323e38', '#435149', '#566459'];
const lum = (hex: string) => (parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11) / 255;

/** Cast the boss in one metal: the same bust at half size, evened out so dark and light bosses both read, on a plinth. */
export function trophyPixels(id: BossId, won: boolean): Pixels {
  const src = bossPixels(id), n = 84, body: Pixels['body'] = new Array(n * n).fill(null), ramp = won ? GOLD : STONE, k = src.size / 64;
  const l = src.body.filter((c): c is string => !!c).map(lum).sort((a, b) => a - b), lo = l[Math.floor(l.length * 0.04)], hi = l[Math.floor(l.length * 0.96)];
  for (let y = 0; y < 62; y++) for (let x = 0; x < 64; x++) {
    const c = src.body[Math.floor(y * k) * src.size + Math.floor(x * k + k / 2)]; if (!c) continue;
    const dx = Math.abs(x - 31.5), limit = y > 44 ? 31 - (y - 44) * 1.05 : 32; // the bust is cut in a curve
    if (dx > limit) continue;
    body[(y + 1) * n + x + 10] = ramp[Math.max(0, Math.min(5, Math.floor(((lum(c) - lo) / (hi - lo)) * 6)))];
  }
  const slab = (y0: number, y1: number, half: number, tone: number, r = ramp) => { for (let y = y0; y < y1; y++) for (let x = 42 - half; x < 42 + half; x++) body[y * n + x] = r[Math.max(0, tone - (x > 42 + half * 0.4 ? 1 : 0) + (y === y0 ? 1 : 0) + (x < 42 - half * 0.6 ? 1 : 0))]; };
  slab(62, 66, 13, 3); slab(66, 69, 19, 3); slab(69, 80, 24, 1, STONE); slab(72, 77, 13, 3); slab(80, 84, 29, 1, STONE);
  return { size: n, body, glow: new Array(n * n).fill(null) };
}
