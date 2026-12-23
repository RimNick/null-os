import type { CompletedTrade } from '../trading/types';
import type { PerformanceMetrics } from './metrics';

/**
 * Configurable, deterministic LP calculation.
 *
 * ALL NUMBERS IN DEFAULT_LP_CONFIG ARE PROPOSED BALANCING VALUES taken from or
 * inspired by the product brief's illustrative example. They are not approved
 * scoring rules and are expected to change after Phase 6 competitive validation.
 *
 * Design rules enforced here:
 *  - Personal performance dominates (~80%); team outcome is ~20%.
 *  - Ordinary losing trades are never penalised automatically.
 *  - No per-trade bonuses (cannot be farmed by trading frequency).
 *  - Each modifier is capped; the match total is clamped.
 *  - Trade tiers do not award LP.
 *  - A net loss never earns LP: positive placement and preservation points need a positive
 *    net return, and a losing match total is capped at netLossMaxTotal (0).
 */
export type LpConfig = {
  personalWeight: number;
  teamWeight: number;
  /**
   * fullRewardAtReturn: positive placement points are scaled by net return, reaching full value at this return.
   * A net loss (or break-even) earns no positive placement points, however well it placed.
   */
  placement: { best: number; worst: number; fullRewardAtReturn: number };
  capitalPreservation: { maxPoints: number; fullBelowDrawdown: number; zeroAtDrawdown: number; minAvgExposure: number };
  severeDrawdown: { threshold: number; pointsPerPct: number; maxPenalty: number };
  oversizedLosses: { maxLossShareOfCapital: number; pointsEach: number; maxPenalty: number };
  executionCosts: { freeShareOfCapital: number; pointsPerPct: number; maxPenalty: number };
  team: { best: number; worst: number };
  clamp: { min: number; max: number };
  /** Highest match total allowed when net return is negative. 0 = a losing match can never gain LP. */
  netLossMaxTotal: number;
  /**
   * 0.3.30: a losing team that a teammate left short-handed. The players who stayed lose this share less LP
   * (0.5 = half the loss). Team formats only, any match length.
   * Casual has no LP, so there the same share comes off the Seasonal Bank loss (MatchResult.bankRelief). The player who left never gets it.
   */
  shortHanded: { lossReduction: number };
};

export const DEFAULT_LP_CONFIG: LpConfig = {
  personalWeight: 0.8,
  teamWeight: 0.2,
  placement: { best: 32, worst: -16, fullRewardAtReturn: 0.002 },
  capitalPreservation: { maxPoints: 6, fullBelowDrawdown: 0.02, zeroAtDrawdown: 0.08, minAvgExposure: 0.1 },
  severeDrawdown: { threshold: 0.15, pointsPerPct: -0.5, maxPenalty: -8 },
  oversizedLosses: { maxLossShareOfCapital: 0.03, pointsEach: -2, maxPenalty: -6 },
  executionCosts: { freeShareOfCapital: 0.006, pointsPerPct: -3, maxPenalty: -4 },
  team: { best: 10, worst: -10 },
  clamp: { min: -40, max: 45 },
  netLossMaxTotal: 0,
  shortHanded: { lossReduction: 0.5 },
};

export type LpModifier = { key: string; label: string; points: number; category: 'personal' | 'team'; detail: string };
export type LpResult = { modifiers: LpModifier[]; total: number; clamped: boolean };

