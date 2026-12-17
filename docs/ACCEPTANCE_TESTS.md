# Acceptance tests

Automated: `npm test` (43 tests), `npm run validate:engine`, `node scripts/smoke-ui.mjs`. Manual checks below were performed in Chrome
(headless, 1600×900) via the smoke script with screenshots, and the Electron shell was launched under Xvfb on Linux.

| ID | Criterion | How verified | Result |
|---|---|---|---|
| A1 | Startup shows flickering slashes → glow → wordmark; skippable; shorter when returning; reduced-motion static | Visual + code | Pass (screenshot 01) |
| A2 | Lobby: nav, season art, identity, banners, party formats, invite slots, friends, chat, ready check, Find Match | Smoke steps 02–04 | Pass |
| A3 | Banners stay centred as party size changes | Visual Solo/Trio | Pass |
| A4 | Planned areas are clearly unavailable (Workshop, Clans, Personal Trading, Academy) | Smoke step 21 | Pass |
| A5 | Match found → accept → loading → 60 s prep (trading disabled) → live | Smoke 04–07; `blocks trading during preparation` test | Pass |
| A6 | Market/limit/stop/take-profit orders; fees, spread, slippage, partial fills, cancellation, no shorting, no negative cash, duplicate rejection | `account.test.ts` (15 tests) + smoke 07–08 | Pass |
| A7 | Chart: candles, 1m/5m/15m, EMA/Bollinger/volume, entry/exit + news markers | Visual | Pass |
| A8 | Market Wire: thumbnails, timestamps, asset links, expandable, neutral, reading position preserved | Visual + code review | Pass (position preservation not covered by an automated test) |
| A9 | Display modes Simple (focus) / Standard (essential) / Advanced change presentation, not tool access; the trade panel's Advanced options toggle is open to everyone | Smoke 09–10 | Pass |
| A10 | Final-minute transition; no price changes | Smoke 11 | Pass |
| A11 | Deterministic settlement; all positions closed; invariants hold | `match.test.ts` (all formats) | Pass |
| A12 | Victory/defeat sequence skippable; positive LP green on defeat | Smoke 12 (defeat with +29 LP shown green) | Pass |
| A13 | Results tabs Overview / LP breakdown / Trades / Highlights; LP modifiers animate then total | Smoke 13–16 | Pass |
| A14 | Return to lobby; profile updated (rank, history, achievements) | Smoke 17–18 | Pass |
| A15 | Crash recovery reproduces match exactly | `recovers a match exactly` test + `scripts/smoke-recovery.mjs` (reload mid-match → Resume → same position) | Pass |
| A16 | ≥1,000 verified simulated trades, 0 accounting violations | `validate:engine 60` | Pass (11,213 trades) |
| A17 | Same seed → identical market for every competitor | tests | Pass |
| A18 | Windows installer and portable exe build | `npm run dist:win` + `npm run verify:win` (14 static checks); packaged `app.asar` launched in Electron on Linux and rendered the lobby | **Built and statically verified. Not yet run on a real Windows machine** |
