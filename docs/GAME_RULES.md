# Game rules: Ranked Arena (local prototype)

Values marked **(P)** are proposed balancing defaults from the brief, held in `src/core/config.ts`, not permanently approved.

## Formats (approved structure)
| Format | Teams × size | Prototype |
|---|---|---|
| Solo | 8 × 1 | Implemented (7 simulated opponents) |
| Duo | 4 × 2 | Implemented (simulated teammate/opponents) |
| Trio | 4 × 3 | Implemented |
| 5v5 | 2 × 5 | Implemented |
Queue availability will be introduced gradually by population (Phase 5); locally all four are selectable.

## Match flow (approved sequence) and status
1. Party lobby: implemented. 2. Match found: implemented (simulated search). 3. Ready confirmation: implemented (10s accept, decline returns).
4. Loading screen: implemented. 5. Preparation **60s (P)**: implemented; trading is disabled; "Ready" skips it locally.
6. Trading **15 min (P)** at **8× (P)** over **2h of market time (P)**: implemented with a simulated session.
7. Final-minute transition: implemented (prominent timer, atmospheric vignette, `match.final_minute` audio hook). Prices are never altered.
8. Settlement: implemented locally (deterministic, below). 9. Victory/defeat sequence: implemented, skippable. 10. Detailed results: implemented. 11. Return to lobby: implemented.

## Capital and instruments
- **$10,000 (P)** virtual starting capital per player. Personal trading balances never affect it.
- **Ranked and Boss Battles:** buy, and sell what you hold. No shorts and no boosts **(P)**; ranked needs its own balancing first.
- **Every other mode (0.3.40, `TradeRules` in `src/core/config.ts`):**
  - **Down** (a short): a bet that a coin falls. The stake is the most it can lose.
  - **Boosts 2x, 5x, 10x (P):** multiply the result on the stake. Fees and price impact follow the boosted size.
  - **Wipe-out:** when a short or boosted trade is worth nothing, it closes and the stake is gone. A price jump past that point costs nothing extra.
  - **Boost cap (P):** at most 25% of a player's money can be staked in boosted trades at once.
  - A trade is refused when opening and closing it at once would already cost over 30% of the stake **(P)** (mostly 10x on the thinnest coins).
  - One direction and one boost per coin. Boosted trades and shorts open at the current price only.
  - Trade tiers are judged on the price move behind a boosted trade, so a boost does not earn a better tier.
  - Trade rarity (the light on the bar you sold on) is looks only. More size, boost included, can only lower it, and a loss is always Common. Thresholds are proposed (`RARITY_CONFIG`).
- Order types: market, limit, stop-loss, take-profit and (0.3.40) trailing stop, all in every mode. Protective orders only close an open trade.
- One-tap trades (0.3.40) in every mode: sell half, sell all, sell everything. Flip needs shorts.
- Fees **taker 0.10%, maker 0.05% (P)**. Spread, impact and partial fills per `MARKET_ENGINE.md`.

## Casual scenarios (0.3.40, twelve more in 0.3.43, owner asked for them; rarities and numbers are proposed)
Every Casual match on the practice market draws one scenario, the same for everyone in it. Ranked never does. First the rarity is drawn, then one scenario within it.

| Rarity | Share | Scenarios (▲ good news, ▼ bad news, ▲▼ either way) |
|---|---|---|
| Common | 54.5% | Double Trouble ▲▼, Rollercoaster ▲▼, Breaking News ▲▼, Happy Hour ▲, Last Minute Madness ▲▼, Popcorn ▲, Disco Fever ▲▼ |
| Uncommon | 28% | Moon Season ▲, Crash Course ▼, Fake News ▼, Bull Run ▲, Musical Chairs ▲▼, Robin Hood ▲, Coin Flip ▲▼, Tug of War ▲▼ |
| Rare | 12% | Boost Party ▲, Falling Sky ▼, Whale Wars ▲▼, Zombie Coin ▲, Rug Pull ▼, Piñata ▲ |
| Epic | 4% | Meme Mania ▲, Black Swan ▼, Twin Rockets ▲▼ |
| Legendary | 1% | Supernova ▲, Moonshot ▲▼ |
| Mythic | 0.5% | One in a Million ▲▼: one hidden coin climbs 1000% to 2000%, then holds or crashes |

Supernova's hidden coin goes up around 500% since 0.3.43 (it was around 1000%), so One in a Million stands alone.

