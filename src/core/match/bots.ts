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
/**
 * 0.3.16: what a model is thinking, in plain words. Only the player's Autopilot listens (casual modes);
 * opponents' strategies leave it unset. Saying something never changes what the model does.
 */
export type ThoughtKind = 'scan' | 'idea' | 'buy' | 'sell' | 'risk';
/** 0.3.20: where a seat stands among the match's competitors (Autopilot only). gap = own equity vs the best other seat, as a fraction (+ = ahead). */
export type Standing = { rank: number; of: number; gap: number };
export type BotContext = { market: MarketSession; account: PaperAccount; rng: Rng; tick: number; persona: Persona; nextId: () => string; think?: (text: string, kind: ThoughtKind) => void; standing?: Standing };

export const say = (ctx: BotContext, text: string, kind: ThoughtKind = 'scan') => ctx.think?.(text, kind);
export const fp = (r: number, d = 2) => `${r >= 0 ? '+' : '−'}${Math.abs(r * 100).toFixed(d)}%`;
const px = (p: number) => `$${p >= 100 ? p.toLocaleString('en-US', { maximumFractionDigits: 2 }) : p >= 1 ? p.toFixed(3) : p.toPrecision(4)}`;
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
export const mins = (m: MarketSession, ticks: number) => Math.max(1, Math.round((ticks * m.config.tickSeconds) / 60));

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
export function applySkill(ctx: BotContext, banked: Set<string>, allowMistakes = true) {
  const { account: a, market: m, persona: p, rng } = ctx;
  if ((ctx.tick + p.offset) % 6 === 0 && p.skill >= BOT_SKILL.discipline) {
    const cut = BOT_SKILL.cutLossMax - (BOT_SKILL.cutLossMax - BOT_SKILL.cutLossMin) * p.skill;
    for (const pos of a.openPositions()) {
      // A boosted trade is judged on the price move behind it, not on the multiplied result.
      const r = a.pnlOf(pos) / pos.costBasis / (pos.boost ?? 1);
      if (r < -cut) { say(ctx, `Risk check: ${pos.symbol} is ${fp(r)} from where I bought it, past my ${fp(-cut, 1)} limit. Cutting the loss now.`, 'risk'); sellAll(ctx, pos.symbol); banked.delete(pos.symbol); }
      else if (r > BOT_SKILL.bankGain && p.skill > 0.65 && !banked.has(pos.symbol)) {
        const q = pos.quantity / 2;
        if (q * m.quote(pos.symbol).bid > 10 && a.submit({ clientOrderId: ctx.nextId(), symbol: pos.symbol, side: a.closeSide(pos), type: 'market', quantity: q }).ok) {
          banked.add(pos.symbol);
          say(ctx, `Risk check: ${pos.symbol} is up ${fp(r)}. Sold half to lock in profit and letting the rest run.`, 'sell');
        }
      }
    }
  }
  if (allowMistakes && rng.next() < BOT_SKILL.mistakeRate * (1 - p.skill) && a.openPositions().length < 4) {
    // The classic mistake: buy whatever just jumped most, big, with no stop.
    const movers = m.assets.filter((x) => !x.assetClass).map((x) => ({ s: x.symbol, r: ret(m, x.symbol, 30) })).sort((x, y) => y.r - x.r);
    if (movers[0] && movers[0].r > 0.01) buyWithProtection(ctx, movers[0].s, 0.35, null, null);
  }
}
export type BotStrategy = { key: string; label: string; act(ctx: BotContext): void };

export const ret = (m: MarketSession, s: string, ticks: number) => {
  const p = m.recentPrices(s, ticks + 1);
  return p.length > 1 ? p[p.length - 1] / p[0] - 1 : 0;
};

