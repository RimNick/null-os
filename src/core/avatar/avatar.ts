/**
 * Avatars (0.3.34): a look is a small set of part ids and colours. It travels as one short text code, and every client
 * draws it from its own artwork, so players never upload images and nothing needs moderating.
 */
import { Pen, ramp, SIZE, skinRamp, type Ramp } from './pen';
import { BEARDS, BROWS, EYES, FACES, MARKS, MOUTHS, type Part } from './parts-face';
import { GLASSES, HAIR, HATS, MASKS } from './parts-wear';
import { AURAS, BACKGROUNDS, FRAMES, NECKS, OUTFITS } from './parts-body';
import { LOOT_PARTS } from './parts-loot';
import { LIVE_PARTS } from './parts-live';
import { MORE_PARTS } from './parts-more';
import { BORDER_PARTS } from './borders';
import { FX } from './live';
import type { Unlock } from './unlocks';

export type Swatch = { id: string; name: string; color: string; u?: Unlock };
export const SKINS: Swatch[] = [
  { id: 'terminal', name: 'Terminal', color: '#5a7d50' },
  { id: 'porcelain', name: 'Porcelain', color: '#f0cfb8' }, { id: 'ivory', name: 'Ivory', color: '#e8bd9b' }, { id: 'peach', name: 'Peach', color: '#dba57f' },
  { id: 'honey', name: 'Honey', color: '#cc9265' }, { id: 'tan', name: 'Tan', color: '#b87c50' }, { id: 'olive', name: 'Olive', color: '#a5794f' },
  { id: 'caramel', name: 'Caramel', color: '#96633d' }, { id: 'umber', name: 'Umber', color: '#7b4d2f' }, { id: 'cocoa', name: 'Cocoa', color: '#633c26' },
  { id: 'espresso', name: 'Espresso', color: '#4b2e20' }, { id: 'ebony', name: 'Ebony', color: '#3a251c' },
  { id: 'moss', name: 'Moss', color: '#7a8f4a' }, { id: 'slate', name: 'Slate', color: '#74828a' },
  { id: 'mint', name: 'Mint', color: '#8fd6a6', u: ['matches', 5] }, { id: 'sky', name: 'Sky', color: '#7fb0d8', u: ['wins', 3] },
  { id: 'rose', name: 'Rose', color: '#d98a9c', u: ['longWins', 3] }, { id: 'lilac', name: 'Lilac', color: '#a98bd0', u: ['amethyst', 2] },
  { id: 'ember', name: 'Ember', color: '#c25a45', u: ['streak', 3] }, { id: 'sun', name: 'Sunlit', color: '#e8c25a', u: ['gold', 1] },
  { id: 'steel', name: 'Steel', color: '#a3b0ac', u: ['rank', 2] }, { id: 'copper', name: 'Copper', color: '#b8713f', u: ['rank', 1] },
  { id: 'frost', name: 'Frost', color: '#b8dfe8', u: ['historical', 6] }, { id: 'void', name: 'Void', color: '#34304a', u: ['phantom', 1] },
  { id: 'toxic', name: 'Toxic', color: '#a5d63f', u: ['hydra', 1] }, { id: 'abyss', name: 'Abyss', color: '#2f6f7a', u: ['whale', 1] },
  { id: 'gilded', name: 'Gilded', color: '#edca77', u: ['rank', 3] }, { id: 'null', name: 'NULL', color: '#baff86', u: ['rank', 8] },
];
export const DYES: Swatch[] = [
  { id: 'ink', name: 'Ink', color: '#28332d' }, { id: 'char', name: 'Charcoal', color: '#46524b' }, { id: 'ash', name: 'Ash', color: '#8b9790' }, { id: 'bone', name: 'Bone', color: '#dfe6d8' },
  { id: 'soot', name: 'Soft black', color: '#332b28' }, { id: 'brown', name: 'Brown', color: '#5c3d28' }, { id: 'chestnut', name: 'Chestnut', color: '#8a5433' }, { id: 'auburn', name: 'Auburn', color: '#a5492f' },
  { id: 'ginger', name: 'Ginger', color: '#d07a3a' }, { id: 'blond', name: 'Blond', color: '#dcb565' }, { id: 'sand', name: 'Sand', color: '#c9b189' }, { id: 'pine', name: 'Pine', color: '#2f5a3f' },
  { id: 'fern', name: 'Fern', color: '#5f9a4a' }, { id: 'olive', name: 'Olive', color: '#75803f' }, { id: 'teal', name: 'Teal', color: '#2f8f86' }, { id: 'navy', name: 'Navy', color: '#2e4670' },
  { id: 'blue', name: 'Blue', color: '#4a7fc9' }, { id: 'red', name: 'Red', color: '#b8434d' }, { id: 'rust', name: 'Rust', color: '#9a5534' }, { id: 'plum', name: 'Plum', color: '#6a3d74' },
  { id: 'pink', name: 'Pink', color: '#e08bb0' }, { id: 'yellow', name: 'Yellow', color: '#e6c84a' },
  { id: 'crimson', name: 'Crimson', color: '#d0707b', u: ['trades', 10] }, { id: 'emerald', name: 'Emerald', color: '#3fbf83', u: ['emerald', 5] }, { id: 'silver', name: 'Silver', color: '#b5beb9', u: ['rank', 2] },
  { id: 'sky', name: 'Sky', color: '#7fb4ff', u: ['matches', 4] }, { id: 'coral', name: 'Coral', color: '#ff8f78', u: ['wins', 2] }, { id: 'mint', name: 'Mint', color: '#8fe8b8', u: ['profitable', 8] },
  { id: 'lavender', name: 'Lavender', color: '#b9a5f0', u: ['lessons', 2] }, { id: 'aqua', name: 'Aqua', color: '#5fe0c8', u: ['historical', 2] }, { id: 'tangerine', name: 'Tangerine', color: '#f29a55', u: ['streak', 2] },
  { id: 'wine', name: 'Wine', color: '#742c40', u: ['duelWins', 1] }, { id: 'indigo', name: 'Indigo', color: '#4c43a6', u: ['drills', 10] }, { id: 'magenta', name: 'Magenta', color: '#d650b0', u: ['blitzWins', 2] },
  { id: 'lime', name: 'Lime', color: '#c6e84a', u: ['quickWins', 5] }, { id: 'ice', name: 'Ice', color: '#c4ecf5', u: ['longWins', 4] }, { id: 'gold', name: 'Gold', color: '#edca77', u: ['gold', 3] },
  { id: 'amethyst', name: 'Amethyst', color: '#c08bff', u: ['amethyst', 5] }, { id: 'blood', name: 'Deep red', color: '#8c1d2b', u: ['streak', 5] }, { id: 'white', name: 'Pure white', color: '#fafff5', u: ['achievements', 8] },
  { id: 'black', name: 'Pure black', color: '#111814', u: ['swan', 1] }, { id: 'null', name: 'NULL green', color: '#baff86', u: ['level', 10] },
];

