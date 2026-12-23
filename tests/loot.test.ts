import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COSMETICS, cosmetic } from '../src/core/cosmetics/catalog';
import { isLootKey, LOOT, LOOT_BANNERS } from '../src/core/cosmetics/loot-items';
import { addChests, CHEST_ODDS, chestCount, claimDaily, cleanBook, countMatch, creditOf, dailyChest, dailyView, DAY_MS, emptyBook, makeItem, openChest, playedSeconds, RARITY_ORDER, SHARDS, sliceAt, WHEEL, wheelOdds, wheelSlices, type LootBook, type MatchFacts, type Rarity } from '../src/core/loot/loot';
import { createRng } from '../src/core/rng';
import { BANNER_ART } from '../src/client/loot/banners';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { startServer } from '../server/index';

const sum = (o: Record<Rarity, number>) => RARITY_ORDER.reduce((a, k) => a + o[k], 0);
const win: MatchFacts = { mode: 'ranked', victory: true, trades: 3, seconds: 600 };
const book = (p: Partial<LootBook> = {}): LootBook => ({ ...emptyBook(), ...p });

describe('the rewards wheel (0.3.44)', () => {
  it('always adds up to 100%, and grows the legendary slice a little with each win up to a limit', () => {
    for (const grown of [0, 1, 7, 36, 500]) expect(sum(wheelOdds(grown))).toBeCloseTo(100, 9);
    expect(wheelOdds(0).legendary).toBe(2);
    expect(wheelOdds(1).legendary).toBe(2.5);
    expect(wheelOdds(500).legendary).toBe(WHEEL.max);
    for (const k of ['uncommon', 'rare', 'epic'] as const) expect(wheelOdds(500)[k]).toBe(WHEEL.base[k]);
  });
  it('draws slices exactly as large as the chances that decide the result', () => {
    for (const grown of [0, 9, 60]) {
      const odds = wheelOdds(grown), slices = wheelSlices(odds);
      expect(slices[0].from).toBe(0);
      expect(slices.at(-1)!.to).toBeCloseTo(1, 9);
      for (const k of RARITY_ORDER) expect(slices.filter((s) => s.tier === k).reduce((a, s) => a + (s.to - s.from) * 100, 0)).toBeCloseTo(odds[k], 9);
      for (let i = 1; i < slices.length; i++) expect(slices[i].tier).not.toBe(slices[i - 1].tier);
    }
  });
  it('lands on each chest as often as the odds say', () => {
    const rng = createRng('wheel'), n = 60_000, got = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }, slices = wheelSlices(wheelOdds(10));
    for (let i = 0; i < n; i++) got[sliceAt(slices, rng.next()).tier]++;
    for (const k of RARITY_ORDER) expect(Math.abs((got[k] / n) * 100 - wheelOdds(10)[k])).toBeLessThan(0.8);
  });
  it('grows before the spin, keeps growing on wins, and starts again after a legendary chest', () => {
    const miss = countMatch(book({ grown: 3 }), win, () => 0.9)!;
    expect(miss.outcome).toMatchObject({ kind: 'spin', grownBefore: 3, grown: 4 });
    expect(miss.book.grown).toBe(4);
    expect(chestCount(miss.book)).toBe(1);
    const hit = countMatch(book({ grown: 3 }), win, () => 0.039)!; // 4% now, so 3.9% lands on it
    expect(hit.outcome).toMatchObject({ chest: 'legendary', grownBefore: 3, grown: 4 });
    expect(hit.book).toMatchObject({ grown: 0, chests: { legendary: 1 } });
    expect(countMatch(book({ grown: 3 }), { ...win, victory: false }, () => 0.9)!.book.grown).toBe(3);
  });
  it('gives a full spin for real matches, a third for easy ones, and nothing for the rest', () => {
    expect(creditOf(win)).toBe(3);
    expect(creditOf({ ...win, mode: 'standing' })).toBe(3);
    expect(creditOf({ ...win, mode: 'bots' })).toBe(1);
    expect(creditOf({ ...win, autopilot: true })).toBe(1);
    expect(creditOf({ ...win, seconds: 120 })).toBe(1);
    for (const m of [{ forfeited: true }, { trades: 0 }, { seconds: 30 }, { mode: 'personal' }, { mode: 'boss' }, { mode: 'custom' }]) expect(creditOf({ ...win, ...m })).toBe(0);
    let b = book();
    for (const kind of ['part', 'part', 'spin'] as const) { const r = countMatch(b, { ...win, mode: 'bots' }, () => 0.5)!; expect(r.outcome.kind).toBe(kind); b = r.book; }
    expect(b).toMatchObject({ thirds: 0, spins: 1, grown: 0 });
  });
  it('counts a knocked out trader only until they were out', () => {
    const m = { liveElapsedMs: 600_000, tickRealMs: 500, market: { tickIndex: 1200 }, outs: [{ id: 'a', tick: 400 }] };
    expect(playedSeconds(m, 'a')).toBe(200);
    expect(playedSeconds(m, 'b')).toBe(600);
  });
});

