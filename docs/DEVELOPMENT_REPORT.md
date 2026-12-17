# Development report

## Update 0.3.0 (2026-12-16): Historical market data (Binance Public Data)

### Summary
NULL can now replay **genuine Binance spot market history** in its standard 15-minute matches (2 market hours at 8×), alongside the
existing synthetic practice market. Pairs are discovered automatically (414 eligible assets on 10 Oct 2025), every archive is checked
against Binance's SHA-256 checksum, data is cached for offline play, every asset is synchronised to the same hidden window, and the
engine cannot read ticks that have not been revealed. Execution conditions are estimated from genuine volume and volatility and are
labelled as estimates everywhere. Paper trading only: there is no exchange account, API key, order endpoint or wallet anywhere.
Architecture, rules and licensing details: `docs/MARKET_DATA.md`.

### What was inspected
- The NULL//OS 0.2.0 prototype in the project folder (all of `src/`, `desktop/`, `scripts/`, `docs/`).
- The attached `snipebot-main` zip (15 files, ~22 KB). It is **PumpBot V0.6**, a separate Node.js paper-trading bot for Solana
  pump.fun launches: a live WebSocket feed (pumpdev.io), a simple paper engine with take-profit/stop/trailing exits, a token "quality"
  filter, a deterministic quote replay function, a local HTTP dashboard server and a CoinGecko SOL→AUD price call. It contains **no
  Binance, historical-data or NULL code**, so nothing was reused or replaced. Ideas consistent with it (ordered-replay validation,
  paper-only rules, never claiming profitability from simulated fills) are already NULL policy. Its `static/index.html` is referenced
  by `server.mjs` but is not in the zip. The zip contained no `.git` folder, links or unsafe paths.
- The original NULL repository and website were **not** provided; the existing integration boundary is preserved and extended.

### What was built (≈2,500 lines of source, ≈800 lines of tests)
| Requirement | Implementation | Evidence |
|---|---|---|
| Genuine historical spot data | `BinancePublicDataProvider` (1 s klines) | Live: real BTCUSDT/ETHUSDT/ARBUSDT archives downloaded and parsed |
| 1 s candles and aggTrades where available | 1 s klines primary; aggTrades rebuilt into 1 s bars when a 1 s archive is missing | Live: ARBUSDT 2025-10-10, 37,715 seconds compared, closes identical 100%, volume diff ~1e-16 |
| 8× acceleration, configurable | Existing `MatchConfig.acceleration` + presets; historical config `historicalMatchConfigFor` | Test: half of real match time = half of market time at 8× and 24× |
| 15-minute ranked matches | Standard preset unchanged: 900 s × 8 = 7,200 market s | Test + full Electron run |
| Same period for every asset | Tape builder: one UTC window, one tick grid, exact OHLCV aggregation | Tests: aggregation exactness, alignment, exclusions |
| Automatic pair discovery | Archive listing + eligibility rules + per-date availability | Live: 414 eligible on 2025-10-10 (majors, alts, meme, DeFi, small caps) |
| Hundreds of assets | No hardcoded list; optional cap 50–400 or "every eligible asset" | 80-asset real pack (13 MB) played end to end |
| Crashes, rallies, volatility, volume preserved | Genuine OHLCV replayed; no smoothing | Real pack: BTC 117k → 102k low, DOGE −51% at the low on 10 Oct 2025 |
| No future data | Sealed reader throws above revealed tick; open stats from history only; date sealed until results; no news | Tests: object-graph scan, FutureDataError, identical-at-open check, header has no date |
| Offline cache | Verified archives + gzip packs in `%APPDATA%\NULL\market-data`; offline mode uses cache only | Test: second run makes zero network requests; Electron offline prepare built a 50-asset pack |
| Checksums | SHA-256 vs `.CHECKSUM`, retry once, cache re-verified, pack SHA-256 on load | Tests: corrupt download, corrupt cache, tampered pack |
| Timestamps / missing data / unavailable pairs | ms + µs (and s/ns) detection, header/duplicate/out-of-order/invalid handling, carry-forward gaps, exclusion reasons | Tests + live 2024 (ms) and 2025 (µs) archives |
| Fees, spreads, liquidity, slippage | Estimated model from tick size, genuine volume and volatility; Binance 0.1% fees | Tests: widening under stress/staleness, depth shrink, clamps |
| Estimates not presented as order-book data | "Estimated fills" tag, order-entry note, "(est.)" spreads/caps, results note | Electron screenshots |
| Historical vs synthetic clearly distinguished | "Historical market" (blue) vs "Synthetic practice" (gold) in lobby, loading, match, wire, results, profile | Electron screenshots |
| Modular providers | `MarketDataProvider`, `MetadataProvider`, `MarketSession`, `MatchSetup.marketFactory` | Engine unchanged; synthetic simulator output identical |
| CoinGecko supplementary | Names, sectors, supply; cached; curated fallback (255 assets) | Fixture tests only: host blocked here |
| Paper trading only | No credentials, accounts or wallets; bridge exposes data download only | Code review |

