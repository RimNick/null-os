# Development report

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
