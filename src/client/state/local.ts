import { load, save } from '../storage';
import type { StrategySpec } from '../../core/workshop/strategy';
import type { ClanView } from '../../core/clans/online';
import type { ClanTotals } from '../../core/clans/progress';
import type { CrestShape, CrestSymbol } from '../components/Crest';
import type { ModelMemory } from '../../core/match/edge';

// ---------------------------------------------------------------- Personal Trading journal

/** One Personal Trading session. Stored on this device only; never affects LP, rank or the Seasonal Bank. */
export type JournalEntry = {
  id: string; at: string; market: 'synthetic' | 'historical'; preset: string;
  netReturn: number; profit: number; trades: number; winRate: number | null; maxDrawdown: number; note: string;
};
const JKEY = 'null.personal.v1';
export const loadJournal = () => load<{ entries: JournalEntry[] }>(JKEY, { entries: [] }).entries;
export const saveJournal = (entries: JournalEntry[]) => save(JKEY, { entries: entries.slice(0, 50) });

// ---------------------------------------------------------------- Workshop

const WKEY = 'null.workshop.v1';
export const loadStrategies = () => load<{ strategies: StrategySpec[] }>(WKEY, { strategies: [] }).strategies;
export const saveStrategies = (strategies: StrategySpec[]) => save(WKEY, { strategies });

// ---------------------------------------------------------------- Clan

/**
 * Your clan as this device knows it. Without `online` it lives here only and its other members are simulated stand-ins, labelled as such. Only your own matches count towards clan progress.
 */
export type Clan = {
  name: string; tag: string; color: string; motto: string; createdAt: string; seed: string;
  /** Crest shape and symbol (0.3.35). Clans founded earlier fall back to the hexagon with the slash mark. */
  shape?: CrestShape; symbol?: CrestSymbol;
  /** Banked clan totals (0.3.35), see core/clans/progress.ts. */
  totals?: ClanTotals;
  /** The clan's id on the server. Members, XP and medals then come from there (net/clans.ts); this is the copy the rest of the game reads. */
  online?: string;
};
const CKEY = 'null.clan.v1';
export const loadClan = () => load<{ clan: Clan | null }>(CKEY, { clan: null }).clan;
export const saveClan = (clan: Clan | null) => save(CKEY, { clan });

/** The clan on this device, put aside while an online clan takes its place. It comes back when the account signs out. */
const AWAY = 'null.clan.away.v1';
/**
 * What this device should show once the server has answered (or nobody is signed in). `mine`: the server's word, undefined while it
 * has not spoken. Returns the same object when nothing changes.
 */
export function syncClan(clan: Clan | null, signedIn: boolean, mine: ClanView | null | undefined): Clan | null {
  if (!signedIn) return clan?.online ? load<{ clan: Clan | null }>(AWAY, { clan: null }).clan : clan;
  if (mine === undefined) return clan;
  if (mine === null) return clan?.online ? null : clan;
  const next: Clan = { name: mine.name, tag: mine.tag, color: mine.color, motto: mine.motto, shape: mine.shape, symbol: mine.symbol, createdAt: mine.createdAt, seed: mine.id, online: mine.id };
  if (!clan?.online) save(AWAY, { clan });
  return clan && clan.online === mine.id && JSON.stringify(clan) === JSON.stringify(next) ? clan : next;
}

// ---------------------------------------------------------------- Autopilot memory (0.3.20)

/**
 * What each premade Autopilot model has learned for this player: how each of its signals has paid off in earlier
 * matches. Stored on this device only. It changes bet sizes and triggers in casual modes; it is never used in ranked.
 */
const AKEY = 'null.autopilot-memory.v1';
export const loadModelMemories = () => load<{ models: Record<string, ModelMemory> }>(AKEY, { models: {} }).models;
export const saveModelMemories = (learned: Record<string, ModelMemory>) => {
  if (!Object.keys(learned).length) return;
  save(AKEY, { models: { ...loadModelMemories(), ...learned } });
};
/** 0.3.24: what each model learned in the Developer tab on live Binance prices (kept apart from match learning). */
const DKEY = 'null.dev-autopilot-memory.v1';
export const loadDevMemories = () => load<{ models: Record<string, ModelMemory> }>(DKEY, { models: {} }).models;
export const saveDevMemories = (learned: Record<string, ModelMemory>) => {
  if (!Object.keys(learned).length) return;
  save(DKEY, { models: { ...loadDevMemories(), ...learned } });
};
/** 0.3.32: forget everything every model learned in matches. */
export const forgetAllModelMemories = () => save(AKEY, { models: {} });
export const forgetModelMemory = (key: string) => {
  const models = loadModelMemories();
  delete models[key];
  save(AKEY, { models });
};