### Verification actually run
- `npm test`: **86 passed** (43 existing + 43 new), 4 live tests skipped by default. `npm run typecheck`: clean.
- `NULL_LIVE_DATA=1 npx vitest run tests/live-binance.test.ts`: **4/4 passed** against the real archive (listing, 2025 µs file with the
  crash low, 2024 ms file, aggTrades vs klines agreement).
- Live discovery (`npm run data -- discover --open 2025-10-10T20:00`): 414 eligible, 1,420 requests, ~50 s.
- Live pack (`prepare --max 80`): 97 archives downloaded and checksum-verified, 80 assets synchronised, 13.0 MB pack.
- `npm run validate:engine -- 24 --pack …` on that real pack: 34,560 ticks, 328,320 invariant checks, **9,399 trades, 0 violations**.
- `npm run validate:engine -- 60` (synthetic): **11,158 trades, 0 violations**, identical to 0.2.0, so the simulator is unchanged.
- `scripts/smoke-ui.mjs` (synthetic, headless Chrome, 21 steps): pass, no console errors.
- `scripts/smoke-historical.mjs` in Electron under Xvfb, on the working tree **and on the packaged Windows `app.asar`**: Settings →
  select pack → lobby → match → buy → advanced view → settlement → results revealed "10 Oct 2025 · 20:00–22:00 UTC" → profile.
  No console errors. Screenshots in `docs/screenshots/historical/`.
- In-app prepare path (IPC → main process → provider → pack) run in Electron with the offline cache: 50-asset pack built and loaded.
- `npm run dist:win` + `npm run verify:win`: **15/15 static checks** (including the bundled `market-data.cjs`).

### Not verified (be aware)
- **data.binance.vision itself and api.coingecko.com are blocked in this sandbox.** Live tests used Binance's official S3 bucket endpoint
  for the same archive (the app tries data.binance.vision first and falls back to it automatically). CoinGecko is fixture-tested only;
  its category ids should be confirmed live.
- The in-app **online** download inside Electron (Chromium network stack via `net.fetch`) could not run here; the same provider code was
  verified online through Node.
- The Windows installer and exe were **not executed on Windows** (no Windows or working Wine here); unsigned, so SmartScreen warns.
- A full 400-asset download was not run (only 80); expect roughly 0.4–0.6 GB of archives per date at that size (the 97 most active archives for 10 Oct 2025 totalled 144 MB).

### Licensing finding (needs your decision before any public release)
Binance Vision Dataset Terms v1.0 (updated 26 Aug 2026): data is **CC BY-NC-SA 4.0, non-commercial only**. Commercial use requires a
written Binance enterprise data licence (data.licensing@binance.com). The terms also forbid hosting/commercially exploiting derivative
historical feeds and using Binance's name to market consumer software. Development and personal testing fit; a public or monetised
NULL, a NULL Cloud server streaming this data, or marketing that names Binance does not, without that licence. CoinGecko's API terms
require attribution and generally a paid plan for commercial use. Attribution is shown in Settings and on historical results.
This is a reading of the published terms, not legal advice.

### Known limitations
- Prices can hint at the period (e.g. BTC level). Date is hidden; price masking/session rotation is a pending product decision.
- Local only: a player can inspect their own process memory. Ranked play needs server-side streaming of revealed ticks.
- Assets listed during the window are excluded rather than becoming tradable mid-match.
- Market cap in historical sessions uses current circulating supply (labelled "est."); listing age is unknown ("—").
- Execution model is calibrated by judgement, not against historical order books (none available in Binance Public Data).
- Binance alone gives ≈400+ assets per date; the ≈660 target needs additional providers via the same interface.

### Decisions needing the owner
1. Binance commercial data licence (or another provider) before public deployment.
2. Price masking / session rotation for ranked historical play.
3. Default asset cap (150 proposed) vs download size.
4. Mid-match listings, and the proposed execution defaults (`DEFAULT_HISTORICAL_EXECUTION`, 0.1% fees).
5. Date range for random sessions (2021-01-01 to 3 days ago proposed).

## Update 0.2.0 (2026-12-16): Windows release
- Built `NULL-Setup-0.2.0.exe` (per-user installer: shortcuts, uninstaller, Apps & features entry) and `NULL-0.2.0-portable.exe`.
- Verified: 14 static checks pass (`npm run verify:win`); the packaged app bundle (`app.asar`) launches in Electron and renders the lobby.
- **Not verified:** running the installer or exe on Windows. Wine crashes in this build container, so no Windows execution was possible.
  Binaries are unsigned, so SmartScreen will warn.
