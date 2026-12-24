import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, PART_SLOTS, PARTS, type Avatar } from '../../core/avatar/avatar';
import { TITLES } from '../../core/cosmetics/progression';

/** What Academy work already unlocks in the game (the same rules as Collection): an avatar item you can wear, or a title. */
export type AcademyReward = { at: number; name: string; look?: (mine: string) => string };

const wear = (metric: 'lessons' | 'drills'): AcademyReward[] => PART_SLOTS.flatMap((slot) => PARTS[slot].filter((p) => p.u?.[0] === metric).map((p) => ({
  at: p.u![1], name: p.name,
  look: (mine: string) => encodeAvatar({ ...bare(decodeAvatar(mine) ?? DEFAULT_AVATAR, slot), [slot]: p.id } as Avatar),
}))).sort((a, b) => a.at - b.at);
/** Takes off what would cover the new item. */
const bare = (a: Avatar, slot: string): Avatar => ({ ...a, mask: 'none', ...(slot === 'hat' || slot === 'glasses' ? {} : { hat: 'none', glasses: slot === 'eyes' ? 'none' : a.glasses }), ...(slot === 'hair' ? { hat: 'none' } : {}) });

export const DRILL_REWARDS = wear('drills');
export const LESSON_REWARDS: AcademyReward[] = [...wear('lessons'), { at: 12, name: `Title: ${TITLES.find((t) => t.id === 'student')!.name}` }];

/** Your standing, from lessons finished. For show: it changes nothing in a match. */
const RANKS: Array<[number, string]> = [[0, 'Newcomer'], [1, 'Student'], [4, 'Chart reader'], [7, 'Analyst'], [10, 'Strategist'], [12, 'Summit']];
export const academyRank = (done: number) => { const i = RANKS.filter(([n]) => done >= n).length - 1; return { name: RANKS[i][1], next: RANKS[i + 1] ? { name: RANKS[i + 1][1], need: RANKS[i + 1][0] - done } : null }; };
