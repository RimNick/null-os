# Market engine

## Status summary
| Area | Status |
|---|---|
| Asset universe (synthetic) | 108 assets across 10 sectors (`market/assets.ts`). Real tickers, **all statistics simulated** |
| Historical sessions | **Implemented in 0.3.0**: Binance Public Data spot replay, automatic discovery (414 assets on 2025-10-10). See `docs/MARKET_DATA.md` |
| Simulated session | Implemented: deterministic, step-wise, seed-based (`market/session.ts`). Labelled "Synthetic practice" |
| Market contract | `market/marketSession.ts`: both sessions implement it; match, accounts, bots and UI depend only on it |
| Execution | Implemented simulation model (`trading/execution.ts`), documented below |
| Accounting | Implemented and validated (`trading/account.ts`) |
| Market Wire | Fictional neutral headlines tied to simulated events (`market/headlines.ts`) |

## Simulated session model
- Tick = 5 market seconds. Session = 2h (1,440 ticks) plus 6h visible history (4,320 ticks) for context.
- Returns: market factor × beta + sector factor × loading + idiosyncratic noise, scaled by annual vol × intraday boost (2.2, P), with a
  slowly varying volatility regime (vol clustering). This preserves cross-asset relationships (BTC/ETH correlation > 0.3 is tested).
- Events (~9 per session, P): crash, rally, false breakout, liquidity crisis, recovery (only after a real decline), economic announcement,
  exchange development, volume surge, and no-effect "noise" stories. Effects are private drift/vol/spread/depth/volume multipliers.
- Big moves (0.3.39, P): seven stories per match from `market/moves.ts` (numbers in `BIG_MOVES`). Measured over 120 Standard matches: about 1.1 explosions a match, median peak about +120%; coin crashes about 1.5 a match, median −46%; fake-outs about 1.9, whole-market swings about 1.5 and one false rumour.
- Future-data protection: ticks are generated one at a time. **Future prices do not exist in memory**, so nothing can leak them.
  Event classification is only exposed after settlement (`reviewAnnotations()`).
- Identical conditions: the price path depends only on the seed, never on player or bot activity (tested).

## Execution model, synthetic sessions (simulation: not real order-book data)
Historical sessions use an estimated model driven by genuine volume and volatility: see `docs/MARKET_DATA.md`.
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
every tick. Latest run (v0.2.0): 86,400 ticks, 820,800 invariant checks, **11,158 completed trades, 0 violations** (`validation-report.json`).

### Finding for Phase 6
v0.1.0: all seven bot strategies averaged a negative return and 62% of trades were crimson. v0.2.0 made the event mix symmetric
(crash 2.5-6% vs rally 2.5-6%, liquidity-crisis drift -3% to +1%, unbiased volume-surge drift). Over 40 seeds the average asset now
ends the 2h session about +2% and BTC about +1%, so the market is not negatively skewed. Bots still lose on average (execution costs and
naive strategies; microcap churn averages -24%). Strategy-level balancing remains Phase 6.

## Integration boundary
`src/core/integration/boundary.ts` defines `MarketFeed`, `TradingAccount`, `MatchAuthority`, `HistoricalSessionSource`. The original
NULL engine plugs in there. Historical data providers plug in through `MarketDataProvider` (`src/core/data/types.ts`) and reach the
engine as a `MarketSession`. Session recognition risk: prices can hint at the period; mitigation is a pending decision (MARKET_DATA.md).

### Historical validation (0.3.0)
`npm run validate:engine -- 24 --pack <cache>` on a genuine 80-asset Binance pack covering the 10 Oct 2025 crash (BTC −12% intraday,
DOGE −51% at the low): 34,560 ticks, 328,320 invariant checks, **9,399 completed trades, 0 violations** (`validation-report-historical.json`).
