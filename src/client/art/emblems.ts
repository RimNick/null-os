/**
 * Small struck pictures as pixel art: the marks on the achievement medals, and the trophies, targets and swords used for
 * challenges, prizes, ways to play and news. Each is built from plain shapes; every shape gets a lit upper left edge, a shaded lower right
 * one and a dark outline, so they all look cut by the same hand as the season badges (art/medals.ts).
 */
export type EmblemId = 'candles' | 'gains' | 'trophy' | 'crown' | 'gem' | 'ingots' | 'shield' | 'ring' | 'flame' | 'bolt' | 'swords' | 'team' | 'hourglass' | 'comeback' | 'vault' | 'helmet' | 'chart' | 'target' | 'silver-cup' | 'bronze-cup'
  | 'crest' | 'cards' | 'last' | 'pot' | 'robot' | 'globe' | 'swap' | 'blocks' | 'chip' | 'court' | 'drop' | 'bell' | 'paper' | 'book' | 'film' | 'keys'
  | 'person' | 'jacket' | 'chest' | 'gear';
export const EMBLEM_CELLS = 38, COIN_CELLS = 56;

type Ramp = string[];
type Shape = (x: number, y: number) => boolean;
const R: Record<string, Ramp> = {
  gold: ['#2a1604', '#6b3f0a', '#a56a15', '#d79b2c', '#f5c955', '#ffe79a', '#fff9d8'],
  silver: ['#12171a', '#38434e', '#5f6d79', '#8c9aa6', '#b7c3cb', '#dbe4e9', '#ffffff'],
  bronze: ['#1e0d05', '#53290f', '#80451c', '#ab642c', '#d18a48', '#efb67a', '#ffe2bd'],
  green: ['#07200b', '#14501f', '#20772c', '#36a53c', '#5fcf50', '#98ee74', '#e2ffc9'],
  red: ['#2a0608', '#651018', '#94202a', '#c63a3c', '#ea6353', '#ff9a7c', '#ffdcc8'],
  violet: ['#1a0a33', '#42217a', '#6736b0', '#8f59de', '#b688f5', '#d9bcff', '#f8efff'],
  blue: ['#07182b', '#143f66', '#20639a', '#358ccb', '#62b4ea', '#a0d8fb', '#e6f7ff'],
  white: ['#1c2220', '#7d8a86', '#a5b1ac', '#c8d2cd', '#e2e9e5', '#f5f8f6', '#ffffff'],
  dark: ['#06090a', '#12181a', '#1d2629', '#2a363a', '#3b4a4f', '#53656b', '#78898f'],
  wood: ['#1b0d05', '#43240f', '#663a1a', '#8b5428', '#ad7340', '#cf975f', '#f0c794'],
};
const pick = (r: Ramp, v: number) => r[Math.max(0, Math.min(6, Math.round(v * 6)))];

const poly = (...p: number[]): Shape => (x, y) => {
  let on = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
  return on;
};
const rect = (x: number, y: number, w: number, h: number): Shape => (a, b) => a >= x && a < x + w && b >= y && b < y + h;
const disc = (cx: number, cy: number, r: number, ry = r): Shape => (x, y) => ((x - cx) / r) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const any = (...s: Shape[]): Shape => (x, y) => s.some((f) => f(x, y));
const cut = (a: Shape, ...s: Shape[]): Shape => (x, y) => a(x, y) && !s.some((f) => f(x, y));
const both = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && b(x, y);
const flip = (s: Shape): Shape => (x, y) => s(36 - x, y);
/** A bar of width w from a to b. */
const bar = (ax: number, ay: number, bx: number, by: number, w: number): Shape => { const l = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / l) * (w / 2), ny = ((bx - ax) / l) * (w / 2); return poly(ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny); };

