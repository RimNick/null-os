/**
 * How avatar items are unlocked (0.3.34): free, or by reaching a count in something you already do in the game.
 * Nothing here can be bought and nothing is random (AGENTS.md hard rule 1). Chest items live in cosmetics/loot-items.ts.
 */
export const METRICS = {
  matches: (n: number) => `Play ${n} ${n === 1 ? 'match' : 'matches'}`,
  wins: (n: number) => `Win ${n} ${n === 1 ? 'match' : 'matches'}`,
  trades: (n: number) => `Close ${n} trades`,
  profitable: (n: number) => `Close ${n} profitable trades`,
  gold: (n: number) => `Earn ${n} gold-tier ${n === 1 ? 'trade' : 'trades'}`,
  amethyst: (n: number) => `Earn ${n} amethyst-tier ${n === 1 ? 'trade' : 'trades'}`,
  emerald: (n: number) => `Earn ${n} emerald-tier ${n === 1 ? 'trade' : 'trades'}`,
  streak: (n: number) => `Win ${n} matches in a row`,
  comebacks: (n: number) => `Win ${n} ${n === 1 ? 'match' : 'matches'} after being down more than 3%`,
  blitzWins: (n: number) => `Win ${n} Blitz ${n === 1 ? 'match' : 'matches'}`,
  duelWins: (n: number) => `Win ${n} 1v1 ${n === 1 ? 'match' : 'matches'}`,
  teamWins: (n: number) => `Win ${n} team ${n === 1 ? 'match' : 'matches'}`,
  historical: (n: number) => `Play ${n} ${n === 1 ? 'match' : 'matches'} on real historical markets`,
  longWins: (n: number) => `Win ${n} trades held for a quarter of the session`,
  quickWins: (n: number) => `Win ${n} quick trades`,
  bank: (n: number) => `Reach a Seasonal Bank of $${n.toLocaleString('en-US')}`,
  level: (n: number) => `Reach Season Track level ${n}`,
  playerLevel: (n: number) => `Reach player level ${n}`,
  rank: (n: number) => `Reach ${['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'NULL'][n]} rank`,
  achievements: (n: number) => `Earn ${n} achievements`,
  inGreen: () => 'Earn the In the Green achievement', keeper: () => 'Earn the Capital Keeper achievement',
  safetyNet: () => 'Earn the Safety Net achievement', golden: () => 'Earn the Golden Execution achievement',
  lessons: (n: number) => `Finish ${n} Academy ${n === 1 ? 'lesson' : 'lessons'}`,
  drills: (n: number) => `Play ${n} chart drills`,
  bosses: (n: number) => `Beat ${n} different ${n === 1 ? 'boss' : 'bosses'}`,
  bear: () => 'Beat The Bear', bull: () => 'Beat The Bull', whale: () => 'Beat The Whale', phantom: () => 'Beat The Phantom',
  mirage: () => 'Beat The Mirage', hydra: () => 'Beat The Hydra', swan: () => 'Beat The Black Swan', kevin: () => 'Beat Kevin',
  online: (n: number) => `Play ${n} online ${n === 1 ? 'match' : 'matches'}`,
  /** 0.3.44: from a chest, never from a task. */
  chest: (_n: number) => 'Found in chests',
  onlineWins: (n: number) => `Win ${n} online ${n === 1 ? 'match' : 'matches'}`,
} as const;
export type Metric = keyof typeof METRICS;
export type Metrics = Partial<Record<Metric, number>>;
/** null = free. */
export type Unlock = null | [Metric, number];
/** Counted by the server only: a client's word is never taken for these. */
export const SERVER_METRICS: Metric[] = ['online', 'onlineWins', 'chest'];

export const unlockText = (u: Unlock) => (u ? METRICS[u[0]](u[1]) : 'Free');
export const unlockMet = (u: Unlock, m: Metrics) => !u || (m[u[0]] ?? 0) >= u[1];