describe('chests (0.3.44)', () => {
  it('has odds that add up to 100%, get better with the chest, and always point at real items', () => {
    for (const c of RARITY_ORDER) {
      expect(sum(CHEST_ODDS[c]), c).toBeCloseTo(100, 9);
      for (const k of RARITY_ORDER) if (CHEST_ODDS[c][k]) expect(LOOT.some((x) => x.rarity === k)).toBe(true);
    }
    for (let i = 1; i < 5; i++) expect(CHEST_ODDS[RARITY_ORDER[i]].legendary).toBeGreaterThan(CHEST_ODDS[RARITY_ORDER[i - 1]].legendary);
    expect(new Set(LOOT.map((x) => x.key)).size).toBe(LOOT.length);
    for (const x of LOOT) { const item = cosmetic(x.key); expect(item?.name, x.key).toBe(x.name); expect(item?.free, x.key).toBeFalsy(); expect(item!.how).toMatch(/chest/i); }
    for (const b of LOOT_BANNERS) expect(typeof BANNER_ART[b.id]).toBe('function');
    expect(COSMETICS.filter((c) => isLootKey(c.key)).length).toBe(LOOT.length);
  });
  it('gives what the odds say, turns repeats into shards, and never opens a chest you do not have', () => {
    const rng = createRng('chest'), n = 40_000, got = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }, b = book({ chests: { common: 0, uncommon: 0, rare: 1, epic: 0, legendary: 0 } });
    for (let i = 0; i < n; i++) got[openChest(b, 'rare', () => false, () => rng.next())!.prize.rarity]++;
    for (const k of RARITY_ORDER) expect(Math.abs((got[k] / n) * 100 - CHEST_ODDS.rare[k])).toBeLessThan(1);
    const r = openChest(b, 'rare', () => true, () => 0.999999)!;
    expect(r.prize).toMatchObject({ rarity: 'legendary', shards: SHARDS.legendary.value });
    expect(r.book).toMatchObject({ shards: SHARDS.legendary.value, opened: 1 });
    expect(chestCount(r.book)).toBe(0);
    expect(openChest(r.book, 'rare', () => false, () => 0)).toBeNull();
    expect(openChest(b, 'golden' as Rarity, () => false, () => 0)).toBeNull();
  });
  it('makes one chosen item for shards, only when it can be paid and is not owned', () => {
    const b = book({ shards: 300 });
    expect(makeItem(b, 'banner:tide', () => false)?.book.shards).toBe(0);
    expect(makeItem(b, 'banner:nullcore', () => false)).toBeNull();
    expect(makeItem(b, 'banner:tide', () => true)).toBeNull();
    expect(makeItem(b, 'banner:obsidian', () => false)).toBeNull();
  });
  it('repairs a damaged book', () => {
    expect(cleanBook(null)).toEqual(emptyBook());
    expect(cleanBook({ chests: { common: -3, rare: 2.7, epic: 'x' }, shards: NaN, thirds: 9, daily: { last: 5 } })).toEqual(book({ chests: { common: 0, uncommon: 0, rare: 2, epic: 0, legendary: 0 }, thirds: 2, daily: { last: 5, step: 0 } }));
    expect(addChests(emptyBook(), { epic: 2, rare: -4 }).chests).toMatchObject({ epic: 2, rare: 0 });
  });
});