/** `flat` keeps one tone (0 to 1) with no bevel; `line` false leaves out the dark edge. */
type Part = { s: Shape; c: keyof typeof R; flat?: number; line?: boolean; deep?: number };
const cup = (c: 'gold' | 'silver' | 'bronze'): Part[] => [
  { s: any(cut(disc(8, 10, 6.4, 6), disc(8, 10, 3, 2.8)), cut(disc(28, 10, 6.4, 6), disc(28, 10, 3, 2.8))), c },
  { s: any(rect(16, 20, 4, 8), rect(13.5, 23, 9, 2)), c },
  { s: any(both(disc(18, 7, 10, 15), rect(0, 6, 36, 20)), rect(7, 3, 22, 4)), c, deep: 3 },
  { s: poly(18, 9, 19.6, 12.6, 23, 13, 20.4, 15.4, 21.2, 19, 18, 17, 14.8, 19, 15.6, 15.4, 13, 13, 16.4, 12.6), c, flat: 1, line: false },
  { s: rect(12, 27, 12, 3), c }, { s: rect(8.5, 30, 19, 4.5), c: 'dark', deep: 1 },
];
const sword = (m: (s: Shape) => Shape): Part[] => [
  { s: m(any(bar(7, 5, 25, 25, 4.6), poly(2.5, 1.5, 9, 4, 5, 8))), c: 'silver' }, { s: m(bar(6, 5, 24, 24.6, 1)), c: 'silver', flat: 0.35, line: false },
  { s: m(bar(26, 26, 32, 32.5, 3.4)), c: 'wood' }, { s: m(bar(21, 30, 30, 21.6, 3.4)), c: 'gold' }, { s: m(disc(32, 32.5, 2.6)), c: 'gold' },
];
const person = (x: number, y: number, k: number, c: 'gold' | 'blue' | 'green'): Part[] => [
  { s: both(disc(x, y + 13 * k, 8 * k, 8.5 * k), rect(0, 0, 36, y + 13 * k + 0.5)), c, deep: 2 }, { s: disc(x, y, 4.6 * k, 5 * k), c, deep: 2 },
];

const cube = (x: number, y: number, s: number): Part[] => [
  { s: poly(x, y, x + s, y + s / 2, x + s, y + s * 1.5, x, y + s * 2, x - s, y + s * 1.5, x - s, y + s / 2), c: 'blue', flat: 0.5 },
  { s: poly(x, y, x + s, y + s / 2, x, y + s, x - s, y + s / 2), c: 'blue', flat: 0.83, line: false }, { s: poly(x, y + s, x + s, y + s / 2, x + s, y + s * 1.5, x, y + s * 2), c: 'blue', flat: 0.3, line: false },
];
const ingot = (x: number, y: number, h = 12): Part[] => [
  { s: poly(x + 2.5, y, x + 11.5, y, x + 14, y + h, x, y + h), c: 'gold', deep: 1.4 }, { s: poly(x + 3.5, y + 1, x + 10.5, y + 1, x + 11.3, y + 4, x + 2.7, y + 4), c: 'gold', flat: 1, line: false }, { s: rect(x + 4.5, y + h - 5, 5, 2), c: 'gold', flat: 0.33, line: false },
];
const paper = (x: number, y: number, w: number, h: number): Part => ({ s: rect(x, y, w, h), c: 'white', flat: 0.3, line: false });

