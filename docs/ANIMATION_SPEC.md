# Animation specification

All animation respects reduced motion (Settings: Follow system / On / Off). Under reduced motion, CSS animations are cut to ~0 ms,
particles are not rendered, and cinematic sequences are replaced by static states. Animations never block controls; overlays are skippable.

| Moment | Implementation | Duration | Skip |
|---|---|---|---|
| Startup, first launch (0.3.37) | Pure black for 0.7 s (window and page too); the two slashes flicker like a failing light, each on its own rhythm, and catch; they move into place and NULL and OS slide out from behind them; one shine passes over the word | 4.5 s | Click / any key |
| Startup, returning | The same timeline joined at 0.6 s and left at 3.7 s, so the flicker is not sped up | 3.1 s | Click / any key |
| Startup, Effects: Calm | The light comes up once, no flicker or shine | 3.1 s | Click / any key |
| Startup, reduced motion | Static NULL//OS | 0.8 s | Click / any key |
| Lobby | Particles (rising slowly), banners slide in on party change and re-centre via flex | 0.45 s | n/a |
| Queue | Spinner, accept countdown ring, loading bar | 1.7 s / 10 s / 2.2 s | Cancel / Decline |
| Market Wire | New items slide/fade in at top; if the reader has scrolled, position is preserved and a "N new stories" pill appears | 0.5 s | n/a |
| Chart price | The drawn view (scale, live candle, volume) is chased towards the real values each frame; the loop stops when settled | 90 ms time constant | n/a |
| Chart change | New candle slides in; a new coin or timeframe wipes in from the left | 0.42 s | non-blocking |
| Order button | Shows "Bought BTC" or "Not placed" on the button itself | 0.26 s in | non-blocking |
| Fill | Beam, two rings, 8 sparks and a label at the fill; amount token flies button to position card (buy) or card to money (sell) | 0.6 to 1.8 s | non-blocking |
| Position sold | Card shows the result in its tier colour, then folds away; the others slide over | 1.3 s | non-blocking |
| Numbers | `RollNum` rolls to the new value; colour is kept for profit and loss | 0.38 s | n/a |
| Reordering | `useFlip` slides coin, leaderboard and position rows to their new place | 0.45 s | n/a |
| Tabs, switches, navigation | One marker slides to the active item (CSS anchor positioning; plain highlight where unsupported) | 0.28 to 0.38 s | n/a |
| Match entry | Top bar, sides and bottom panel move in around the chart | 0.42 s | non-blocking |
| Final minute | Timer grows and brightens; slow atmospheric inset vignette pulse | continuous | n/a |
| Settlement | Overlay | 1.6 s | n/a |
| Victory | Gold radial light, rising gold sparks, emblem reveal (scale + brightness), title, LP | 3.6 s auto | Click / any key |
| Defeat | Crimson radial, slow red embers, dark-red metallic emblem; positive LP stays green | 3.6 s auto | Click / any key |
| LP breakdown | Modifiers appear one by one (650 ms), then total and rank bar | ~0.65 s × n | Skip button |

Pending for animators: final logo flicker timing, emblem 3D/metal shaders, spark/ember systems, seasonal key art motion.

## The loud layer (0.3.31)

| Moment | What happens | Length |
|---|---|---|
| Open trade | Its line glows from the entry price; the live profit beside it grows a size with each colour (green, teal, purple, gold) | while open |
| Sale at a profit | 4 to 16 coins fly from the card to your money | 0.6 s each, 45 ms apart |
| Neon bar | The moving bar is a ribbon of solid light from its open to the price (`match/ribbon.ts`). Price and scale glide (`GLIDE_MS`). Green, yellow in a rocket, red in a fall. Still with reduced motion | 0.3 s time constant |
| Rarity light | The bar you sold on takes the rarity's colour, stretches away from your portrait and draws back. Length, light, sparks and time grow with the rarity (`RIBBON_LOOKS`). Waits for a takeover to leave | 1.1, 1.5, 2, 2.6, 3.4, 4.4 s |
| Big win, Golden trade, Mega win | Full-screen takeover, profit counts up, confetti; Golden and Mega also nudge the chart. Big win rests 15 s between uses | 1.5, 2.1, 2.9 s |
| First time in the lead (after a quarter of the match) | "1st place" takeover | 1.5 s |
| Win streak from 2 | ×N badge, border glow in the ladder colour | until a loss |
| Last 30 seconds | Gold clock that ticks, edge beat once a second, gap to the next place; red for the last 10 | 30 s |
| Results | Replaced in 0.3.38 by the grand reveal below | |
| Promotion | Badge turns and changes metal, name lands | up to 4 s |

