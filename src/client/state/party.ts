import { FORMATS, type MatchFormat } from '../../core/match/match';

/** The lobby always shows a full party of five places, whatever the format (0.3.42). */
export const PARTY_PLACES = 5;
/** Where each person stands, by joining order: you in the middle, then alternating outwards. */
export const PLACE_ORDER = [2, 1, 3, 0, 4] as const;

/** The format to use for a party of `people`: the current one when it fits, otherwise the closest that does. */
export function formatFor(current: MatchFormat, people: number): MatchFormat {
  if (FORMATS[current].teamSize >= people) return current;
  if (people <= 2) return current === 'duel' ? 'twos' : 'duo';
  return people === 3 ? 'trio' : 'five';
}