const PARTS: Record<EmblemId, Part[]> = {
  candles: [
    { s: rect(6.5, 13, 2, 21), c: 'red', flat: 0.7 }, { s: rect(4, 18, 7, 12), c: 'red', deep: 1.5 },
    { s: rect(27.5, 2, 2, 22), c: 'green', flat: 0.7 }, { s: rect(25, 5, 7, 14), c: 'green', deep: 1.5 },
    { s: rect(17, 4, 2, 29), c: 'green', flat: 0.7 }, { s: rect(14, 10, 8, 18), c: 'green', deep: 2 },
  ],
  gains: [
    ...[0, 1, 2].map((i): Part => ({ s: any(disc(11, 31 - i * 4.4, 8, 3), rect(3, 29 - i * 4.4, 16, 2)), c: 'gold', deep: 1.2 })), { s: disc(11, 20.8, 5, 1.2), c: 'gold', flat: 0.95, line: false },
    { s: poly(25.5, 3, 34, 13, 29, 13, 29, 33, 22, 33, 22, 13, 17, 13), c: 'green', deep: 2 },
  ],
  trophy: cup('gold'), 'silver-cup': cup('silver'), 'bronze-cup': cup('bronze'),
  crown: [
    { s: any(poly(4, 27, 1.5, 9, 10, 17, 18, 4, 26, 17, 34.5, 9, 32, 27), rect(4, 26, 28, 6)), c: 'gold', deep: 2 }, { s: rect(5, 25, 26, 1), c: 'gold', flat: 0.2, line: false },
    { s: disc(18, 4.5, 2.6), c: 'violet' }, { s: disc(2.8, 9, 2.2), c: 'green' }, { s: disc(33.2, 9, 2.2), c: 'green' },
    { s: disc(18, 28.8, 2.4), c: 'red' }, { s: disc(9.5, 28.8, 1.8), c: 'blue' }, { s: disc(26.5, 28.8, 1.8), c: 'blue' }, { s: poly(18, 13, 20.6, 19, 18, 23, 15.4, 19), c: 'violet' },
  ],
  gem: [
    { s: poly(10, 4, 26, 4, 34, 13, 18, 34, 2, 13), c: 'violet', deep: 1 },
    { s: poly(10, 5, 3.5, 12.6, 11, 12.6), c: 'violet', flat: 0.83, line: false }, { s: poly(11, 5, 18, 5, 12, 12.6), c: 'violet', flat: 1, line: false }, { s: poly(18, 5, 25, 5, 24, 12.6), c: 'violet', flat: 0.67, line: false }, { s: poly(26, 5, 32.6, 12.6, 25, 12.6), c: 'violet', flat: 0.34, line: false },
    { s: poly(3.4, 13.6, 11, 13.6, 17, 31.5), c: 'violet', flat: 0.67, line: false }, { s: poly(12, 13.6, 24, 13.6, 18, 31.5), c: 'violet', flat: 0.5, line: false }, { s: poly(25, 13.6, 32.6, 13.6, 19, 31.5), c: 'violet', flat: 0.17, line: false },
    { s: rect(3, 12.6, 30, 1), c: 'violet', flat: 0.95, line: false },
  ],
  ingots: [...ingot(11, 7), ...ingot(2, 20), ...ingot(20, 20)],
  shield: [
    { s: poly(18, 1.5, 33, 7, 33, 18, 29, 26, 18, 35, 7, 26, 3, 18, 3, 7), c: 'silver', deep: 1.6 },
    { s: poly(18, 6, 29, 10, 29, 18, 26, 24, 18, 30.5, 10, 24, 7, 18, 7, 10), c: 'blue', deep: 1.4 }, { s: poly(18, 7, 18, 29.5, 10.6, 23.6, 8, 18, 8, 10.6), c: 'blue', flat: 0.67, line: false },
    { s: any(bar(11.5, 17, 17, 22.5, 4), bar(16, 23, 25, 12, 4)), c: 'white', deep: 1 },
  ],
  ring: [
    { s: cut(disc(18, 18, 16.5), disc(18, 18, 7)), c: 'white', deep: 3 },
    { s: both(cut(disc(18, 18, 16.5), disc(18, 18, 7)), any(bar(4, 4, 32, 32, 9), bar(32, 4, 4, 32, 9))), c: 'red', deep: 3 },
    { s: cut(disc(18, 18, 13), disc(18, 18, 12)), c: 'white', flat: 1, line: false },
  ],
  flame: [
    { s: any(poly(19, 1, 27, 10, 31, 17, 31.5, 24, 28, 31, 18, 35, 8, 31, 4.5, 24, 6, 16, 9.5, 11, 12, 16, 17, 9), disc(18, 25, 13, 10)), c: 'red', deep: 2 },
    { s: any(poly(19.5, 11, 25, 19, 26, 26, 18, 33, 10, 26, 11.5, 20, 14, 22), disc(18, 26.5, 8, 6.5)), c: 'gold', flat: 0.62, line: false }, { s: any(poly(18.5, 20, 22, 26, 18, 31, 14, 27), disc(18, 28, 4.4, 4)), c: 'gold', flat: 1, line: false },
  ],
  bolt: [{ s: poly(21, 1, 6, 20, 15.5, 20, 12, 35, 30, 14, 20, 14, 27, 1), c: 'gold', deep: 2.4 }],
  swords: [...sword((s) => s), ...sword(flip)],
  team: [...person(8.5, 12, 0.94, 'blue'), ...person(27.5, 12, 0.94, 'green'), ...person(18, 14, 1.3, 'gold')],
  hourglass: [
    { s: poly(8, 6, 28, 6, 27, 12, 20, 18, 27, 24, 28, 30, 8, 30, 9, 24, 16, 18, 9, 12), c: 'blue', deep: 1.4 },
    { s: poly(10.6, 10, 25.4, 10, 24.6, 12, 18.6, 17, 17.4, 17, 11.4, 12), c: 'gold', flat: 0.67, line: false }, { s: rect(17.5, 16, 1.2, 10), c: 'gold', flat: 0.8, line: false }, { s: poly(18, 22.5, 26, 29, 10, 29), c: 'gold', flat: 0.67, line: false },
    { s: any(rect(5, 1.5, 26, 5), rect(5, 29.5, 26, 5)), c: 'wood', deep: 1.4 },
  ],
  comeback: [
    { s: poly(2, 3, 9, 3, 15, 20, 20, 27, 13, 30, 8, 22), c: 'red', deep: 1.6 },
    { s: poly(12.5, 28, 17, 23, 24.5, 13, 20, 9.5, 34, 3, 33.5, 18.5, 29.5, 16.4, 19, 32, 14.5, 33), c: 'green', deep: 2 },
  ],
  vault: [
    { s: any(rect(3, 2, 30, 29), rect(6, 30, 6, 4.5), rect(24, 30, 6, 4.5)), c: 'silver', deep: 1.4 }, { s: rect(6.5, 5.5, 23, 22), c: 'dark', deep: 1.2 },
    { s: cut(disc(18, 16.5, 8.4), disc(18, 16.5, 5.4)), c: 'gold', deep: 1.4 },
    { s: any(rect(17, 5.5, 2, 22), rect(7, 15.5, 22, 2)), c: 'gold', flat: 0.72 }, { s: disc(18, 16.5, 3.2), c: 'gold' },
  ],
  helmet: [
    { s: any(both(cut(disc(18, 15, 17, 14.5), disc(18, 17, 10, 9.5)), rect(0, 0, 36, 17)), rect(16, 1, 4, 8)), c: 'red', deep: 2 },
    { s: any(both(disc(18, 17, 11.5, 11), rect(0, 0, 36, 18)), rect(6.5, 17, 23, 5), poly(6.5, 21, 15, 21, 15, 34, 9, 31), poly(29.5, 21, 21, 21, 21, 34, 27, 31)), c: 'gold', deep: 2 },
    { s: any(rect(9.5, 20, 17, 3.4), rect(15.6, 22, 5, 13)), c: 'dark', flat: 0, line: false }, { s: rect(16.8, 14, 2.6, 13), c: 'gold', deep: 1 },
  ],
  // The five ways to play.
  crest: [
    { s: poly(18, 1.5, 33, 7, 33, 18, 29, 26, 18, 35, 7, 26, 3, 18, 3, 7), c: 'gold', deep: 1.6 }, { s: poly(18, 6, 29, 10, 29, 18, 26, 24, 18, 30.5, 10, 24, 7, 18, 7, 10), c: 'dark', deep: 1.4 },
    { s: any(poly(10.5, 24, 15, 11, 18.4, 11, 13.9, 24), poly(17.6, 24, 22.1, 11, 25.5, 11, 21, 24)), c: 'gold', deep: 1 },
  ],
  cards: [
    { s: poly(1.5, 11, 12, 7, 20, 29, 9.5, 33), c: 'violet', deep: 1.4 }, { s: flip(poly(1.5, 11, 12, 7, 20, 29, 9.5, 33)), c: 'violet', deep: 1.4 },
    { s: rect(9.5, 2, 17, 27), c: 'violet', deep: 1.6 }, { s: rect(12, 4.5, 12, 22), c: 'dark', flat: 0.17, line: false },
    { s: poly(20, 6, 13.4, 16.5, 17.2, 16.5, 15.6, 25, 22.8, 13.8, 18.8, 13.8, 22, 6), c: 'gold', deep: 1 },
  ],
  last: [
    ...[[2.5, 22, 5], [9, 18, 5], [23, 20, 5], [29.5, 24, 5]].flatMap(([x, y, w]): Part[] => [{ s: rect(x + 1.8, y - 4, 1.4, 5), c: 'dark', flat: 0.6 }, { s: rect(x, y, w, 34 - y), c: 'dark', deep: 1.2 }]),
    { s: rect(14, 14, 8.5, 20), c: 'red', deep: 2 }, { s: poly(11, 12.5, 9.5, 3.5, 14.4, 7, 18.2, 1, 22, 7, 27, 3.5, 25.5, 12.5), c: 'gold', deep: 1.6 }, { s: disc(18.2, 9.4, 1.6), c: 'red', flat: 0.7 },
  ],
  pot: [
    ...ingot(11, 15, 10), ...ingot(2, 25, 9.5), ...ingot(20, 25, 9.5),
    { s: poly(9.5, 13.5, 7.5, 4, 13.6, 8, 18, 1, 22.4, 8, 28.5, 4, 26.5, 13.5), c: 'gold', deep: 1.6 }, { s: disc(18, 10, 1.8), c: 'red' }, { s: disc(12.4, 10.4, 1.2), c: 'blue', flat: 0.7 }, { s: disc(23.6, 10.4, 1.2), c: 'blue', flat: 0.7 },
  ],
  robot: [
    { s: rect(17, 2, 2, 6), c: 'silver', flat: 0.5 }, { s: disc(18, 2.6, 2.5), c: 'red' }, { s: any(rect(0.5, 14, 5, 9), rect(30.5, 14, 5, 9)), c: 'gold', deep: 1.2 }, { s: rect(12, 29, 12, 6), c: 'dark', deep: 1 },
    { s: poly(8, 6, 28, 6, 32, 10, 32, 26, 28, 30, 8, 30, 4, 26, 4, 10), c: 'silver', deep: 2 }, { s: rect(7, 11, 22, 9), c: 'dark', flat: 0, line: false },
    { s: any(rect(9.5, 13, 5.5, 5), rect(21, 13, 5.5, 5)), c: 'green', flat: 0.72, line: false }, { s: any(rect(10, 13, 2, 2), rect(21.5, 13, 2, 2)), c: 'green', flat: 1, line: false },
    { s: any(rect(10, 23, 3, 4), rect(14.4, 23, 3, 4), rect(18.8, 23, 3, 4), rect(23.2, 23, 3, 4)), c: 'dark', flat: 0.17, line: false },
  ],
  // What a story on the Market Wire is about. No mark is good news or bad news, and none looks like a rise or a fall.
  globe: [
    { s: any(rect(16, 28, 4, 5), rect(10, 32, 16, 3)), c: 'gold', deep: 1 }, { s: cut(disc(18, 16, 16), disc(18, 16, 13.8), rect(18, 0, 18, 12)), c: 'gold', deep: 1 }, { s: disc(18, 15.5, 12.4), c: 'blue', deep: 3 },
    { s: both(disc(18, 15.5, 11.6), any(poly(9, 6, 17, 4, 19, 8, 15, 12, 16, 15, 11, 16, 7, 11), poly(13, 17, 18, 18, 17, 24, 14, 27, 12, 21), poly(21, 8, 27, 7, 31, 14, 28, 20, 24, 18, 22, 13))), c: 'white', flat: 0.72, line: false },
  ],
  swap: [{ s: poly(2, 8, 21.5, 8, 21.5, 2.5, 34, 11, 21.5, 19, 21.5, 14, 2, 14), c: 'gold', deep: 1.6 }, { s: flip(poly(2, 23, 21.5, 23, 21.5, 17.5, 34, 26, 21.5, 34, 21.5, 29, 2, 29)), c: 'blue', deep: 1.6 }],
  blocks: [...cube(18, 1, 8.4), ...cube(9.4, 17.4, 8.4), ...cube(26.6, 17.4, 8.4)],
  chip: [
    { s: any(...[8, 14, 20, 26].map((v) => any(rect(v, 1.5, 2.6, 33), rect(1.5, v, 33, 2.6)))), c: 'gold', deep: 1 }, { s: rect(5.5, 5.5, 25, 25), c: 'dark', deep: 1.8 },
    { s: any(bar(15, 12, 10.6, 18, 2.6), bar(10.6, 18, 15, 24, 2.6), bar(21, 12, 25.4, 18, 2.6), bar(25.4, 18, 21, 24, 2.6)), c: 'white', flat: 0.83, line: false },
  ],
  court: [
    { s: any(...[4.5, 12, 19.5, 27].map((x) => rect(x, 14, 4.5, 14))), c: 'white', deep: 1.4 }, { s: poly(18, 1, 35, 11, 35, 14, 1, 14, 1, 11), c: 'white', deep: 1.4 }, { s: disc(18, 8.4, 2.4), c: 'gold' }, { s: any(rect(3, 27, 30, 3.4), rect(1, 30.4, 34, 4)), c: 'white', deep: 1 },
  ],
  drop: [{ s: any(poly(18, 0.5, 27.5, 16, 8.5, 16), disc(18, 22.5, 11.8, 12)), c: 'blue', deep: 3 }, { s: any(poly(13, 18, 15.6, 14, 15, 24, 12, 26), disc(14, 27, 1.8)), c: 'blue', flat: 1, line: false }],
  bell: [
    { s: disc(18, 31, 3.8), c: 'bronze' }, { s: disc(18, 3, 2.8), c: 'gold' }, { s: any(both(disc(18, 14, 10, 10.5), rect(0, 0, 36, 14.5)), poly(8, 14, 28, 14, 31.5, 27, 4.5, 27)), c: 'gold', deep: 2.6 }, { s: rect(2, 26, 32, 4), c: 'gold', deep: 1.2 },
  ],
  paper: [
    { s: rect(27, 9, 7.5, 25), c: 'white', deep: 1.2 }, { s: rect(2, 2.5, 27, 31.5), c: 'white', deep: 1.4 }, { s: rect(5, 6, 21, 4), c: 'dark', flat: 0.3, line: false }, { s: rect(5, 13, 10, 9), c: 'blue', deep: 1, line: false },
    ...[13, 16.5, 20].map((y) => paper(17.5, y, 8.5, 1.6)), ...[25, 28.5].map((y) => paper(5, y, 21, 1.6)),
  ],
  book: [
    { s: rect(5, 2, 26, 32), c: 'green', deep: 1.8 }, { s: rect(8, 29, 23, 4), c: 'white', deep: 1 }, { s: rect(5, 2, 4.5, 32), c: 'green', flat: 0.25, line: false },
    { s: rect(13, 7, 14, 8), c: 'white', deep: 1 }, { s: rect(15, 10, 10, 1.6), c: 'dark', flat: 0.5, line: false }, { s: poly(25, 19, 31, 24, 19, 35.5, 13.5, 35.5, 13.5, 30), c: 'gold', deep: 1.4 }, { s: poly(14, 31.6, 17.6, 35, 14, 35), c: 'dark', flat: 0.1, line: false },
  ],
  film: [
    { s: rect(1.5, 5, 33, 26), c: 'dark', deep: 1.4 }, ...[4, 9.4, 14.8, 20.2, 25.6, 31].flatMap((x): Part[] => [6.6, 26.4].map((y) => ({ s: rect(x, y, 2.6, 3), c: 'white', flat: 0.7, line: false }))),
    { s: rect(4, 11.5, 28, 13), c: 'blue', flat: 0.17, line: false }, { s: poly(14, 12, 25, 18, 14, 24), c: 'gold', deep: 1.4 },
  ],
  keys: [[1, 5], [13, 5], [25, 5], [1, 17], [13, 17], [25, 17]].map(([x, y], i): Part => ({ s: rect(x, y, 10, 10), c: i === 1 ? 'green' : 'silver', deep: 1.8 })).concat([{ s: rect(1, 29, 34, 6), c: 'silver', deep: 1.8 }]),
  chart: [
    { s: any(rect(2, 2, 32, 24), rect(16, 26, 4, 5), rect(9, 30, 18, 4)), c: 'dark', deep: 1.4 }, { s: rect(5, 5, 26, 18), c: 'green', flat: 0, line: false },
    { s: any(rect(7, 15, 4, 6), rect(13, 12, 4, 9), rect(25, 7, 4, 14)), c: 'green', deep: 1, line: false }, { s: rect(19, 13, 4, 8), c: 'red', deep: 1, line: false },
  ],
  // The four marks in the menu bar.
  person: person(18, 11.5, 1.72, 'green'),
  jacket: [
    { s: any(poly(12, 3, 24, 3, 28, 6, 28, 34, 8, 34, 8, 6), poly(9, 5, 1.5, 12, 1.5, 28, 7.5, 28, 9, 14), poly(27, 5, 34.5, 12, 34.5, 28, 28.5, 28, 27, 14)), c: 'violet', deep: 2 },
    { s: poly(13, 2, 23, 2, 18, 15), c: 'white', deep: 1 }, { s: poly(17, 5, 19, 5, 20.4, 13, 18, 16.5, 15.6, 13), c: 'gold', deep: 1 }, { s: rect(17.3, 17, 1.4, 17), c: 'dark', flat: 0.2, line: false },
    ...[21, 27].map((y): Part => ({ s: rect(20.5, y, 2.4, 2.4), c: 'gold', flat: 0.8, line: false })),
  ],
  chest: [
    { s: any(both(disc(18, 15, 16, 12.5), rect(0, 0, 36, 15)), rect(2, 14, 32, 3)), c: 'wood', deep: 2.4 }, { s: rect(2, 18, 32, 16), c: 'wood', deep: 2 },
    { s: any(rect(5, 6, 4, 28), rect(27, 6, 4, 28)), c: 'gold', deep: 1.2 }, { s: rect(1, 15, 34, 4), c: 'gold', deep: 1.2 }, { s: rect(13.5, 13, 9, 11), c: 'gold', deep: 1.6 }, { s: any(disc(18, 17.6, 1.8), rect(17.2, 18, 1.8, 4)), c: 'dark', flat: 0.1, line: false },
  ],
  gear: [
    { s: cut(any(disc(18, 18, 12), ...[0, 1, 2, 3].map((i) => { const a = (i * Math.PI) / 4, u = Math.cos(a) * 16.6, v = Math.sin(a) * 16.6; return bar(18 - u, 18 - v, 18 + u, 18 + v, 7); })), disc(18, 18, 5)), c: 'silver', deep: 2 },
    { s: cut(disc(18, 18, 7.6), disc(18, 18, 5)), c: 'green', deep: 1, line: false },
  ],
  target: [
    { s: disc(17, 19, 15.5), c: 'red', deep: 1.6 }, { s: disc(17, 19, 11.4), c: 'white', deep: 1, line: false }, { s: disc(17, 19, 7.4), c: 'red', deep: 1, line: false }, { s: disc(17, 19, 3.4), c: 'white', flat: 1, line: false },
    { s: bar(17, 19, 30, 6, 2.2), c: 'wood' }, { s: poly(27, 5, 32, 0.5, 32.4, 4, 35.6, 4.2, 31, 9, 27.4, 8.6), c: 'gold', deep: 1 },
  ],
};

