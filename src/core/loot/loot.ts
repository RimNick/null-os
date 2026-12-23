import { cosmetic } from '../cosmetics/catalog';
import { LOOT, lootDef, type LootDef } from '../cosmetics/loot-items';
import { RARITIES, type TwistRarity } from '../match/twists';

/**
 * CHESTS, THE REWARDS WHEEL AND THE DAILY CHEST (0.3.44). Owner-approved exception to AGENTS.md rule 1 (d): chests are
 * EARNED by playing matches and by coming back each day. They can never be bought, traded, staked or given for money,
 * and they hold cosmetics only. Every chance is shown to the player, and the wheel on screen is drawn from the same numbers that decide the result.
 *
 * Pure rules, shared by the server (online: it rolls and keeps the book) and the client (offline: this device does).
 * `roll` is a number from 0 up to 1. Every number here is a balancing proposal (rule 9).
 */
/** Scenarios also have a Mythic rarity (0.3.43); chests stop at Legendary. */
export type Rarity = Exclude<TwistRarity, 'mythic'>;
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const RARITY = RARITIES;
export type Roll = () => number;

export const WHEEL = {
  /** Share of the wheel per chest, in percent, before any wins. */
  base: { common: 50, uncommon: 27, rare: 15, epic: 6, legendary: 2 } as Record<Rarity, number>,
  /** Each win adds this many points to the legendary slice, taken from the common ones. */
  growth: 0.5,
  /** The legendary slice never grows past this. */
  max: 20,
  /** A match against bots, one the Autopilot traded, or a short one is a third of a spin. */
  thirds: 3,
  /** A match has to last this long to be worth a whole spin (Blitz lasts 300). */
  fullSeconds: 240,
  /** Shorter than this and it does not count at all. */
  minSeconds: 60,
};
/** What the server accepts for matches it did not run itself (against bots on the player's own device). */
export const REPORT_RULES = { gapSeconds: 60, perDay: 24, /** A report may come this much sooner than the match took (clocks and speed differ a little). */ clockSlack: 0.9 };

/** Chance in percent of each rarity of item, by chest. */
export const CHEST_ODDS: Record<Rarity, Record<Rarity, number>> = {
  common: { common: 72, uncommon: 22, rare: 5, epic: 0.9, legendary: 0.1 },
  uncommon: { common: 35, uncommon: 48, rare: 14, epic: 2.7, legendary: 0.3 },
  rare: { common: 0, uncommon: 42, rare: 45, epic: 11, legendary: 2 },
  epic: { common: 0, uncommon: 0, rare: 50, epic: 42, legendary: 8 },
  legendary: { common: 0, uncommon: 0, rare: 0, epic: 60, legendary: 40 },
};
/** Shards for an item you already have, and what making the item of your choice costs. */
export const SHARDS: Record<Rarity, { value: number; cost: number }> = {
  common: { value: 10, cost: 40 }, uncommon: { value: 25, cost: 100 }, rare: { value: 75, cost: 300 }, epic: { value: 200, cost: 800 }, legendary: { value: 600, cost: 2400 },
};

export type LootBook = {
  chests: Record<Rarity, number>;
  shards: number;
  /** Wins since the last legendary chest: how much the slice has grown. */
  grown: number;
  /** Thirds of a spin collected from smaller matches (0 to 2). */
  thirds: number;
  spins: number;
  opened: number;
  /** The daily chest: the day it was last collected (see dayOf, 0 = never), and how many steps of the ladder are done. */
  daily: { last: number; step: number };
};
export const emptyBook = (): LootBook => ({ chests: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }, shards: 0, grown: 0, thirds: 0, spins: 0, opened: 0, daily: { last: 0, step: 0 } });
const whole = (v: unknown, max = 1e6) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
/** A book from storage: anything missing or odd becomes zero. */
export function cleanBook(raw: unknown): LootBook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, ch = (r.chests && typeof r.chests === 'object' ? r.chests : {}) as Record<string, unknown>, d = (r.daily && typeof r.daily === 'object' ? r.daily : {}) as Record<string, unknown>;
  return { chests: Object.fromEntries(RARITY_ORDER.map((k) => [k, whole(ch[k])])) as Record<Rarity, number>, shards: whole(r.shards), grown: whole(r.grown), thirds: whole(r.thirds, WHEEL.thirds - 1), spins: whole(r.spins), opened: whole(r.opened), daily: { last: whole(d.last), step: whole(d.step) } };
}
/** Put chests in a book, for example as a reward. */
export const addChests = (b: LootBook, give: Partial<Record<Rarity, number>>): LootBook => ({ ...b, chests: Object.fromEntries(RARITY_ORDER.map((k) => [k, whole(b.chests[k] + whole(give[k]))])) as Record<Rarity, number> });
export const chestCount = (b: LootBook) => RARITY_ORDER.reduce((n, k) => n + b.chests[k], 0);