Players are told the rule, never the plan: which coin, when, and which way stay hidden. The opening is added in front of the preparation time.

## Settlement (deterministic, communicated in-game)
At the final tick: (1) all resting orders are cancelled and reserves released; (2) every open position is valued by a liquidation at the
final bid (the ask for a short) using the same impact model, with no depth cap; (3) final equity = cash. Players are never forced to close early.

## Placement and outcome
- Individual placement: net return descending; ties broken by lower max drawdown, then competitor id.
- Team score: **mean net return of members (P, pending)**; team placement descending.
- Victory: team formats = team placement 1. Solo = top half of 8 **(P, pending decision)**.

## Matches against bots, and rematch
- Bots: every other seat is a simulated opponent, on the player's own device and the practice market. No search or accept step; loading 1.5 s and preparation 10 s **(P, `BOT_MATCH`)**. No LP, rank or Seasonal Bank.
- Rematch: same mode, format, rules, seats and bots, on a new market. Online the offer stands for 120 s, and the others get 15 s once somebody asks **(P, `REMATCH_RULES`)**.
- Ranked online rematch needs two real players. Alone, the player goes back to the queue.

## Last Trader Standing (0.3.40, asked for by the owner; numbers are proposed)
- Solo, eight traders, the practice market at 24×, 30 s of preparation and at most 8:00 of trading **(P, preset `standing`)**. Casual's rules: Seasonal Bank, no LP, Autopilot allowed.
- First knockout at 2:00, then every minute **(P, `KNOCKOUT_RULES`)**. Out goes the least money, except that anyone who sat the round out goes first. Taking part means at least 5% of your money in trades for 10 s of the round **(P)**.
- A knocked-out trader's orders are cancelled, their coins sold and their place fixed. Victory is first place only.
- Leaving while still in is a knockout and a forfeit. Leaving after being knocked out is neither.

## Winner Takes All (0.3.52, asked for by the owner; numbers are proposed)
- Solo, eight traders, the practice market, 10:00 at 24×, 30 s of preparation, bigger swings and boosts up to 20x **(P, preset `winner`, `HIGH_RISK_RULES`)**. No LP, Autopilot, bounty or parties.
- The stake is also the money everyone in the match trades with, bots included (owner, 2026-12-24).
- Stake $1,000, $5,000 or $25,000 **(P, `STAKES`)**, paper money from the Seasonal Bank, never more than the bank holds. Players only meet others with the same stake.
- Pot = all the money in the match when it ends: every player's final money, own profits included, + 25% of each bot's **(P, `POT_RULES.botShare`)**. First place takes it, also when that is a bot: their bank changes by the pot minus their stake (owner, 2026-12-24). Everyone else's bank loses exactly the stake.
- Winning takes at least 3 finished trades **(P, `POT_RULES.minTrades`)**. Anyone with fewer places below everyone who has them. Positions closed at the end count.
- Leaving places last, costs the stake, and leaves what the player had in the pot. A disconnect keeps the seat. Stakes are settled at the end, so a match lost in a server restart costs the players in it nothing. If an admin calls a match off, players who had left get their stake back too.
- The same two players meet at most 3 times in 24 hours **(P, `POT_RULES.sameRivalPerDay`)**; over that they get separate matches. No online rematch, only a new search.
- Balance check: 50 simulated bot matches. The winner's match return was about +10% in the middle, from −13% to +67%, and every match's money added up.

## The bounty on the leader (0.3.40, rules agreed with the owner; bigger money asked for on 2026-12-30)
- Casual, Last Trader Standing and bot matches. Never Ranked, custom, Personal or bosses.
- Sizes for a $10,000 start **(P, `BOUNTY_RULES`)**: Bronze $250, first held for 10 s. Silver $500, first for a quarter of the match or 3 winning trades in a row. Gold $1,000, first for half the match or a Mega win (5% of the starting money in one trade). Most Wanted $2,000, Gold and at least 15% of the starting money ahead of second.
- First place counts only with a profit from trading; bounty money does not count. A bounty only grows while the same player (or team) holds it. Rank, level and cosmetics never matter.
- Claiming: overtake and hold first for 10 s. The bounty is paid once and starts again on the new leader. No claims in the last 30 s. A leader who is first at the end collects their own. Blitz uses 5 s and 15 s.
- Against farming: nobody is paid twice for overtaking the same player, a teammate taking over is not paid, and trades that raised one bounty do not count towards that player's next.
- The game pays; nothing is taken from the leader. Bounties are part of the final money.
- Balance check (2026-12-30): the same 150 seeded bot matches per mode, against no bounties at all. With every bounty below, the same trader still won 71% (Standard), 83% (Blitz) and 76% (Last Trader Standing). With the older, smaller leader's bounty alone it was 87%, 93% and 90%. The bigger money makes most of that difference: on its own it gave 73%, 82% and 80% before sitting still stopped paying.

