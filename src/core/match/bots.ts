import type { Rng } from '../rng';
import type { MarketSession } from '../market/marketSession';
import type { PaperAccount } from '../trading/account';

/**
 * LOCAL SIMULATED OPPONENTS. Clearly identified as bots in the UI.
 * They trade through exactly the same PaperAccount and see only revealed market
 * data, so they follow the same information restrictions as players.
 * They exist for Phase 4 local play and Phase 3/6 engine + scoring validation.
 */
/** Per-bot variation so two bots with the same strategy do not trade identically. */
export type Persona = { offset: number; size: number; k: number };
export type BotContext = { market: MarketSession; account: PaperAccount; rng: Rng; tick: number; persona: Persona; nextId: () => string };

export function makePersona(rng: Rng): Persona {
  return { offset: rng.int(0, 17), size: rng.range(0.7, 1.3), k: rng.range(0.75, 1.3) };
}
export type BotStrategy = { key: string; label: string; act(ctx: BotContext): void };

const ret = (m: MarketSession, s: string, ticks: number) => {
  const p = m.recentPrices(s, ticks + 1);
  return p.length > 1 ? p[p.length - 1] / p[0] - 1 : 0;
};

function buyWithProtection(ctx: BotContext, symbol: string, equityShare: number, stopPct: number | null, tpPct: number | null) {
  const { account: a, market: m } = ctx;
  const q = m.quote(symbol);
  const budget = Math.min(a.cash * 0.98, a.equity() * Math.min(0.95, equityShare * ctx.persona.size));
  if (budget < 20) return;
  let qty = budget / (q.ask * 1.02);
  qty = Math.min(qty, a.maxBuyQuantity(symbol));
  if (qty * q.ask < 10) return;
  const res = a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'buy', type: 'market', quantity: qty });
  if (!res.ok) return;
  const held = a.position(symbol)?.quantity ?? 0;
  if (held <= 0) return;
  if (stopPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: q.bid * (1 - stopPct) });
  if (tpPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'sell', type: 'take_profit', quantity: held, triggerPrice: q.bid * (1 + tpPct) });
}

function sellAll(ctx: BotContext, symbol: string) {
  const p = ctx.account.position(symbol);
  if (!p) return;
  ctx.account.submit({ clientOrderId: ctx.nextId(), symbol, side: 'sell', type: 'market', quantity: p.quantity });
}

const liquid = (m: MarketSession, maxTier: number) => m.assets.filter((a) => a.tier <= maxTier).map((a) => a.symbol);

export const STRATEGIES: Record<string, BotStrategy> = {
  momentum: {
    key: 'momentum', label: 'Momentum',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 12 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 3) return;
      const ranked = liquid(m, 3).map((s) => ({ s, r: ret(m, s, 60) })).sort((x, y) => y.r - x.r);
      const pick = ranked.find((x) => x.r > 0.012 * ctx.persona.k && !a.position(x.s));
      if (pick) buyWithProtection(ctx, pick.s, 0.25, 0.025, 0.04);
    },
  },
  passive: {
    key: 'passive', label: 'Passive holder',
    act(ctx) {
      const { account: a } = ctx;
      if (a.fills.length > 0) return;
      // Historical universes are discovered automatically, so never assume a symbol exists.
      if (ctx.market.hasAsset('BTC')) buyWithProtection(ctx, 'BTC', 0.45, 0.08, null);
      if (ctx.market.hasAsset('ETH')) buyWithProtection(ctx, 'ETH', 0.3, 0.08, null);
    },
  },
  meanReversion: {
    key: 'meanReversion', label: 'Mean reversion',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 6 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 4) return;
      const dips = liquid(m, 3).map((s) => ({ s, r: ret(m, s, 60) })).filter((x) => x.r < -0.02 * ctx.persona.k && !a.position(x.s));
      dips.sort((x, y) => x.r - y.r);
      if (dips[0]) buyWithProtection(ctx, dips[0].s, 0.2, 0.02, 0.015);
    },
  },
  random: {
    key: 'random', label: 'Random (reckless)',
    act(ctx) {
      const { rng, market: m, account: a } = ctx;
      if (rng.next() > 0.06) return;
      const held = a.openPositions();
      if (held.length && rng.next() < 0.45) {
        sellAll(ctx, rng.pick(held).symbol);
      } else {
        buyWithProtection(ctx, rng.pick(m.assets).symbol, rng.range(0.1, 0.5), null, null);
      }
    },
  },
  trend: {
    key: 'trend', label: 'Risk-managed trend',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 12 !== 0) return;
      const { market: m, account: a } = ctx;
      for (const s of ['BTC', 'ETH', 'SOL', 'LINK', 'AVAX', 'DOGE'].filter((x) => m.hasAsset(x))) {
        const p = m.recentPrices(s, 240);
        if (p.length < 240) continue;
        const ema = (n: number) => p.reduce((e, x, i) => (i === 0 ? x : e + (2 / (n + 1)) * (x - e)), p[0]);
        const fast = ema(36), slow = ema(144);
        const pos = a.position(s);
        if (!pos && fast > slow * (1 + 0.002 * ctx.persona.k) && a.openPositions().length < 3) buyWithProtection(ctx, s, 0.2, 0.015, 0.03);
        else if (pos && fast < slow) sellAll(ctx, s);
      }
    },
  },
  speculative: {
    key: 'speculative', label: 'Speculative microcaps',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 18 !== 0) return;
      const { market: m, account: a, rng } = ctx;
      for (const p of a.openPositions()) if (ret(m, p.symbol, 36) < -0.04 || rng.next() < 0.1) sellAll(ctx, p.symbol);
      if (a.openPositions().length >= 2) return;
      const cands = m.assets.filter((x) => x.tier >= 4).map((x) => ({ s: x.symbol, r: ret(m, x.symbol, 24) })).sort((x, y) => y.r - x.r);
      const pick = cands.find((c) => !a.position(c.s));
      if (pick && pick.r > 0) buyWithProtection(ctx, pick.s, 0.35, null, 0.06);
    },
  },
  breakout: {
    key: 'breakout', label: 'Technical breakout',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 6 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 3) return;
      for (const s of liquid(m, 2)) {
        if (a.position(s)) continue;
        const p = m.recentPrices(s, 360);
        if (p.length < 360) continue;
        const last = p[p.length - 1];
        const prevHigh = Math.max(...p.slice(0, -6));
        if (last > prevHigh * (1 + 0.001 * ctx.persona.k)) { buyWithProtection(ctx, s, 0.2, 0.012, 0.025); return; }
      }
    },
  },
  idle: {
    key: 'idle', label: 'Idle (does not trade)',
    act() {},
  },
};

export const BOT_ROSTER: Array<{ name: string; strategy: keyof typeof STRATEGIES }> = [
  { name: 'Darth Trader', strategy: 'momentum' },
  { name: 'Kevin', strategy: 'passive' },
  { name: 'Buy Hard', strategy: 'meanReversion' },
  { name: 'The Last of Funds', strategy: 'random' },
  { name: 'Gank of America', strategy: 'trend' },
  { name: 'Better Call SOL', strategy: 'speculative' },
  { name: 'Buylo Ren', strategy: 'breakout' },
  { name: 'Game of Loans', strategy: 'momentum' },
  { name: 'Stop Loss Steve', strategy: 'trend' },
  { name: 'Spread Thin', strategy: 'meanReversion' },
  { name: 'Candle Bearer', strategy: 'breakout' },
  { name: 'Quiet Ledger', strategy: 'passive' },
];