export function buyWithProtection(ctx: BotContext, symbol: string, equityShare: number, stopPct: number | null, tpPct: number | null) {
  const { account: a, market: m } = ctx;
  const q = m.quote(symbol);
  const budget = Math.min(a.cash * 0.98, a.equity() * Math.min(0.95, equityShare * ctx.persona.size));
  if (budget < 20) { say(ctx, `Wanted ${symbol}, but only ${money(a.cash)} cash is free. Skipping it.`); return; }
  let qty = budget / (q.ask * 1.02);
  qty = Math.min(qty, a.maxBuyQuantity(symbol));
  if (qty * q.ask < 10) { say(ctx, `Wanted ${symbol}, but the order would be too small to be worth the fees. Skipping it.`); return; }
  const res = a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'buy', type: 'market', quantity: qty });
  if (!res.ok) { say(ctx, `Tried to buy ${symbol}, but the order was refused: ${res.error}`); return; }
  const held = a.position(symbol)?.quantity ?? 0;
  if (held <= 0) return;
  if (stopPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'sell', type: 'stop_loss', quantity: held, triggerPrice: q.bid * (1 - stopPct) });
  if (tpPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side: 'sell', type: 'take_profit', quantity: held, triggerPrice: q.bid * (1 + tpPct) });
  if (ctx.think) {
    const exits = [stopPct !== null ? `stop-loss at ${px(q.bid * (1 - stopPct))}` : 'no stop-loss', tpPct !== null ? `take profit at ${px(q.bid * (1 + tpPct))}` : 'no fixed target'];
    say(ctx, `Bought ${symbol} for about ${money(qty * q.ask)} at ${px(q.ask)}. ${exits.join(', ')}.`, 'buy');
  }
}

/**
 * 0.3.40: bet on a fall, with a stop above and a target below. Only where the match offers it, so Ranked bots trade
 * exactly as before. `boost` is what the bot would like: it takes the largest one on offer up to that, or none.
 */
export function shortWithProtection(ctx: BotContext, symbol: string, equityShare: number, stopPct: number | null, tpPct: number | null, boost = 1): boolean {
  if (!ctx.account.rules.short) return false;
  return openBoosted(ctx, symbol, true, equityShare, stopPct, tpPct, boost);
}
/** A buy that a bold bot may boost. Falls back to a plain buy where boosts are off or do not fit. */
function buyBold(ctx: BotContext, symbol: string, equityShare: number, stopPct: number | null, tpPct: number | null, boost: number) {
  if (boost > 1 && ctx.account.rules.boosts.length && openBoosted(ctx, symbol, false, equityShare, stopPct, tpPct, boost)) return;
  buyWithProtection(ctx, symbol, equityShare, stopPct, tpPct);
}
function openBoosted(ctx: BotContext, symbol: string, short: boolean, equityShare: number, stopPct: number | null, tpPct: number | null, want: number): boolean {
  const { account: a } = ctx;
  const boost = Math.max(1, ...a.rules.boosts.filter((b) => b <= want));
  let spend = Math.min(a.cash * 0.95, a.equity() * Math.min(0.95, equityShare * ctx.persona.size));
  if (boost > 1) spend = Math.min(spend, a.boostRoom() * 0.98);
  if (spend < 20) return false;
  const quantity = a.estimateOpen(symbol, short, boost, spend).fillableQty;
  if (!(quantity > 0) || !a.submit({ clientOrderId: ctx.nextId(), symbol, side: short ? 'sell' : 'buy', type: 'market', quantity, ...(short ? { short: true as const } : {}), ...(boost > 1 ? { boost } : {}) }).ok) return false;
  const pos = a.position(symbol);
  if (!pos) return true;
  const px0 = a.closePrice(pos), side = a.closeSide(pos), away = short ? 1 : -1;
  if (stopPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side, type: 'stop_loss', quantity: pos.quantity, triggerPrice: px0 * (1 + away * stopPct) });
  if (tpPct !== null) a.submit({ clientOrderId: ctx.nextId(), symbol, side, type: 'take_profit', quantity: pos.quantity, triggerPrice: px0 * (1 - away * tpPct) });
  say(ctx, `${short ? 'Bet on a fall in' : 'Bought'} ${symbol}${boost > 1 ? ` at ${boost}x` : ''} with about ${money(pos.costBasis)}.`, short ? 'sell' : 'buy');
  return true;
}
/** How hard this bot likes to boost: careful, skilled bots stay low, loose ones reach for the top. */
const boldness = (ctx: BotContext) => (ctx.persona.skill > 0.7 ? 2 : ctx.persona.skill > 0.45 ? 5 : 10);

