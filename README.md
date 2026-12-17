# NULL//OS: development prototype (milestone 1)

Competitive multiplayer crypto **paper-trading** game. This is a standalone prototype of the first playable loop:

**Launch NULL → Lobby → Start local match → Trade → Settle → Review performance → Return to lobby.**

> **Paper trading only.** No real money, exchange accounts, API keys or wallets. Two market sources, always labelled in the UI:
> - **Synthetic practice**: prices from a deterministic simulator, fictional headlines.
> - **Historical market** (0.3.0): genuine Binance spot prices and volumes (1-second data from Binance Public Data), every asset on the same
>   hidden date, replayed at 8×. Fills, spreads and liquidity are *estimated* (no historical order book). No news. See `docs/MARKET_DATA.md`.
> Opponents and party members are local bots.

## Windows: install and play
- **`NULL-Setup-0.3.0.exe`**: installer. Installs for the current user only (no administrator rights) into
  `%LOCALAPPDATA%\Programs\NULL`, adds Start menu and desktop shortcuts and an *Apps & features* entry for uninstalling.
- **`NULL-0.3.0-portable.exe`**: single file, no installation. Double-click to run.

Historical sessions: Settings → Market data → choose how many assets → **Download and prepare** (needs internet once; about 1–2 MB per asset),
then pick **Historical**. Prepared packs are cached in `%APPDATA%\NULL\market-data` and work offline.

The builds are **not code-signed** yet, so Windows SmartScreen will warn "Windows protected your PC". Click *More info*, then *Run anyway*.
Settings and your local profile are stored in `%APPDATA%\NULL` and survive reinstalling or uninstalling.

## Build the Windows release yourself
```bash
npm install
npm run dist:win      # needs makensis on PATH: Linux `apt install nsis`, Windows `choco install nsis`
npm run verify:win    # static checks of the produced files
```
No Wine is needed: the exe icon/version are set by a pure-JS hook and the installer is compiled natively by makensis.

## Requirements
Node.js 20+ (tested with 22) and npm. Chrome or Electron for the UI.

## Install and run
```bash
npm install
npm run dev            # open http://localhost:5173 in a browser
npm run desktop        # build and open the Electron desktop window
```
Tip: Settings → Local match → "Dev test 2:00 (60×)" plays the same 2-hour simulated session in two minutes.

## Historical market data (Binance Public Data)
```bash
npm run data -- discover --open 2025-10-10T20:00     # list eligible pairs for a window
npm run data -- prepare --random --max 150           # download, verify, build a pack (date hidden)
npm run validate:engine -- 24 --pack .market-data    # accounting validation on genuine data
NULL_LIVE_DATA=1 npx vitest run tests/live-binance.test.ts   # live checks against the real archive
```
Licensing: Binance Vision data is CC BY-NC-SA 4.0, **non-commercial**. A public/commercial release needs a Binance commercial licence. See `docs/MARKET_DATA.md`.

## Tests and validation
```bash
npm test                          # 86 unit + integration tests (+4 opt-in live data tests)
npm run typecheck
npm run validate:engine -- 60     # 60 full matches, invariants checked every tick, writes validation-report.json
npm run build && npm run preview  # then, in another terminal:
node scripts/smoke-ui.mjs http://localhost:4173/ "<path to chrome>" ./shots   # drives the full loop, saves screenshots
```

## Layout
See `AGENTS.md` for the repository map and rules, and `docs/` for specifications. Start with `docs/DEVELOPMENT_REPORT.md`.
