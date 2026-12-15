/**
 * Phase 3 engine validation harness.
 *
 * Runs complete simulated matches with the local bot strategies and checks the
 * accounting invariants of EVERY account after EVERY tick. Counts genuinely
 * completed round-trip trades produced by the engine (nothing is fabricated).
 *
 *   npm run validate:engine            # default 24 matches
 *   npm run validate:engine -- 60      # custom number of matches
 */
import { writeFileSync } from 'node:fs';
import { LocalMatch, type MatchFormat } from '../src/core/match/match';
import { matchConfigFor } from '../src/core/config';
import { classifyTrade } from '../src/core/scoring/tiers';

const matches = Number(process.argv[2] ?? 24);
const formats: MatchFormat[] = ['solo', 'duo', 'trio', 'five'];
const started = Date.now();
let ticksChecked = 0;
let invariantChecks = 0;
const violations: string[] = [];
let trades = 0, settlementTrades = 0, protectiveTrades = 0, fills = 0, rejected = 0, partials = 0;
const tierCounts: Record<string, number> = {};
const byStrategy: Record<string, { n: number; ret: number; lp: number[] }> = {};

for (let i = 0; i < matches; i++) {
  const format = formats[i % formats.length];
  const m = new LocalMatch({ seed: `validation-${i}`, format, config: matchConfigFor('quick'), playerName: 'Validator' });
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
  note: 'Simulated market sessions (not historical data). Trades are produced by local bot strategies through the real PaperAccount engine.',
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
  averageReturnByStrategy: Object.fromEntries(Object.entries(byStrategy).map(([k, v]) => [k, +(v.ret / v.n * 100).toFixed(3) + '%'])),
  violations: violations.slice(0, 50),
  violationCount: violations.length,
  passed: violations.length === 0 && trades >= 1000,
  seconds: (Date.now() - started) / 1000,
};
writeFileSync('validation-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(violations.length ? 1 : 0);