describe('the daily chest (0.3.44)', () => {
  const T = 20_000 * DAY_MS + 5000, on = (b: LootBook, day: number) => claimDaily(b, T + day * DAY_MS);
  it('gets better through the week and ends every fourth week with a legendary chest', () => {
    let b = book(); const got: Rarity[] = [];
    for (let d = 0; d < 28; d++) { const r = on(b, d)!; got.push(r.chest); b = r.book; expect(on(b, d)).toBeNull(); }
    expect(got.slice(0, 7)).toEqual(['common', 'common', 'uncommon', 'uncommon', 'rare', 'rare', 'epic']);
    expect(got[13]).toBe('epic'); expect(got[27]).toBe('legendary'); expect(dailyChest(29)).toBe('common');
    expect(chestCount(b)).toBe(28);
  });
  it('forgives one missed day, steps back for more, and never below the start of the week', () => {
    const at = (step: number) => book({ daily: { last: 20_000, step } }), view = (step: number, gap: number) => dailyView(at(step), T + gap * DAY_MS);
    expect(view(4, 0)).toMatchObject({ ready: false, step: 4 });
    expect(view(4, 1)).toMatchObject({ ready: true, step: 5, lost: 0, missed: 0 });
    expect(view(4, 2)).toMatchObject({ step: 5, lost: 0, missed: 1 });
    expect(view(4, 3)).toMatchObject({ step: 4, lost: 1, missed: 2 });
    expect(view(4, 60)).toMatchObject({ step: 1, lost: 4 });
    expect(view(9, 60)).toMatchObject({ step: 8, lost: 2 });
    // A finished week stays finished: waiting never brings the epic chest around again.
    expect(view(7, 5)).toMatchObject({ step: 8, lost: 0, chest: 'common' });
  });
  it('does not pay twice when the clock is turned back', () => { const b = on(book(), 3)!.book; expect(on(b, 1)).toBeNull(); });
});

