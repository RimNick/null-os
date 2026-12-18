import type { MatchResult } from '../../core/match/match';

/** Boss Battle record per boss. Local to this device, like the Personal Trading journal. */
export type BossRecord = { attempts: number; wins: number; firstWinAt?: string; bestReturn: number | null };
export type BossRecords = Record<string, BossRecord>;

const KEY = 'null.bosses.v1';

export function loadBossRecords(): BossRecords {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

export function saveBossRecords(r: BossRecords) {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* storage unavailable */ }
}

/** Fold a settled boss result into the records. Returns the new records and whether this was the first win (trophy earned). */
export function recordBossResult(records: BossRecords, result: MatchResult, at = new Date()): { records: BossRecords; firstWin: boolean } {
  const b = result.boss;
  if (!b) return { records, firstWin: false };
  const cur: BossRecord = records[b.id] ?? { attempts: 0, wins: 0, bestReturn: null };
  const ret = result.player.metrics.netReturn;
  const firstWin = b.won && cur.wins === 0;
  const next: BossRecord = {
    attempts: cur.attempts + 1,
    wins: cur.wins + (b.won ? 1 : 0),
    firstWinAt: cur.firstWinAt ?? (b.won ? at.toISOString() : undefined),
    bestReturn: cur.bestReturn === null ? ret : Math.max(cur.bestReturn, ret),
  };
  return { records: { ...records, [b.id]: next }, firstWin };
}
