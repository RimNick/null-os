import { Pen, ramp, skinRamp, type Point } from '../../core/avatar/pen';
import type { EntryRule } from '../../core/workshop/strategy';

/**
 * The player's bots as pixel androids: the same 40 × 40 grid, pen, light and ink outline as the player avatars (core/avatar/pen.ts),
 * so a bot and a player look like one cast. What a bot buys picks its gear; greed lights its chest lamps, then trims it in gold.
 */
export type BotKind = EntryRule['kind'];
export const BOT_SIZE = 40;
const COLOR: Record<BotKind, string> = { momentum: '#5f9a4a', dip: '#4c86d6', breakout: '#8a5cc4', trend: '#3a8f84', rocket: '#e0783a' };
const LIGHT: Record<BotKind, string> = { momentum: '#baff86', dip: '#8fd0ff', breakout: '#d9b3ff', trend: '#8df0dc', rocket: '#ffb56b' };
const GLASS: Record<BotKind, string> = { momentum: '#16331a', dip: '#10264a', breakout: '#271544', trend: '#0c2825', rocket: '#3a1a0c' };

const line = (p: Pen, pts: Point[], t: string) => { for (let i = 1; i < pts.length; i++) p.line(...pts[i - 1], ...pts[i], t); return p; };
type Kit = { back?: (p: Pen) => void; suit: (p: Pen) => void; head: (p: Pen) => void; gear?: (p: Pen) => void; /** Flat details, drawn without shading. */ face: (p: Pen, light: string, glass: string) => void; signal: (p: Pen, light: string) => void };

const shoulders = (p: Pen, top = 32, wide = 15, t = 'a') => p.poly([[14, top], [25, top], [18 + wide, top + 2], [20 + wide, top + 4], [20 + wide, 39], [19 - wide, 39], [19 - wide, top + 4], [21 - wide, top + 2]], t);
const skull = (p: Pen) => p.poly([[13, 9], [26, 9], [28, 11], [28, 27], [25, 31], [14, 31], [11, 27], [11, 11]], 's');
const jaw = (p: Pen) => p.line(11, 24, 14, 24, 'S').line(14, 24, 16, 26, 'S').line(16, 26, 16, 31, 'S').line(28, 24, 25, 24, 'z').line(25, 24, 23, 26, 'z').line(23, 26, 23, 31, 'z').rect(18, 28, 4, 1, 'z');