// ---------- the wheel ----------
export type Odds = Record<Rarity, number>;
export function wheelOdds(grown: number): Odds {
  const legendary = Math.min(WHEEL.max, WHEEL.base.legendary + WHEEL.growth * grown);
  return { ...WHEEL.base, legendary, common: WHEEL.base.common - (legendary - WHEEL.base.legendary) };
}
/** Order of the slices. A rarity with several slices shares its chance equally between them. */
export const SLICE_ORDER: Rarity[] = ['legendary', 'common', 'uncommon', 'rare', 'common', 'uncommon', 'epic', 'common', 'rare', 'uncommon', 'common'];
export type Slice = { tier: Rarity; from: number; to: number };
/** The wheel as parts of a full turn, from 0 to 1. The roll IS the place where the wheel stops. */
export function wheelSlices(odds: Odds): Slice[] {
  let at = 0;
  return SLICE_ORDER.map((tier) => { const from = at; at += odds[tier] / 100 / SLICE_ORDER.filter((x) => x === tier).length; return { tier, from, to: at }; });
}
export const sliceAt = (slices: Slice[], at: number) => slices.find((s) => at < s.to) ?? slices[slices.length - 1];

export type MatchFacts = { mode: string; victory: boolean; trades: number; seconds: number; autopilot?: boolean; forfeited?: boolean };
/** Thirds of a spin a finished match is worth. */
export function creditOf(m: MatchFacts): number {
  if (m.forfeited || m.trades < 1 || m.seconds < WHEEL.minSeconds) return 0;
  if (m.mode === 'bots') return 1;
  if (m.mode !== 'ranked' && m.mode !== 'casual' && m.mode !== 'standing' && m.mode !== 'winner') return 0;
  return m.autopilot || m.seconds < WHEEL.fullSeconds ? 1 : WHEEL.thirds;
}

export type SpinOutcome =
  /** A spin: `at` is where the wheel stops. `grownBefore` to `grown` is what this match's win added. */
  | { kind: 'spin'; at: number; chest: Rarity; grownBefore: number; grown: number }
  | { kind: 'part'; thirds: number };

/** Count a finished match. Null when it earns nothing. */
export function countMatch(book: LootBook, m: MatchFacts, roll: Roll): { book: LootBook; outcome: SpinOutcome } | null {
  const credit = creditOf(m);
  if (!credit) return null;
  const full = credit >= WHEEL.thirds, thirds = book.thirds + (full ? 0 : credit);
  if (!full && thirds < WHEEL.thirds) return { book: { ...book, thirds }, outcome: { kind: 'part', thirds } };
  const grown = book.grown + (full && m.victory ? 1 : 0), at = roll();
  const chest = sliceAt(wheelSlices(wheelOdds(grown)), at).tier;
  return {
    book: { ...book, thirds: full ? thirds : 0, spins: book.spins + 1, grown: chest === 'legendary' ? 0 : grown, chests: { ...book.chests, [chest]: book.chests[chest] + 1 } },
    outcome: { kind: 'spin', at, chest, grownBefore: book.grown, grown },
  };
}

// ---------- the daily chest ----------
/**
 * One free chest a day, better each day of the week. A single missed day costs nothing. Every further missed day in a row
 * moves you one step back, but never below the start of the week you are in, so nobody starts from nothing again.
 */
