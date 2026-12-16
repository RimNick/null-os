# Changelog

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