- Also: symmetric market events, desktop full-screen bridge, About/version in Settings. Tests 43/43, validation 11,158 trades / 0 violations,
  browser smoke test (21 steps) and recovery test pass.

# Milestone 1 (2026-12-15)

## 1. Audit (Phase 1)
**What was available:** only the written master instructions. **Not available:** the original NULL repository, trading engine,
NULL V38 website, visual references or any uploaded files. Nothing in this report claims an inspection of those.
Consequently, per the brief's fallback, this is a **standalone desktop prototype** with a clean integration boundary
(`src/core/integration/boundary.ts`) so the original engine can be connected later. When the original code is supplied, it must be audited
first and reusable systems (including the Steady, Sniper and OMNI strategies and the 12-department intelligence system) preserved.

## 2. What was built
About 4,600 lines of TypeScript (src/), plus about 500 lines of tests, across NULL Core (framework-free, deterministic) and NULL Client (React), plus an Electron shell.
The full loop works: **launch → lobby → local match → trade → settle → results → lobby**, in all four formats.

| Milestone item | Status |
|---|---|
| 1 Cinematic shell | Done: flicker/glow/wordmark startup (3.6 s / 1.3 s returning / static reduced-motion), skippable |
| 2 Multiplayer-style lobby | Done locally: formats, banners, invite slots, demo friends, party chat, ready check, Find Match. Online features simulated and labelled |
| 3 Customisable banners | Done: 6 emblems, 5 banner patterns, rank borders, 3 featured achievements; unlocks earned only |
| 4 Party selection | Done: Solo / Duo / Trio / 5v5, banners re-centre |
| 5 Functional navigation | Done: Play, Profile, Collection, Settings work; Workshop, Clans, Personal Trading, Academy marked "Planned" |
| 6 Shared trading interface | Done: approved layout, chart, discovery over 108 assets, Market Wire, order entry, bottom panel, 3 display modes |
| 7 Paper-trading engine | Done: new local engine (original unavailable), validated |
| 8 15-minute match | Done with an **explicitly simulated** 2 h session at 8×; dev presets 5:00 and 2:00 |
| 9 Results screen | Done: victory/defeat sequences, Overview / LP breakdown / Trades / Highlights |
| 10 Configurable LP | Done: config-driven, deterministic, tested |

## 3. Verification (actually run)
- `npm test`: **43/43 pass** (accounting, execution, market determinism and information hiding, scoring, ranks, full matches in all formats, replay).
- `npm run validate:engine -- 60`: 60 matches, 86,400 ticks, 820,800 per-tick invariant checks, **11,213 completed trades, 0 violations**.
  These trades come from bot strategies trading through the real engine on simulated data; none were fabricated.
- `scripts/smoke-ui.mjs`: headless Chrome drove 21 steps of the loop (Trio party, accept, buy, stop order, modes, final minute, outcome,
  all result tabs, back to lobby, profile/collection/settings/workshop) with **no console errors**.
- `scripts/smoke-recovery.mjs`: reload mid-match → resume → same open position. Pass.
- Electron shell launched under Xvfb on Linux and rendered the lobby. **Windows build not produced or tested.**

## 4. Known limitations
- No historical data: prices/news are simulated and fictional (labelled). Historical-session recognition risk not yet assessed.
- Local only: no accounts, presence, matchmaking, server authority; local LP is a practice record and not secure.
- Execution is a documented model, not order-book data; player orders don't move the shared price.
- Balance: in validation every bot strategy averaged a negative return (62% crimson trades). The event mix appears negatively skewed. Needs tuning before Phase 6.
- LP placement is relative, so a small loss can still score +32 when everyone else loses more (seen in testing).
- Not implemented: draggable panels / saved layouts, multi-monitor, Windows installer, 7 of 12 intelligence departments
  (HUNTER, PHANTOM, FORESIGHT, CORTEX, GENESIS, REAPER, NEXUS), Steady/Sniper/OMNI, Clan Wars, Boss Battles, Workshop, Academy, Personal Trading.
- Responsive check: designed for 1280×720 and up, verified at 1600×900. Smaller widths hide the lobby sidebar.

## 5. Decisions needing the owner
1. Supply the original repository/engine/website so the audit can be completed and work merged rather than duplicated.
2. Historical data provider and news licensing.
3. Solo victory rule (prototype: top 4 of 8) and team scoring (prototype: mean return).
4. Emerald tier colour (provisional #7FD89C) and whether franchise-inspired demo names can ship.
5. Whether LP placement should blend in absolute return.

## 6. How to continue (Codex or humans)
Read `AGENTS.md`, then `docs/TECHNICAL_SPEC.md`. Keep `npm test` and `npm run validate:engine` green. See `docs/ROADMAP.md` for the next milestone.
