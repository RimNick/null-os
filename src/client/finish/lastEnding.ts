import { signedUsd } from '../format';

/** How the last match ended on screen, kept so that a missing bank safe can be explained afterwards. */
export type Ending = { mode: string; online: boolean; calm: boolean; before?: number; after?: number; gain: number; safe: boolean };
const KEY = 'null.ending.v1';

export function noteEnding(e: Ending) { try { localStorage.setItem(KEY, JSON.stringify(e)); } catch { /* storage unavailable */ } }
export function lastEnding(): Ending | null { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } }

const NAMES: Record<string, string> = { ranked: 'Ranked', casual: 'Casual', standing: 'Last Trader Standing', winner: 'Winner Takes All', bots: 'Bots', custom: 'Custom lobby', boss: 'Boss battle', personal: 'Personal Trading' };
/** One line for Settings, such as "Casual, online: bank +$10.00 to +$25.00, safe shown". */
export function endingLine(e: Ending): string {
  const why = e.safe ? 'safe shown' : e.calm ? 'no safe, calm effects are on' : ['bots', 'custom', 'boss', 'personal'].includes(e.mode) ? 'no safe, this mode does not pay the bank'
    : e.gain > 0 ? 'safe skipped' : e.before === undefined || e.after === undefined ? 'no safe, the bank was not known' : 'no safe, the bank did not go up';
  const bank = e.before === undefined || e.after === undefined ? '' : `bank ${signedUsd(e.before)} to ${signedUsd(e.after)}, `;
  return `${NAMES[e.mode] ?? e.mode}, ${e.online ? 'online' : 'on this PC'}: ${bank}${why}`;
}
