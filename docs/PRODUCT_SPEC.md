# Product specification

Source: owner's master development instructions (Dec 2026). This document restates them and tracks status.

## Vision (approved)
NULL is a competitive multiplayer crypto paper-trading game combining modern competitive-game structure with realistic markets,
professional tools and education. Players never risk real money. The desktop multiplayer lobby is the primary experience.

## Game modes (approved: exactly four)
| Mode | Summary | Status |
|---|---|---|
| Ranked Arena | 15-min matches, 60s prep, $10,000 virtual capital, Solo (8), Duo (4×2), Trio (4×3), 5v5 | **Local prototype implemented** with simulated market and simulated opponents |
| Clan Wars | 10v10, clans up to 50, HQ, research, recruitment, seasons | Not implemented (Phase 7) |
| Boss Battles | Bear, Bull, Whale, Phantom, Mirage, Hydra, Black Swan, Kevin | Not implemented (Phase 7) |
| Personal Trading | Independent paper trading, automation, journals, replay, backtesting | Not implemented; nav entry marked "Planned" |

## Platform (approved)
Windows desktop application; resizable, full-screen, UI scaling, saved layouts, local settings, crash recovery, multi-monitor where practical.
Three logical systems: NULL Client, NULL Core, NULL Cloud.

## Implemented in milestone 1
Startup sequence · lobby with party formats, banners, demo friends, party chat, ready check · navigation · local profile · collection
(earned cosmetics) · settings · trading interface (chart, watchlist, discovery, standings, Market Wire, order entry, positions/orders/history,
intelligence subset, Simple/Standard/Advanced display modes) · local paper-trading engine · simulated 2h session over 15 min (8×) · settlement ·
victory/defeat · results (Overview, LP breakdown, Trades, Highlights) · configurable LP · rank ladder · crash recovery by replay.

## Explicitly simulated or local in this build
- Market prices, volumes, spreads and depth: **simulated** (no historical data or licence available).
- Market Wire headlines: **fictional**, labelled as such.
- Opponents and party members: **local simulated bots**, labelled.
- Friends, presence, invitations, chat: **local demo**, labelled.
- LP and rank: **local practice records** stored on the device.

## Monetisation (approved restrictions)
Free to access. Optional future "NULL Elite" subscription (proposed A$19.99/month, A$199/year) for personal analytics etc.; not a priority and not implemented.
Prohibited: see AGENTS.md rule 1. No real cash prizes in initial development.

## Pending decisions
- Solo-format victory rule (prototype: top half of 8 = victory).
- Whether team score is mean return (prototype) or summed equity.
- Emerald trade tier colour (not in the supplied palette; provisional `#7FD89C`).
- Licensed historical data source and news licensing.
- Whether franchise-inspired demo names may ship commercially (needs review).