All of it needs Effects: Full and no reduced motion, and every full-screen step can be skipped with a click or key.

## Menus (0.3.35)

Sections fade or rise in within 0.45 s. Clan banners drop in (0.55 s), progress bars fill (up to 1.05 s), the war bar settles (1.2 s) and the boss line draws itself (0.9 s), once each on opening. Cards lift 2 to 3px on hover. None of these loop. Reduced motion makes all of them instant.

## Finding a match

An arc turns around your avatar (1.5 s a turn). When a match is found the ring is full and empties over the time left to accept. The loading line-up rises in one card after another. Reduced motion: the arc and the cards stand still.

## The grand reveal (0.3.38)

Order: final tally, winner's moment (only when someone else came first), your Victory or Defeat, then the money going into the bank, then a new rank. A click, tap or key moves on. Desktop, phone, ranked, casual, custom and boss matches use the same sequence. Personal Trading has none.

- **Tally:** 0.5 s level, 2.2 s adding winning trades, then places settle from last to first, slower towards the top. At most about 13 s with ten places.
- **Animations:** `src/client/finish/wins.ts`, `wins-more.ts`, `losses.ts` and `losses-more.ts`, built from the parts in `stage.ts`. Pixel art at 30 pictures a second: the portrait is 80 pixels wide and every pixel covers a whole number of screen pixels. Each one has `hit` (when the title and sound land) and `still` (the second used for its thumbnail). They never cover the avatar's face for long, and the title stays readable over them.
- **Rules:** no coins, reels or other casino pictures. The only sounds of its own are the vault's (the owner asked for them). A loss animation may be funny but never mocks the player.
- **Calm:** no tally or animation, a still avatar with the result. **Reduced motion:** straight to the match review.

### Money into the bank

Only after a match that added to the Seasonal Bank. Times are in `src/client/finish/vault-plan.ts` (`VAULT`); the picture is a function of time in `vault.ts`.

- 0.4 s the door swings open; 1.2 to 2.6 s 36 notes land, each one sooner after the last; 2.98 s the door slams; 5 s on to the next screen. A bigger win has more banded wads and fewer loose notes, never takes longer.
- The safe and the cash are models for the chests' pixel renderer (`finish/vaultModel.ts`, `loot/chest3d.ts`), because a smooth vector vault clashed with the rest of the art (owner, 2026-12-30). Everything moves in whole cells. Smooth light only for the glow inside, on the floor and on the mark; no rays, shock rings or flashes.
- Every landing moves both numbers, so what you earned and what the bank gained always add up. Skipping jumps to the slam and leaves 1.4 s to read the total.
- Paper notes only, no coins or chips. **Calm** and **reduced motion:** no vault, the bank is on the result card.

## Bounties and knockouts (0.3.40)

One card at a time, over the coin list on the PC and the lower side panel on the phone, never over the chart or the trade buttons. They ignore the pointer.

- **Bronze** 1.9 s: a small star spins in. **Silver** 2.3 s: a larger star, the leader's avatar and one shine. **Gold** 2.9 s: a full card, a pop of the amount and sparks.
- **Most Wanted** 4.6 s: a wanted poster with the leader's avatar slams down, swings on its nail, and drops away.
- **Payout** 3 s: coins go from the old leader to the new one while the money counts up; when it is you, they carry on to your money. A Most Wanted payout first stamps the poster "Claimed" (4.4 s in all).
- **Knocked out:** your avatar tips over and turns grey. Others get a one-line banner.
- **Calm:** the same cards fade in and out without movement, sparks or coins.

