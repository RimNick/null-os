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
export type Persona = { offset: number; size: number; k: number; skill: number };
export type BotContext = { market: MarketSession; account: PaperAccount; rng: Rng; tick: number; persona: Persona; nextId: () => string };

/**
 * `skill` (0.3.8, 0..1) is drawn around the match's bot skill (scaled to the player's rank by the client).
 * High skill: cuts losers and banks gains (applySkill). Low skill: reacts late and sometimes chases a move with no stop.
 */
export function makePersona(rng: Rng, baseSkill = 0.5): Persona {
  const offset = rng.int(0, 17), size = rng.range(0.7, 1.3), k = rng.range(0.75, 1.3);
  return { offset, size, k, skill: Math.max(0, Math.min(1, baseSkill + rng.range(-0.15, 0.15))) };
}

/** Bot balance numbers (0.3.8). */
export const BOT_SKILL = {
  /** Loss from cost at which a bot of skill s cuts the position: cutLossMax - (cutLossMax - cutLossMin) * s. Skill below discipline never cuts. */
  discipline: 0.45, cutLossMax: 0.06, cutLossMin: 0.02,
  /** Gain at which a skilled bot sells half (once per position). */
  bankGain: 0.05,
  /** Chance per tick of a low-skill chase trade: mistakeRate * (1 - skill). */
  mistakeRate: 0.004,
};