const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

function draw(out: Uint8ClampedArray, N: number, id: EmblemId, ox: number, oy: number) {
  const put = (x: number, y: number, c: string, a = 255) => { if (x < 0 || y < 0 || x >= N || y >= N) return; const [r, g, b] = rgb(c); out.set([r, g, b, a], (y * N + x) * 4); };
  for (const { s, c, flat, line = true, deep = 1.5 } of PARTS[id]) {
    const on = (x: number, y: number) => s(x + 0.5, y + 0.5), ramp = R[c];
    if (line) for (let y = -1; y < 37; y++) for (let x = -1; x < 37; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) put(x + ox, y + oy, ramp[0]);
    for (let y = -1; y < 37; y++) for (let x = -1; x < 37; x++) {
      if (!on(x, y)) continue;
      let v = flat ?? 0;
      if (flat === undefined) {
        // Which way the nearest edge faces: up and left is lit, down and right is in shade.
        let gx = 0, gy = 0; const k = Math.ceil(deep);
        for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) if ((i || j) && Math.hypot(i, j) <= deep + 0.3 && !on(x + i, y + j)) { const w = 1 / Math.hypot(i, j); gx -= i * w; gy -= j * w; }
        const g = Math.hypot(gx, gy); v = 0.6 - (y - 18) * 0.004 + (g > 0.2 ? ((gx * 0.5 + gy * 0.86) / g) * 0.36 : 0);
      }
      put(x + ox, y + oy, pick(ramp, v));
    }
  }
}

