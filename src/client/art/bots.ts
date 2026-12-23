import type { EntryRule } from '../../core/workshop/strategy';
import { Sculpt, type Material, type Pixels } from '../boss/sculpt';

/**
 * The five bots, sculpted like the bosses: a hound that chases, a diver, a falcon, a tortoise and a rocket pilot.
 * Greed changes the metal: plain steel, then gold trim (Greedy), then black and gold (All in). Provisional art.
 */
export type BotKind = EntryRule['kind'];
const m = (ramp: string, tex?: Material['tex'], glow?: boolean): Material => ({ ramp: ramp.split(' '), tex, glow });
const STEEL = m('#0c1110 #1c2523 #33403d #566662 #8a9b96 #c9d6d1', 'metal'), DARK = m('#060908 #0e1413 #1a2321 #2a3633 #40504c', 'metal'), INK = m('#030504 #080c0b #101615 #18201e');
const GOLD = m('#2c1c05 #6b480f #ad7a20 #e6bb57 #ffe9a6 #fffbe0', 'metal'), BLACK = m('#070608 #151318 #26232b #3b3742 #5d5768 #9a92a8', 'metal'), HOT = m('#c2410c #ff9a3d #fff0c4', undefined, true);

type Kit = { plate: Material; trim: Material; steel: Material; eye: Material };
const LOOK: Record<BotKind, { plate: Material; eye: Material; rim: string }> = {
  momentum: { plate: m('#101a08 #26400f #447018 #6da62c #9fdc55 #dcffb0', 'metal'), eye: m('#5d9c1c #c8ff6a #fbffe6', undefined, true), rim: '#dcffb0' },
  dip: { plate: m('#071622 #0e2c44 #1a4c72 #2f77a8 #63aede #c0e6ff', 'metal'), eye: m('#2b86c4 #8fdcff #f2fcff', undefined, true), rim: '#c0e6ff' },
  breakout: { plate: m('#160a26 #2f164e #502a80 #7a48b8 #ac7fe6 #e4ccff', 'metal'), eye: m('#7a35d0 #cf9cff #fbf2ff', undefined, true), rim: '#e4ccff' },
  trend: { plate: m('#1f1406 #46300f #77551d #a87e30 #d6ae58 #f8e2a4', 'metal'), eye: m('#b06a10 #ffcf5a #fff8dc', undefined, true), rim: '#f8e2a4' },
  rocket: { plate: m('#04170f #0a3524 #13603f #229466 #58cf9a #c0ffdf', 'metal'), eye: m('#178a5c #6affc0 #f0fff8', undefined, true), rim: '#c0ffdf' },
};

/** Five lamps in a recessed strip. */
const lamps = (s: Sculpt, x: number, y: number, z: number, greed: number, on: Material) => {
  s.slab(x, y, z, 15, 4, INK, 0, [0, 0], 1.5);
  for (let i = 0; i < 5; i++) s.ball(x - 11 + i * 5.5, y, z + 1.5, 2, 2, 2, i < greed ? on : DARK);
};

/** A row of rivets. */
const rivets = (s: Sculpt, x0: number, y0: number, x1: number, y1: number, n: number, z: number, on: Material) => { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0; s.ball(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z, 1.3, 1.3, 1.4, on); } };