/** Slots in code order. Append only: older codes must keep reading correctly. */
export const PART_SLOTS = ['face', 'hair', 'eyes', 'brows', 'mouth', 'beard', 'mark', 'hat', 'glasses', 'mask', 'outfit', 'neck', 'aura', 'bg', 'frame'] as const;
export type PartSlot = (typeof PART_SLOTS)[number];
/** Two colours for most slots: the main one and a detail one. */
export const COLOR_SLOTS = ['eyesC', 'hairC', 'hairD', 'markC', 'hatC', 'hatD', 'glassesC', 'glassesD', 'maskC', 'maskD', 'outfitC', 'outfitD', 'neckC', 'neckD', 'auraC', 'bgC', 'frameC'] as const;
export type ColorSlot = (typeof COLOR_SLOTS)[number];
export type Avatar = Record<PartSlot, string> & Record<ColorSlot, string> & { skin: string };

export const PARTS: Record<PartSlot, Part[]> = { face: FACES, hair: [...HAIR, ...LIVE_PARTS.hair, ...MORE_PARTS.hair], eyes: [...EYES, ...LIVE_PARTS.eyes, ...MORE_PARTS.eyes], brows: BROWS, mouth: [...MOUTHS, ...MORE_PARTS.mouth], beard: [...BEARDS, ...MORE_PARTS.beard], mark: [...MARKS, ...MORE_PARTS.mark], hat: [...HATS, ...LOOT_PARTS.hat, ...LIVE_PARTS.hat, ...MORE_PARTS.hat], glasses: [...GLASSES, ...LOOT_PARTS.glasses, ...LIVE_PARTS.glasses, ...MORE_PARTS.glasses], mask: [...MASKS, ...LOOT_PARTS.mask, ...LIVE_PARTS.mask, ...MORE_PARTS.mask], outfit: [...OUTFITS, ...LOOT_PARTS.outfit, ...LIVE_PARTS.outfit, ...MORE_PARTS.outfit], neck: [...NECKS, ...LOOT_PARTS.neck, ...LIVE_PARTS.neck, ...MORE_PARTS.neck], aura: [...AURAS, ...LOOT_PARTS.aura, ...LIVE_PARTS.aura, ...MORE_PARTS.aura], bg: [...BACKGROUNDS, ...LOOT_PARTS.bg, ...LIVE_PARTS.bg, ...MORE_PARTS.bg], frame: [...FRAMES, ...LOOT_PARTS.frame, ...LIVE_PARTS.frame, ...MORE_PARTS.frame, ...BORDER_PARTS] };