const KITS: Record<BotKind, Kit> = {
  // The runner: a crest swept up in steps, and a visor with a climbing line.
  momentum: {
    suit: (p) => { shoulders(p); p.poly([[7, 35], [12, 32], [15, 32], [9, 39], [5, 39]], 'v').poly([[32, 35], [27, 32], [24, 32], [30, 39], [34, 39]], 'v'); },
    head: (p) => { skull(p); jaw(p); p.rect(8, 16, 3, 9, 'S').rect(29, 16, 3, 9, 'S'); },
    gear: (p) => { p.poly([[19, 1], [20, 1], [24, 5], [24, 13], [15, 13], [15, 5]], 'a'); p.poly([[8, 15], [6, 8], [10, 12], [10, 15]], 'a').poly([[31, 15], [33, 8], [29, 12], [29, 15]], 'a'); },
    face: (p, l, g) => { for (const y of [4, 8]) p.spr(16, y, '___vv___/__vvvv__/_vv__vv_/vv____vv'); p.rect(9, 15, 22, 9, 'k').rect(10, 16, 20, 7, g).rect(11, 16, 18, 1, 'b').dot(9, 19, l).dot(30, 19, l); },
    signal: (p, l) => { line(p, [[11, 21], [14, 21], [16, 19], [18, 20], [21, 18], [23, 19], [28, 17]], l); },
  },
  // The diver: a round brass-collared helmet, air hoses, and a line that falls and turns.
  dip: {
    back: (p) => { p.rect(3, 25, 5, 12, 'v').rect(32, 25, 5, 12, 'v').rect(4, 23, 3, 2, 'S').rect(33, 23, 3, 2, 'S'); },
    suit: (p) => { shoulders(p, 33); p.ell(19.5, 32, 12, 3.4, 'v'); },
    head: (p) => { p.ell(19.5, 17.5, 13.5, 14.5, 'a'); },
    gear: (p) => { p.rect(17, 0, 6, 4, 'v'); p.rect(4, 14, 4, 8, 'v').rect(32, 14, 4, 8, 'v'); },
    face: (p, l, g) => { p.ell(19.5, 18.5, 10.5, 9.5, 'V').ell(19.5, 18.5, 9.8, 8.8, 'v').ell(19.5, 18.5, 8.6, 7.6, 'k').ell(19.5, 18.5, 7.8, 6.8, g); for (const [x, y] of [[10, 18], [10, 19], [29, 18], [29, 19], [12, 12], [27, 12], [12, 25], [27, 25]] as Point[]) p.dot(x, y, 'k'); p.line(14, 14, 16, 12, '#ffffff').dot(14, 15, '#ffffff').spr(11, 6, 'ccc/c').dot(5, 17, l).dot(34, 17, l); },
    signal: (p, l) => { line(p, [[13, 15], [16, 16], [18, 21], [20, 22], [22, 19], [26, 16]], l); },
  },
  // The lookout: a tall mast, a scope over one eye, and a line that breaks through a ceiling.
  breakout: {
    back: (p) => { p.poly([[8, 38], [2, 24], [5, 25], [11, 33]], 'a').poly([[31, 38], [37, 24], [34, 25], [28, 33]], 'a'); },
    suit: (p) => { shoulders(p); p.poly([[14, 31], [25, 31], [22, 36], [17, 36]], 'b').poly([[6, 34], [13, 32], [14, 34], [6, 36]], 'v').poly([[33, 34], [26, 32], [25, 34], [33, 36]], 'v'); },
    head: (p) => { p.poly([[15, 7], [24, 7], [28, 12], [28, 25], [22, 32], [17, 32], [11, 25], [11, 12]], 's'); p.line(12, 25, 16, 26, 'S').line(27, 25, 23, 26, 'z').rect(18, 28, 4, 1, 'z').rect(8, 17, 3, 6, 'S'); },
    gear: (p) => { p.poly([[10, 14], [12, 8], [16, 5], [23, 5], [27, 8], [29, 14], [20, 11], [19, 11]], 'a'); p.rect(19, 1, 2, 5, 'v'); p.ell(30, 18.5, 5.4, 5.4, 'v'); },
    face: (p, l, g) => { p.rect(18, 0, 4, 2, l); p.rect(9, 15, 17, 8, 'k').rect(10, 16, 16, 6, g); for (let x = 11; x < 25; x += 3) p.rect(x, 18, 2, 1, 'b'); p.ell(30, 18.5, 3.8, 3.8, 'k').ell(30, 18.5, 2.8, 2.8, g).rect(29, 17, 2, 3, l).dot(28, 17, '#ffffff'); },
    signal: (p, l) => { line(p, [[11, 21], [14, 20], [16, 21], [19, 19], [21, 20], [24, 16]], l); },
  },
  // The old hand: a heavy screen for a head, two rabbit ears, half-closed eyes and a long slow curve.
  trend: {
    suit: (p) => { shoulders(p, 33, 16); p.rect(14, 31, 12, 3, 'S').poly([[4, 36], [10, 33], [13, 33], [13, 36]], 'v').poly([[35, 36], [29, 33], [26, 33], [26, 36]], 'v'); },
    head: (p) => { p.poly([[8, 8], [31, 8], [33, 10], [33, 28], [31, 30], [8, 30], [6, 28], [6, 10]], 'a'); },
    gear: (p) => { p.line(17, 7, 11, 1, 'v').line(18, 7, 12, 1, 'v').line(22, 7, 28, 1, 'v').line(21, 7, 27, 1, 'v').rect(15, 6, 10, 2, 'v'); },
    face: (p, l, g) => { p.rect(8, 10, 19, 17, 'k').rect(9, 11, 17, 15, g); for (let y = 12; y < 26; y += 2) p.rect(9, y, 17, 1, 'k'); p.ell(29.5, 13, 1.6, 1.6, 'v').ell(29.5, 18, 1.6, 1.6, 'v').dot(29, 13, 'k').dot(30, 18, 'k'); for (const y of [22, 24, 26]) p.rect(28, y, 4, 1, 'd'); p.rect(11, 1, 2, 1, l).rect(27, 1, 2, 1, l).rect(12, 15, 4, 2, l).rect(19, 15, 4, 2, l).rect(11, 14, 6, 1, 'k').rect(18, 14, 6, 1, 'k'); },
    signal: (p, l) => { line(p, [[10, 24], [14, 24], [18, 22], [22, 20], [25, 19]], l); },
  },
  // The pilot: a nose cone, round goggles, a breathing mask and two boosters behind the shoulders.
  rocket: {
    back: (p) => { p.both((q) => q.poly([[2, 21], [5, 14], [8, 21], [8, 37], [2, 37]], 'a').rect(2, 21, 7, 2, 'v').rect(2, 31, 7, 2, 'v')); },
    suit: (p) => { shoulders(p, 32, 14); p.rect(13, 32, 2, 8, 'v').rect(25, 32, 2, 8, 'v'); },
    head: (p) => { skull(p); p.rect(9, 17, 2, 7, 'S').rect(29, 17, 2, 7, 'S'); },
    gear: (p) => { p.poly([[10, 15], [11, 10], [15, 5], [19, 1], [20, 1], [24, 5], [28, 10], [29, 15]], 'a'); p.poly([[13, 24], [26, 24], [28, 28], [25, 32], [14, 32], [11, 28]], 'v'); },
    face: (p, l, g) => { p.rect(10, 13, 20, 2, 'v').rect(10, 14, 20, 1, 'V').rect(19, 4, 2, 8, 'c'); p.rect(9, 18, 22, 3, 'k').ell(15, 19.5, 4.6, 4.6, 'k').ell(24, 19.5, 4.6, 4.6, 'k').ell(15, 19.5, 3.4, 3.4, g).ell(24, 19.5, 3.4, 3.4, g); for (let x = 15; x < 26; x += 2) p.rect(x, 26, 1, 4, 'k'); p.rect(3, 26, 4, 2, l).rect(33, 26, 4, 2, l).dot(13, 18, '#ffffff').dot(22, 18, '#ffffff'); },
    signal: (p, l) => { p.poly([[13, 21], [15, 18], [17, 21]], l).poly([[22, 21], [24, 18], [26, 21]], l); },
  },
};