export type LpInput = {
  metrics: PerformanceMetrics;
  trades: CompletedTrade[];
  /** 1-based placement among all individual competitors. */
  placement: number;
  competitors: number;
  /** 1-based placement among teams, or null for solo formats. */
  teamPlacement: number | null;
  teams: number | null;
  /** 0.3.30: the player left the match early. Only penalties count, nothing they had earned. */
  left?: boolean;
  /** 0.3.30: a teammate left and this player stayed. */
  shortHanded?: boolean;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function calculateLp(input: LpInput, cfg: LpConfig = DEFAULT_LP_CONFIG): LpResult {
  const m = input.metrics;
  let mods: LpModifier[] = [];

  // 1. Placement on net portfolio return among all competitors.
  const span = Math.max(1, input.competitors - 1);
  const frac = (input.placement - 1) / span;
  const basePlacement = cfg.placement.best + (cfg.placement.worst - cfg.placement.best) * frac;
  // Relative placement alone must not reward a loss: positive points scale with net return.
  const returnScale = cfg.placement.fullRewardAtReturn > 0
    ? Math.max(0, Math.min(1, m.netReturn / cfg.placement.fullRewardAtReturn))
    : (m.netReturn > 0 ? 1 : 0);
  const placementPts = Math.round(basePlacement > 0 ? basePlacement * returnScale : basePlacement);
  const scaledNote = basePlacement > 0 && returnScale < 1
    ? (m.netReturn <= 0 ? ' No placement LP without a net profit.' : ` Scaled down: full placement LP needs ${pct(cfg.placement.fullRewardAtReturn)} net return.`)
    : '';
  mods.push({
    key: 'placement', category: 'personal', points: placementPts,
    label: input.placement === 1 ? 'Best net return in match' : `Net return placement #${input.placement}`,
    detail: `Net return ${pct(m.netReturn)} placed #${input.placement} of ${input.competitors}.${scaledNote}`,
  });

  // 2. Capital preservation (requires genuine market participation and a net profit; idle or losing capital earns nothing).
  const cp = cfg.capitalPreservation;
  if (m.netReturn > 0 && m.avgExposure >= cp.minAvgExposure && m.maxDrawdown < cp.zeroAtDrawdown) {
    const k = m.maxDrawdown <= cp.fullBelowDrawdown ? 1 : (cp.zeroAtDrawdown - m.maxDrawdown) / (cp.zeroAtDrawdown - cp.fullBelowDrawdown);
    const pts = Math.round(cp.maxPoints * k);
    if (pts !== 0) mods.push({ key: 'preservation', category: 'personal', points: pts, label: 'Capital preservation', detail: `Max drawdown ${pct(m.maxDrawdown)} with ${pct(m.avgExposure)} average exposure.` });
  }

  // 3. Severe drawdown.
  const sd = cfg.severeDrawdown;
  if (m.maxDrawdown > sd.threshold) {
    const pts = Math.max(sd.maxPenalty, Math.round(((m.maxDrawdown - sd.threshold) * 100) * sd.pointsPerPct));
    if (pts !== 0) mods.push({ key: 'drawdown', category: 'personal', points: pts, label: 'Severe drawdown', detail: `Max drawdown ${pct(m.maxDrawdown)} exceeded ${pct(sd.threshold)}.` });
  }

  // 4. Poorly managed trades: single trades losing more than a set share of starting capital.
  //    Ordinary losing trades below the threshold are NOT penalised.
  const ol = cfg.oversizedLosses;
  const oversized = input.trades.filter((t) => -t.netPnl > ol.maxLossShareOfCapital * m.startingCapital).length;
  if (oversized > 0) {
    mods.push({ key: 'oversized', category: 'personal', points: Math.max(ol.maxPenalty, oversized * ol.pointsEach), label: 'Poorly managed trades', detail: `${oversized} trade(s) lost more than ${pct(ol.maxLossShareOfCapital)} of starting capital.` });
  }

  // 5. Execution costs above a free allowance (discourages churn / overtrading).
  const ec = cfg.executionCosts;
  if (m.executionCostPct > ec.freeShareOfCapital) {
    const pts = Math.max(ec.maxPenalty, Math.round((m.executionCostPct - ec.freeShareOfCapital) * 100 * ec.pointsPerPct));
    if (pts !== 0) mods.push({ key: 'costs', category: 'personal', points: pts, label: 'Excess execution costs', detail: `Fees and slippage were ${pct(m.executionCostPct)} of starting capital.` });
  }

  // 6. Team outcome (team formats only).
  if (input.teamPlacement !== null && input.teams !== null && input.teams > 1) {
    const f = (input.teamPlacement - 1) / (input.teams - 1);
    const pts = Math.round(cfg.team.best + (cfg.team.worst - cfg.team.best) * f);
    mods.push({ key: 'team', category: 'team', points: pts, label: input.teamPlacement === 1 ? 'Team victory' : input.teamPlacement === input.teams ? 'Team defeat' : `Team placed #${input.teamPlacement}`, detail: `Team finished #${input.teamPlacement} of ${input.teams}.` });
  }

  // 7. Leaving early forfeits every positive modifier, so it can never cost less than finishing last.
  if (input.left) mods = mods.filter((x) => x.points < 0);

  const raw = mods.reduce((a, b) => a + b.points, 0);
  let total = Math.max(cfg.clamp.min, Math.min(cfg.clamp.max, raw));
  if (m.netReturn < 0 && total > cfg.netLossMaxTotal) {
    const cut = cfg.netLossMaxTotal - total;
    mods.push({ key: 'netloss', category: 'personal', points: cut, label: 'Net loss cap', detail: `A match that ends at a net loss (${pct(m.netReturn)}) cannot gain LP.` });
    total = cfg.netLossMaxTotal;
  }
  const lostAsTeam = input.teamPlacement !== null && input.teamPlacement > 1;
  if (input.shortHanded && !input.left && lostAsTeam && total < 0) {
    const back = Math.round(-total * Math.max(0, Math.min(1, cfg.shortHanded.lossReduction)));
    if (back > 0) {
      mods.push({ key: 'shorthanded', category: 'team', points: back, label: 'Teammate left', detail: `Your team was a player short, so you lose ${Math.round(cfg.shortHanded.lossReduction * 100)}% less LP.` });
      total += back;
      return { modifiers: mods.map((x) => ({ ...x, points: r1(x.points) })), total, clamped: total - back !== raw };
    }
  }
  return { modifiers: mods.map((x) => ({ ...x, points: r1(x.points) })), total, clamped: total !== raw };
}

/** LP lost for leaving a ranked match when nothing else counts against the player (shown before they confirm). */
export const leaveLpCost = (team: boolean, cfg: LpConfig = DEFAULT_LP_CONFIG) => -(cfg.placement.worst + (team ? cfg.team.worst : 0));

/** Share of the maximum attainable positive LP that comes from personal vs team modifiers. */
export function describeWeights(cfg: LpConfig = DEFAULT_LP_CONFIG) {
  const personal = cfg.placement.best + cfg.capitalPreservation.maxPoints;
  const team = cfg.team.best;
  return { personalShare: personal / (personal + team), teamShare: team / (personal + team) };
}
