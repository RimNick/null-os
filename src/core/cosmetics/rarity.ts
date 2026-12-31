import type { Metric, Unlock } from '../avatar/unlocks';
import { AVATAR_ITEMS, AVATAR_UNLOCKS } from './avatar-items';
import { lootDef, type LootRarity } from './loot-items';

/**
 * Rarity of every avatar item, on the same five steps as chests. Chest items carry their own (loot-items.ts). An earned
 * item is as rare as its task is hard, and what everyone starts with is Common. Only a label: it changes no chance, price
 * or task. The numbers are balancing proposals.
 */
export const RARITY_STEPS: LootRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
/** From which count a task gives a rare, an epic and a legendary item. Below the first it is uncommon. */
const FROM: Record<Metric, [rare: number, epic: number, legendary: number]> = {
  matches: [10, 25, 50], wins: [5, 12, 25], trades: [40, 90, 150], profitable: [15, 40, 75], gold: [3, 8, 15], amethyst: [3, 10, 15], emerald: [10, 25, 40],
  streak: [3, 5, 8], comebacks: [2, 4, 5], blitzWins: [3, 6, 10], duelWins: [3, 5, 7], teamWins: [3, 5, 10], historical: [4, 8, 12], longWins: [5, 10, 15], quickWins: [8, 12, 20],
  bank: [1000, 2500, 5000], level: [8, 15, 25], playerLevel: [50, 150, 400], rank: [3, 5, 7], achievements: [5, 8, 10], lessons: [5, 8, 12], drills: [15, 30, 40], bosses: [2, 5, 8],
  inGreen: [2, 3, 4], keeper: [1, 2, 3], safetyNet: [1, 2, 3], golden: [1, 2, 3],
  bear: [1, 2, 3], bull: [1, 2, 3], whale: [1, 2, 3], kevin: [1, 2, 3], phantom: [1, 2, 3], mirage: [0, 1, 2], hydra: [0, 1, 2], swan: [0, 0, 1],
  online: [10, 15, 25], onlineWins: [3, 5, 20], chest: [1, 2, 3],
};
export function rarityOfTask(u: Unlock): LootRarity {
  if (!u) return 'common';
  const [rare, epic, legendary] = FROM[u[0]];
  return u[1] >= legendary ? 'legendary' : u[1] >= epic ? 'epic' : u[1] >= rare ? 'rare' : 'uncommon';
}
const made = new Map<string, LootRarity>(AVATAR_ITEMS.map((i) => [i.key, lootDef(i.key)?.rarity ?? rarityOfTask(AVATAR_UNLOCKS.get(i.key) ?? null)]));
/** Rarity of an avatar item by its key, for example "avatar.hat:crown". */
export const rarityOf = (key: string): LootRarity => made.get(key) ?? lootDef(key)?.rarity ?? 'common';
