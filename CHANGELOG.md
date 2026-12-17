# Changelog

## 0.3.0 (2026-12-16): Historical market data (Binance Public Data)
### Added
- Modular market data provider layer (`src/core/data`, `src/node/market-data`): `MarketDataProvider` / `MetadataProvider` interfaces,
  shared tape builder that synchronises every asset onto one UTC window and tick grid, binary pack format, sealed reader.
- Binance Public Data spot provider: automatic discovery of eligible pairs (414 on 2025-10-10), quote fallback, leveraged/stable/wrapped
  exclusions with reasons, 1-second klines with aggTrades fallback, ms/µs timestamp handling, SHA-256 checksum verification, disk cache,
  offline mode, polite HTTP (concurrency, retries, Retry-After, host fallback to the official bucket endpoint).
- `HistoricalMarketSession`: genuine replay at the match's acceleration (standard 15:00 at 8×), future reads throw, open-time stats from
  history only, date hidden until results, estimated spread/depth/slippage from genuine volume and volatility, Binance 0.1% fees.
- CoinGecko supplementary metadata (names, sectors, supply) with cache and a curated offline fallback (255 assets).
- Desktop: Settings → Market data (source switch, prepare/cancel with progress, packs, cache), main-process IPC, historical/synthetic labels
  in lobby, loading, match header, order entry, Market Wire, results (date + attribution revealed after settlement) and profile history.
- `npm run data` CLI, `validate:engine --pack`, `scripts/smoke-historical.mjs` (Electron end-to-end), 43 new tests + 4 opt-in live tests.
- `docs/MARKET_DATA.md` (architecture, rules, licensing findings).
### Changed
- `LocalMatch` takes any `MarketSession` via `marketFactory`; results carry `provenance`, `marketSource`, `paperTrading`.
- Bots no longer assume SOL/LINK/AVAX/ETH exist. Wording "simulated liquidity" → "modelled liquidity". Synthetic sessions are labelled
  "Synthetic practice". Simulator output unchanged (60-match validation: 11,158 trades, 0 violations, identical to 0.2.0).

## 0.2.0 (2026-12-16): Windows release
### Added
- `npm run dist:win` builds `NULL-Setup-0.2.0.exe` (per-user NSIS installer, shortcuts, uninstaller) and `NULL-0.2.0-portable.exe`,
  with NULL icon and version metadata. Works on Linux without Wine.
- `npm run verify:win` static release checks; `scripts/make-icon.mjs` renders the app icon from the original logo SVG.
- Settings > About shows version and runtime. Full screen uses the native window in the desktop app.
### Changed
- Market events made symmetric (crash vs rally, liquidity-crisis drift, volume-surge bias removed). Validation: 11,158 trades, 0 violations.
- React moved to devDependencies (bundled by Vite), keeping the packaged app small.

## 0.1.0 (2026-12-15): Milestone 1, first playable loop
Context: the original repository, NULL V38 website and trading engine were not supplied, so this is a standalone prototype with an
integration boundary (`src/core/integration/boundary.ts`).

### Added
- NULL Core: seeded RNG; 108-asset, 10-sector simulated universe; step-wise simulated market session with factor model, volatility
  regimes and nine event types; fictional neutral headline generator.
- Execution model: spreads by liquidity tier, square-root impact, depth-capped partial fills, maker limit fills capped by tick volume,
  taker/maker fees.
- PaperAccount: market/limit/stop-loss/take-profit, reserved capital, average-cost accounting, realised/unrealised P&L, FIFO round-trip trade
  records with adverse/favourable excursion, OCO cancellation, duplicate-order rejection, settlement, invariant checker.
- Scoring: performance metrics, five trade tiers, configurable deterministic LP calculator, rank ladder.
- LocalMatch: Solo/Duo/Trio/5v5, prep/live/settled, deterministic tick order, simulated opponents (7 strategies with per-bot variation),
  settlement, results, replay-based recovery.
- NULL Client: startup sequence, lobby (formats, banners, demo friends, party chat, ready check), queue/accept/loading, trading interface
  (canvas chart, discovery, standings, Market Wire, order entry, positions/orders/history, intelligence subset, three display modes),
  final-minute transition, settlement overlay, victory/defeat, results tabs, profile, collection (earned cosmetics), settings, audio hooks.
- Desktop shell (Electron) with saved window bounds, full screen, crash reload, CSP and sandboxing.
- Tests (43), engine validation harness, browser smoke script, documentation set.
