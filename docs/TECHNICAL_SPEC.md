# Technical specification

## Stack
TypeScript 5 · React 18 · Vite 5 · Vitest 2 · Electron 33 (desktop shell). No runtime dependencies besides React.
Chosen because no existing framework was available to retain (the original codebase was not supplied). If the original desktop app uses
another framework, prefer porting NULL Core (framework-free) into it over migrating that app.

## Systems
| System | Where | Responsibility |
|---|---|---|
| NULL Client | `src/client`, `desktop/` | UI, local profile/settings, audio hooks, desktop window |
| NULL Core | `src/core` | Market session, execution, accounting, scoring, match control. Pure TS, deterministic |
| NULL Cloud | not built | Accounts, presence, parties, matchmaking, authoritative sessions, verified results |

## Key modules
- `LocalMatch` (`core/match/match.ts`): phases prep → live → settled; `update(dtMs)` advances real time, revealing ticks at
  `tickSeconds × 1000 / acceleration` ms; records every player action with its tick; `settle()`; `LocalMatch.replay(setup, actions, elapsed)`.
- `PaperAccount` (`core/trading/account.ts`): `submit`, `cancel`, `processTick`, `settle`, `estimate`, `maxBuyQuantity`, `checkInvariants`.
- `SimulatedMarketSession` (`core/market/session.ts`): `advance`, `quote`, `candles`, `stats`, `headlines`, `reviewAnnotations`, `fingerprint`.
- Tick order (deterministic): market advance → every account processes resting orders → bots act → player actions recorded at that tick.

## Persistence (local)
`localStorage` keys: `null.settings.v1`, `null.profile.v1`, `null.recovery.v1`. Loads are fault-tolerant (corrupt data → defaults).
Recovery snapshot (seed, format, preset, party, action log, elapsed) is saved every 2s during live play and cleared at settlement.

## Desktop shell
`desktop/main.cjs`: saved window bounds (validated against connected displays), min 1280×720, F11 full screen, single instance,
renderer crash/hang → reload (match resumes via recovery prompt), CSP header, context isolation, sandbox, no node integration,
navigation and new windows blocked. `NULL_SCREENSHOT=path` env var captures the window for headless checks.
Windows packaging (`npm run dist:win`, `scripts/win/build-windows.mjs`):
1. `electron-builder --win dir` produces `release/win-unpacked/NULL.exe` (x64, Electron 33, app code in `resources/app.asar`).
   `scripts/win/afterPack.cjs` sets the NULL icon and version resources with `resedit` (pure JS), so no Wine/rcedit is required.
2. `electron-builder --win portable --prepackaged` produces `NULL-<v>-portable.exe`.
3. `makensis installer/null-setup.nsi` produces `NULL-Setup-<v>.exe`: per-user install (`RequestExecutionLevel user`) to
   `%LOCALAPPDATA%\Programs\NULL`, Start menu and desktop shortcuts, HKCU uninstall entry, uninstaller that keeps `%APPDATA%\NULL`.
`npm run verify:win` runs static checks (PE headers/arch, NSIS archive, version resource, asar contents). Code signing is not configured.

## Performance notes
Session generation for 108 assets × 5,760 ticks ≈ 50 ms. A full 2h session with 12 bots simulates in ~0.25 s (validation harness).
UI re-renders on each revealed tick (≈ every 625 ms at 8×) plus a 250 ms timer refresh. Chart is a single canvas.

## Decisions log
| # | Decision | Reason |
|---|---|---|
| D1 | Standalone prototype with interfaces in `core/integration/boundary.ts` | Original engine/repo not supplied |
| D2 | React + Vite + Electron | Small, portable, Windows-friendly; no prior framework to keep |
| D3 | Step-wise seeded simulation | Makes future-data leakage impossible by construction; enables replay |
| D4 | Seed + action log as the match record | Crash recovery now; server verification later |
| D5 | Real tickers with simulated values, always labelled | Authentic feel without presenting fake data as real |
| D6 | No third-party chart library | Full control of markers/style, no licence/attribution constraints |
| D7 | Market orders execute at the current revealed tick | Responsiveness; server will execute on its own clock |
| D9 | Own NSIS script compiled natively instead of electron-builder's NSIS target | electron-builder needs Wine for NSIS on Linux; Wine crashes in this container |
| D8 | Settlement values positions via impact-aware liquidation at final bid | Deterministic and consistent with live execution costs |