export const DEFAULT_AVATAR: Avatar = {
  skin: 'terminal', face: 'classic', hair: 'crop', eyes: 'classic', brows: 'none', mouth: 'flat', beard: 'none', mark: 'none', hat: 'none', glasses: 'none', mask: 'none', outfit: 'tee', neck: 'none', aura: 'none', bg: 'deep', frame: 'none',
  eyesC: 'fern', hairC: 'pine', hairD: 'fern', markC: 'red', hatC: 'pine', hatD: 'fern', glassesC: 'ink', glassesD: 'fern', maskC: 'red', maskD: 'bone', outfitC: 'pine', outfitD: 'bone', neckC: 'red', neckD: 'ash', auraC: 'fern', bgC: 'pine', frameC: 'fern',
};

const partIndex = Object.fromEntries(PART_SLOTS.map((s) => [s, new Map(PARTS[s].map((p) => [p.id, p]))])) as Record<PartSlot, Map<string, Part>>;
const skinIndex = new Map(SKINS.map((s) => [s.id, s]));
const dyeIndex = new Map(DYES.map((s) => [s.id, s]));

const VERSION = 'a1';
export const AVATAR_CODE_MAX = 360;
export const encodeAvatar = (a: Avatar) => [VERSION, a.skin, ...PART_SLOTS.map((s) => a[s]), ...COLOR_SLOTS.map((s) => a[s])].join('.');

/** Read a code from anywhere, including other players. Unknown or missing pieces fall back to the default look. Null when it is not a code. */
export function decodeAvatar(code: unknown): Avatar | null {
  if (typeof code !== 'string' || code.length > AVATAR_CODE_MAX || !code.startsWith(`${VERSION}.`)) return null;
  const bits = code.split('.');
  const a: Avatar = { ...DEFAULT_AVATAR };
  if (skinIndex.has(bits[1])) a.skin = bits[1];
  PART_SLOTS.forEach((s, i) => { const v = bits[2 + i]; if (v !== undefined && partIndex[s].has(v)) a[s] = v; });
  COLOR_SLOTS.forEach((s, i) => { const v = bits[2 + PART_SLOTS.length + i]; if (v !== undefined && dyeIndex.has(v)) a[s] = v; });
  return a;
}

/** Whether `id` can go in this slot of a look ('skin', a part or a colour). */
export const avatarPiece = (slot: string, id: unknown): boolean =>
  typeof id === 'string' && (slot === 'skin' ? skinIndex.has(id) : (PART_SLOTS as readonly string[]).includes(slot) ? partIndex[slot as PartSlot].has(id) : (COLOR_SLOTS as readonly string[]).includes(slot) && dyeIndex.has(id));

