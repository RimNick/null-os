import { load, save } from '../storage';
import type { StrategySpec } from '../../core/workshop/strategy';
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
 * Local clan (first version). Created and stored on this device. Other members are simulated stand-ins,
 * labelled as such, until the online service exists. Only your own matches count towards clan progress.
 */
export type Clan = {
  name: string; tag: string; color: string; motto: string; createdAt: string; seed: string;
  /** Crest shape and symbol (0.3.35). Clans founded earlier fall back to the hexagon with the slash mark. */
  shape?: CrestShape; symbol?: CrestSymbol;
  /** Banked clan totals (0.3.35), see core/clans/progress.ts. */
  totals?: ClanTotals;
};
const CKEY = 'null.clan.v1';
export const loadClan = () => load<{ clan: Clan | null }>(CKEY, { clan: null }).clan;
export const saveClan = (clan: Clan | null) => save(CKEY, { clan });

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
