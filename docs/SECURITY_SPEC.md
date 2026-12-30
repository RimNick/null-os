# Security and competitive integrity

## Current build (local prototype): NOT competitively secure
Everything runs on the player's machine. A local player could modify the client, so **local LP and results are practice records only**.
This is acceptable for Phase 2–4 prototyping and must not be used for real rankings or rewards.

## What is already in place
| Safeguard | Status |
|---|---|
| Future-data protection (synthetic) | Step-wise generation: future ticks do not exist; news revealed at timestamp; event types hidden until review |
| Future-data protection (historical) | Sealed tape reader throws above the revealed tick; open-time asset stats from history only; date sealed until results; tested |
| Data integrity (historical) | SHA-256 against Binance `.CHECKSUM` for every archive; cache re-verified on read; pack SHA-256 on every load |
| Paper trading only | No exchange API keys, accounts, order endpoints or wallets anywhere; the desktop bridge exposes data download only |
| Duplicate-order prevention | Idempotency key per order intent (engine rejects repeats) + button lock; tested |
| No negative cash / overfills / inconsistent accounting | Enforced and checked every tick in validation (0 violations over 820,800 checks) |
| Deterministic replay | Seed + action log reproduces a match exactly; basis for server verification and crash recovery |
| Disconnect fairness | Interrupted local match resumes exactly or is abandoned with no LP change |
| Desktop hardening | Context isolation, sandbox, no node integration, CSP, blocked navigation/new windows |
| Monetisation abuse | None possible: no payments exist |

## Online play (server/, first version)
| Safeguard | Status |
|---|---|
| Server-authoritative clock, execution, balances, settlement, LP and Seasonal Bank | Implemented: the server runs the match; clients send intents only |
| Future data | Clients only receive frames encoded from the server's reveal-only API; the historical seal (real date) is never sent; tested |
| Order validation | Shape check (fields, types, finite numbers, no extra fields) + full engine validation on the server; 60 orders / 10 s per player |
| Message abuse | 16 KB max message, token-bucket rate limit per socket, connection cap, heartbeat drops dead sockets |
| Disconnects | Seat, positions and resting protective orders stay on the server; reconnect restores the seat; results are held for 60 min |
| Identity | Random server-issued token, stored as SHA-256. Not an account: anyone with the token is that player. Proper sign-in is a pending decision |
| Admin panel (0.3.32) | One secret key (`ADMIN_TOKEN`), compared in constant time; every change logged; clients accept profile changes only from the official server or localhost; no access to real-money trading |
| Not yet | Accounts/auth, TLS termination (use the host's HTTPS, e.g. Fly.io), audit log export, collusion detection, admin tools |

## Required before competitive deployment (Phase 5+)
Server-authoritative market streaming, execution, balances, settlement, outcomes and LP; secure account authentication; server-side
protective orders that keep working while disconnected; persistent match state; reconnection; competitive audit logs (the action log format
is a starting point); exploit detection; collusion/sabotage detection (cross-team transfer patterns, intentional losses); historical-session
recognition mitigation (masking dates/prices, session rotation, normalised price display); match invalidation on server-wide failure without LP loss.

## Privacy
Local data only (settings, profile, recovery) in browser storage / Electron userData. No telemetry unless the player turns on crash reports.
Crash reports (PC, off by default): the error, where in the code it happened, the version and the operating system go to Sentry. `src/node/crash/scrub.ts` removes names in file paths, emails, link values, IP and computer name; memory dumps and screenshots are never made.
Discord status (PC, can be switched off): the part of the game that is open goes to the Discord program on the same PC. Nothing passes through NULL's servers.
Online play (opt-in): the chosen server receives your display name, rank label, orders and a random player token; it stores name, token hash and Seasonal Bank.
Network calls happen only when the player presses "Download and prepare": public archive files from data.binance.vision (or its S3 bucket)
and public metadata from api.coingecko.com. No identifiers, cookies or credentials are sent.