## Emotes and rivalry call-outs

- **Emote** 2.6 s: a card pops up over the player's leaderboard row (phone: bottom of the side panel) with the avatar's new expression, one movement of its own and pixel props. It moves with the row and leaves the place and the profit in view.
- **Call-out** 3 s: slides over the rival strip on the leaderboard, at least 4 s apart. It waits for news, bounty cards, win takeovers and match banners, and is dropped if it is no longer true.
- **Calm** and reduced motion: the same cards fade in and out.

## Scenes, bosses and bots (0.3.55)

- **Scenes** move slowly and only at the sides: lamps, water, server lights, drifting cloud. Nothing moves behind words.
- **Boss entrance** 3.8 s in place of the line-up: the arena, then the boss, then the name. It ends when the match is ready.
- **Bots:** drop onto the bench in 0.5 s when picked or when their style changes. Then the head nods by one pixel of the drawing (3.2 s, hard steps) and the line on its screen draws itself again (5 s); the pilot blinks instead. A greed change repaints the bot at once. Still in Calm, with reduced motion and in small lists.
- **Calm** and reduced motion: all of it stands still.

## Face-off before a match

Times are in `src/client/faceoff/plan.ts`. The intro music is written to the full version, so change them together.

| Beat | Full | Short (Bots, rematch, Casual) |
|---|---|---|
| Your card lands | 0.45 s | 0.2 s |
| Slash of light, you move to your side | 1.7 s | 0.45 s |
| Rivals land one by one | 1.9 to 3.0 s | 0.5 to 0.85 s |
| VS hits, the screen shakes once | 3.3 s | 1.0 s |
| The sides part and the match is behind them | 5.7 s, for 0.75 s | 2.1 s, for 0.6 s |

- Any key, click or tap goes straight to the parting. Offline, preparation starts as the sides part. Online, the server's preparation clock is already running behind it, so it only plays for a player who is there from the start, and never over a Casual scenario.
- Boss Battles keep their own entrance. Personal Trading keeps the loading screen.
- **Calm** and reduced motion: the finished picture, still, for 1.6 s.

## The living home screen

Code: `src/client/home/`. Everything here waits for the player and never covers Find Match.