/** Colour slots each part slot really uses, worked out from the artwork so the maker never shows a dead control. */
export function colorsUsed(slot: PartSlot, id: string): ColorSlot[] {
  const part = partIndex[slot].get(id);
  if (!part) return [];
  const used = new Set<string>();
  const spy = new Pen(ramp('#808080'), ramp('#808080'));
  const col = spy.col.bind(spy);
  spy.col = (t: string) => { used.add(t); return col(t); };
  // both() draws on a second pen, so watch that one through the same spy.
  spy.both = (fn) => { fn(spy); return spy; };
  part.back?.(spy, 0); part.d?.(spy, 0);
  const main = ['a', 'b', 'c', 'd'].some((t) => used.has(t)), detail = ['v', 'V'].some((t) => used.has(t));
  if (slot === 'eyes') return detail ? ['eyesC'] : [];
  if (slot === 'mark') return detail ? ['markC'] : [];
  if (slot === 'aura') return detail ? ['auraC'] : [];
  if (slot === 'bg' || slot === 'frame') return main ? [`${slot}C`] : [];
  if (slot === 'brows' || slot === 'beard') return main ? ['hairC'] : [];
  if (slot === 'face' || slot === 'mouth') return [];
  return [...(main ? [`${slot}C` as ColorSlot] : []), ...(detail ? [`${slot}D` as ColorSlot] : [])];
}

/** `frame`: which picture of the loop, 0 to LOOP - 1, or a choice for each slot. */
export type DrawOptions = { background?: boolean; frame?: number | ((slot: PartSlot, id: string) => number) };
/** Whether an item moves by itself. */
export const isLive = (slot: string, id: string) => !!FX[`${slot}:${id}`] || !!partIndex[slot as PartSlot]?.get(id)?.live;
/** Whether anything in this look moves by itself. `cut` leaves out the background and the frame. */
export const movesIn = (a: Avatar, cut = false) => PART_SLOTS.some((s) => !(cut && (s === 'bg' || s === 'frame')) && isLive(s, a[s]));

/** One drawn sheet of an avatar: which slot it belongs to, whether it hangs behind the body, and its 40 × 40 colours. */
export type AvatarLayer = { slot: PartSlot; behind: boolean; px: readonly string[] };

/** Hair whose own drawing is its texture: no combed strands on top. */
const CURLY = new Set(['afro', 'curls', 'crystal', 'fire', 'static', 'galaxy', 'waves', 'braids']);

/** Draw an avatar. Returns 40 × 40 colours, row by row ('' = transparent, which only happens without a background). */
export function renderAvatar(a: Avatar, opts: DrawOptions = {}): string[] {
  const out: string[] = new Array(SIZE * SIZE).fill('');
  for (const { px } of avatarLayers(a, opts)) for (let i = 0; i < px.length; i++) if (px[i]) out[i] = px[i];
  return out;
}

