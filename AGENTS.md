# AGENTS.md: permanent instructions for anyone working on NULL//OS

This file is for Claude, Codex and human developers. Read it before changing anything.

## What NULL is
A competitive multiplayer cryptocurrency **paper-trading** game. Desktop multiplayer lobby first; personal trading second.
Philosophy: **Real markets. Trade together. Compete globally.** It must feel like a premium competitive PC game, not finance software.

## Hard rules
1. No real-money trading, wallets, deposits, wagering, microtransactions, paid cosmetics, loot boxes, battle passes, purchasable currency, paid entry or pay-to-win. Ever.
   **Owner-approved exceptions (2026-12-18), and only these:**
   a. An optional **Supporter subscription** may unlock entering and hosting **Clan Cups**. It must never give a gameplay advantage, currency, or anything else. Cup prizes are trophies, titles and banners earned by placing.
   b. One official **Monthly Clan Championship** may carry a **cash prize**. Only the server admin creates it and sets the prize; it is funded by the operator or a sponsor, never pooled from entry or subscription money; it always has a free entry route (`CHAMPIONSHIP_RULES.freeEntryMatches`); entrants confirm they are 18+ and accept the terms. The game records winners and payout status only: no payment code, no wallets, no player-to-player money. Players can never create cash cups.
   c. (0.3.22) A **Developer tab** for the owner only: real spot trading on Binance through the owner's own API key. Never visible to players (server-signed grant, see `src/node/devtrade/grant.ts`), keys stored only on the owner's PC, encrypted; paper mode by default; every order goes through the risk guard in `src/node/devtrade/guard.ts`. Do not widen it to players.
   d. (0.3.44, 2026-12-23) **Chests** with a random cosmetic inside, and the rewards wheel after a match. Chests are earned only by playing and by coming back each day. They are never sold, traded, staked or given with the Supporter subscription, and have no link to cash prizes. Cosmetics only, never a gameplay advantage. Every chance is shown in the game (Loot, Odds) and the wheel's slices are drawn from the numbers that decide it. Online, the server rolls and keeps the chests. Shards come only from repeats, never from money.
   e. (0.3.52, asked for by the owner 2026-12-23) **Winner Takes All**: players stake paper money from their Seasonal Bank and first place takes all the money in the match (`src/core/match/pot.ts`). Paper money only: the bank can never be bought, sold, cashed out or sent to another player, a stake can never be more than the bank holds, and the mode has no link to cash prizes, cups or the Supporter subscription. No casino imagery or wording.
2. Do not add unapproved major features or redesign approved interfaces. Product-direction changes need the owner's approval.
3. Inspect existing code before replacing it. Never claim to have inspected files you could not access.
4. Never fabricate test results, trades or data. Never present simulated data as live or historical. Label simulations in the UI.
   Historical sessions: execution conditions are estimates and must be labelled as such; never attach fictional news to genuine moves.
5. Buttons must work or be clearly marked unavailable. An interface existing is not a feature being complete.
6. Competitive tools must be equal for all players. Display modes change presentation only, never access.
7. Market Wire stays visually and audibly neutral (no bullish/bearish colours or sounds).
8. The client must never see future prices or unrevealed news. In production the server is authoritative for execution, balances, outcomes and LP.
9. Balancing numbers (LP, tiers, fees, durations) are configurable proposals, not approved rules. Keep them in config objects.
10. Update `CHANGELOG.md` for every change and `docs/TECHNICAL_SPEC.md` "Decisions" for every architectural decision.