export const DAILY = {
  week: ['common', 'common', 'uncommon', 'uncommon', 'rare', 'rare', 'epic'] as Rarity[],
  /** The last chest of every fourth week is a legendary one. */
  weeksToLegendary: 4,
  /** Missed days in a row that cost nothing. */
  freeMisses: 1,
};
export const DAY_MS = 86_400_000;
/** Days are counted in UTC, so they turn at the same moment for everybody. */
export const dayOf = (ms: number) => Math.floor(ms / DAY_MS);
/** The chest on a step of the ladder, counted from 1. */
export const dailyChest = (step: number): Rarity => (step % (DAILY.week.length * DAILY.weeksToLegendary) === 0 ? 'legendary' : DAILY.week[(step - 1) % DAILY.week.length]);
export type DailyView = {
  /** Today's chest can be collected. */
  ready: boolean;
  /** The step collected next (or, when today's is done, the one just collected). */
  step: number;
  chest: Rarity;
  /** Steps lost to missed days. */
  lost: number;
  /** Days missed since the last chest. */
  missed: number;
};
export function dailyView(book: LootBook, now: number): DailyView {
  const today = dayOf(now), { last, step } = book.daily;
  if (last && today <= last) return { ready: false, step, chest: dailyChest(step), lost: 0, missed: 0 };
  const missed = last ? today - last - 1 : 0, week = DAILY.week.length;
  const kept = Math.max(Math.floor(step / week) * week, step - Math.max(0, missed - DAILY.freeMisses));
  return { ready: true, step: kept + 1, chest: dailyChest(kept + 1), lost: step - kept, missed };
}
/** Collect today's chest. Null when it was already collected. */
export function claimDaily(book: LootBook, now: number): { book: LootBook; chest: Rarity } | null {
  const v = dailyView(book, now);
  if (!v.ready) return null;
  return { chest: v.chest, book: { ...book, daily: { last: dayOf(now), step: v.step }, chests: { ...book.chests, [v.chest]: book.chests[v.chest] + 1 } } };
}

/** Seconds a seat really played: until it was knocked out, or until now. */
export function playedSeconds(m: { liveElapsedMs: number; tickRealMs: number; market: { tickIndex: number }; outs: Array<{ id: string; tick: number }> }, seatId: string): number {
  const out = m.outs.find((o) => o.id === seatId);
  return Math.max(0, m.liveElapsedMs - (out ? (m.market.tickIndex - out.tick) * m.tickRealMs : 0)) / 1000;
}

// ---------- opening and making ----------
export type Prize = { key: string; rarity: Rarity; /** You had it already: it became this many shards. */ shards: number };
export function openChest(book: LootBook, chest: Rarity, owns: (key: string) => boolean, roll: Roll): { book: LootBook; prize: Prize } | null {
  if (!RARITY_ORDER.includes(chest) || book.chests[chest] < 1) return null;
  let r = roll() * 100, rarity = RARITY_ORDER.filter((k) => CHEST_ODDS[chest][k] > 0).at(-1)!;
  for (const k of RARITY_ORDER) { const p = CHEST_ODDS[chest][k]; if (r < p) { rarity = k; break; } r -= p; }
  const pool = LOOT.filter((x) => x.rarity === rarity), item = pool[Math.min(pool.length - 1, Math.floor(roll() * pool.length))];
  const shards = owns(item.key) ? SHARDS[rarity].value : 0;
  return { book: { ...book, opened: book.opened + 1, shards: book.shards + shards, chests: { ...book.chests, [chest]: book.chests[chest] - 1 } }, prize: { key: item.key, rarity, shards } };
}
/** Pay shards for one item of your choice. Null when it is not a chest item, you have it, or there are too few shards. */
export function makeItem(book: LootBook, key: string, owns: (key: string) => boolean): { book: LootBook; item: LootDef } | null {
  const item = lootDef(key);
  if (!item || !cosmetic(key) || owns(key) || book.shards < SHARDS[item.rarity].cost) return null;
  return { book: { ...book, shards: book.shards - SHARDS[item.rarity].cost }, item };
}
