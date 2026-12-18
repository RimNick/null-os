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
| D10 | `MarketSession` interface shared by synthetic and historical sessions; `MatchSetup.marketFactory` selects the source | Providers plug in without touching match, accounting, scoring or UI |
| D11 | Providers return genuine 1 s series; one shared tape builder synchronises every asset on one UTC window and tick grid | One place for gap handling, alignment and exclusions; new exchanges only parse their format |
| D12 | Historical tape sealed in a closure behind a bounds-checked reader; date sealed separately and revealed after settlement | API-level future-data protection; hides the date that would let players look up outcomes |
| D13 | Download, checksum and cache in the Electron main process (Node), never the renderer | Keeps the renderer sandboxed with no network/disk access |
| D14 | Packs store 5 s ticks aggregated exactly from 1 s data (configurable to 1 s) | 400 assets × 5 h stays ≈65 MB in memory; no information is invented |
| D15 | Historical execution is estimated from genuine volume/volatility and labelled "Estimated fills" | Binance Public Data has no order book; never present estimates as historical book data |
| D16 | No news in historical sessions | No licensed historical news; fictional headlines must not explain genuine moves |
| D17 | Asset cap selection uses previous-day archive size, then pre-session volume | Selection must not use the session day's future activity |
| D18 | LP: positive placement and preservation points require a net profit; a net-loss match total is capped at `netLossMaxTotal` (0) | Owner request for 0.3.1: placement must never reward a loss (closes the "tiny loss places 1st" exploit) |
| D19 | Historical `stats()` uses rolling 1 h / 24 h sums updated in `advance()` plus a per-tick memo | O(1) per asset; the market list with 400+ assets no longer rescans history every render |
| D20 | Chart animations (fill rings, labels, live pulse) are DOM overlays over a static canvas | Canvas redraws only when data changes; animation costs nothing per frame |
| D21 | Themes are CSS custom-property overrides on `:root[data-theme]`; the chart reads the same variables | Presentation only (rule 6); one place to add themes |
| D22 | Provisional Web Audio tones behind Settings > Audio, replaced per event by listed files in `public/assets/audio` | Owner asked for trade sounds in 0.3.1 before commissioned audio exists; deviates from the earlier "no synthesized sounds" rule until assets arrive |
| D23 | Trade panel is simple by default; limit/stop/target and cost details sit behind a remembered "Advanced options" toggle | Owner found the trade interface confusing (0.3.2). The toggle is open to every player, so tool access stays equal; it changes presentation only |
| D24 | Match screen spacing raised (15 px type, 12 px gaps, wider trade column); Market Wire becomes a bottom "News" tab outside Advanced mode | Owner said the UI looked too compact; fewer simultaneous panels. The Wire stays neutral and always reachable |
| D25 | First-match walkthrough pauses only the preparation clock | No trading happens in preparation, so pausing it is fair; a live match is never paused by the tour |
| D26 | Results open with a staged reveal (place, profit, LP and rank) and a review built from `buildReview` (curve timing, race lines, market movers) | Owner found the review screens basic (0.3.3). Review data is computed after settlement from information every player saw by the end, so nothing hidden is revealed early |
| D27 | `MatchSetup.mode = 'personal'` builds a one-competitor LocalMatch that can be paused live, never applies LP and never touches the Seasonal Bank; results go to a local journal | Owner asked for the Personal Trading area (0.3.4). Pausing is allowed only because nobody else is in the session; ranked matches still never pause (D25) |
| D28 | Workshop strategies (`src/core/workshop`) are plain rules (entry, size, stop, target, time limit) that run only in backtests on seeded simulated sessions and are compared with holding BTC | Equal competitive tools: automation never trades in ranked. Backtests use `recentPrices` only, so they never see future data |
| D29 | Clans are local (`null.clan.v1`): XP = 100 per ranked match + 100 per win + 5 per LP gained since founding; 1,000 XP per level; weekly goals from local history; roster filled with labelled simulated members that have no rank or earnings | First version ahead of NULL Cloud; nothing pretends to be a real player. Clan Wars stays disabled until online multiplayer |
| D30 | Seasonal Bank = `profile.season.bank`, the running sum of (final equity minus starting capital) over ranked matches in the season `profile.season.id`; reset when the season id changes; read through `seasonBank(profile)` | Owner asked for a season earnings figure shown under the name in the lobby (0.3.4). The online server will overwrite these fields with verified values |
| D31 | Loading screen cards are built from `LoadingPlayer` (name, emblem, banner, rank, LP, bank, clan tag, optional real `progress`); two rows, VS between two teams, solo split 4 + 4, one large card per row for 1v1. Simulated players show "Simulated" and no rank or bank | Owner asked for a League-style load-in (0.3.4). Uses NULL's own art. `progress` is cosmetic locally and will carry real load state online |
| D32 | Match "moments" (big win, streak, new high, stop-loss, take profit, rank change, close finish) are banners plus floating P&L, rate-limited, and reuse existing provisional tones through named `moment.*` audio events | Owner asked for cooler responses in matches. Thresholds: new high +0.4% (9 s cooldown), close finish gap under 0.15%, streak 2+, big win 1.5%+ or gold/amethyst tier |
| D33 | Online play: one authoritative Node server (`server/`) runs the unchanged `LocalMatch` engine per match; humans take seats (one per team first), bots fill the rest | Reuses the tested engine, accounting, settlement and LP instead of a second implementation; owner asked for real multiplayer with bots filling empty seats |
| D34 | Clients receive revealed data only, encoded from the server's reveal-only `MarketSession` API (`src/core/net/frames.ts`) and replayed by `MirrorMarketSession` | Future data cannot be encoded by construction; the existing UI, intelligence and review run unchanged on the mirror |
| D35 | Client-side prediction: orders preview instantly on a mirrored `PaperAccount`, then the server's account state replaces it | Same engine + same revealed quote gives identical previews; the server stays authoritative |
| D36 | `RemoteMatch` implements the `MatchView` subset of `LocalMatch` that screens read | Online needs no screen rewrites; a compile-time check keeps the two in step |
| D37 | Server identity = random token issued on first connect (stored hashed); Seasonal Bank kept server-side per season id | No accounts yet (pending decision); bank must be authoritative and visible to other players |
| D38 | JSON over one WebSocket; price frames as base64 (Float64 for execution fields, Float32 for display fields); account updates as deltas | Simple to debug and host anywhere; ~30 KB/s per player at standard speed |
| D39 | Ranked 1v1 is format `duel` (2 teams of 1). Formats with team size 1 are treated as individual everywhere (`FORMATS[f].teamSize === 1` instead of `format === 'solo'`): placement LP among 2, victory = 1st | Owner asked for 1v1 in 0.3.4; the loading screen already supported it. Server and matchmaking needed no change because seats come from FORMATS |
| D40 | The lobby ticker runs a local SimulatedMarketSession (seed `lobby-<date>`), labelled "Practice market · simulated"; the activity feed lists only events stored on this device | Owner wants the client to feel alive. Nothing shown is presented as real market data or real players |
| D41 | Blitz is a player-facing match-length preset: 4 h of market in 5:00 (48×), 20 s prep, synthetic volatility ×1.25 and more frequent headlines; all numbers in `MATCH_LENGTH_PRESETS` | Owner asked for a 5-minute mode whose market is "significantly faster" than standard (8×) |
| D42 | 2v2 is format `twos` (2 teams of 2) in FORMATS; nothing else needed changing | Seats, matchmaking and team scoring already come from FORMATS (see D39) |
| D43 | Custom lobbies are local-only `mode: 'custom'` matches with clamped rules (`CUSTOM_LIMITS`): length, capital, market hours, news level, volatility, asset set. Unranked: no LP, no Seasonal Bank, not stored in history. Leverage is not offered | Owner asked for custom lobbies; ranked integrity and the spot-only rule (no leverage) are kept |
| D44 | Stocks, forex and metals are synthetic asset classes (`MULTI_ASSET_SPECS`, per-class drift/volatility in `CLASS_PARAMS`) added only when `multiAsset` is on; they never receive headlines and crypto-only sessions stay byte-identical | Owner asked for stocks, forex and gold; no real data source is wired for them, so they are labelled practice markets and determinism of existing seeds is preserved |
| D45 | Academy drills and the Coach use indicators that read only candles up to the current one (`core/learn`); drills grade process (signals present, stop under support, 2R target) separately from outcome | Teaching when to buy and sell must not leak the future, and a good decision that loses is still a good decision |
| D46 | Season Track is free: XP from every match unlocks cosmetics (patterns, accents, titles, badges) on 30 levels. Nothing is for sale and there is no premium track | Owner approved a "season pass"; AGENTS.md forbids battle passes and purchases, so it is a free progression track only (flagged to the owner) |
| D47 | Clan War settlement (`settleClanWar`) moves paper Seasonal Bank only: losing participants give 10% of a positive bank (cap $2,500); winners split it with a participation share; money is conserved to the cent. The client runs it as a practice war against a simulated rival until online clans exist | Owner asked for winners to take a share of the losers' bank; banks at or below zero never pay |
| D48 | Internet hosting uses a Cloudflare Quick Tunnel (`cloudflared`, downloaded on first use from GitHub releases into userData) started by the desktop host on request | Free, no account, no router or port forwarding; no uptime guarantee, so LAN hosting stays the default |
| D49 | Audio ships as rendered Ogg files for every event plus three music loops, produced by `scripts/audio/render_audio.py` (deterministic). Commissioned audio replaces files one-for-one | Owner asked for real sound and music to replace the placeholder tones; trade cues stay tied to tier, Market Wire keeps one neutral cue |
| D50 | Windows release is one installer (`NULL-Setup-<v>.exe`) plus an optional portable exe; no split parts | Owner asked for "no more joining 5 parts" |
| D51 | Market Events (`majorEvents` per session, rules in `MAJOR_EVENT_RULES`) are scheduled from a separate RNG stream (`major:<seed>`) at session start and kept private; the live headline is neutral and the type is only named in a recap headline published when the event has ended, computed from revealed prices | Owner wanted market events; AGENTS.md requires a neutral Wire and no future leakage. Headlines already travel to online clients, so no protocol change |
| D52 | Daily/weekly challenges are client-side (`state/challenges.ts`), picked deterministically by local date from fixed pools; claiming adds Season Track XP once | Same goals for everyone on a day without a server; local XP is practice data like the rest of the local profile |
| D53 | Bot difficulty is `MatchSetup.botSkill` (0..1); each persona draws its skill around it; `applySkill` adds shared risk behaviour (loss cuts, half profit-taking, low-skill chase mistakes) after every active strategy. The client maps rank to skill with `botSkillFor` (`BOT_SKILL_BY_RANK`); online rooms keep the default 0.5 | Owner approved a bot balance pass; difficulty should rise with rank while bots keep the same information limits as players |
| D54 | Accounts live on each NULL server (`server/accounts.ts`): scrypt password hashes, hashed 30-day bearer sessions, JSON file; WS `hello` carries the session and `ACCOUNTS=required` (default) refuses guests. The account owns a PlayerRecord, so the Seasonal Bank follows the account | Owner asked for logins for the program and website, with guests offline (decision card). No central server exists yet, so accounts are per server; bearer tokens (no cookies) let the website call the API cross-origin |
| D55 | Spectating reuses the player stream: `spectate` gets a `matchStart` with `spectator: true` and the seatId of the best-placed human, then the same tick/phase broadcasts and that seat's account deltas; `spectateEnd` (standings only) replaces `result`. Rooms cap watchers with `SPECTATOR_RULES`; the lobby message lists live matches | One stream means watchers see exactly what a player sees (revealed data only, no future prices) with no new server state beyond a watcher map; orders are refused because watchers hold no seat |
| D56 | Friends are a one-way list of account ids on the account (`/api/auth/friends`, `friends/remove`); presence comes from the hub at request time and the client polls every 15 s while online | No invites or chat to moderate yet; a follow list needs no acceptance flow and exposes only callsign, rank, bank and status |
| D57 | Parties live in the hub (no persistence): the leader's `queue` adds every member as entries sharing a party id; `takeGroups` never splits a party and `seatPlan` puts a party on one team when it fits (`HumanEntry.seatId`), otherwise members take the usual spread order | Owner chose a party queue with friends; seat plans keep Room unchanged apart from fixed seats, and parties end when members disconnect |
| D58 | Mobile is a second presentation inside the same App (`src/client/mobile/`): `isMobileDevice()` picks it (Android/iPhone UA, small touch screens, `?mobile`); App keeps every flow (queue, accept, settle, LP, challenges, recovery) and only swaps the screens. Android is Capacitor in portrait | Owner asked for a complete mobile rework, not a scaled desktop; one set of game flows keeps PC and phone results identical |
| D59 | Mobile switches to landscape (0.4.1): side rail shell, three-column match (coins / chart / trade panel) with fraction size presets in `FRACTIONS`, right-side amount drawer, and a `MobileLoader` startup that preloads `AUDIO_FILES` with a minimum duration (`LOADER`). Android `sensorLandscape` + immersive; a portrait media query stacks columns as a fallback | Owner asked for a landscape program and a logo loading screen on startup; landscape gives the chart room and splits navigation and trading between two thumbs |
| D60 | Clan Cups and the Monthly Championship (0.3.12): rules in `src/core/clans/cup.ts` (`CUP_RULES`, `CHAMPIONSHIP_RULES`, pure `advanceCup`), storage and eligibility in `server/cups.ts` (cups.json), scores fed from `Hub.settled` per finished online match, hub ticks cups every 30 s. Supporter is an `Account.supporter` entitlement set by an admin-secret API until billing exists; the championship records payouts but never moves money | Owner chose subscriber cups with cosmetic prizes, then a monthly cash championship; keeping prizes operator-funded, admin-only and with a free entry route limits gambling and trade-promotion risk |
| D61 | Ranked defaults to real history (0.3.13): server `rankedMarketFor(policy, requested, hasHistory)` with `RANKED_MARKET` (default historical); desktop `src/client/data/rotation.ts` keeps a rotating stock of random-window packs through the existing `nullData` bridge; `historicalPackId` now means a pinned pack. Simulated markets remain for practice modes | Owner asked for historical charts; real price action fits "Real markets" and makes cup and championship results reflect chart reading rather than a generator. Rotation limits memorising windows |
| D62 | Developer panel, billing and OAuth (0.3.14): `/admin` is a self-contained page served by the game server, calling `/api/admin/*` with the `x-admin-token` header (timing-safe compare; routes 404 when unset) and logging every action to `admin-log.jsonl`. Stripe is called over REST without the SDK; webhooks are verified with HMAC-SHA256 and a 300 s tolerance. OAuth uses authorization code + PKCE; the desktop polls with a secret poll id, the website receives a one-time code in the URL fragment and redeems it. All of these switch on only when their env vars are set | Owner asked for a working developer panel, real subscription income and "continue with Google" sign-in for program and site. Keeping them server-side and env-gated means self-hosters without keys get the same game, and no secrets or card data reach clients |
