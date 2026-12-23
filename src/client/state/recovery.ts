import { load, remove, save } from '../storage';
import type { MarketSourceRef, MatchFormat, MatchMode, PlayerAction } from '../../core/match/match';
import type { MatchLengthPreset } from '../../core/config';

/** Minimal state needed to rebuild a local match after a crash or reload (seed + action log). */
export type RecoverySnapshot = {
  version: 1;
  seed: string;
  format: MatchFormat;
  preset: MatchLengthPreset;
  playerName: string;
  partyNames: string[];
  actions: PlayerAction[];
  liveElapsedMs: number;
  savedAt: number;
  /** Absent in snapshots written before 0.3.0 (synthetic). */
  marketSource?: MarketSourceRef;
  /** Absent before 0.3.4 (ranked). */
  mode?: MatchMode;
  /** Winner Takes All: what the player put in. */
  stake?: number;
};

const KEY = 'null.recovery.v1';
export const loadRecovery = (): RecoverySnapshot | null => {
  const s = load<RecoverySnapshot | null>(KEY, null);
  return s && s.version === 1 && s.seed ? s : null;
};
export const saveRecovery = (s: RecoverySnapshot) => save(KEY, s);
export const clearRecovery = () => remove(KEY);