export function emblemPixels(id: EmblemId): Uint8ClampedArray {
  const out = new Uint8ClampedArray(EMBLEM_CELLS * EMBLEM_CELLS * 4);
  draw(out, EMBLEM_CELLS, id, 1, 1);
  return out;
}

export type CoinLook = { mark: EmblemId; metal: 'gold' | 'silver' | 'bronze'; enamel: string };

/** An achievement medal: a round struck coin with an enamel face, and its mark standing on it. */
export function coinPixels({ mark, metal, enamel }: CoinLook): Uint8ClampedArray {
  const N = COIN_CELLS, out = new Uint8ClampedArray(N * N * 4), C = (N - 1) / 2, ramp = R[metal], [er, eg, eb] = rgb(enamel);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - C, dy = y - C, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy), edge = 26.6 + (metal === 'bronze' ? 0 : metal === 'silver' ? Math.cos(a * 8) * 0.8 : Math.cos(a * 12) * 1);
    if (d > edge + 0.4) continue;
    const lit = -(dx * 0.5 + dy * 0.86) / (d || 1); let c: [number, number, number];
    if (d > edge - 0.7 || (d > 20.6 && d <= 21.6)) c = rgb(ramp[0]);
    else if (d > 21.6) { const f = (d - 21.6) / 4.4; c = rgb(pick(ramp, 0.55 + (f > 0.55 ? lit : f > 0.25 ? 0.25 : -lit) * 0.36)); }
    else { const k = 0.62 + Math.max(0, 1 - Math.hypot(dx + 5, dy + 8) / 24) * 0.75 + (Math.abs(dx + dy * 0.6 - 9) < 1.4 ? 0.2 : 0) - (d > 18.6 && lit > 0 ? 0.28 : 0); c = [er * k, eg * k, eb * k]; }
    out.set([...c, 255], (y * N + x) * 4);
  }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.round(C + Math.cos(a) * 24), y = Math.round(C + Math.sin(a) * 24); for (const [i2, j2, v] of [[0, 0, 1], [1, 0, 0.5], [0, 1, 0.5], [1, 1, 0]] as const) out.set([...rgb(pick(ramp, v)), 255], ((y + j2) * N + x + i2) * 4); }
  // The mark at a size that sits inside the rim, with its shadow on the enamel.
  const M = EMBLEM_CELLS, m = emblemPixels(mark), at = (N - M) / 2, r2 = 20.4;
  for (const shade of [true, false]) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const i = (y * M + x) * 4; if (!m[i + 3]) continue;
    const X = x + at, Y = y + at + (shade ? 2 : 0), o = (Y * N + X) * 4;
    if (shade) { if (Math.hypot(X - C, Y - C) < r2) for (let k = 0; k < 3; k++) out[o + k] = out[o + k] * 0.45; } else out.set([m[i], m[i + 1], m[i + 2], 255], o);
  }
  return out;
}

