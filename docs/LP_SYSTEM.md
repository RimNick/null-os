# LP system

Implementation: `src/core/scoring/lp.ts` (`calculateLp`, `DEFAULT_LP_CONFIG`). Tests: `tests/scoring.test.ts`.
**Every number below is a proposed balancing value** derived from the brief's illustrative example. Change them in config, not code.

## Principles (approved)
- Personal performance ≈ 80%, team outcome ≈ 20% (`describeWeights()` currently gives 79% / 21% of attainable positive LP).
- A strong player can gain LP after a team defeat; a poor player can lose LP after a team victory (both covered by tests).
- Ordinary losing trades are never penalised automatically. Trade tiers never award LP.
- Deterministic: same inputs → same output. No per-trade bonuses (cannot be farmed by trade count).

## Modifiers (proposed defaults)
| Key | Category | Rule | Default |
|---|---|---|---|
| placement | personal | Linear by net-return placement among all competitors. **Positive points scale with net return (0 at break-even or a loss, full from +0.2%)**; negative points are unscaled | +32 (1st) … −16 (last) |
| preservation | personal | Max drawdown ≤ 2% → full; linear to 0 at 8%. Requires avg exposure ≥ 10% (idle capital earns nothing) **and a net profit** | up to +6 |
| drawdown | personal | Drawdown beyond 15%: −0.5 per percentage point | cap −8 |
| oversized | personal | "Poorly managed trades": each trade losing > 3% of starting capital | −2 each, cap −6 |
| costs | personal | Fees + slippage above 0.6% of starting capital: −3 per point | cap −4 |
| team | team | Linear by team placement (team formats only) | +10 (1st) … −10 (last) |
| clamp | — | Match total | [−40, +45] |
| netloss | personal | **A match that ends at a net loss cannot gain LP**: the total is capped at `netLossMaxTotal` (shown as "Net loss cap") | max 0 |
| left | personal | 0.3.30: leaving early keeps only penalties, with placement and team both last | −16 (solo formats), −26 (teams), or worse |
| shorthanded | team | 0.3.30: a teammate left, you stayed, your team lost: the LP loss shrinks by `shortHanded.lossReduction` | 50% |

Example reproduced by test: 1st of 8 (+32), 0.5% drawdown (+6), one oversized loss (−2), team last (−10) = **+26**.

## Ranks
Iron, Bronze, Silver, Gold, Platinum, Diamond (divisions IV→I, 100 LP each), Master, Grandmaster, NULL.
Implementation: `src/core/scoring/ranks.ts`. Demotion places you at ≤75 LP in the lower division; Iron IV floors at 0.
Master → Grandmaster at 300 LP is a **local placeholder**; Grandmaster/NULL are population-based in production (NULL ≈ top 50 globally) and need NULL Cloud.

## Anti-abuse status
| Threat | Status |
|---|---|
| LP farming via trade count | Mitigated: no per-trade LP; execution-cost penalty |
| Idle "preservation" farming | Mitigated: exposure requirement |
| Bonus stacking | Mitigated: capped modifiers + clamp |
| Sabotage / collusion | **Not implemented**: needs server-side behavioural analysis (Phase 5–6) |
| Relative-placement exploitation (a tiny loss can still place 1st) | **Fixed in 0.3.1**: positive placement needs a profit; net-loss matches cannot gain LP (fuzz-tested over 5,000 random results) |

## Pending decisions
Placement-only vs placement + absolute return; drawdown thresholds; team weighting by format; NULL tier mechanics.