/** Shared risk behaviour layered on every strategy, run after its own act(). Uses revealed data only. */
export function applySkill(ctx: BotContext, banked: Set<string>) {
  const { account: a, market: m, persona: p, rng } = ctx;
  if ((ctx.tick + p.offset) % 6 === 0 && p.skill >= BOT_SKILL.discipline) {
    const cut = BOT_SKILL.cutLossMax - (BOT_SKILL.cutLossMax - BOT_SKILL.cutLossMin) * p.skill;
    for (const pos of a.openPositions()) {
      const value = pos.quantity * m.quote(pos.symbol).bid;
      const r = value / pos.costBasis - 1;
      if (r < -cut) { sellAll(ctx, pos.symbol); banked.delete(pos.symbol); }
      else if (r > BOT_SKILL.bankGain && p.skill > 0.65 && !banked.has(pos.symbol)) {
        const q = pos.quantity / 2;
        if (q * m.quote(pos.symbol).bid > 10 && a.submit({ clientOrderId: ctx.nextId(), symbol: pos.symbol, side: 'sell', type: 'market', quantity: q }).ok) banked.add(pos.symbol);
      }
    }
  }
  if (rng.next() < BOT_SKILL.mistakeRate * (1 - p.skill) && a.openPositions().length < 4) {
    // The classic mistake: buy whatever just jumped most, big, with no stop.
    const movers = m.assets.filter((x) => !x.assetClass).map((x) => ({ s: x.symbol, r: ret(m, x.symbol, 30) })).sort((x, y) => y.r - x.r);
    if (movers[0] && movers[0].r > 0.01) buyWithProtection(ctx, movers[0].s, 0.35, null, null);
  }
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
      const { market: m, account: a, rng, persona: per } = ctx;
      for (const p of a.openPositions()) if (ret(m, p.symbol, 36) < -0.04 || rng.next() < 0.1) sellAll(ctx, p.symbol);
      if (a.openPositions().length >= (per.skill > 0.6 ? 1 : 2)) return;
      const cands = m.assets.filter((x) => x.tier >= 4 && !x.assetClass).map((x) => ({ s: x.symbol, r: ret(m, x.symbol, 24) })).sort((x, y) => y.r - x.r);
      const pick = cands.find((c) => !a.position(c.s));
      // 0.3.8: skilled speculators want a clearer move and bet smaller (microcap spreads are wide).
      if (pick && pick.r > 0.01 * per.skill) buyWithProtection(ctx, pick.s, 0.35 * (1.2 - 0.6 * per.skill), null, 0.06);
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
  newsReader: {
    key: 'newsReader', label: 'News reader',
    act(ctx) {
      const { market: m, account: a, persona: p } = ctx;
      // Reads public headlines only, waits a few ticks (longer when less skilled) and follows the price reaction, never the wording.
      const delay = 3 + Math.round((1 - p.skill) * 6);
      const hs = m.headlines();
      const h = hs[hs.length - 1];
      if (!h || ctx.tick - h.tickIndex !== delay) return;
      for (const s of h.symbols.slice(0, 2)) {
        if (!m.hasAsset(s)) continue;
        const since = m.recentPrices(s, delay + 1);
        if (since.length < 2) continue;
        const r = since[since.length - 1] / since[0] - 1;
        const pos = a.position(s);
        if (!pos && r > 0.004 * p.k && a.openPositions().length < 3) buyWithProtection(ctx, s, 0.2, 0.02, 0.03);
        else if (pos && r < -0.005 * p.k) sellAll(ctx, s);
      }
    },
  },
  bounceHunter: {
    key: 'bounceHunter', label: 'Bounce hunter',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 3 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 2) return;
      // After any sharp drop (Market Events included, though it never knows which kind), buy once price turns back up.
      for (const s of liquid(m, 2)) {
        if (a.position(s)) continue;
        const p = m.recentPrices(s, 61);
        if (p.length < 61) continue;
        const hi = Math.max(...p.slice(0, 45)), lo = Math.min(...p.slice(40));
        const last = p[p.length - 1], prev = p[p.length - 4];
        if (lo / hi - 1 < -0.035 * ctx.persona.k && last > prev && last > lo * 1.005) { buyWithProtection(ctx, s, 0.3, 0.025, 0.04); return; }
      }
    },
  },
  scalper: {
    key: 'scalper', label: 'Scalper',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 3 !== 0) return;
      const { market: m, account: a } = ctx;
      for (const s of ['BTC', 'ETH'].filter((x) => m.hasAsset(x))) {
        if (a.position(s) || a.openPositions().length >= 2) continue;
        if (m.quote(s).halfSpreadBps > 6) continue; // skip wide markets
        if (ret(m, s, 6) > 0.0015 * ctx.persona.k) buyWithProtection(ctx, s, 0.15, 0.004, 0.006);
      }
    },
  },
  rotation: {
    key: 'rotation', label: 'Sector rotation',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 60 !== 0) return;
      const { market: m, account: a } = ctx;
      const bySector = new Map<string, Array<{ s: string; r: number }>>();
      for (const x of m.assets) {
        if (x.assetClass || x.tier > 3) continue;
        bySector.set(x.sector, [...(bySector.get(x.sector) ?? []), { s: x.symbol, r: ret(m, x.symbol, 120) }]);
      }
      const ranked = [...bySector.entries()].map(([sec, xs]) => ({ sec, xs, avg: xs.reduce((t, y) => t + y.r, 0) / xs.length })).sort((x, y) => y.avg - x.avg);
      const top2 = new Set(ranked.slice(0, 2).filter((x) => x.avg > 0).map((x) => x.sec));
      // Only rotate out when the holding's sector falls out of the top two (fewer round trips, less spread paid).
      for (const pos of a.openPositions()) { const sec = m.assets.find((x) => x.symbol === pos.symbol)?.sector; if (!sec || !top2.has(sec)) sellAll(ctx, pos.symbol); }
      const best = ranked[0];
      if (!best || best.avg <= 0.004 || a.openPositions().length) return;
      for (const x of best.xs.sort((p, q) => q.r - p.r).slice(0, 2)) buyWithProtection(ctx, x.s, 0.3, 0.04, null);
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
  { name: 'Wire Tapper', strategy: 'newsReader' },
  { name: 'Bounce Hunter', strategy: 'bounceHunter' },
  { name: 'Tick Tock', strategy: 'scalper' },
  { name: 'Sector Seven', strategy: 'rotation' },
];
