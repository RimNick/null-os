import type { BossId } from '../../core/boss/bosses';
import { Sculpt, type Material, type Pixels } from './sculpt';

/** The eight bosses, sculpted. 128 wide; the person faces you, cut off below the chest by the ground of their arena. */
const m = (ramp: string, tex?: Material['tex'], glow?: boolean): Material => ({ ramp: ramp.split(' '), tex, glow });
const hard = (ramp: string): Material => ({ ...m(ramp), shiny: true });
const BONE = hard('#3b352c #6d6350 #9d9176 #cbbf9f #ece4cc'), GOLD = hard('#3a2708 #7a5516 #b98526 #edca77 #fff0bd'), INK = m('#050706 #0b0f0d #141a17 #1e2622');
const RED = m('#7a1016 #ff3b3b #ffd0b0', undefined, true), AMBER = m('#a05a08 #ffb52e #fff3c4', undefined, true), VIOLET = m('#6a2fc0 #bd8aff #f6ecff', undefined, true), LIME = m('#4b8a18 #d6ff5a #fbffe0', undefined, true), ICE = m('#6b8aa0 #cfe9ff #ffffff', undefined, true);

const SCULPT: Record<BossId, () => Sculpt> = {
  bear: () => {
    const fur = m('#120c0e #24181b #3a262a #56383d #774e52 #9c6c6c', 'fur'), snout = m('#1d1214 #3c282a #63443f #8c6656 #b08a72', 'fur');
    const s = new Sculpt(128, '#ff8f8f');
    s.both((b) => {
      b.ball(24, 96, -8, 27, 34, 24, fur, 12).ball(12, 120, 2, 17, 30, 18, fur, 8); // shoulders, arms
      b.ball(36, 25, 2, 10, 10, 6, fur).ball(37, 26, 6, 6, 6, 4, snout); // ears
      b.ball(40, 58, 12, 15, 17, 14, fur, -14); // cheeks
      b.ball(48, 41, 30, 13, 5.5, 8, fur, 20); // brow
      b.ball(48.5, 47, 33.5, 4, 2.8, 4, RED, 16);
      b.ball(55, 63, 40, 10, 8, 9, snout); // lips
      b.tube([[56, 69, 47, 2.6], [55.5, 74, 48, 1.8], [56, 79, 47, 0.7]], BONE); // fangs
      b.tube([[57, 92, 40, 1.9], [57.5, 88, 41, 1.4], [58, 84, 41, 0.6]], BONE);
      for (let i = 0; i < 4; i++) b.tube([[4 + i * 7, 116, 22, 2.6], [5 + i * 7, 122, 25, 2.2], [7 + i * 7, 128, 25, 1]], BONE);
    });
    s.ball(64, 110, -4, 34, 40, 22, fur).ball(64, 48, 10, 29, 28, 20, fur).ball(64, 56, 34, 10, 14, 10, snout);
    s.ball(64, 80, 24, 15, 13, 12, m('#10070a #24090f #4a141c')).ball(64, 86, 32, 8, 5, 5, m('#4a141c #8a2c36 #c0525a'));
    s.ball(64, 93, 30, 14, 7, 10, snout).ball(64, 56, 46, 7, 4.6, 5, INK);
    s.both((b) => b.px(28, 50, 's___/ss__/_ss_/__ss/___s', { s: '#c98484' }));
    return s;
  },
  bull: () => {
    const hide = m('#140d06 #2a1a0c #452b13 #66421d #8c602c #b58543', 'fur'), face = m('#1a1008 #38220f #5a3a1a #80582a #a87c42'), nose = m('#1c0f0c #3a201a #5e3a30 #85594a');
    const s = new Sculpt(128, '#ffe08a');
    s.both((b) => {
      b.ball(22, 100, -6, 30, 34, 24, hide, 16).ball(40, 78, -4, 22, 24, 18, hide);
      b.tube([[46, 38, 12, 8], [28, 36, 12, 8], [12, 26, 14, 6.5], [6, 10, 20, 4], [12, 0, 26, 1.4]], BONE); // horns
      b.tube([[11, 25, 14.6, 6.6], [6.5, 12, 19.6, 4.6], [12, 0, 26, 1.6]], GOLD);
      b.ball(34, 50, 8, 13, 5.5, 5, hide, 14); // ears
      b.ball(49, 47, 24, 10, 6, 9, face, 24).ball(49.5, 53, 28.5, 4, 2.8, 4, AMBER, 20);
      b.ball(55, 88, 40, 11, 10, 9, nose).ball(56, 87, 47.5, 4, 3.2, 3, INK, -20); // nostrils
    });
    s.ball(64, 112, 0, 32, 36, 24, hide).ball(64, 46, 10, 21, 18, 16, face).ball(64, 66, 18, 17, 24, 16, face);
    s.ball(64, 40, 24, 11, 9, 8, hide).ball(64, 33, 22, 13, 8, 8, hide).ball(64, 98, 36, 13, 7, 8, nose).ball(64, 97.5, 44, 9, 1.4, 2, INK);
    s.tube([[57, 93, 50, 1.7], [55, 101, 52, 1.9], [64, 109, 53, 2], [73, 101, 52, 1.9], [71, 93, 50, 1.7]], GOLD);
    return s;
  },
  whale: () => {
    const back = m('#070d12 #0f1c26 #1a3040 #2a4a5e #44697d #7597a6'), belly = m('#2b3a42 #55676f #83959b #b1c0c2 #dbe6e4', 'groove');
    const s = new Sculpt(128, '#d8f3ff');
    s.tube([[34, 140, -10, 34], [44, 104, -2, 36], [60, 66, 6, 32], [76, 36, 10, 24], [88, 16, 12, 13], [94, 8, 12, 6]], back);
    s.tube([[58, 138, 12, 25], [66, 104, 18, 26], [79, 70, 20, 22], [90, 42, 19, 14], [97, 20, 17, 7]], belly);
    s.tube([[50, 72, 30, 2], [66, 52, 33, 2.4], [82, 30, 29, 2.2], [95, 14, 22, 1.6]], INK); // the mouth
    s.ball(47, 74, 33, 8, 6.4, 6, back, -34).ball(47.5, 75.5, 38.5, 4.6, 3.2, 3, ICE, -34).ball(48, 75.5, 41.6, 1.5, 1.8, 2, INK).tube([[39, 76, 38, 1.6], [45, 70, 41, 2], [53, 67, 40, 1.6]], back);
    s.tube([[30, 96, 28, 9], [14, 100, 34, 9], [2, 114, 36, 6], [-4, 128, 36, 2]], back, 0.5).tube([[88, 104, 22, 8], [106, 106, 22, 8], [120, 118, 22, 5], [126, 132, 22, 2]], back, 0.5);
    for (const [x, y, r] of [[80, 20, 2.4], [72, 26, 2], [86, 14, 1.8], [66, 38, 2.2], [57, 52, 1.8], [75, 34, 1.6]] as const) s.ball(x, y, 34 - Math.abs(72 - x) * 0.25, r, r, r, belly);
    return s;
  },
  phantom: () => {
    const cape = m('#08060f #140f24 #211839 #342656 #4d3a7c #7358ad', 'cloth'), lining = m('#2b0f3f #55207a #8a3fc4 #bd8aff', 'cloth'), mask = hard('#4a4458 #827b96 #b8b2c8 #e4dff0 #ffffff');
    const s = new Sculpt(128, '#d9b8ff');
    s.both((b) => {
      b.tube([[58, 92, 2, 14], [36, 96, 0, 18], [18, 112, -2, 18], [8, 134, -2, 20]], cape);
      b.tube([[56, 94, 14, 6], [40, 76, 6, 9], [27, 50, -4, 9], [19, 24, -10, 5], [16, 12, -12, 1.5]], cape, 0.5); // the collar
      b.tube([[56, 92, 17, 4], [44, 76, 11, 6], [33, 54, 2, 6], [25, 32, -5, 2.6]], lining, 0.5);
      b.ball(54, 52, 25, 7.5, 5.4, 4, INK, 18).ball(54.5, 52.5, 29, 3.4, 2.4, 2, VIOLET, 14);
      b.ball(56, 45, 29, 8, 2.2, 3, mask, 20);
      b.tube([[22, 108, 30, 5], [30, 98, 38, 4], [37, 90, 42, 3]], INK);
      for (let i = 0; i < 4; i++) b.tube([[34 + i * 3, 92 - i, 42, 2], [37 + i * 4, 84 + i * 2, 45, 1.7], [42 + i * 3.6, 84 + i * 3, 47, 1.2]], mask);
    });
    s.ball(64, 122, 0, 34, 40, 18, cape).ball(64, 48, 4, 24, 28, 16, INK).ball(64, 52, 12, 18, 25, 15, mask).ball(64, 58, 27, 3, 8, 4, mask);
    s.tube([[54, 68, 24, 1], [60, 71, 27, 1.4], [68, 70, 27, 1.4], [76, 64, 23, 1]], INK);
    s.ball(64, 24, 8, 25, 5, 18, INK).ball(64, 10, 6, 17, 17, 13, INK).ball(64, 19, 8, 17.6, 3.6, 14, lining);
    s.px(72, 36, 'k___/_k__/kk__/_kk_/__k_/__kk/___k', { k: '#3a3350' });
    s.both((b) => b.tube([[14, 128, 10, 5], [8, 116, 14, 3], [12, 104, 14, 1]], lining));
    return s;
  },
  mirage: () => {
    // A chameleon: one eye on each story, and neither agrees with the other.
    const skin = m('#062422 #0d3f3b #17625a #2a8d80 #55bfae #a4efe0', 'scale'), pale = m('#23423a #4a7a6a #82b39c #bfe0c6 #f0f8e0', 'groove'), stripe = m('#4a2a10 #8a5420 #cc8a3a #f2c274', 'scale'), lid = m('#0d3f3b #1f7a6c #46b3a0 #8be0d0 #d6fff4');
    const s = new Sculpt(128, '#d6fff4');
    s.both((b) => {
      b.ball(28, 108, -4, 24, 26, 18, skin, 20).tube([[20, 100, 6, 9], [14, 116, 18, 7.5], [26, 126, 26, 6]], skin);
      b.ball(46, 62, 16, 16, 15, 14, skin, -18); // cheeks
      b.tube([[52, 30, 14, 5], [42, 36, 17, 4.4], [32, 42, 16, 2]], stripe); // brow ridge
      b.tube([[40, 100, 12, 2.6], [32, 112, 12, 3], [30, 126, 10, 3]], stripe);
    });
    s.ball(64, 118, 0, 30, 34, 18, skin).tube([[64, 74, 4, 19], [64, 100, 2, 22]], skin).ball(64, 112, 10, 18, 34, 14, pale).ball(64, 58, 12, 25, 24, 18, skin);
    s.tube([[64, 44, 14, 13], [64, 26, 4, 12], [66, 10, -8, 7], [68, 2, -14, 2.5]], skin); // the casque
    s.tube([[64, 48, 28, 2.6], [64, 30, 16, 3], [66, 12, 0, 2.4], [68, 1, -10, 1.2]], stripe);
    s.ball(64, 73, 26, 21, 9, 12, skin).ball(64, 82, 24, 19, 7, 11, pale).tube([[43, 72, 32, 1.2], [53, 79, 38, 1.3], [64, 80.5, 39, 1.3], [75, 79, 38, 1.3], [86, 70, 32, 1.2]], INK);
    s.both((b) => b.ball(60, 67, 38, 1.5, 1.1, 1.4, INK));
    // Turret eyes, one looking up and out, the other down.
    for (const [x, y, dx, dy] of [[38, 54, -5, -5], [90, 54, 4, 6]] as const) {
      s.ball(x, y, 24, 13, 13, 12, lid).ball(x + dx * 0.6, y + dy * 0.6, 32, 9, 9, 8, lid).ball(x + dx, y + dy, 37, 5.6, 5.6, 5, AMBER).ball(x + dx * 1.25, y + dy * 1.25, 43, 1.8, 3.4, 2, INK);
    }
    s.both((b) => { for (let i = 0; i < 5; i++) b.ball(60 - i * 1.2, 96 + i * 7, 24 - i, 1.4, 1.4, 2, stripe); });
    return s;
  },
  hydra: () => {
    const scale = m('#04140e #0a2a1c #12452e #1f6b47 #38986a #7bd6a6', 'scale'), belly = m('#1f3018 #45602c #789246 #b0c46c #dfe9a4', 'groove'), maw = m('#1d060a #46101a #7a2430');
    const s = new Sculpt(128, '#c8ffe0');
    /** One head, looking `d` (-1 left, 0 at you, 1 right). */
    const head = (x: number, y: number, z: number, k: number, d: number) => {
      const at = (dx: number, dy: number, dz: number, r: number): Point => [x + dx * k + d * dz * 0.45 * k, y + dy * k, z + dz * k, r * k];
      type P = Point; const ball = (dx: number, dy: number, dz: number, rx: number, ry: number, rz: number, mm: Material, rot = 0) => { const p: P = at(dx, dy, dz, 1); s.ball(p[0], p[1], p[2], rx * k, ry * k, rz * k, mm, rot); };
      for (const q of [-1, 1]) {
        s.tube([at(q * 9, -8, -2, 4), at(q * 17, -17, -8, 3), at(q * 20, -28, -10, 1)], BONE);
        s.tube([at(q * 13, 0, -6, 3), at(q * 24, -3, -10, 2), at(q * 30, 4, -12, 0.8)], scale); s.tube([at(q * 12, 5, -6, 3), at(q * 22, 8, -10, 2), at(q * 26, 15, -12, 0.8)], scale);
        ball(q * 8, -4, 9, 6, 3.4, 6, scale, q * 24); ball(q * 8, -0.5, 12, 3, 2.1, 3, LIME, q * 20);
        s.tube([at(q * 6, 12, 22, 1.8), at(q * 6, 18, 23, 1.2), at(q * 6, 22, 22, 0.5)], BONE);
        s.tube([at(q * 7, 27, 18, 1.4), at(q * 7, 22, 19, 0.6)], BONE);
        ball(q * 3.4, 5, 26, 1.3, 1, 1.4, INK);
      }
      ball(0, 0, 0, 15, 13, 14, scale); ball(0, 7, 14, 10, 7, 12, scale); ball(0, 18, 6, 10, 10, 10, maw); ball(0, 28, 8, 9, 5, 12, belly);
      s.tube([at(0, 20, 14, 2), at(1, 26, 22, 1.8), at(-3, 33, 25, 0.8)], m('#7a1024 #c8324a #ff8a8a'));
    };
    s.tube([[52, 130, -14, 15], [36, 104, -14, 12], [22, 82, -12, 10], [24, 60, -8, 10], [27, 50, -4, 9]], scale);
    s.tube([[76, 130, -14, 15], [92, 106, -14, 12], [107, 86, -12, 10], [104, 66, -8, 10], [101, 58, -4, 9]], scale);
    s.tube([[64, 136, 0, 22], [64, 108, 4, 17], [62, 80, 0, 14], [64, 52, 2, 12], [64, 36, 8, 11]], scale);
    s.tube([[64, 136, 14, 14], [64, 108, 14, 11], [62, 82, 9, 9], [64, 62, 9, 8]], belly);
    head(25, 48, 6, 0.86, -0.7); head(103, 56, 6, 0.86, 0.7); head(64, 30, 18, 1.1, 0);
    return s;
  },
  swan: () => {
    const plume = m('#050708 #0c1113 #171e21 #262f33 #3c484d #64747a', 'feather'), beak = hard('#4a0d12 #8c1c22 #d8383a #ff8a70');
    const s = new Sculpt(128, '#ffffff');
    s.both((b) => {
      for (let i = 0; i < 9; i++) { const a = (-8 - i * 11.5) * (Math.PI / 180), len = 66 - Math.abs(i - 2) * 4.5, x = 46, y = 84, ex = x + Math.sin(a) * len, ey = y - Math.cos(a) * len; b.tube([[x, y, -20 + i * 1.6, 7], [(x + ex) / 2 - 3, (y + ey) / 2 - 2, -20 + i * 1.6, 6.4], [ex, ey, -22 + i * 1.6, 2]], plume, 0.35); }
      for (let i = 0; i < 6; i++) { const a = (-16 - i * 16) * (Math.PI / 180), len = 38 - i * 1.5, x = 46, y = 88; b.tube([[x, y, -2 + i, 6], [x + Math.sin(a) * len * 0.6, y - Math.cos(a) * len * 0.6, -2 + i, 5.4], [x + Math.sin(a) * len, y - Math.cos(a) * len, -4 + i, 1.8]], plume, 0.4); }
      b.ball(42, 104, 2, 20, 16, 14, plume, -24);
    });
    s.ball(64, 110, 4, 34, 22, 20, plume);
    s.tube([[62, 106, 20, 13], [48, 88, 22, 9.5], [46, 68, 22, 7.4], [58, 52, 22, 6.6], [70, 40, 22, 6.4], [68, 26, 23, 6.6], [60, 21, 24, 7]], plume);
    s.ball(57, 21, 26, 10, 8.4, 8, plume, -14).ball(47.5, 23, 28, 5.5, 5, 5, INK).tube([[46, 23, 30, 4.4], [38, 27, 31, 3.4], [29, 33, 31, 1.6]], beak).ball(46, 18.5, 31, 3.4, 3, 3, beak);
    s.ball(55, 19.5, 34, 2.6, 2, 2, RED);
    for (const [x, y, h] of [[56, 13, 8], [62, 11, 11], [68, 14, 8]] as const) s.tube([[x, y, 28, 2], [x + 1, y - h, 27, 0.8]], ICE);
    s.tube([[54, 14, 30, 1.8], [62, 13, 32, 1.8], [70, 17, 30, 1.8]], m('#4c5b62 #93a5ad #d5e3e8 #ffffff'));
    return s;
  },
  // Kevin: a gaunt man behind a desk. Black suit, heavy dark glasses, a high wave of white hair, a pointed beard, gloved hands folded.
  kevin: () => {
    const skin = m('#0f1f17 #1d3a29 #33583d #527c55 #7ba176 #a9c79c'), hair = m('#4a5650 #7d8b84 #b0bdb5 #dbe4dc #f8fcf6', 'fur'), beard = m('#0b0f0d #1a211d #2f3933 #4b5850', 'fur');
    const suit = m('#030404 #090b0b #121616 #1e2424 #303938 #465250'), lapel = m('#050606 #101413 #1d2322 #303938 #4b5755'), shirt = m('#08130d #10261a #1a3a28 #275239'), tie = hard('#1f4a1a #3f8a34 #7ccc5a #baff86 #ecffd9'), glove = hard('#040505 #0e1211 #1c2321 #35403d #64736e');
    const s = new Sculpt(128, '#baff86');
    s.both((b) => {
      b.tube([[52, 86, 2, 9], [30, 91, 0, 10], [12, 100, -2, 10]], suit).ball(16, 118, 0, 15, 26, 14, suit, 6).ball(34, 112, 2, 22, 24, 14, suit); // wide, straight shoulders
      b.ball(44, 55, 4, 3.6, 8, 4, skin, -6); // ears
      b.ball(52.5, 62, 19, 4.4, 7.5, 5, skin, 24); // high cheekbones
      b.tube([[51, 80, 18, 3.2], [55, 87, 24, 3.4], [61, 94, 27, 2]], shirt, 0.7); // collar
      b.tube([[47, 80, 14, 3.4], [43, 91, 23, 5.4], [50, 106, 28, 5.6], [61, 124, 30, 3]], lapel, 0.5).tube([[43, 91, 24, 4.4], [34, 87, 23, 2.4], [29, 83, 21, 0.9]], lapel, 0.5); // peaked lapels
      b.tube([[46, 44, 14, 3.4], [45, 52, 10, 2.4]], beard); // dark at the sides
    });
    s.ball(64, 116, 0, 32, 34, 14, suit).ball(64, 100, 6, 17, 24, 14, shirt).ball(64, 80, 4, 10, 14, 11, skin);
    s.ball(64, 50, 8, 19.5, 26, 19, skin).ball(64, 70, 14, 13, 11, 12, skin).tube([[64, 50, 27, 2.4], [64, 58, 30, 3], [64, 62, 31, 3.6]], skin); // a long, narrow face and nose
    s.tube([[57, 76, 24, 1.8], [64, 81, 26, 4], [64, 88, 24, 2.4], [64, 93, 23, 0.8]], beard).tube([[71, 76, 24, 1.8], [64, 81, 26, 4]], beard);
    // The hair: a high white wave that breaks to one side.
    s.ball(65, 27, 5, 20.5, 11, 17, hair);
    for (let i = 0; i < 6; i++) s.tube([[46 + i * 5.6, 37 - i * 0.7, 21 - Math.abs(i - 3), 2.8], [47 + i * 5.8, 24 - Math.sin(i * 0.6) * 5, 25 - i, 5], [60 + i * 5, 14 - Math.sin(i * 0.6) * 2 + i * 1.3, 18 - i, 4.6], [74 + i * 3.4, 14 + i * 3.4, 10, 1.6]], hair);
    // Heavy glasses with swept-up corners. A green line of prices is mirrored in them.
    s.px(42, 45, [
      'kk________________________________________kk', 'kkkkkkkkkkkkkkkkkkk______kkkkkkkkkkkkkkkkkkk', '_kkffffffffffffffkkkkkkkkkkffffffffffffffkk_', '__kwwggggggggggggkk______kkwwggggggggggggk__', '__kwggggggggggggnkk______kkwgggggggggggngk__',
      '__kggggggggnggnngk________kggggggngggnnggk__', '__kgggnggnnnnngggk________kgggnnnnnnngggggk_', '__kkggnnnggggggggk________kggnnggggnggggkk__', '___kknggggggggggkk________kknggggggggggkk___', '____kkkkkkkkkkkkk__________kkkkkkkkkkkkk____'].join('/'),
      { k: '#020303', f: '#2b3532', g: '#0a120e', w: '#cfe0d6', n: '#7ccc5a' });
    s.px(57, 73, 'd___________d/_ddddddddddd_', { d: '#0d1a13' }); // a thin, flat mouth
    s.ball(64, 95, 28, 3.6, 3.4, 4, tie).tube([[64, 98, 27, 2.2], [64, 108, 29, 3.8]], tie, 0.5);
    s.px(34, 101, '__g__/_ggG_/_ggG_/_ggG_/__G__', { g: '#edca77', G: '#a97f2c' }); // a gold candle on the lapel
    // Gloved hands folded on the desk.
    s.both((b) => b.tube([[8, 122, 12, 11], [30, 119, 30, 9], [46, 114, 40, 7.4]], suit).tube([[45, 114, 40, 7.2], [49, 113, 42, 6.6]], m('#5d6a62 #9aa89f #d5dfd6 #f6faf4')));
    s.ball(56, 112, 44, 9, 8, 8, glove).ball(72, 112, 44, 9, 8, 8, glove);
    for (let i = 0; i < 4; i++) s.tube([[72, 105.5 + i * 4.2, 51, 2.5], [64, 104.5 + i * 4.2, 55, 2.5], [56, 106 + i * 4.2, 52, 2.3]], glove);
    s.tube([[54, 105, 50, 2.8], [62, 100.5, 53, 2.6], [67, 101, 52, 2.2]], glove);
    return s;
  },
};

type Point = [number, number, number, number];
const made = new Map<BossId, Pixels>();
export const bossPixels = (id: BossId): Pixels => { let p = made.get(id); if (!p) made.set(id, (p = SCULPT[id]().render())); return p; };
/** Where the face is, for a portrait: centre and width, on the 128 grid. */
export const BOSS_FACE: Record<BossId, [x: number, y: number, w: number]> = { bear: [64, 54, 72], bull: [64, 56, 84], whale: [68, 52, 84], phantom: [64, 44, 70], mirage: [64, 52, 82], hydra: [64, 42, 70], swan: [56, 34, 62], kevin: [64, 50, 66] };