## Repository map
```
src/core/          NULL Core: pure TypeScript, no DOM. Market simulation, execution, accounting, scoring, match control.
  config.ts        All balancing defaults and match-length presets.
  rng.ts           Seeded RNG. All randomness must come from here (determinism = replay + verification).
  market/          MarketSession contract; synthetic session (simulator, fictional headlines); HistoricalMarketSession (replay).
  data/            Market data provider layer: provider/metadata interfaces, Binance parsing, tape builder + pack format, sealed reader.
  trading/         PaperAccount (orders, fills, positions, invariants) and the execution model.
  scoring/         Metrics, trade tiers, LP calculation, rank ladder.
  match/           LocalMatch controller and local simulated opponents (bots).
  integration/     Interfaces where the original engine or NULL Cloud plugs in.
  learn/           (0.3.6) Look-ahead-free indicators, Academy chart drills and grading, post-match Coach.
  loot/            (0.3.44) Chests, wheel, shards and daily chest: every rule and chance. Pure, the caller passes the roll.
  clans/           (0.3.6) Clan War rules and settlement (paper Seasonal Bank only).
  season/          Seasonal Bank rules, milestones, season-end prizes and their items.
src/core/net/      Online protocol, revealed-data frames, MirrorMarketSession (shared by server and client).
src/client/net/    Online client: connection + reconnect, RemoteMatch (LocalMatch stand-in), online service, lobby dock/HUD/settings.
server/            Authoritative online match server (Node + ws): lobby, matchmaking, rooms, Seasonal Bank, accounts (accounts.ts, api.ts). See server/README.md.
src/node/market-data/  Node-only services (Electron main/CLI): Binance provider, HTTP, zip, disk cache, CoinGecko, packs. Never in the renderer.
src/client/        NULL Client: React UI (screens, trading interface, local profile/settings, audio hooks).
  loot/            (0.3.44) Loot tab, wheel, chest opening, chest art, animated banners (`banners.ts`), and `bank.ts`: account book on the server, device book offline.
  replay/          (0.3.57) Replays of your best trades: drawing, player, MP4 export and sharing. Clips come from `core/scoring/replay.ts`.
  academy/         (0.3.6) Academy course, drills, teaching chart and Coach panel.
desktop/           Electron shell (window, recovery, CSP). relay.cjs: optional Cloudflare Quick Tunnel for "Share over the internet".
tests/             Vitest unit + integration tests.
scripts/           Engine validation harness and browser smoke test.
docs/              Specifications (see list below).
```

## Commands
```
npm install
npm run dev               # client in browser at http://localhost:5173
npm test                  # unit + integration tests
npm run typecheck
npm run validate:engine   # Phase 3 accounting validation over full simulated matches
npm run build && npm run preview   # production build at http://localhost:4173
node scripts/smoke-ui.mjs http://localhost:4173/ /path/to/chrome   # full playable-loop browser check
npm run desktop           # build + launch Electron shell
npm run server            # online match server on ws://localhost:8787/ws (server/README.md)
npm run sim:online -- --clients 16   # load test with simulated online players
npm run test:load         # 100 pretend players against a private copy of the server, sized like Render's (server/README.md)
```

## Working agreements
- NULL Core must stay framework-free and deterministic. Do not import React or DOM APIs there.
- Every new randomness source: `createRng(seedLabel)`. Never `Math.random()` in core (the client may use it for cosmetics only).
- Accounting changes must keep `PaperAccount.checkInvariants()` passing, and `npm run validate:engine` must report 0 violations.
- Keep provisional art in `src/client/components/art.tsx` / `public/assets` so artists can replace it in one place.
- Audio: emit named events through `src/client/audio/hooks.ts`. Every event has a rendered file
  (`public/assets/audio`, built by `scripts/audio/render_audio.py`, listed in `AUDIO_FILES`). Music is built by `scripts/audio/render_music.py`,
  listed in `TRACKS` (`src/client/audio/music.ts`); the match score is five layers of one piece, so replace those five together. Commissioned audio
  replaces a file one-for-one under the same name; the old tones stay only as a fallback. Keep trade cues tied to tier, never direction.

## Documentation index
`docs/PRODUCT_SPEC.md`, `docs/DESIGN_SYSTEM.md`, `docs/GAME_RULES.md`, `docs/LP_SYSTEM.md`, `docs/MARKET_ENGINE.md`,
`docs/TECHNICAL_SPEC.md`, `docs/MARKET_DATA.md`, `docs/ANIMATION_SPEC.md`, `docs/AUDIO_SPEC.md`, `docs/SECURITY_SPEC.md`, `docs/ROADMAP.md`,
`docs/ACCEPTANCE_TESTS.md`, `CHANGELOG.md`, `docs/DEVELOPMENT_REPORT.md`.

Each doc separates: **Approved** requirements, **Proposed** balancing values, **Implemented**, **Not implemented**, **Limitations**, **Pending decisions**.