function sellAll(ctx: BotContext, symbol: string) {
  const p = ctx.account.position(symbol);
  if (!p) return;
  // The player's Autopilot (the only caller with think set) also clears its old stop and target on that coin,
  // so they cannot sell a later position by surprise. Opponent bots keep their original behaviour.
  for (const o of ctx.think ? ctx.account.openOrders() : []) if (o.symbol === symbol && o.side === ctx.account.closeSide(p) && o.type !== 'market') ctx.account.cancel(o.id);
  const at = ctx.account.closePrice(p), made = ctx.account.pnlOf(p) / p.costBasis;
  const r = ctx.account.submit({ clientOrderId: ctx.nextId(), symbol, side: ctx.account.closeSide(p), type: 'market', quantity: p.quantity });
  if (r.ok) say(ctx, `Sold all ${symbol} at about ${px(at)} (${fp(made)} on the trade before fees).`, 'sell');
}

/** 0.3.40 balance numbers for two bots on the livelier market (see meanReversion and speculative). PROPOSED. */
const DIP = { maxHalfSpreadBps: 6, turnTicks: 6, turn: 0.003, target: 0.035 };
const SPECULATE = { minTier: 3, maxHalfSpreadBps: 25, minMove: 0.03, boredom: 0.03 };

const liquid = (m: MarketSession, maxTier: number) => m.assets.filter((a) => a.tier <= maxTier).map((a) => a.symbol);

