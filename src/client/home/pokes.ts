import type { EmoteId } from '../../core/match/emotes';

/** What an avatar says and does when it is poked. The faces are the match emotes, so they fit every avatar. */
export type Spot = 'hair' | 'face' | 'body';
export type Reaction = { face: EmoteId; line: string };
const FIRST: Record<Spot, Reaction[]> = {
  hair: [{ face: 'respect', line: 'That feels nice' }, { face: 'laugh', line: 'Mind the hair!' }, { face: 'easy', line: 'For luck, right?' }],
  face: [{ face: 'shock', line: 'Hey, my face!' }, { face: 'easy', line: 'Boop to you too' }, { face: 'laugh', line: 'That tickles!' }],
  body: [{ face: 'laugh', line: 'Ha ha, stop!' }, { face: 'cheer', line: "Let's play!" }, { face: 'easy', line: 'Ready when you are' }],
};
const MANY: Reaction[] = [{ face: 'laugh', line: 'Okay, okay!' }, { face: 'shock', line: 'Again?!' }, { face: 'cry', line: 'Ouch...' }];
const DIZZY: Reaction = { face: 'panic', line: 'So dizzy...' };

/** Rows of the 40-row avatar. */
export const spotAt = (row: number): Spot => (row < 14 ? 'hair' : row < 32 ? 'face' : 'body');
/** `streak` counts pokes in quick succession, from 1. `n` counts all pokes, so the lines take turns. */
export function reactionTo(spot: Spot, streak: number, n: number): Reaction {
  if (streak >= 8) return DIZZY;
  if (streak >= 4) return MANY[(streak - 4) % MANY.length];
  return FIRST[spot][n % FIRST[spot].length];
}
