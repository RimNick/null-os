/** Ready-made looks (0.3.34): the website's rivals, other simulated opponents, and a random look that hangs together. */
import { COLOR_SLOTS, decodeAvatar, DEFAULT_AVATAR, DYES, encodeAvatar, PART_SLOTS, PARTS, SKINS, type Avatar, type PartSlot } from './avatar';

const look = (a: Partial<Avatar>): Avatar => ({ ...DEFAULT_AVATAR, ...a });
/** Simulated opponents by name. The first eight follow their portraits on the website. */
export const RIVALS: Record<string, Avatar> = {
  'Darth Trader': look({ hat: 'darklord', hatD: 'null', outfitC: 'ink' }),
  Kevin: look({ skin: 'honey', face: 'long', hair: 'side', hairC: 'brown', glasses: 'square', outfit: 'suit', outfitC: 'ink', outfitD: 'crimson' }),
  'The Last of Funds': look({ hair: 'long', hairC: 'char', beard: 'full', eyes: 'tired', eyesC: 'fern', outfit: 'overalls', outfitC: 'crimson', outfitD: 'ink' }),
  'Gank of America': look({ hat: 'beanie', hatC: 'ink', mask: 'bandana', maskC: 'crimson', maskD: 'wine', outfitC: 'pine' }),
  'Buylo Ren': look({ hat: 'visorknight', hatD: 'amethyst', outfit: 'cape', outfitC: 'ink', outfitD: 'char' }),
  'Better Call SOL': look({ hair: 'quiff', hairC: 'pine', outfit: 'suit', outfitC: 'fern', outfitD: 'sky' }),
  'Game of Loans': look({ hair: 'waves', hairC: 'pine', hat: 'crown', hatC: 'aqua', hatD: 'bone', outfit: 'fur', outfitC: 'pine' }),
  'Buy Hard': look({ hair: 'crop', hairC: 'pine', hat: 'headband', hatC: 'gold', beard: 'stubble', outfit: 'tank', outfitC: 'bone', mark: 'scar' }),
  'Stop Loss Steve': look({ skin: 'tan', hat: 'hardhat', hatC: 'yellow', beard: 'mustache', hairC: 'brown', outfit: 'flannel', outfitC: 'red' }),
  'Spread Thin': look({ skin: 'ivory', face: 'long', hair: 'slick', hairC: 'soot', glasses: 'round', glassesC: 'ash', outfit: 'turtleneck', outfitC: 'ink' }),
  'Candle Bearer': look({ face: 'elf', skin: 'umber', hair: 'braids', hairC: 'bone', hairD: 'gold', hat: 'candlehat', outfit: 'robe', outfitC: 'pine' }),
  'Quiet Ledger': look({ skin: 'cocoa', hair: 'bun', hairC: 'soot', glasses: 'reading', glassesC: 'gold', eyes: 'calm', outfit: 'shirt', outfitC: 'teal' }),
  'Wire Tapper': look({ skin: 'olive', hair: 'messy', hairC: 'chestnut', hat: 'headphones', hatC: 'ink', hatD: 'null', outfit: 'trench', outfitC: 'sand', eyes: 'side' }),
  'Bounce Hunter': look({ skin: 'honey', hat: 'feather', hatC: 'pine', hatD: 'crimson', hair: 'long', hairC: 'auburn', beard: 'goatee', outfit: 'cape', outfitC: 'olive', outfitD: 'rust' }),
  'Tick Tock': look({ face: 'android', skin: 'steel', glasses: 'goggles', glassesD: 'tangerine', hair: 'mohawk', hairC: 'tangerine', outfit: 'racer', outfitC: 'char', outfitD: 'tangerine' }),
  'Sector Seven': look({ skin: 'espresso', hair: 'afro', hairC: 'soot', hat: 'astronaut', outfit: 'spacesuit', outfitD: 'aqua', eyes: 'focus' }),
};

/** How often an optional slot is used in a random look. Hats, masks and eyewear all at once hide the face. */
const CHANCE: Partial<Record<PartSlot, number>> = { hat: 0.4, glasses: 0.3, mask: 0.1, beard: 0.25, mark: 0.2, brows: 0.6, neck: 0.35, aura: 0.25, frame: 0.4 };

/** Level borders say what a player has reached, so a made-up opponent never wears one. */
const ANYONE = (key: string) => !/^avatar\.frame:lv\d+$/.test(key);

/** A random look from the parts `can` allows. `rnd` returns 0–1. */
export function randomAvatar(rnd: () => number, can: (key: string) => boolean = () => true, keep: Partial<Avatar> = {}): Avatar {
  const pick = <T extends { id: string }>(list: T[], kind: string) => { const ok = list.filter((x) => can(`avatar.${kind}:${x.id}`)); return ok[Math.floor(rnd() * ok.length)] ?? list[0]; };
  const a = { ...DEFAULT_AVATAR };
  a.skin = pick(SKINS, 'skin').id;
  for (const s of PART_SLOTS) {
    const c = CHANCE[s];
    a[s] = c !== undefined && rnd() > c ? 'none' : pick(PARTS[s], s).id;
  }
  if (rnd() < 0.7) a.face = 'classic';
  for (const s of COLOR_SLOTS) a[s] = pick(DYES, 'dye').id;
  // A calmer backdrop: tint it like the outfit half of the time.
  if (rnd() < 0.5) a.bgC = a.outfitC;
  return { ...a, ...keep };
}

const cache = new Map<string, string>();
/** A steady avatar for a player who has none (simulated opponents, and online players on an older version). */
export function avatarCodeFor(name: string): string {
  const base = name.replace(/ #?\d+$/, '');
  const hit = cache.get(base);
  if (hit) return hit;
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) h = Math.imul(h ^ base.charCodeAt(i), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const code = encodeAvatar(RIVALS[base] ?? randomAvatar(rnd, ANYONE));
  if (cache.size > 500) cache.clear();
  cache.set(base, code);
  return code;
}
/** A player's own code when it is valid, otherwise a steady one from their name. */
export const avatarOr = (code: string | null | undefined, name: string) => (code && decodeAvatar(code) ? code : avatarCodeFor(name));