export const STRATEGIES: Record<string, BotStrategy> = {
  momentum: {
    key: 'momentum', label: 'Momentum',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 12 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 3) { say(ctx, 'Momentum: already holding 3 coins, my limit. Watching them instead of buying more.'); return; }
      const ranked = liquid(m, 3).map((s) => ({ s, r: ret(m, s, 60) })).sort((x, y) => y.r - x.r);
      const bar = 0.012 * ctx.persona.k;
      const pick = ranked.find((x) => x.r > bar && !a.position(x.s));
      if (pick) { say(ctx, `Momentum: ${pick.s} is ${fp(pick.r)} in the last ${mins(m, 60)} min, above my ${fp(bar, 1)} bar. Riding it.`, 'idea'); buyWithProtection(ctx, pick.s, 0.25, 0.025, 0.04); }
      else if (a.rules.short && ranked.length && ranked[ranked.length - 1].r < -bar && !a.position(ranked[ranked.length - 1].s)) shortWithProtection(ctx, ranked[ranked.length - 1].s, 0.2, 0.025, 0.04, ctx.persona.skill < 0.5 ? 2 : 1);
      else { const top = ranked.find((x) => !a.position(x.s)); if (top) say(ctx, `Momentum: fastest riser is ${top.s} at ${fp(top.r)} over ${mins(m, 60)} min. I need ${fp(bar, 1)}. Waiting.`); }
    },
  },
  passive: {
    key: 'passive', label: 'Passive holder',
    act(ctx) {
      const { account: a } = ctx;
      if (a.fills.length > 0) return;
      say(ctx, 'Core holding: putting most of the money in the two biggest coins and holding, with a wide 8% stop in case of a crash.', 'idea');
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
      if (a.openPositions().length >= 4) { say(ctx, 'Dip buyer: holding 4 coins already, my limit.'); return; }
      const all = liquid(m, 3).map((s) => ({ s, r: ret(m, s, 60) }));
      // 0.3.40: on the livelier market (never Ranked) a dip can be the start of a crash, and thin coins cost more than a
      // bounce is worth. So it wants cheap coins that have stopped falling.
      const picky = a.rules.short;
      const dips = all.filter((x) => x.r < -0.02 * ctx.persona.k && !a.position(x.s) && (!picky || (m.quote(x.s).halfSpreadBps <= DIP.maxHalfSpreadBps && ret(m, x.s, DIP.turnTicks) > DIP.turn)));
      dips.sort((x, y) => x.r - y.r);
      if (dips[0]) { say(ctx, `Dip buyer: ${dips[0].s} fell ${fp(dips[0].r)} in ${mins(m, 60)} min. Betting on a small bounce, with a tight stop.`, 'idea'); buyWithProtection(ctx, dips[0].s, 0.2, 0.02, picky ? DIP.target : 0.015); }
      else if (ctx.think) { const w = [...all].sort((x, y) => x.r - y.r)[0]; if (w) say(ctx, `Dip buyer: biggest drop is ${w.s} at ${fp(w.r)}. Not deep enough (I want ${fp(-0.02 * ctx.persona.k, 1)}). Waiting.`); }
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
        const s = rng.pick(m.assets).symbol, size = rng.range(0.1, 0.5);
        // 0.3.40: reckless means reckless. Half its bets are on a fall, and half of those bets are boosted hard.
        if (!a.rules.short) buyWithProtection(ctx, s, size, null, null);
        else if (!a.position(s)) {
          const boost = rng.next() < 0.5 ? rng.pick([2, 5, 10]) : 1;
          if (rng.next() < 0.5) shortWithProtection(ctx, s, boost > 1 ? size / 3 : size, null, null, boost);
          else buyBold(ctx, s, boost > 1 ? size / 3 : size, null, null, boost);
        }
      }
    },
  },
  trend: {
    key: 'trend', label: 'Risk-managed trend',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 12 !== 0) return;
      const { market: m, account: a } = ctx;
      let best: { s: string; gap: number } | null = null;
      for (const s of ['BTC', 'ETH', 'SOL', 'LINK', 'AVAX', 'DOGE'].filter((x) => m.hasAsset(x))) {
        const p = m.recentPrices(s, 240);
        if (p.length < 240) continue;
        const ema = (n: number) => p.reduce((e, x, i) => (i === 0 ? x : e + (2 / (n + 1)) * (x - e)), p[0]);
        const fast = ema(36), slow = ema(144);
        const pos = a.position(s);
        const gap = fast / slow - 1;
        if (!pos && fast > slow * (1 + 0.002 * ctx.persona.k) && a.openPositions().length < 3) { say(ctx, `Trend: ${s}'s short-term average is ${fp(gap)} above its long-term average. Uptrend confirmed, buying.`, 'idea'); buyWithProtection(ctx, s, 0.2, 0.015, 0.03); }
        else if (pos?.short ? fast > slow : pos && fast < slow) { say(ctx, `Trend: ${s}'s short-term average fell below the long-term one. The uptrend is over, getting out.`, 'idea'); sellAll(ctx, s); }
        else if (!pos && a.rules.short && gap < -0.002 * ctx.persona.k && a.openPositions().length < 3) shortWithProtection(ctx, s, 0.2, 0.015, 0.03);
        else if (!pos && (!best || gap > best.gap)) best = { s, gap };
      }
      if (best) say(ctx, `Trend: no clear uptrend yet. Closest is ${best.s}, short-term average ${fp(best.gap)} vs long-term (I need ${fp(0.002 * ctx.persona.k)}).`);
    },
  },
  speculative: {
    key: 'speculative', label: 'Speculative microcaps',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 18 !== 0) return;
      const { market: m, account: a, rng, persona: per } = ctx;
      for (const p of a.openPositions()) {
        const r = ret(m, p.symbol, 36) * (p.short ? -1 : 1);
        if (r < -0.04 || rng.next() < (a.rules.short ? SPECULATE.boredom : 0.1)) { say(ctx, r < -0.04 ? `Speculative: ${p.symbol} dropped ${fp(r)} in ${mins(m, 36)} min. Microcaps fall fast, leaving.` : `Speculative: taking ${p.symbol} off the table before the hype fades.`, 'idea'); sellAll(ctx, p.symbol); }
      }
      if (a.openPositions().length >= (per.skill > 0.6 ? 1 : 2)) { say(ctx, 'Speculative: already holding my one small-coin bet. Watching it.'); return; }
      const cands = m.assets.filter((x) => x.tier >= (a.rules.short ? SPECULATE.minTier : 4) && !x.assetClass && (!a.rules.short || m.quote(x.symbol).halfSpreadBps <= SPECULATE.maxHalfSpreadBps)).map((x) => ({ s: x.symbol, r: ret(m, x.symbol, 24) })).sort((x, y) => y.r - x.r);
      const pick = cands.find((c) => !a.position(c.s));
      // 0.3.8: skilled speculators want a clearer move and bet smaller (microcap spreads are wide).
      if (pick && pick.r > (a.rules.short ? SPECULATE.minMove : 0.01 * per.skill)) { say(ctx, `Speculative: small coin ${pick.s} is ${fp(pick.r)} in ${mins(m, 24)} min. High risk, wide spreads, going for a 6% pop.`, 'idea'); if (a.rules.boosts.length) buyBold(ctx, pick.s, 0.1, 0.06, 0.12, Math.min(5, boldness(ctx))); else buyWithProtection(ctx, pick.s, 0.35 * (1.2 - 0.6 * per.skill), null, 0.06); }
      else if (pick) say(ctx, `Speculative: best small coin is ${pick.s} at ${fp(pick.r)}. Not moving enough yet.`);
    },
  },
  breakout: {
    key: 'breakout', label: 'Technical breakout',
    act(ctx) {
      if ((ctx.tick + ctx.persona.offset) % 6 !== 0) return;
      const { market: m, account: a } = ctx;
      if (a.openPositions().length >= 3) { say(ctx, 'Breakout: holding 3 coins already, my limit.'); return; }
      let near: { s: string; gap: number } | null = null;
      for (const s of liquid(m, 2)) {
        if (a.position(s)) continue;
        const p = m.recentPrices(s, 360);
        if (p.length < 360) continue;
        const last = p[p.length - 1];
        const prevHigh = Math.max(...p.slice(0, -6));
        if (last > prevHigh * (1 + 0.001 * ctx.persona.k)) { say(ctx, `Breakout: ${s} just broke above its ${mins(m, 360)}-minute high of ${px(prevHigh)}. Buying the breakout.`, 'idea'); buyWithProtection(ctx, s, 0.2, 0.012, 0.025); return; }
        if (a.rules.short && last < Math.min(...p.slice(0, -6)) * (1 - 0.001 * ctx.persona.k)) { shortWithProtection(ctx, s, 0.2, 0.012, 0.025, ctx.persona.skill < 0.6 ? 2 : 1); return; }
        const gap = last / prevHigh - 1;
        if (!near || gap > near.gap) near = { s, gap };
      }
      if (near) say(ctx, `Breakout: nothing has broken out. Closest is ${near.s}, ${fp(near.gap)} from its ${mins(m, 360)}-minute high.`);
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
        if (!pos && a.rules.short && r < -0.004 * p.k && a.openPositions().length < 3) { shortWithProtection(ctx, s, 0.2, 0.02, 0.05); continue; }
        if (pos?.short) { if (r > 0.005 * p.k) sellAll(ctx, s); continue; }
        if (!pos && r > 0.004 * p.k && a.openPositions().length < 3) { say(ctx, `News: after a headline on ${s}, the price reacted ${fp(r)}. Following the reaction, not the words.`, 'idea'); buyWithProtection(ctx, s, 0.2, 0.02, 0.03); }
        else if (pos && r < -0.005 * p.k) { say(ctx, `News: ${s} reacted ${fp(r)} to its headline. Getting out.`, 'idea'); sellAll(ctx, s); }
        else say(ctx, `News: headline on ${s}, price moved ${fp(r)}. No clear reaction, staying put.`);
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
        if (lo / hi - 1 < -0.035 * ctx.persona.k && last > prev && last > lo * 1.005) { say(ctx, `Bounce: ${s} crashed ${fp(lo / hi - 1)} and is now turning back up. Buying the rebound.`, 'idea'); buyWithProtection(ctx, s, 0.3, 0.025, 0.04); return; }
      }
      if (ctx.tick % 12 === 0) say(ctx, 'Bounce: no sharp drop that has turned back up. Waiting for a crash to buy.');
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
        if (ret(m, s, 6) < -0.0015 * ctx.persona.k && shortWithProtection(ctx, s, 0.15, 0.004, 0.006)) continue;
        if (ret(m, s, 6) > 0.0015 * ctx.persona.k) { say(ctx, `Scalper: ${s} ticked up ${fp(ret(m, s, 6), 2)} and the spread is tight. Quick in and out.`, 'idea'); buyWithProtection(ctx, s, 0.15, 0.004, 0.006); }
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
      for (const pos of a.openPositions()) { const sec = m.assets.find((x) => x.symbol === pos.symbol)?.sector; if (!sec || !top2.has(sec)) { say(ctx, `Rotation: ${pos.symbol}'s sector fell out of the top two. Moving on.`, 'idea'); sellAll(ctx, pos.symbol); } }
      const best = ranked[0];
      if (!best || best.avg <= 0.004 || a.openPositions().length) { if (best && !a.openPositions().length) say(ctx, `Rotation: strongest sector is ${best.sec} at ${fp(best.avg)}. Not strong enough to move in.`); return; }
      say(ctx, `Rotation: ${best.sec} is the strongest sector (${fp(best.avg)} over ${mins(m, 120)} min). Buying its two leaders.`, 'idea');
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
