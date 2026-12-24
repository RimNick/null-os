# NULL online server

The authoritative match server for online play. It runs the market clock, executes every
order with the same engine as local play, fills empty seats with bots, settles matches,
computes LP and keeps each player's **Seasonal Bank**. Clients only send intents and only
ever receive revealed ticks.

## Run it locally

```
npm install
npm run server                 # ws://localhost:8787/ws, health at http://localhost:8787/health
```

In NULL: Settings → Online → server address `localhost:8787`, tick **Play online** (or use the
Local/Online switch in the lobby). Every app window with its own profile is a separate player.

The desktop app can also host: Settings → Online → **Start hosting**. Friends on the same network
use the address it shows (for example `192.168.1.20:8787`). Windows asks once to allow it through
the firewall. Over the internet, forward TCP port 8787 on the router or use a public host below.

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | 8787 / 0.0.0.0 | Listen address. |
| `DATA_DIR` | ./server-data | Player records + Seasonal Bank (`players.json`). Must be a persistent disk. |
| `SEASON_ID` | s0 | Changing it starts a new season: every bank resets to $0. Matches the client's `CURRENT_SEASON`. |
| `QUEUE_WAIT_SECONDS` | 20 | How long the queue waits for more humans before bots fill the empty seats. |
| `ACCEPT_SECONDS` | 10 | Time to accept a found match. |
| `PRESETS` | standard,short,quick | Match lengths players may queue for. |
| `PACKS_DIR` | (none) | Historical packs (a `npm run data -- prepare --cache <dir>` folder). Empty = synthetic only. |
| `AUTO_PACKS` | 0 | 0.3.23: with `PACKS_DIR` set, the server downloads real Binance sessions (random days, 1-second data from Binance Public Data) in the background, one about every 10 minutes, until it has this many. Each is 3 to 5 MB. 0 = off. |
| `AUTO_PACK_ASSETS` | 40 | 0.3.23: coins per downloaded session. About 300 MB of memory while one downloads at 40; keep it there on a 512 MB plan. |
| `MAX_ONLINE_ASSETS` | 80 | Asset cap for online historical matches (picked by pre-session volume only). |
| `MAX_CLIENTS` | 500 | Connection limit. |
| `BETA_TESTERS` | 0 | Closed beta: how many accounts may register. Online matches stay shut until they are opened on the panel's Beta page. 0 = no beta. The `Dockerfile` sets 100. |
| `TRUST_PROXY` | (empty) | `1` = the visitor's address is in `X-Forwarded-For`, for the limit on sign-in attempts. On by itself on Render. |
| `SERVER_NAME` | NULL test server | Shown in the lobby. |
| `RANKED_MARKET` | historical | 0.3.13: `historical` = ranked replays real history whenever `PACKS_DIR` has packs (prepare several with `--random` so windows vary); `player` = clients choose. |
| `ADMIN_TOKEN` | (empty) | Secret for the admin routes and the developer panel at `/admin`. Empty = off. |
| `PUBLIC_URL` | (empty) | 0.3.14: the website's address (Stripe return pages, OAuth return pages must be on it). |
| `SERVER_URL` | (empty) | 0.3.14: this server's public https address, used for OAuth redirect URIs. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_ID` | (empty) | 0.3.14: Supporter billing. All three plus `PUBLIC_URL` turn it on. Webhook URL: `${SERVER_URL}/api/billing/webhook` (events: checkout.session.completed, customer.subscription.*). |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | (empty) | 0.3.14: Continue with Google. Redirect URI `${SERVER_URL}/api/oauth/google/callback`. |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | (empty) | Same, `/api/oauth/discord/callback`. |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` | (empty) | Same, `/api/oauth/microsoft/callback` (multi-tenant + personal accounts). |
| `TIME_SCALE` | 1 | Testing only: run match clocks faster. Never on a public server. |

Historical packs for the server: `npm run data -- prepare --random --max 80 --cache server-data/market-data`
then `PACKS_DIR=server-data/market-data npm run server`.

## Deploy

`npm run build:server` makes one file, `server-dist/null-server.mjs` (needs only Node 20+).
The `Dockerfile` builds a small image; `fly.toml` is ready for Fly.io (`fly launch --copy-config`,
`fly volumes create null_data --size 1`, `fly deploy`). Players then use `your-app.fly.dev`
as the server address (the client adds `wss://` and `/ws`).

## Tests

```
npx vitest run tests/net-*.test.ts                                   # mirror, room and full socket tests
npm run sim:online -- --url ws://localhost:8787/ws --clients 16      # load test with simulated players
npm run test:load                                                    # 100 pretend players against a private copy, see below
node scripts/online-playtest.mjs http://localhost:5173/ localhost:8787 2   # real browser windows
```

## Protocol and guarantees

See `src/core/net/protocol.ts`. Every price a client receives comes from the server's
reveal-only `MarketSession` API (`src/core/net/frames.ts`), so a tick that has not happened
cannot be encoded. The sealed provenance (the real date of a historical pack) is never sent.
Orders are shape-checked, rate-limited (60 per 10 s) and executed by the server's
`PaperAccount`; the client's own preview never counts. Identity is a random token the server
issues on first connect (stored hashed); there are no accounts or passwords yet.

## Load test: 100 players at once

