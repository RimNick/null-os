# NULL//OS: development prototype (milestone 1)

Competitive multiplayer crypto **paper-trading** game. This is a standalone prototype of the first playable loop:

**Launch NULL → Lobby → Start local match → Trade → Settle → Review performance → Return to lobby.**

> Everything in a match is **simulated**: prices, volumes and spreads come from a deterministic simulator, headlines are fictional,
> and opponents/party members are local bots. The UI labels all of this. No real money, wallets or market data are involved.

## Requirements
Node.js 20+ (tested with 22) and npm. Chrome or Electron for the UI.

## Install and run
```bash
npm install
npm run dev            # open http://localhost:5173 in a browser
npm run desktop        # build and open the Electron desktop window
```
Tip: Settings → Local match → "Dev test 2:00 (60×)" plays the same 2-hour simulated session in two minutes.

## Tests and validation
```bash
npm test                          # 43 unit + integration tests
npm run typecheck
npm run validate:engine -- 60     # 60 full matches, invariants checked every tick, writes validation-report.json
npm run build && npm run preview  # then, in another terminal:
node scripts/smoke-ui.mjs http://localhost:4173/ "<path to chrome>" ./shots   # drives the full loop, saves screenshots
```

## Layout
See `AGENTS.md` for the repository map and rules, and `docs/` for specifications. Start with `docs/DEVELOPMENT_REPORT.md`.
