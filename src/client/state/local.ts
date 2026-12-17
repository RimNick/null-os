import { load, save } from '../storage';
import type { StrategySpec } from '../../core/workshop/strategy';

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
export type Clan = { name: string; tag: string; color: string; motto: string; createdAt: string; seed: string };
const CKEY = 'null.clan.v1';
export const loadClan = () => load<{ clan: Clan | null }>(CKEY, { clan: null }).clan;
export const saveClan = (clan: Clan | null) => save(CKEY, { clan });