const BUILD: Record<BotKind, (s: Sculpt, k: Kit, greed: number) => void> = {
  // A hound: blades swept back, jaw forward, already running.
  momentum: (s, k, g) => {
    s.both((b) => {
      b.tube([[40, 92, -14, 4.4], [27, 74, -18, 4.6], [13, 62, -22, 5]], k.steel).ball(12, 60.5, -18, 5, 3.4, 4, HOT, -36).tube([[44, 96, -16, 4], [33, 66, -24, 4.4], [22, 48, -28, 4.8]], DARK).ball(21, 46.5, -24, 4.8, 3.2, 4, HOT, -30); // exhausts
      b.slab(20, 104, -2, 18, 21, k.plate, 12, [-0.3, 0]).slab(18, 88, 4, 18, 6, k.trim, 12, [-0.1, -0.4]).slab(22, 110, 1, 11, 1, INK, 12, [0, 0], 0.9).slab(22, 116, 1, 9, 1, INK, 12, [0, 0], 0.9);
      rivets(b, 7, 94, 30, 98, 4, 4, k.steel);
      b.tube([[48, 38, 4, 10], [37, 24, 0, 8], [27, 11, -5, 4], [22, 4, -8, 1]], k.plate, 0.6).tube([[46, 34, 10, 5.4], [38, 23, 6, 4.4], [30, 13, 0, 1.6]], INK, 0.6); // ears
      b.tube([[46, 66, 6, 10], [34, 72, 0, 7], [22, 74, -6, 1.4]], k.steel, 0.6).tube([[46, 58, 9, 11], [33, 58, 3, 7], [20, 54, -4, 1.4]], k.plate, 0.6).tube([[48, 76, 4, 8], [39, 84, 0, 6], [31, 90, -4, 1.2]], DARK, 0.7); // the ruff, in blades
      b.ball(50, 55, 20, 14, 15, 12, k.plate, -16).slab(51, 44, 30, 13, 4.6, k.trim, 26, [-0.1, -0.35]).slab(51.5, 51.5, 30, 8.6, 3.6, INK, 24, [0, 0], 1.4).slab(52.5, 52, 32, 6.4, 2, k.eye, 24, [0, 0], 1);
      b.ball(56, 76, 38, 8, 6.4, 8, k.steel, 10).tube([[52, 80, 44, 2], [52, 85, 45, 1.4], [52.6, 89, 44, 0.6]], k.trim).tube([[58, 81, 48, 1.4], [58, 85, 48, 0.6]], k.trim).tube([[56, 94, 34, 1.7], [55.6, 90, 36, 1.2], [55.6, 86, 36, 0.5]], k.trim);
    });
    s.slab(64, 114, 4, 25, 24, k.steel, 0, [0, -0.1]).slab(64, 112, 9, 19, 14, k.plate, 0, [0, -0.15]).tube([[64, 84, -4, 17], [64, 98, -2, 19]], DARK);
    s.ball(64, 44, 14, 17, 17, 16, k.plate).slab(64, 40, 31, 4, 12, k.trim, 0, [0, -0.35]).slab(64, 60, 38, 8, 12, k.plate, 0, [0, -0.3]).ball(64, 73, 42, 9, 6, 8, k.steel).ball(64, 70, 50, 5, 3.4, 4, INK); // brow, muzzle, nose
    s.ball(64, 85, 30, 11, 6, 10, m('#1a0605 #3d0f0c #6e1d16')).ball(64, 95, 28, 11, 5, 11, k.steel);
    lamps(s, 64, 113, 14, g, k.eye);
  },
  // A deep diver: a barred porthole, and something looking out of it.
  dip: (s, k, g) => {
    s.both((b) => {
      b.ball(19, 104, -4, 21, 20, 18, k.plate).slab(17, 92, 10, 15, 5, k.trim, -16, [-0.2, -0.45]).slab(14, 118, 8, 11, 14, DARK, 4, [-0.2, 0]).slab(14, 112, 10, 12, 2.6, k.steel, 4, [0, -0.3], 1.5);
      b.tube([[26, 62, 2, 5], [9, 66, -4, 5], [5, 84, -6, 5], [18, 98, -8, 5]], DARK); // hoses
      for (let i = 0; i < 6; i++) { const t = i / 5; b.ball(20 - Math.sin(t * Math.PI) * 14 - t * 2, 63 + t * 28, 1 - t * 4, 6.2, 1.6, 6, k.steel, 70 - t * 90); }
      b.ball(27, 52, 10, 9, 12, 9, k.trim).ball(24, 52, 16, 6, 8, 4, INK).ball(23, 52, 18, 3, 4.6, 2.4, k.eye); // side ports
      b.tube([[42, 20, 2, 5], [32, 17, 4, 4.4], [28, 14, 8, 4.6]], k.steel).ball(27.5, 13.5, 12, 4, 4, 5, k.eye); // lamps on the dome
    });
    s.slab(64, 118, 2, 31, 24, k.plate, 0, [0, -0.1]).ball(64, 92, 6, 41, 10, 24, k.trim).ball(64, 87, 10, 35, 8, 22, k.steel).ball(64, 48, 4, 38, 38, 28, k.plate);
    rivets(s, 38, 93, 90, 93, 7, 29, DARK);
    s.tube([[64, 7, 6, 6], [64, 18, 24, 6], [64, 28, 32, 5]], k.trim).ball(64, 6, 6, 10, 5, 8, k.steel);
    s.ball(64, 57, 20, 27, 26, 14, k.trim).ball(64, 57, 27, 21.6, 20.6, 10, INK);
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * Math.PI * 2; s.ball(64 + Math.cos(a) * 24, 57 + Math.sin(a) * 23, 28.6, 1.7, 1.7, 2.2, DARK); }
    s.both((b) => b.slab(54.5, 55.5, 37, 7, 4, k.eye, 24, [0, 0], 1.4).slab(54, 50.5, 38, 9, 3, INK, 24, [0, 0], 1.2)); // angry slits
    s.both((b) => b.slab(56, 71, 36, 1, 4, k.eye, 0, [0, 0], 0.8)).slab(64, 71, 36, 1, 5, k.eye, 0, [0, 0], 0.8); // a grille for a mouth
    s.both((b) => b.slab(47.5, 57, 40, 1.6, 19, k.steel, 0, [-0.2, 0], 1.2)).slab(64, 57, 41, 1.6, 21, k.steel, 0, [0, 0], 1.2).slab(64, 64, 41.5, 21, 1.6, k.steel, 0, [0, -0.2], 1.2); // bars
    lamps(s, 64, 113, 22, g, k.eye);
  },
  // A falcon in armour: blades for wings, eyes on the high.
  breakout: (s, k, g) => {
    s.both((b) => {
      for (let i = 0; i < 6; i++) { const r = ((-98 - i * 16) * Math.PI) / 180, x0 = 34, y0 = 92, len = 88 - i * 9, at = (f: number, w: number) => [x0 + Math.cos(r) * len * w, y0 + Math.sin(r) * len * f] as const; // wing blades
        b.tube([[x0, y0, -20 - i, 7], [...at(0.6, 0.55), -22 - i, 6.4], [...at(1, 0.76), -24 - i, 1]], i % 2 ? k.steel : k.plate, 0.45); b.tube([[...at(0.72, 0.64), -16 - i, 1.8], [...at(0.97, 0.75), -18 - i, 1]], k.trim, 0.6); }
      b.slab(25, 102, 2, 15, 18, k.plate, 20, [-0.3, 0]).slab(22, 88, 8, 17, 5, k.trim, 20, [-0.1, -0.4]).slab(20, 122, -2, 11, 12, DARK, 8);
      b.slab(27, 106, 5, 9, 1, INK, 20, [0, 0], 0.9).slab(26, 111, 5, 8, 1, INK, 20, [0, 0], 0.9);
      b.tube([[52, 36, 4, 8], [41, 24, -2, 6], [27, 17, -10, 1.4]], k.steel, 0.6).tube([[57, 30, 8, 7], [49, 14, 0, 5], [39, 1, -8, 1.2]], k.plate, 0.6); // swept feathers
      b.ball(51, 57, 14, 13, 17, 13, k.plate, -10).tube([[46, 66, 14, 6], [40, 78, 6, 4], [38, 88, 0, 1]], k.steel, 0.7); // cheek and guard
      b.slab(52, 45, 29, 13, 4.4, k.trim, 26, [-0.1, -0.35]).ball(53, 53.5, 24, 9, 5, 8, INK, 20).ball(53.5, 53.5, 31, 5, 2.6, 3, k.eye, 24);
    });
    s.slab(64, 114, 2, 25, 26, k.steel, 0, [0, -0.1]).slab(64, 113, 9, 18, 14, k.plate, 0, [0, -0.15]).tube([[64, 76, -4, 14], [64, 94, -2, 16]], DARK);
    s.ball(64, 46, 6, 21, 25, 20, k.plate).tube([[64, 10, 4, 1.6], [64, 26, 22, 5], [64, 44, 31, 6]], k.trim);
    s.tube([[64, 54, 28, 10], [64, 64, 42, 8.4], [64, 75, 48, 6], [64, 86, 45, 3], [64, 91, 42, 1]], k.trim).ball(64, 78, 32, 8, 6, 8, DARK);
    s.both((b) => b.tube([[54, 68, 33, 1.4], [59, 73, 42, 1.3]], INK).ball(60.5, 62, 47.5, 1.3, 1.8, 2, INK, 20));
    lamps(s, 64, 113, 14, g, k.eye);
  },
  // An old tortoise: a fortress for a back, and no hurry at all.
  trend: (s, k, g) => {
    s.ball(64, 68, -36, 63, 64, 34, k.steel);
    const cell = (x: number, y: number, r: number) => { const u = (x - 64) / 63, v = (y - 68) / 64, z = -36 + 34 * Math.sqrt(Math.max(0, 1 - u * u - v * v)), a = (Math.atan2(v, u) * 180) / Math.PI; s.slab(x, y, z - 0.5, r, r * 1.12, k.trim, a, [u * 0.8, v * 0.8], 2).slab(x, y, z + 1.4, r - 2.2, r * 1.12 - 2.2, k.plate, a, [u * 0.7, v * 0.7], 2.4); };
    for (let i = 0; i < 9; i++) { const a = ((-180 + i * 22.5) * Math.PI) / 180; cell(64 + Math.cos(a) * 52, 68 + Math.sin(a) * 53, 9.4); } // plates, ring by ring
    for (let i = 0; i < 6; i++) { const a = ((-170 + i * 32) * Math.PI) / 180; cell(64 + Math.cos(a) * 32, 66 + Math.sin(a) * 34, 9); }
    s.both((b) => {
      b.ball(23, 108, 0, 21, 19, 16, k.steel).slab(21, 98, 13, 18, 8, k.plate, -10, [-0.2, -0.3]).slab(21, 107, 14, 16, 2, k.trim, -10, [0, -0.3], 1.4).ball(18, 124, 10, 16, 12, 14, DARK);
      for (let i = 0; i < 3; i++) b.tube([[7 + i * 9.5, 120, 24, 3.4], [7 + i * 9.5, 128, 26, 1.6]], k.trim); // claws
      b.ball(46, 70, 20, 11, 13, 12, k.steel, -8).slab(49, 54, 38, 13, 5, k.plate, 14, [-0.1, -0.35]); // jowls, heavy brow
      b.ball(50, 63, 28, 9, 6, 9, INK, 8).ball(51, 64, 35, 6, 3, 3, k.eye, 10).slab(50, 60, 38, 8, 2, DARK, 10, [0, -0.2], 1.4); // half-closed
      b.tube([[41, 84, 24, 1.3], [52, 86, 38, 1.4], [64, 88, 45, 1.4]], INK).tube([[38, 78, 26, 1.1], [43, 76, 31, 1.1]], INK).tube([[37, 73, 26, 1.1], [42, 71, 31, 1.1]], INK);
    });
    s.slab(64, 116, 6, 26, 22, k.steel, 0, [0, -0.1]).ball(64, 100, 4, 22, 11, 18, DARK).ball(64, 66, 20, 24, 26, 20, k.steel).slab(64, 46, 34, 11, 6, k.trim, 0, [0, -0.35]);
    s.ball(64, 76, 32, 19, 13, 14, k.steel).ball(64, 73, 38, 12, 9, 10, k.plate).slab(64, 80, 45, 10, 5, k.plate, 0, [0, 0.1], 4).slab(64, 85, 46, 4, 3, k.plate, 45, [0, 0.1], 1.5).ball(59, 73, 47, 1.5, 1.5, 1.6, INK).ball(69, 73, 47, 1.5, 1.5, 1.6, INK).tube([[44, 84, 36, 1.3], [52, 88, 43, 1.4], [64, 90, 46, 1.4], [76, 88, 43, 1.4], [84, 84, 36, 1.3]], INK).ball(64, 94, 30, 15, 4.6, 10, k.steel); // beak
    lamps(s, 64, 113, 24, g, k.eye);
  },
  // A rocket pilot: half helmet, half engine.
  rocket: (s, k, g) => {
    s.both((b) => {
      b.tube([[17, 104, -14, 13], [17, 60, -14, 13], [17, 44, -14, 11], [17, 28, -14, 6], [17, 15, -14, 1.4]], k.steel); // boosters
      b.tube([[17, 44, -13, 11.7], [17, 28, -13, 6.6], [17, 15, -13, 1.6]], k.plate).slab(17, 74, 0, 13.4, 3, k.trim, 0, [0, -0.3], 1.4).slab(17, 50, -1, 12.4, 2, k.trim, 0, [0, -0.3], 1.4).slab(17, 62, -1, 4, 5.4, INK, 0, [0, 0], 1.4).slab(17, 62, 0.5, 2.4, 3.6, k.eye, 0, [0, 0], 1);
      b.tube([[4, 78, -18, 5], [-4, 104, -18, 3]], k.plate, 0.4).slab(17, 105, -4, 11, 5, DARK, 0, [0, 0.2]).tube([[17, 111, -8, 8], [17, 119, -8, 7], [17, 132, -8, 2.4]], HOT); // fins, fire
      b.slab(36, 104, 6, 12, 15, k.plate, -14, [-0.2, 0]).slab(35, 93, 11, 14, 4.4, k.trim, -14, [-0.05, -0.4]).slab(37, 107, 9, 7, 1, INK, -14, [0, 0], 0.9).slab(38, 112, 9, 6, 1, INK, -14, [0, 0], 0.9);
      b.ball(38, 54, 8, 8, 13, 10, k.trim).ball(35, 54, 12, 5, 8, 6, INK).ball(34, 54, 16, 2.4, 3.6, 2.6, k.eye).slab(47, 78, 20, 9, 8, k.steel, 24, [-0.4, 0.1]).tube([[42, 84, 22, 3], [36, 92, 14, 3], [36, 102, 4, 3]], DARK);
    });
    s.slab(64, 116, 2, 25, 24, k.steel, 0, [0, -0.1]).slab(64, 113, 8, 18, 11, k.plate, 0, [0, -0.15]).tube([[64, 82, -4, 15], [64, 96, -2, 17]], DARK);
    s.ball(64, 48, 6, 27, 32, 24, k.plate).tube([[64, 6, -6, 4], [64, 14, 12, 6], [64, 28, 30, 4.4]], k.trim, 1.2);
    s.both((b) => b.tube([[55, 18, 14, 1], [52, 30, 27, 1], [51, 38, 30, 1]], INK));
    s.slab(64, 54, 28, 22, 10, INK, 0, [0, -0.1], 4).slab(64, 54, 30, 18.6, 6.4, k.eye, 0, [0, 0], 6); // one wide visor
    s.both((b) => b.slab(51, 43, 31, 14, 3.6, k.trim, 12, [-0.1, -0.4], 1.6).tube([[45, 60, 34, 1.4], [54, 60, 35, 1.2]], INK));
    s.slab(64, 78, 28, 13, 10, k.steel, 0, [0, 0.05]); for (let i = 0; i < 4; i++) s.slab(64, 73 + i * 3.6, 31, 9, 1, INK, 0, [0, 0], 0.9);
    lamps(s, 64, 113, 14, g, k.eye);
  },
};

const made = new Map<string, Pixels>();
export function botPixels(kind: BotKind, greed: number): Pixels {
  const key = `${kind}${greed}`; let p = made.get(key);
  if (!p) {
    const l = LOOK[kind], s = new Sculpt(128, greed >= 5 ? '#ffe9a6' : l.rim), all = greed >= 5;
    BUILD[kind](s, { plate: all ? BLACK : l.plate, trim: greed >= 4 ? GOLD : STEEL, steel: all ? BLACK : greed <= 1 ? DARK : STEEL, eye: all ? HOT : l.eye }, greed);
    made.set(key, (p = s.render()));
  }
  return p;
}