describe('chests on the server (0.3.44)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = async (ok: () => boolean) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > 5000) throw new Error('timed out'); await wait(15); } };
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-loot-')), SEASON_ID: 's0', ACCOUNTS: 'optional', QUEUE_WAIT_SECONDS: '0.2', ACCEPT_SECONDS: '3', TIME_SCALE: '40' }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  type Loot = Extract<ServerMsg, { t: 'loot' }>;
  async function join_(name: string) {
    const net = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name }), got: Loot[] = [], items: string[][] = []; let id = '';
    net.on('welcome', (m) => { id = m.playerId; }); net.on('loot', (m) => { got.push(m); }); net.on('cosmetics', (m) => { items.push(m.cosmetics.earned); });
    net.connect(); await until(() => got.length > 0);
    const ask = async (m: Parameters<typeof net.send>[0]) => { const n = got.length; net.send(m); await until(() => got.length > n); return got.at(-1)!; };
    return { net, got, items, ask, get id() { return id; } };
  }

  it('opens, makes and pays the daily chest only from its own book', async () => {
    const a = await join_('Alice');
    expect(chestCount(a.got[0].book)).toBe(0);
    expect((await a.ask({ t: 'lootOpen', chest: 'legendary' })).error).toBeTruthy();
    expect((await a.ask({ t: 'lootMake', key: 'banner:slate' })).error).toBeTruthy();
    expect(await a.ask({ t: 'lootDaily' })).toMatchObject({ daily: 'common', book: { chests: { common: 1 }, daily: { step: 1 } } });
    expect((await a.ask({ t: 'lootDaily' })).error).toBeTruthy();
    const { prize } = await a.ask({ t: 'lootOpen', chest: 'common' });
    expect(prize!.shards).toBe(0);
    expect(srv.hub.store.cosmeticsOf(a.id).earned).toContain(prize!.key);
    expect(a.items.at(-1)).toContain(prize!.key);
    srv.hub.store.giveChests(a.id, { epic: 2 }, 'test'); srv.hub.lootChanged(a.id);
    await until(() => a.got.at(-1)!.book.chests.epic === 2);
    a.net.disconnect();
  });
  it('ignores a claim to own chest items, and shows a chest banner only to its owner', async () => {
    const b = await join_('Bob');
    b.net.send({ t: 'avatar', earned: ['banner:nullcore', 'avatar.hat:dragonhelm', 'win:meteor'], banner: 'nullcore' });
    b.net.send({ t: 'avatar', banner: 'ember' });
    await until(() => srv.hub.store.get(b.id)?.banner === 'ember');
    expect(srv.hub.store.cosmeticsOf(b.id).earned.filter(isLootKey)).toEqual([]);
    srv.hub.store.changeItems(b.id, 'grant', ['banner:nullcore']); srv.hub.cosmeticsChanged(b.id);
    b.net.send({ t: 'avatar', banner: 'nullcore' });
    await until(() => srv.hub.store.get(b.id)?.banner === 'nullcore');
    srv.hub.store.changeItems(b.id, 'block', ['banner:nullcore']); srv.hub.cosmeticsChanged(b.id);
    expect(srv.hub.store.get(b.id)?.banner).toBeUndefined();
    b.net.disconnect();
  });
  it('spins at the end of an online match, and sends the result to the player it belongs to', async () => {
    const d = await join_('Dee'); let result: Extract<ServerMsg, { t: 'result' }> | null = null, live = false;
    d.net.on('matchFound', (m) => d.net.send({ t: 'accept', matchId: m.matchId })); d.net.on('matchStart', () => { live = true; }); d.net.on('result', (m) => { result = m; });
    d.net.send({ t: 'queue', format: 'solo', preset: 'quick' });
    await until(() => live);
    d.net.send({ t: 'ready' } as never);
    const order = (side: 'buy' | 'sell', n: number) => d.net.send({ t: 'order', req: { clientOrderId: `d-${side}-${n}`, symbol: 'BTC', side, type: 'market', quantity: 0.01 } });
    for (let n = 0; n < 40 && !result; n++) { order('buy', n); await wait(60); order('sell', n); await wait(60); }
    await until(() => !!result);
    // Two minutes is a short match, so it counts for a third, like the record the server kept.
    expect(result!.loot).toEqual({ kind: 'part', thirds: 1 });
    expect(srv.hub.store.lootOf(d.id).thirds).toBe(1);
    d.net.disconnect();
  }, 20_000);
  it('counts reported bot matches as thirds, not too fast and not without limit', async () => {
    const c = await join_('Cara'), report = () => c.ask({ t: 'lootMatch', trades: 4, seconds: 300 }), rec = () => srv.hub.store.get(c.id)!;
    expect((await report()).spin).toEqual({ kind: 'part', thirds: 1 });
    expect((await report()).spin).toBeNull(); // five minutes have not passed
    rec().lootReports!.at -= 300_000;
    expect((await report()).spin).toEqual({ kind: 'part', thirds: 2 });
    rec().lootReports!.at -= 300_000;
    const spun = await report();
    expect(spun.spin).toMatchObject({ kind: 'spin', grown: 0 });
    expect(chestCount(spun.book)).toBe(1);
    rec().lootReports = { ...rec().lootReports!, at: 0, count: 24 };
    expect((await report()).spin).toBeNull();
    c.net.disconnect();
  });
});