- **Avatar:** breathes (3.3 s) and blinks every 2 to 6 s. The body stays put otherwise and never follows the pointer.
- **Clothes and effects** (`cloth.ts`): what is loose moves in a light breeze, up to about 1 avatar pixel: hair ends, capes, coats, scarves, ties, pendants, bobbles, ribbons, bunny ears. Auras do what they show (petals and coins fall, bubbles rise, fire flickers, sparkles twinkle, wings beat). Parts with their own light swell and fade over 3 s. Every 6.5 s a light passes over the clothes, and metal and glasses catch it most. A poke sends a gust through all of it. 30 pictures a second.
- **Moving avatar items** 3.2 s loop, 10 pictures a second: drawn a few at a time so the page stays smooth, resting off screen. Calm and reduced motion show the first picture.
- **Poke** 1.7 s: a push away from the finger, an emote face with its pixel props, its sound at half volume and one line of text (`pokes.ts`). From the 4th quick poke it has had enough, from the 8th it is dizzy.
- **Chest** (the opening screen in Loot): the lid follows the hand up to a sixth of the way, with light and shaking, then opens (the usual opening, begun half way). Let go early and it falls shut.
- **City** (`CityLife.tsx`, `cityShow.ts`): one canvas over the still picture. A train every 15 s, ferries on two lanes, candles of light running over the nearest towers (a beat of 0.9 s, no numbers, not the game's market), two searchlights, mist and bands of light on the water; then the small things: windows, traffic, warning lights, an aircraft. Everything takes the mode's colour. The picture shifts up to 10 px against the pointer.
- **Calm** and reduced motion: all still. The chest's lid still follows the hand.

## Changing tab or section

- **Tabs** 0.36 s: the old page slides off and fades, the new one slides in from the side its button is on, and the places behind them dissolve. Sections move a shorter way; Settings and the phone held sideways move up and down, like their buttons.
- **One marker** slides to the button you pressed, in every row of tabs and choices.
- A press during the movement ends it at once and still counts. Off with reduced motion and during the guided tour.

## Guided tour

- **Highlight:** four springs, one for each edge (`tour/glide.ts`). The front edge is quicker than the back, so it stretches as it sets off and closes up when it lands. It never overshoots. About 0.6 s to a tab, then the tab opens and it opens out over the page. Four fading echoes follow it.
- **Colour** changes to the tab's own over 0.5 s. **Landing:** one ring spreads out (0.8 s). **Card:** slides out from the lit side (0.42 s).
- **Calm** and reduced motion: the highlight is simply in the new place and the card fades in.

## Keeping it smooth (0.3.57)

- **Nothing inside `CityScene` or another full-window SVG may animate.** One moving part splits the picture into window-sized layers, and any `filter` in it is worked out again on every frame. Draw movement on a canvas on top (`home/CityLife.tsx`).
- **A canvas that moves over a big picture gets `will-change: transform`.** Without a layer of its own, the PC app can paint the picture under it again for every frame.
- **No `filter`, `backdrop-filter` or `mask` around something that moves.** Put the blur or shadow on a still element behind it, or draw it into the picture once.
- **No smooth `color` transition on a big picture** painted with `currentColor`: use a few `steps()`.
- **Entrances that start at opacity 0 use `backwards`, not `both`,** where other animations run inside them. Holding the last frame could leave the element invisible.
- **Scenery that moves by itself draws on the shared beat, `onBeat` in `pace.ts`.** It draws with every picture of the screen and slows down by itself on a PC that cannot keep up. Large light effects over a busy screen pass `heavy`. No timers of its own and no fixed number of pictures a second: that looks choppy on a fast screen, and separate timers make the window be put together more often.
- **Long work is done in pieces.** Making a market takes about a quarter of a second, so screens use `LocalMatch.prepare` or `SimulatedMarketSession.inPieces` with `breathe` from `pace.ts`, never `new` in a click or while a screen opens.
- **Something that follows the pointer** writes `transform` on that one element, at most once per picture (`followPointer` in `home/drift.ts`). No CSS variables on a parent, because everything inside inherits them, and no transition that starts again on every movement. Measure screens with the mouse moving as well as still.
- **Text that changes on every frame goes through `match/setText.ts`,** never `textContent = …`. A new text node makes the `:has()` rules on `body` and `.match` check the whole page again. For the same reason, do not add, remove or re-class elements on every frame.
- **Backdrops and still pictures are `<img>`, never `<canvas>`,** and nothing is laid over a whole panel or window for decoration (no `::after` frame over the chart). A canvas, and everything that lies over one, becomes a layer the graphics card blends again on every frame. A machine without a graphics card does not show this in its frame count: compare the layers (Chrome's `LayerTree`) with the last release, as "screens" of 3440 × 1440. For reference: home 5.9, match 3.2, Profile 2.3, Loot 1.4, results 3.4 or less.
- **One moving canvas the size of the window, at most, and no finer than it needs to be.** It costs by its number of pixels, even when empty. The lobby's city lights and specks share `home/CityLife.tsx`, at one pixel for every 2 by 2 of the screen, shown with `image-rendering: pixelated`. With the slowing down in `pace.ts` turned off, on a machine without a graphics card at 2560 × 1440, the lobby went from 25 to 38 frames a second. Turn it off when you compare: it hides the cost of the scenery by drawing it less often.
- Measure in real time at 3440 × 1440, not from a film made frame by frame.
