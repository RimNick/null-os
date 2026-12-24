/**
 * Phase 3 engine validation harness.
 *
 * Runs complete simulated matches with the local bot strategies and checks the
 * accounting invariants of EVERY account after EVERY tick. Counts genuinely
 * completed round-trip trades produced by the engine (nothing is fabricated).
 *
 *   npm run validate:engine            # default 24 matches
 *   npm run validate:engine -- 60      # custom number of matches
 *   npm run validate:engine -- 12 --pack <cacheDir> [--pack-id <id>]
 *                                      # replay a prepared HISTORICAL pack (genuine market data)
 */
import { writeFileSync } from 'node:fs';
import { LocalMatch, type MatchFormat } from '../src/core/match/match';
import { historicalMatchConfigFor, matchConfigFor } from '../src/core/config';
import { HistoricalMarketSession } from '../src/core/market/historical';
import type { HistoricalTape } from '../src/core/data/tape';
import { DiskCache, PackStore } from '../src/node/market-data';
import { slippageOf, tradeQuality } from '../src/core/scoring/rarity';
import { classifyTrade } from '../src/core/scoring/tiers';

const argv = process.argv.slice(2);
const matches = Number(argv[0] && !argv[0].startsWith('--') ? argv[0] : 24);
const packDir = argv.includes('--pack') ? argv[argv.indexOf('--pack') + 1] : null;
let tape: HistoricalTape | null = null;
let packId: string | null = null;
if (packDir) {
  const store = new PackStore(new DiskCache(packDir));
  packId = argv.includes('--pack-id') ? argv[argv.indexOf('--pack-id') + 1] : (await store.list())[0]?.id ?? null;
  if (!packId) throw new Error(`No packs in ${packDir}`);
  tape = await store.load(packId);
}
const formats: MatchFormat[] = ['solo', 'duo', 'trio', 'five'];
const started = Date.now();
let ticksChecked = 0;
let invariantChecks = 0;
const violations: string[] = [];
let trades = 0, settlementTrades = 0, protectiveTrades = 0, fills = 0, rejected = 0, partials = 0;
const tierCounts: Record<string, number> = {};
const rarityCounts: Record<string, number> = {};
const byStrategy: Record<string, { n: number; ret: number; lp: number[] }> = {};

for (let i = 0; i < matches; i++) {
  const format = formats[i % formats.length];
  const t = tape;
  const m = new LocalMatch(t
    ? { seed: `validation-${i}`, format, config: historicalMatchConfigFor('quick'), playerName: 'Validator', marketSource: { kind: 'historical', packId: packId! },
        marketFactory: (cfg) => new HistoricalMarketSession(t, cfg.market, cfg.execution, cfg.matchSeconds * cfg.acceleration) }
    : { seed: `validation-${i}`, format, config: matchConfigFor('quick'), playerName: 'Validator' });
  // The player seat is driven by a bot strategy too so every seat trades.
  m.player.strategy = m.competitors[1].strategy;
  m.onTick = () => {
    ticksChecked++;
    for (const c of m.competitors) {
      invariantChecks++;
      const errs = c.account.checkInvariants();
      if (errs.length) violations.push(`match ${i} tick ${m.market.tickIndex} ${c.id}: ${errs.join('; ')}`);
    }
  };
  m.skipPrep();
  while (m.phase !== 'settled') m.update(1000);
  const res = m.result!;
  for (const c of m.competitors) {
    const errs = c.account.checkInvariants();
    if (errs.length) violations.push(`match ${i} final ${c.id}: ${errs.join('; ')}`);
    if (c.account.openPositions().length) violations.push(`match ${i} ${c.id}: open positions after settlement`);
    fills += c.account.fills.length;
    partials += c.account.orders.filter((o) => o.status === 'partially_filled').length;
    rejected += c.account.orders.filter((o) => o.status === 'rejected').length;
    for (const t of c.account.trades) {
      trades++;
      if (t.closedBy === 'settlement') settlementTrades++;
      if (t.usedProtectiveOrder) protectiveTrades++;
      const tier = classifyTrade(t);
      tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
      // Trades closed by the end of the match never show a rarity.
      if (t.closedBy !== 'settlement') { const { rarity } = tradeQuality(t, slippageOf(t, c.account.fills)); rarityCounts[rarity] = (rarityCounts[rarity] ?? 0) + 1; }
    }
    const r = res.competitors.find((x) => x.id === c.id)!;
    const key = c.strategy?.label ?? 'player';
    byStrategy[key] ??= { n: 0, ret: 0, lp: [] };
    byStrategy[key].n++;
    byStrategy[key].ret += r.metrics.netReturn;
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  note: tape
    ? `Historical replay of pack ${packId} (${tape.header.provenance.providerName}, ${tape.header.assets.length} assets, genuine prices/volumes; execution estimated). Trades are produced by local bot strategies through the real PaperAccount engine.`
    : 'Simulated market sessions (not historical data). Trades are produced by local bot strategies through the real PaperAccount engine.',
  marketKind: tape ? 'historical' : 'synthetic',
  matches,
  ticksChecked,
  invariantChecks,
  completedTrades: trades,
  completedTradesClosedBeforeSettlement: trades - settlementTrades,
  settlementTrades,
  tradesUsingProtectiveOrders: protectiveTrades,
  fills,
  partiallyFilledOrders: partials,
  rejectedOrders: rejected,
  tierCounts,
  rarityCounts,
  averageReturnByStrategy: Object.fromEntries(Object.entries(byStrategy).map(([k, v]) => [k, +(v.ret / v.n * 100).toFixed(3) + '%'])),
  violations: violations.slice(0, 50),
  violationCount: violations.length,
  passed: violations.length === 0 && trades >= (tape ? 100 : 1000),
  seconds: (Date.now() - started) / 1000,
};
writeFileSync(tape ? 'validation-report-historical.json' : 'validation-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(violations.length ? 1 : 0);