`npm run test:load` builds the server from this checkout, starts a private copy with an empty data folder, and sends 100 pretend
players at it: they all sign up within a second, sit in the lobby, queue at the same moment when live matches open, trade, a third lose
their connection and come back, and then everyone plays 1v1 at once. It cannot be pointed at another server, so it never touches real
accounts. On Linux as root (cgroup v1) the copy gets half a processor and 512 MB, like Render's Starter plan; elsewhere the processor is not limited and
the result says so. A processor on Render can be faster or slower than this computer's, so read the results as a guide.

- `--trial`: a short run with 2-minute matches, to check the test itself. `--players 25`, `--no-duels`, `--cpu 1 --memory 2048` (a bigger plan).
- `--packs <folder>`: real-history packs to play ranked on, as on the live server (a folder made by `npm run data -- prepare --cache`).
- `--out <folder>`: where `result.json` and `server.log` go. What counts as coping is in `LIMITS` in `scripts/load-test/run.mjs` (proposed values).

## Accounts (0.3.9)

Players need a free account to play online (`ACCOUNTS=required`, the default). Set `ACCOUNTS=optional` to also let guests in.
Accounts live in `DATA_DIR/accounts.json`: email, callsign, a per-account salt and an scrypt hash of the password. Session
tokens are random and only their SHA-256 hash is stored; they last 30 days. No payment details are ever collected.

HTTP API (JSON; the token goes in `Authorization: Bearer <token>`, no cookies):

| Route | Body | Returns |
|---|---|---|
| `POST /api/auth/signup` | `{ email, callsign, password }` | `{ account, token }` |
| `POST /api/auth/login` | `{ id, password }` (email or callsign) | `{ account, token }` |
| `GET /api/auth/me` | | `{ account, bank, rank, matches, history }` |
| `POST /api/auth/password` | `{ old, password }` | `{ ok }` |
| `POST /api/auth/logout` | | `{ ok }` |
| `POST /api/auth/delete` | | `{ ok }` |
| `GET /api/auth/friends` | | `{ friends: [{ callsign, online, status, matchId?, rank, seasonBank }] }` |
| `POST /api/auth/friends` | `{ callsign }` | `{ friends }` (adds) |
| `POST /api/auth/friends/remove` | `{ callsign }` | `{ friends }` |
| `GET /api/season` | (session optional) | `{ season, players, top, you }`: the global leaderboard, your place, milestones reached and who is just ahead |

When the server first starts on a new `SEASON_ID`, it pays the old season's prizes, once, and keeps a copy of its final
standings. The countdown in the game does not switch the season by itself: change `SEASON_ID` when the season ends.

Sign-up and sign-in are rate limited (12 a minute per address). `CORS_ORIGIN` (default `*`) sets which website origins may
call the API; list origins separated by commas to lock it to your site. The website's account centre uses this API when
opened with `?api=https://your-server` (it remembers the address); without it the site runs a labelled in-browser preview.

## Clan Cups, Supporter and the Monthly Championship (0.3.12)

| Route | Who | Body |
|---|---|---|
| `GET /api/cups` | anyone | – returns `{ cups, rules, billing: false }` (no seeds, no raw tallies, members as callsigns) |
| `POST /api/cups/create` | Supporter | `{ name, size: 4 or 8, startsAt }` |
| `POST /api/cups/enter` | Supporter (cups); Supporter or free route (championship) | `{ cupId, tag, clanName?, color?, confirmAge?, acceptTerms? }` |
| `POST /api/cups/leave` | entrant, before the start | `{ cupId }` |
| `POST /api/admin/supporter` | `x-admin-token` | `{ callsign, days }` (0 ends it) |
| `POST /api/admin/championship` | `x-admin-token` | `{ name?, size, startsAt, amount, currency, terms, sponsor? }` |
| `POST /api/admin/payout` | `x-admin-token` | `{ cupId, tag }` marks a prize paid |

Set `ADMIN_TOKEN` to a long random secret to switch the admin routes on; without it they answer 404.
Supporter billing (Google Play Billing or Stripe) is not connected: when it is, its webhook calls `AccountStore.grantSupporter(callsign, days, 'google-play' | 'stripe')`.
The championship never moves money. Pay winners outside the game, then mark the payout paid. Get legal advice on the terms before the first cash prize.
Example (grant 30 days): `curl -X POST -H 'x-admin-token: $ADMIN_TOKEN' -H 'content-type: application/json' -d '{"callsign":"Nick","days":30}' https://your-server/api/admin/supporter`

## Admin panel (0.3.14, rebuilt in 0.3.32)

Set `ADMIN_TOKEN` to a long random secret and open `https://your-server/admin`. Anyone with that key has full control of every
account, so keep it private and change it on the host if it may have leaked. Every change is appended to `DATA_DIR/admin-log.jsonl`.

- Items and Seasonal Banks are stored here and change at once. Rank, XP, achievements, challenges, Academy, Boss Battles, statistics and
  the clan are on the player's device: changes wait in `players.json` until their game (0.3.32 or later) applies and confirms them.
- Settings changed in the panel are saved in `DATA_DIR/live.json` and win over the environment variables.
- Resetting every bank first saves `players-before-bank-reset-<time>.json` in `DATA_DIR`.
- A match that is called off closes by itself on 0.3.32 or later; older versions stay on the match screen until the player leaves it.
- Match rules (0.3.54) apply to new online Casual, Last Trader Standing and Winner Takes All matches. Ranked and offline matches never change.
- News and price moves inside a running match work on the practice market only, and never in ranked.
- Real-money trading (the Developer tab) is not reachable from the panel, on purpose.
