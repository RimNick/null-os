# Market engine

## Status summary
| Area | Status |
|---|---|
| Asset universe | 108 assets across 10 sectors (`market/assets.ts`). Real tickers, **all statistics simulated** |
| Historical sessions | **Not available.** No licensed data in this environment. Simulated sessions stand in |
| Simulated session | Implemented: deterministic, step-wise, seed-based (`market/session.ts`) |
| Execution | Implemented simulation model (`trading/execution.ts`), documented below |
| Accounting | Implemented and validated (`trading/account.ts`) |
| Market Wire | Fictional neutral headlines tied to simulated events (`market/headlines.ts`) |

## Simulated session model
- Tick = 5 market seconds. Session = 2h (1,440 ticks) plus 6h visible history (4,320 ticks) for context.
- Returns: market factor × beta + sector factor × loading + idiosyncratic noise, scaled by annual vol × intraday boost (2.2, P), with a
  slowly varying volatility regime (vol clustering). This preserves cross-asset relationships (BTC/ETH correlation > 0.3 is tested).
- Events (~9 per session, P): crash, rally, false breakout, liquidity crisis, recovery (only after a real decline), economic announcement,
  exchange development, volume surge, and no-effect "noise" stories. Effects are private drift/vol/spread/depth/volume multipliers.
- Future-data protection: ticks are generated one at a time. **Future prices do not exist in memory**, so nothing can leak them.
  Event classification is only exposed after settlement (`reviewAnnotations()`).
- Identical conditions: the price path depends only on the seed, never on player or bot activity (tested).

## Execution model (simulation: not real order-book data)
- Quotes: bid/ask = mid ∓ half-spread; half-spread from liquidity tier (0.5–70 bps) × event spread multiplier.
- Depth within 1% of mid = daily volume × 0.001 (P) × event depth multiplier.
- Taker impact: `1% × sqrt(notional / depth1%)` on top of the touch.
- Market orders above 8× depth (P) fill partially; the remainder is cancelled with a reason.
- Resting limit orders fill at their limit (maker) when the touch crosses, capped at 20% (P) of tick volume, so large orders fill across ticks.
- Stop-loss / take-profit trigger on the bid, then execute as taker sells (continuing next ticks if liquidity is short). Sibling sells are cancelled when a position closes (OCO).
- Limitations: no queue position, no order-book shape, player orders do not move the shared price path (no feedback impact), no funding, no latency model.

## Accounting identity
`cash + reserved + Σ costBasis = startingCapital + realisedPnL` (cost basis includes buy fees, realised P&L is net of sell fees).
Also checked: no negative cash/reserve, reserve equals open buy-limit reserves, no overfills, unique fills, trade P&L equals realised P&L.

## Validation (Phase 3)
`npm run validate:engine -- 60` runs 60 full matches (all four formats, every seat trading via bot strategies) and checks every account at
every tick. Latest run: 86,400 ticks, 820,800 invariant checks, **11,213 completed trades, 0 violations** (`validation-report.json`).

### Finding for Phase 6
All seven bot strategies averaged a negative return and 62% of trades were crimson. Likely causes: negatively skewed event mix
(crash and liquidity-crisis magnitudes exceed rallies), the volatility drag term, and microcap costs. Balance before competitive testing.

## Integration boundary
`src/core/integration/boundary.ts` defines `MarketFeed`, `TradingAccount`, `MatchAuthority`, `HistoricalSessionSource`. The original
NULL engine or a licensed historical provider plugs in there. Session recognition/exploitation analysis is pending real data.
