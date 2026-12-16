# Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 Audit | Inspect repo/engine, dependencies, branch, instructions, plan | **Partially done**: no repo, website or engine was supplied, so only the brief was audited. Instructions (AGENTS.md) and plan written |
| 2 Desktop foundation | Shell, lobby, navigation, profiles, settings, trading interface | **Done (prototype)**. Windows installer and portable exe built (unsigned, not yet run on Windows). Missing: draggable panels, saved layouts, multi-monitor, code signing, auto-update |
| 3 Engine validation | Accounting, execution, playback, costs, positions, recovery, ≥1,000 verified trades | **Done on simulated data**: 11,213 trades, 0 violations. Historical playback blocked on data |
| 4 Local Ranked Arena | Sessions, timers, discovery, Wire, settlement, LP, victory/defeat, reviews | **Done (simulated)**. Needs licensed historical sessions and news |
| 5 Multiplayer foundation | Accounts, presence, parties, matchmaking, authoritative sessions/execution, reconnection, verified results | Not started |
| 6 Competitive validation | Strategy sweeps across conditions; tune LP to reward skill | Harness exists (`validate:engine`); first finding: market mix is negatively skewed |
| 7 Expanded platform | Clan Wars, Boss Battles, Workshop, Academy, community, customisation, seasons | Not started |

## Suggested next milestone
1. Owner supplies the original repository / NULL V38 website / engine → audit and map onto `core/integration/boundary.ts`.
2. Choose historical data source + licence; implement `HistoricalSessionSource`; recognition-risk study.
3. Balance the simulated session (event skew, vol) and run Phase 6 sweeps; revisit placement-only LP.
4. Test the installer on Windows 10/11; code-signing certificate; auto-update; saved workspace layouts, resizable panels.
5. Personal Trading v1 (separate portfolio, same engine), clearly isolated from competitive capital.
