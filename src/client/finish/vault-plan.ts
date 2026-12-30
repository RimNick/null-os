import type { MatchResult } from '../../core/match/match';

/**
 * The money going into the Seasonal Bank after a match. Times are in seconds. `scripts/audio/render_audio.py` (`bank_sfx`)
 * plays one flick of paper per landing on this same timetable, so change the two together.
 */
export const VAULT = {
  /** The wheel turns and the door swings open. */
  open: 0.4, wide: 0.95,
  /** The first and the last note land. `ease` below 1 makes them come faster and faster. */
  first: 1.2, last: 2.6, ease: 0.7, notes: 36,
  /** How long one note is in the air. */
  flight: 0.42,
  /** The door swings back and hits the frame. */
  shut: 2.68, slam: 2.98,
  done: 5,
} as const;

/** The second at which note `i` reaches the vault. */
export const landing = (i: number) => VAULT.first + (VAULT.last - VAULT.first) * (i / (VAULT.notes - 1)) ** VAULT.ease;
/** How many notes are in the vault at second `t`. */
export function landed(t: number): number {
  let n = 0;
  while (n < VAULT.notes && landing(n) <= t) n++;
  return n;
}
/** A bigger win flies in as banded wads instead of loose notes: the share of the 36 that are wads. */
export const wads = (gain: number) => (gain >= 2000 ? 1 : gain >= 500 ? 0.75 : gain >= 100 ? 0.4 : 0.1);

/** What this match put into the Seasonal Bank, or 0 when it added nothing: a loss, an unranked mode, or no bank to show. */
export function bankGain(r: Pick<MatchResult, 'mode'>, before?: number, after?: number): number {
  if (before === undefined || after === undefined || r.mode === 'personal' || r.mode === 'boss' || r.mode === 'bots' || r.mode === 'custom') return 0;
  return Math.max(0, Math.round((after - before) * 100) / 100);
}