export const COINS: Record<string, CoinLook> = {
  first_match: { mark: 'candles', metal: 'bronze', enamel: '#1d2b45' }, first_profit: { mark: 'gains', metal: 'bronze', enamel: '#17364a' },
  victory: { mark: 'trophy', metal: 'gold', enamel: '#6d1a24' }, top_lobby: { mark: 'crown', metal: 'gold', enamel: '#3c2370' },
  amethyst_trade: { mark: 'gem', metal: 'silver', enamel: '#2a1a45' }, gold_trade: { mark: 'ingots', metal: 'gold', enamel: '#4b2a12' },
  capital_keeper: { mark: 'shield', metal: 'silver', enamel: '#173a4a' }, protected: { mark: 'ring', metal: 'silver', enamel: '#155a78' },
  streak_3: { mark: 'flame', metal: 'bronze', enamel: '#3b1320' }, blitz_win: { mark: 'bolt', metal: 'silver', enamel: '#2a2f78' },
  duel_win: { mark: 'swords', metal: 'silver', enamel: '#6b1c22' }, team_win: { mark: 'team', metal: 'silver', enamel: '#1c4437' },
  historical_match: { mark: 'hourglass', metal: 'bronze', enamel: '#3b2a55' }, comeback: { mark: 'comeback', metal: 'gold', enamel: '#1c2536' },
  bank_5k: { mark: 'vault', metal: 'gold', enamel: '#1b5230' }, hundred_trades: { mark: 'helmet', metal: 'gold', enamel: '#22344f' },
};
