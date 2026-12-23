import type { EntryRule } from '../../core/workshop/strategy';
import { Sculpt, type Material, type Pixels } from '../boss/sculpt';

/**
 * The five bots, sculpted like the bosses: a hound that chases, a diver, a falcon, a tortoise and a rocket pilot.
 * Greed changes the metal: plain steel, then gold trim (Greedy), then black and gold (All in). Provisional art.
 */
export type BotKind = EntryRule['kind'];
const m = (ramp: string, tex?: Material['tex'], glow?: boolean): Material => ({ ramp: ramp.split(' '), tex, glow });
const STEEL = m('#0c1110 #1c2523 #33403d #566662 #8a9b96 #c9d6d1', 'metal'), DARK = m('#060908 #0e1413 #1a2321 #2a3633 #40504c', 'metal'), INK = m('#030504 #080c0b #101615 #18201e');
const GOLD = m('#2c1c05 #6b480f #ad7a20 #e6bb57 #ffe9a6 #fffbe0', 'metal'), BLACK = m('#050505 #0f0e10 #1b1a1e #2b292f #46434c #77727f', 'metal'), HOT = m('#c2410c #ff9a3d #fff0c4', undefined, true);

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

const BUILD: Record<BotKind, (s: Sculpt, k: Kit, greed: number) => void> = {
  // A hound: ears back, jaw forward, already running.
  momentum: (s, k, g) => {
    s.both((b) => {
      b.slab(20, 100, -2, 17, 24, k.plate, 14, [-0.35, -0.15]).slab(17, 84, 4, 15, 5, k.trim, 14, [-0.2, -0.5]).ball(12, 122, 0, 10, 16, 10, k.steel); // shoulders
      b.tube([[34, 90, -10, 4], [26, 66, -14, 4], [15, 52, -18, 4.5]], k.steel).ball(14, 50, -14, 4.6, 3, 4, HOT, -30); // exhausts
      b.tube([[47, 40, 6, 8], [38, 24, 0, 7], [28, 8, -8, 4], [22, -2, -12, 1]], k.plate, 0.6).tube([[46, 36, 12, 4], [38, 22, 6, 3.6], [30, 9, -3, 1.4]], INK, 0.6); // ears
      b.slab(45, 60, 14, 11, 15, k.plate, 18, [-0.6, 0.1]).slab(39, 72, 12, 8, 9, k.steel, 28, [-0.7, 0.2]); // cheeks
      b.slab(52, 41, 25, 13, 5, k.plate, 24, [-0.15, -0.4]).slab(51, 50, 25, 9, 3.4, INK, 22, [0, 0], 1.4).slab(51.5, 50, 26, 7, 1.8, k.eye, 22, [0, 0], 1);
      b.ball(58, 74, 47, 2.6, 2, 2, INK, 20); // nostril
      b.tube([[50, 84, 38, 2.4], [50, 90, 39, 1.6], [51, 95, 38, 0.6]], k.trim).tube([[56, 85, 43, 1.8], [56, 90, 44, 1.2], [57, 93, 43, 0.5]], k.trim); // fangs
    });
    s.slab(64, 112, 4, 27, 26, k.steel, 0, [0, -0.1]).slab(64, 106, 9, 20, 12, k.plate, 0, [0, -0.25]).tube([[64, 84, -2, 15], [64, 96, 0, 17]], DARK);
    s.slab(64, 32, 16, 9, 13, k.trim, 0, [0, -0.45]).slab(64, 60, 28, 11, 17, k.plate, 0, [0, -0.35]).slab(64, 77, 38, 11, 9, k.plate, 0, [0, -0.05]).slab(64, 70, 44, 6, 4, k.steel, 0, [0, -0.5]).slab(64, 88, 30, 13, 5, DARK, 0, [0, 0.3]).slab(64, 95, 30, 10, 4, k.steel, 0, [0, 0.2]);
    lamps(s, 64, 113, 14, g, k.eye);
  },
  // A deep diver: a riveted dome with something looking out of it.
  dip: (s, k, g) => {
    s.both((b) => {
      b.ball(18, 100, -4, 22, 22, 18, k.plate).ball(14, 122, 2, 15, 18, 14, DARK).tube([[2, 106, 13, 3], [18, 112, 17, 3], [34, 106, 12, 3]], k.trim);
      b.tube([[28, 58, 8, 7], [10, 60, 2, 6], [2, 78, 2, 6], [10, 96, 8, 6], [30, 104, 14, 5]], DARK).ball(28, 52, 12, 9, 11, 8, k.trim).ball(25, 52, 18, 5.5, 7, 4, INK); // hoses, side ports
      for (let i = 0; i < 5; i++) b.tube([[12 - i * 2.4, 62 + i * 6, 5, 6.8], [12 - i * 2.4, 63 + i * 6, 5, 6.8]], k.steel, 0.9);
    });
    s.slab(64, 118, 2, 32, 24, k.plate, 0, [0, -0.2]).ball(64, 90, 6, 40, 12, 24, k.trim).ball(64, 86, 10, 34, 9, 22, k.steel).ball(64, 48, 4, 37, 38, 28, k.plate);
    s.tube([[64, 9, 8, 6], [64, 22, 26, 6], [64, 32, 32, 5]], k.trim).ball(64, 8, 6, 9, 6, 8, k.steel); // crest and valve
    s.ball(64, 56, 20, 26, 26, 14, k.trim).ball(64, 56, 27, 21, 21, 10, INK);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; s.ball(64 + Math.cos(a) * 23.4, 56 + Math.sin(a) * 23.4, 28, 2, 2, 2.4, k.steel); }
    s.both((b) => b.ball(55, 56, 37, 5.6, 4.4, 2, k.eye, 14).tube([[46, 47, 38, 1.2], [54, 49, 40, 1.6], [61, 53, 40, 1.2]], DARK));
    s.tube([[55, 68, 36, 1], [64, 70, 38, 1.2], [73, 68, 36, 1]], k.eye).tube([[46, 44, 37, 1.3], [51, 40, 37, 1.3], [57, 38, 38, 1]], m('#7fb6d6 #d8f2ff'));
    lamps(s, 64, 110, 22, g, k.eye);
  },
  // A falcon in armour: blades for wings, eyes on the high.
  breakout: (s, k, g) => {
    s.both((b) => {
      for (let i = 0; i < 6; i++) { const a = -100 - i * 16, r = (a * Math.PI) / 180, x0 = 34, y0 = 92, len = 86 - i * 9; // wing blades
        b.tube([[x0, y0, -20 - i, 7], [x0 + Math.cos(r) * len * 0.55, y0 + Math.sin(r) * len * 0.6, -22 - i, 6.4], [x0 + Math.cos(r) * len * 0.72 - 3, y0 + Math.sin(r) * len, -24 - i, 1]], i % 2 ? k.steel : k.plate, 0.45); }
      b.slab(27, 98, 2, 14, 18, k.plate, 24, [-0.4, -0.3]).slab(24, 86, 8, 15, 5, k.trim, 24, [-0.2, -0.6]).slab(20, 120, -2, 10, 14, DARK, 8);
      b.tube([[52, 34, 6, 7], [42, 22, 0, 5], [30, 16, -8, 1.4]], k.steel, 0.6).tube([[56, 28, 8, 6], [50, 13, 2, 4.4], [42, 2, -6, 1.2]], k.plate, 0.6); // swept feathers
      b.slab(48, 58, 14, 9, 15, k.plate, 12, [-0.6, 0.1]).slab(53, 45, 27, 12, 4.4, k.trim, 26, [-0.1, -0.5]).slab(52, 53, 26, 7.5, 3.6, INK, 24, [0, 0], 1.4).ball(53, 53, 28, 5, 2.4, 3, k.eye, 24);
    });
    s.slab(64, 112, 2, 27, 28, k.steel, 0, [0, -0.1]).slab(64, 106, 9, 19, 18, k.plate, 0, [0, -0.35]).tube([[64, 76, -2, 13], [64, 92, 0, 15]], DARK);
    s.ball(64, 46, 6, 21, 25, 20, k.plate).tube([[64, 14, 8, 2], [64, 28, 24, 5], [64, 44, 29, 6]], k.trim);
    s.tube([[64, 55, 28, 9], [64, 65, 42, 7.4], [64, 76, 47, 5], [64, 87, 42, 1.2]], k.trim).tube([[55, 68, 31, 1.2], [60, 73, 40, 1.1]], INK).tube([[73, 68, 31, 1.2], [68, 73, 40, 1.1]], INK); // hooked beak
    lamps(s, 64, 110, 14, g, k.eye);
  },
  // An old tortoise: a fortress for a back, and no hurry at all.
  trend: (s, k, g) => {
    s.ball(64, 66, -34, 62, 60, 34, k.plate);
    const cell = (x: number, y: number, r: number) => { const d = Math.hypot((x - 64) / 62, (y - 66) / 60), z = -34 + 34 * Math.sqrt(Math.max(0, 1 - d * d)); s.slab(x, y, z, r, r, k.trim, 45, [(x - 64) / 62, (y - 66) / 60], 2).slab(x, y, z + 1.6, r - 2.6, r - 2.6, k.plate, 45, [(x - 64) / 70, (y - 66) / 68], 2); };
    for (const [x, y, r] of [[64, 17, 9], [40, 23, 8.5], [88, 23, 8.5], [21, 41, 8], [107, 41, 8], [11, 64, 7], [117, 64, 7], [44, 41, 8], [84, 41, 8], [27, 62, 8], [101, 62, 8]] as const) cell(x, y, r);
    s.both((b) => {
      b.ball(24, 106, 2, 20, 18, 16, k.steel).slab(23, 98, 12, 17, 9, k.plate, -10, [-0.3, -0.5]).ball(18, 124, 10, 15, 12, 14, DARK);
      for (let i = 0; i < 3; i++) b.tube([[8 + i * 9, 122, 24, 3], [8 + i * 9, 129, 26, 1.4]], k.trim); // claws
      b.ball(47, 66, 24, 9, 12, 10, k.steel, -10).slab(51, 53, 36, 11, 5, k.plate, 8, [-0.2, -0.5]); // jowls, heavy brow
      b.slab(51, 60, 34, 7.4, 4, INK, 4, [0, 0], 1.5).slab(51, 61, 35.6, 5.4, 2, k.eye, 4, [0, 0], 1); // half-closed
      b.tube([[40, 82, 24, 1.4], [50, 85, 36, 1.4], [64, 82, 44, 1.4]], INK);
    });
    s.slab(64, 116, 6, 28, 22, k.steel, 0, [0, -0.15]).ball(64, 96, 6, 22, 12, 18, DARK).ball(64, 62, 20, 23, 24, 20, k.steel).slab(64, 45, 32, 12, 7, k.trim, 0, [0, -0.6]);
    s.slab(64, 70, 42, 9, 11, k.plate, 0, [0, -0.15]).slab(64, 83, 40, 5, 4, k.plate, 0, [0, 0.3]).ball(60, 72, 45, 1.3, 1.3, 1.5, INK).ball(68, 72, 45, 1.3, 1.3, 1.5, INK).slab(64, 91, 32, 13, 4, k.steel, 0, [0, 0.3]);
    lamps(s, 64, 110, 24, g, k.eye);
  },
  // A rocket pilot: half helmet, half engine.
  rocket: (s, k, g) => {
    s.both((b) => {
      b.tube([[17, 104, -14, 13], [17, 60, -14, 13], [17, 44, -14, 11], [17, 30, -14, 6], [17, 20, -14, 1.4]], k.steel); // boosters
      b.tube([[17, 43, -13, 11.6], [17, 30, -13, 6.6], [17, 20, -13, 1.6]], k.plate).slab(17, 72, 0, 13, 3, k.trim, 0, [0, -0.3], 1.4).slab(17, 62, -1, 4, 5, INK, 0, [0, 0], 1.4).slab(17, 62, 0.5, 2.4, 3.2, k.eye, 0, [0, 0], 1);
      b.tube([[4, 80, -18, 4], [-3, 100, -18, 3]], k.plate, 0.4).slab(17, 106, -6, 10, 5, DARK, 0, [0, 0.3]).tube([[17, 111, -8, 7], [17, 120, -8, 6], [17, 131, -8, 2]], HOT); // fins, fire
      b.slab(34, 98, 6, 13, 15, k.plate, -16, [-0.3, -0.35]).slab(34, 88, 11, 13, 4, k.trim, -16, [-0.1, -0.7]);
      b.ball(39, 54, 8, 8, 12, 10, k.trim).ball(36, 54, 12, 5, 8, 6, INK).slab(47, 76, 20, 8, 7, k.steel, 24, [-0.5, 0.2]);
    });
    s.slab(64, 114, 2, 27, 24, k.steel, 0, [0, -0.1]).slab(64, 104, 8, 20, 9, k.plate, 0, [0, -0.35]).tube([[64, 80, -2, 15], [64, 94, 0, 17]], DARK);
    s.ball(64, 48, 6, 27, 31, 24, k.plate).tube([[64, 8, -4, 3], [64, 16, 14, 4.5], [64, 30, 28, 4]], k.trim, 1.2).slab(64, 10, 0, 2.4, 11, k.trim, 0, [0, -0.4], 1.4);
    s.slab(64, 53, 27, 21, 9.5, INK, 0, [0, -0.1], 3).slab(64, 53, 28.5, 18, 6.4, k.eye, 0, [0, -0.1], 5); // one wide visor
    s.both((b) => b.slab(50, 42, 27, 13, 3, k.trim, 12, [-0.2, -0.6], 1.4));
    s.slab(64, 76, 26, 12, 9, k.steel, 0, [0, 0.15]); for (let i = 0; i < 4; i++) s.slab(64, 71 + i * 3.4, 29, 8, 0.9, INK, 0, [0, 0], 0.8);
    s.px(52, 49, '__ww/_ww_/ww__', { w: '#ffffff' }, true);
    lamps(s, 64, 112, 14, g, k.eye);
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