/** The same drawing as separate sheets, back to front, for whoever moves clothes and effects on their own. */
export function avatarLayers(a: Avatar, opts: DrawOptions = {}): AvatarLayer[] {
  const dye = (id: string) => ramp(dyeIndex.get(id)?.color ?? '#5f9a4a');
  const skin = skinRamp(skinIndex.get(a.skin)?.color ?? SKINS[0].color);
  const get = (s: PartSlot) => partIndex[s].get(a[s]) ?? PARTS[s][0];
  const out: AvatarLayer[] = [];
  const layer = (slot: PartSlot, part: Part, fn: Part['d'], main: Ramp, detail: Ramp, flat = false, prep?: (p: Pen) => void) => {
    if (!fn) return;
    const p = new Pen(main, skin, detail);
    const f = typeof opts.frame === 'function' ? opts.frame(slot, part.id) : opts.frame ?? 0;
    fn(p, f);
    prep?.(p);
    if (!part.raw && !flat) p.shade({ strands: slot === 'hair' && !CURLY.has(part.id) }).outline();
    FX[`${slot}:${part.id}`]?.(p, f);
    out.push({ slot, behind: fn === part.back, px: p.px });
  };
  const hairC = dye(a.hairC), hairD = dye(a.hairD), hatC = dye(a.hatC), hatD = dye(a.hatD), maskC = dye(a.maskC), maskD = dye(a.maskD);
  const face = get('face'), hair = get('hair'), hat = get('hat'), mask = get('mask'), outfit = get('outfit'), aura = get('aura'), glasses = get('glasses');
  const covered = !!hat.full || !!mask.full;
  if (opts.background !== false) layer('bg', { ...get('bg'), raw: true }, get('bg').d, dye(a.bgC), dye(a.bgC));
  layer('aura', aura, aura.d, dye(a.auraC), dye(a.auraC));
  layer('outfit', outfit, outfit.back, dye(a.outfitC), dye(a.outfitD));
  if (!hat.full) layer('hair', hair, hair.back, hairC, hairD);
  layer('hat', hat, hat.back, hatC, hatD);
  // The body goes behind the head, so a chin or a snout overlaps a collar.
  layer('outfit', outfit, outfit.d, dye(a.outfitC), dye(a.outfitD));
  if (!hat.full) {
    const head = new Pen(skin, skin);
    face.d?.(head, 0);
    // The neck joins the outfit: keep the part of it that shows above the collar.
    const o = new Pen(dye(a.outfitC), skin, dye(a.outfitD));
    outfit.d?.(o, 0);
    const chin = 33;
    for (let y = chin; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (o.px[y * SIZE + x]) head.px[y * SIZE + x] = '';
    if (hat.wraps) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (y < 7 || x < 9 || x > 30) head.px[y * SIZE + x] = '';
    out.push({ slot: 'face', behind: false, px: head.outline().px });
    const onFace = (slot: PartSlot, m: Ramp, d: Ramp, shaded = false, part = get(slot)) => layer(slot, part, part.d, m, d, true, shaded && !part.raw ? (p) => p.shade({ strands: true }) : undefined);
    if (!covered) layer('mark', get('mark'), get('mark').d, dye(a.markC), dye(a.markC), true, (p) => p.shade());
    onFace('mouth', dye(a.markC), dye(a.markC));
    if (!covered) onFace('beard', hairC, hairD, true);
    layer('eyes', get('eyes'), get('eyes').d, dye(a.eyesC), dye(a.eyesC), true, (p) => { if (get('eyes').ring) p.outline(); });
  }
  layer('neck', get('neck'), get('neck').d, dye(a.neckC), dye(a.neckD));
  if (!hat.full && !hat.clip) layer('mask', mask, mask.d, maskC, maskD);
  if (!covered) layer('glasses', glasses, glasses.d, dye(a.glassesC), dye(a.glassesD));
  if (!hat.full && !mask.full) layer('hair', hair, hair.d, hairC, hairD, false, (p) => { if (hat.clip) p.cut(0, 0, SIZE, hat.clip); });
  if (!covered) for (const s of ['eyes', 'mouth'] as const) if (!(s === 'mouth' ? a.mask !== 'none' : a.glasses !== 'none')) layer(s, get(s), get(s).over, dye(a.markC), dye(a.markC), true);
  // Brows sit on top of a fringe, or most haircuts would hide them.
  if (!covered) layer('brows', get('brows'), get('brows').d, hairC, hairC, true);
  if (!hat.full && hat.clip) layer('mask', mask, mask.d, maskC, maskD);
  layer('hat', hat, hat.d, hatC, hatD);
  layer('frame', get('frame'), get('frame').d, dye(a.frameC), dye(a.frameC));
  castShadows(out);
  return out;
}

/** Hats and hair darken the hair and skin just below them, and the head darkens the collar: that is what makes them sit on, not beside. */
function castShadows(sheets: AvatarLayer[]) {
  const front = (...slots: PartSlot[]) => sheets.filter((l) => !l.behind && slots.includes(l.slot)).map((l) => l.px);
  const onto = (slot: PartSlot, over: ReadonlyArray<readonly string[]>, rows: number) => {
    for (const l of sheets) if (l.slot === slot && !l.behind && over.length) l.px = Pen.of(l.px).under(over, rows, slot === 'face').px;
  };
  onto('face', front('hair', 'hat', 'mask'), 2);
  onto('hair', front('hat'), 2);
  onto('outfit', front('face'), 2);
}