## Challenges and bounties on rivals (asked for by the owner on 2026-12-30; numbers are proposed)
- Same modes as the bounty on the leader, paid by the game, part of the final money. The admin panel's "Bounty money" number and the switch for bounties cover all of them.
- **Challenges (P, `BOUNTY_RULES.challenge`):** 60 s each (Blitz 30 s), the first after two lengths, then one every three lengths: 4 in Standard, 3 in Blitz, at most 2 in Last Trader Standing. $150 to the winner. Best trade, most profit, or first trade to make $100; each kind comes once before any repeats.
- Everyone starts level. Trades must be opened after the challenge starts. "Most profit" counts from the start of the challenge and leaves bounty money out. Less than $10 wins nothing.
- **Bounties on rivals (P, `BOUNTY_RULES.rival`):** $200 on a trader who is in profit but not first, after 3 wins in a row of at least $25 or one Mega win. At most 2 at a time, and one per trader per match. Wins made while carrying the leader's bounty do not count.
- Collecting one: be behind that trader, make money from trading since then, get ahead and stay ahead for 10 s (Blitz 5 s). Not a teammate, and nobody who was ahead all along. It goes away if they take the leader's bounty, and for the last 30 s.
- Who wins challenges: in 150 bot matches per mode the winners' places at the time ran from first to last. The top half won 64% in Standard and 59% in Blitz; last place won 11% and 12%. In Last Trader Standing 82% went to the top four, partly because fewer than eight are left by the second one.

## The Seasonal Bank (asked for by the owner; numbers are proposed)
- The bank is the running total of what a player won or lost this season. It is a score: rewards never spend it, and only Winner Takes All puts part of it at risk. Everything is paper money.
- **Counts:** Ranked, Casual and Last Trader Standing, and the pot or lost stake of Winner Takes All. Boosted Casual wins count in full (owner's decision). Only online matches reach the server's bank, its milestones and the leaderboard; bots and custom lobbies never count.
- **Autopilot profits count half** (owner's decision). A trade belongs to whoever opened it. The Autopilot's losses count in full, as do bounties and the player's own trades. The cut is never more than half of the match profit, so a winning match never lowers the bank. The results show the full earnings first.
- **Milestones (P, `MILESTONES`):** 12, from $1,000 to $500,000, each paid once a season and kept if the bank drops.
- **Global leaderboard:** most earned this season. Real players with at least one finished online match.
- **Season-end prizes (P, `SEASON_PRIZES`):** 1st, top 3, top 10 and top 100, for players with 10 finished online matches and a total above $0.

## Emotes and live rivalry (owner asked for them; numbers are proposed)

- Eight emotes in every match with opponents, Ranked included. They are for show: money, trades, bots' decisions and results are the same with or without them.
- Limit: 2.5 s between two, at most 4 in 20 s. Online, the server enforces it. Bots leave at least 26 s between their own, and 8 s between any two bots.
- A player can mute one opponent for the match, or everyone for good. Muting is private: the other player isn't told.
- Rivalry call-outs only use what the leaderboard already shows. They never reveal an opponent's coins or orders.

## Information rules (approved)
All competitors see identical market data; the client only receives data up to the current tick; news appears only at its timestamp;
market conditions never react to player performance; no forced trades, prompts or speed bonuses.

## Disconnects (approved intent)
Temporary disconnects must not add penalties; positions and protective orders remain active on the server. Locally: an interrupted match
can be resumed exactly (replay), or abandoned with **no LP change**.

## Leaving (0.3.30, owner asked for it; numbers are proposed)
Leaving from the menu is final and differs from a disconnect. The player's coins are sold, they place last and are defeated.
Ranked: LP as if they and their team finished last, with no positive modifiers. Casual: no LP change.
In ranked team modes, players on a losing team that a teammate left lose 50% less LP (`LpConfig.shortHanded`).
In Casual team modes the same share of their loss is kept off the Seasonal Bank.
The match continues for the others. If nobody else is left, ending the match settles it normally.