export interface BotLayers { body: string[]; head: string[]; signal: string[]; size: number }
const cache = new Map<string, BotLayers>();
/** Three layers: the body stands still, the head moves a little, and the signal (what it is looking for) glows and redraws itself. */
export function botLayers(kind: BotKind, greed = 3): BotLayers {
  const g = Math.max(1, Math.min(5, Math.round(greed))), key = `${kind}${g}`, hit = cache.get(key);
  if (hit) return hit;
  const k = KITS[kind], black = g === 5, gold = ramp('#e3b24a');
  const dye = ramp(black ? '#3b3d46' : COLOR[kind]), metal = skinRamp(black ? '#6a6e78' : '#a3b0ab'), trim = g >= 4 ? gold : ramp('#8b9992');
  const light = black ? '#ffc45e' : LIGHT[kind], glass = black ? '#33200a' : GLASS[kind];
  const pen = () => new Pen(dye, metal, trim);
  const layer = (out: Pen, fn: ((p: Pen) => void) | undefined) => { if (!fn) return; const p = pen(); fn(p); p.shade(dye).shade(trim).shade({ light: metal.light, base: metal.base, dark: metal.dark, deep: metal.deep }).outline(); out.over(p); };
  const body = pen(), head = pen(), signal = pen();
  layer(body, k.back);
  layer(body, (p) => p.rect(16, 28, 8, 7, 'S').rect(16, 31, 8, 1, 'z').rect(16, 33, 8, 1, 'z'));
  layer(body, k.suit);
  // Five lamps on the chest: how greedy it is.
  body.rect(12, 36, 16, 4, 'k'); for (let i = 0; i < 5; i++) body.rect(13 + i * 3, 37, 2, 2, i < g ? light : '#26302b');
  layer(head, k.head); layer(head, k.gear); k.face(head, light, glass); k.signal(signal, light);
  const out = { body: body.px, head: head.px, signal: signal.px, size: BOT_SIZE };
  cache.set(key, out); return out;
}
