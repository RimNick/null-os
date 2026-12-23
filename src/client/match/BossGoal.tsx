import { judgeBoss } from '../../core/boss/objective';
import { computeMetrics } from '../../core/scoring/metrics';
import { BossFace } from '../boss/BossFigure';
import '../boss/boss.css';
import type { MatchView } from '../net/view';

/** Boss Battles: the boss's objective with your numbers so far. Recomputed from the same rules that judge the result. */
export function BossGoal({ match }: { match: MatchView }) {
  const boss = match.setup.boss;
  if (!boss) return null;
  const p = match.player;
  const a = p.account;
  const cap = a.startingCapital;
  const met = computeMetrics({ startingCapital: cap, equityCurve: [...p.equityCurve, a.equity()], exposureCurve: p.exposureCurve, trades: a.trades, feesPaid: a.feesPaid, slippagePaid: a.slippagePaid, finalEquity: a.equity() });
  const rival = match.competitors.find((c) => c.id === 'boss');
  const { results } = judgeBoss(boss.checks, { ...met, rivalReturn: rival ? rival.account.equity() / rival.account.startingCapital - 1 : undefined });
  return (
    <section className="panel boss-goal" style={{ ['--bc' as string]: boss.color }} data-testid="boss-goal">
      <div className="panel-h"><BossFace id={boss.id} /><h3>Beat {boss.name}</h3><span className="faint">so far</span></div>
      <div className="bg-list">
        {results.map((r) => (
          <div key={r.label} className="bg-row">
            <span className={r.met ? 'ok' : 'no'} aria-label={r.met ? 'on track' : 'not yet'}>{r.met ? '✓' : '○'}</span>
            <span>{r.label}</span>
            <b className="mono">{r.value}</b>
            <small>needed: {r.target}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
