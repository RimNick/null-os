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

## Required before competitive deployment (Phase 5+)
Server-authoritative market streaming, execution, balances, settlement, outcomes and LP; secure account authentication; server-side
protective orders that keep working while disconnected; persistent match state; reconnection; competitive audit logs (the action log format
is a starting point); exploit detection; collusion/sabotage detection (cross-team transfer patterns, intentional losses); historical-session
recognition mitigation (masking dates/prices, session rotation, normalised price display); match invalidation on server-wide failure without LP loss.

## Privacy
Local data only (settings, profile, recovery) in browser storage / Electron userData. No telemetry.
Network calls happen only when the player presses "Download and prepare": public archive files from data.binance.vision (or its S3 bucket)
and public metadata from api.coingecko.com. No identifiers, cookies or credentials are sent.
