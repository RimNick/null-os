/**
 * Boss Battle objectives. Pure functions over plain numbers so the same rules judge a live match
 * (progress shown in the match screen) and the settled result. Thresholds are PROPOSED balancing values (AGENTS.md rule 9).
 */
export type BossCheck =
  | { kind: 'minReturn'; value: number }
  | { kind: 'maxDrawdown'; value: number }
  | { kind: 'minTrades'; value: number }
  | { kind: 'minExposure'; value: number }
  | { kind: 'maxCost'; value: number }
  | { kind: 'beatRival'; rival: string };

export type BossFacts = {
  netReturn: number;
  maxDrawdown: number;
  completedTrades: number;
  avgExposure: number;
  /** Fees + slippage as a share of starting capital. */
  executionCostPct: number;
  /** Net return of the boss's own trader (Kevin), when there is one. */
  rivalReturn?: number;
};

export type CheckResult = { label: string; target: string; value: string; met: boolean };

const pctS = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}%`;
const pctU = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;

export function judgeCheck(c: BossCheck, f: BossFacts): CheckResult {
  switch (c.kind) {
    case 'minReturn':
      return { label: c.value >= 0 ? 'Finish in profit' : 'Keep your losses small', target: `${pctS(c.value)} or better`, value: pctS(f.netReturn, 2), met: f.netReturn >= c.value };
    case 'maxDrawdown':
      return { label: 'Biggest dip', target: `no more than ${pctU(c.value)}`, value: pctU(f.maxDrawdown), met: f.maxDrawdown <= c.value };
    case 'minTrades':
      return { label: 'Finished trades', target: `at least ${c.value}`, value: String(f.completedTrades), met: f.completedTrades >= c.value };
    case 'minExposure':
      return { label: 'Time invested', target: `at least ${pctU(c.value, 0)} on average`, value: pctU(f.avgExposure, 0), met: f.avgExposure >= c.value };
    case 'maxCost':
      return { label: 'Fees + slippage', target: `under ${pctU(c.value, 2)} of your capital`, value: pctU(f.executionCostPct, 2), met: f.executionCostPct <= c.value };
    case 'beatRival': {
      const r = f.rivalReturn ?? 0;
      return { label: `Beat ${c.rival}`, target: `more than ${c.rival}'s ${pctS(r, 2)}`, value: pctS(f.netReturn, 2), met: f.netReturn > r };
    }
  }
}

export function judgeBoss(checks: BossCheck[], f: BossFacts): { won: boolean; results: CheckResult[] } {
  const results = checks.map((c) => judgeCheck(c, f));
  return { won: results.every((r) => r.met), results };
}

/** The objective in words, before the fight. */
export function describeCheck(c: BossCheck): string {
  if (c.kind === 'beatRival') return `Finish with a higher return than ${c.rival}`;
  const r = judgeCheck(c, { netReturn: 0, maxDrawdown: 0, completedTrades: 0, avgExposure: 0, executionCostPct: 0 });
  return `${r.label}: ${r.target}`;
}
