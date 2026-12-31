# Design system

Tokens live in `src/client/styles/tokens.css`. Provisional vector art lives in `src/client/components/art.tsx` and `public/assets/`.

## Colour (approved palette)
| Token | Hex | Use |
|---|---|---|
| `--null-green` | #BAFF86 | Signature accent, primary actions, positive price movement, positive LP |
| `--bg` | #090E0B | Main background |
| `--surface` | #101B13 | Panels |
| `--atmos` | #385C2A | Atmospheric glows, hover fills |
| `--crimson` | #BD737B | Negative movement, defeat, crimson tier |
| `--amethyst` | #BD8AFF | Amethyst tier, EMA 50 |
| `--gold` | #EDCA77 | Victory, gold tier, simulation labels, EMA 20 |
| `--silver` | #B5BEB9 | Silver tier, neutral news markers and thumbnails |
| `--emerald` | #7FD89C | **Provisional**: emerald trade tier (pending art direction) |

Trade tiers: Crimson, Silver, Emerald, Amethyst, Gold. **There is no blue/Sapphire tier.**
Rank metals (Iron…NULL) use gradient triplets in `RANK_METAL` (art.tsx); Diamond uses a pale steel blue for the rank border only.

## Logo
Original geometry is preserved verbatim in `src/client/components/Logo.tsx` and `public/assets/null-logo.svg`:
`M30 90L55 38H66L41 90Z M57 90L82 38H93L68 90Z` on a 128 box (tile #090A0C, rx 26).

## Typography
Fonts are bundled, nothing is downloaded. The PC uses the website's three (all SIL OFL), set in `styles/sitelook.css`, which loads last:
- **Names, titles, buttons, tabs:** `NULL Display`, which is Big Shoulders Display drawn at 116% (`size-adjust`), so existing pixel sizes keep their optical size. Weights up to 650 use the 700 cut, heavier ones the 900 cut. Always capitals.
- **Reading text:** Barlow. Sentence case.
- **Numbers, facts and small labels:** JetBrains Mono, tabular figures.

A new rule that uses `--font-display` must also be added to the capitals list in `sitelook.css`. The phone keeps Chakra Petch and Inter in sentence case.

## Corners (PC)
Write small corners as `border-radius: var(--r, 4px)`: `--r` is 0 on the PC, and the phone uses the fallback. Circles and pills keep their own values.

## Client layout (0.3.35, owner chose League of Legends as the base)
Styles are in `styles/client.css`, loaded last and on the desktop only. The phone has its own screens in `mobile/`.
- **Menu bar** (`screens/TopNav.tsx`): Play button left, main tabs, icon tabs (Profile, Collection, Settings), avatar and name right.
- **Section strip** (`components/SubNav.tsx`): every tab with more than one section uses this one component. Do not add tab rows inside a page. Exception: Clans uses the menu on the left in `screens/Clans.tsx` (`.hq-side`), because each line there also shows the state of its section.
- **Backdrop** (`components/Backdrop.tsx`): one lit scene behind every page, tinted per tab.
- **Surfaces:** content sits on the backdrop. Use a filled plate (`--plate`, `--edge`, 4px corners) only for things you act on or compare. A coloured left or top edge carries state (won, live, gold).
- **One main thing per page**, large and lit (war, boss, championship, next reward), with the rest quieter around it.
- **Headings, names and buttons** in capitals since the website look (see Typography). Reading text in sentence case.
- **Clan heraldry** (`components/Crest.tsx`): 4 shapes, 8 symbols and the clan colour. Anything clan-coloured reads `--clan`.

## Play screen (0.3.42, owner asked for a final-quality lobby)
Styles: `styles/play.css`. Art: `components/lobbyArt.tsx`. What each reference taught, using only our own artwork:
- League of Legends: tall player banners are the main thing on screen, you in the middle, the start button centred under you, friends down the right.
- Valorant: its redesign removed decoration without a purpose and put the player card and one clear action first.
- Fortnite: the players themselves fill the scene, so an avatar is shown large, never as a small icon.
- Overwatch: modes are big pictures you choose between, not a row of small tabs.

Size (owner found the first version too large): the five cards take about 78% of the row and stop at 210px wide at every window size, and the mode tiles stop at 1480px. The console may grow to 2080px on wide, tall windows (owner picked that size 2026-12-25). The owner plays maximised on a 3440px ultrawide, so check 3440x1400 first and never enlarge anything else for wide windows, so the background stays visible around them. Do not let the cards fill the screen.

Background (0.3.47, owner's pick of three): a city at night across the water, `CityScene` in `components/lobbyArt.tsx`. The night is a fixed cool teal; only the light (haze, windows, ripples) takes `--tint`.

The space beside the five cards stays free: no trophies and no chest on the home screen (owner, 2026-12-24).

Rules to reuse on other screens:
- Bands run the full width (strip, tiles, stage, console). Nothing floats alone in empty space.
- `--tint` is the colour of the current mode (gold Ranked, amethyst Casual, crimson Last Trader Standing, blue Bots). It lights scenery and selected tiles. Green stays for the main action and gains.
- Corners 3 to 4px, `--edge` hairlines, `--font-display` for names and choices, Inter 13px or larger for the rest (12px only for second lines), sentence case.
- Say each fact once. Rank, bank and form live on the player's card.
- The bar at the bottom (owner picked it 2026-12-25): two rows, queue settings around Find Match, then season level and challenges as cards. Find Match is a plain bright green rectangle (no slants or slashes, owner 2026-12-25); under the pointer it turns dark with corner brackets, and `.searching` keeps that dark face. Only opacity changes, nothing in the bar repeats.

## The finishing pass (Unreleased, owner: "this has to look like a professional client")
- `styles/polish.css` then `styles/dialogs.css` load last, desktop only. Shared with the phone: `coin.css`, `loading.css`, `queue.css`. The phone's own version of this style is `mobile/client-m.css`.
- **Coin badge** (`components/Coin.tsx`, pixels from `art/tokens.ts`) wherever a coin is named with space for a picture. Shape says the kind (round coin, square stock, six-sided currency, ingot metal). Colour only tells coins apart, never price. Our own art, no project logos.
- **Empty lists** (`components/Empty.tsx`): an icon, what is missing, what will fill it, and a button if there is one. Never a bare line of grey text.
- **Pop-ups:** 4px corners, 3px coloured top line, 28px display title, sentence case. Main button filled green, the other one quiet. Sliders have a square handle, on/off settings are switches, tick boxes are for lists and terms.
- **Queue** (`components/QueueMoment.tsx`): PC and phone, local and online, use the same two pop-ups.
- **Pages fill the window height**, and the backdrop skyline fills the width, so a short page never ends in empty black.
- Numbers from an outcome that changed nothing (+0 LP) stay neutral.

## Principles applied
- Dark industrial atmosphere, thin 1px lines at low-alpha green instead of grey cards.
- Restrained glow only on primary states (active nav, Find Match, final-minute timer).
- Lobby is spacious: key art, centred banners, a single primary action.
- Trading screen: chart is the largest region; sidebars are dense but quiet.
- Avoid: SaaS dashboards, heavy neon, slot machines, chips, dice or other literal casino props, mascots, military terms.

## Avatars (0.3.34, owner asked for them)
- Pixel portraits on a 40×40 grid in the website's style: dark outline, light from the left, muted greens by default. Draw new parts with `src/core/avatar/pen.ts`, never with image files. Draw areas in flat colour: `shade()` rounds them in up to six steps of light, `outline()` tints the ink with the colour it holds, and `avatarLayers` adds the shadows hats, hair and chins cast. Lines one pixel wide keep their exact colour, so use them for stitches, wires and glints.
- Beside a name at 20 to 34 px; 80 px and up on profiles, with hard pixel edges. Since 0.3.41 the avatar is also the picture on the player banner, ringed in the rank colour: there are no player icons.
- **The stage** (`components/Stage.tsx`, 0.3.41) is the one scene for everything a player wears: two lights in the banner's colour, the banner on its rank metal, and the avatar in front, cut out from its background. Collection and the avatar maker share it. Backgrounds, effects and frames show the square portrait instead, and banners, borders and titles show the real player card. Avatar sizes are whole multiples of 40 px.
- **Moving parts** (`live.ts`, `parts-live.ts`): a part draws itself for frame 0 to 31 (10 a second, 3.2 s) and must come round without a jump. Frame 0 is the still picture used beside names and with calm effects, so it has to look good alone. Move light, fire, water and screens; leave the face readable. Show it with `LivePicture` or `<Avatar live>`, at 72 px and up. In a grid only the item under the pointer or the one worn plays.
- **Before a part is added,** look at it on a light and a dark skin, with short and long hair, and on an animal head. `ring` puts a dark edge around bright eyes, `over` draws what leaves the face in front of the hair, and `wraps` keeps ears and horns inside a closed hat. Characters are our own: no helmets, masks or outfits that belong to a film, show or game.
- **Rarity** (`core/cosmetics/rarity.ts`): five steps in the chest colours. Always the word as well as the colour.
- Small pixel pictures elsewhere (emote props, the crown) are drawn in `components/pixelArt.ts` with the same pen, on the avatar's grid size.
- Anything locked can be tried on. The stage then says in gold what it is and how to earn it, and nothing is saved.
- A locked part looks dimmed, with a lock and its task in words. Never sell parts. Only chest items are random (AGENTS.md rule 1d), and their odds are always on show.

## Loot (0.3.44)

- **Five chests, one shape.** Common grey, uncommon blue, rare violet, epic orange, legendary black and gold, each with more metalwork than the last. The colours are the ones the scenarios use (`RARITY` in `core/loot/loot.ts`), and rarity is always written as well.
- **The wheel tells the truth.** Slice angles are the odds and the stop position is the roll. Never slow down next to a better slice to tease.
- **Opening:** the light climbs from the chest's colour to the prize's colour, then the lid opens. Any key or click skips it, and the prize is saved before it plays.
- **Sounds** come from the existing set. No coins, no jackpot sounds.
- Every banner is pixel art and moves (`loot/banners*.ts`, `season/banners.ts`): 100 by 210 pixels, 12 pictures a second on the shared beat, stopped when off screen and still with reduced motion. Lists show pictures that move when pointed at. In the match intro and line-up only the main cards move. Never put a `filter` on a box with a moving banner in it: put the shadow in a separate shape behind it (`.cloth-shadow`).

## Excitement (0.3.31)

The owner wants the pull of an online gambling game: suspense, big win moments, streaks, richer colour and glow. How we do it:
- **Earning ladder:** green, teal, purple, gold for what a trade earns now; red when it loses. The same colours are used on the chart, cards, takeovers and streaks (`match/climb.ts`).
- **Honest only.** Every celebration shows a real result after fees. No loss shown as a win, no faked near misses, no pressure to keep playing, no paid chances. Streaks are looks only.
- **Never in the way.** Takeovers ignore the pointer and end on any click or key.
- **Safe.** Pulses stay at two a second or slower. Everything loud is scoped to `.fx-full` (Effects: Full); Calm and reduced motion drop it.
- **Not in the Developer tab.** It can trade real money, so it gets none of this.

## Spacing, corners and controls (0.3.29)
`styles/clean.css` holds the layout rules and loads after the feature styles; `styles/motion.css` holds the animations. Both are desktop only: `main.tsx`
adds them only when the phone interface is not in use.

| Token | Value | Use |
|---|---|---|
| `--gap`, `--pad` | 16px | Between panels, inside panels |
| `--radius`, `--radius-lg` | 8px, 12px | Controls, panels |
| `--ctl`, `--ctl-s` | 36px, 30px | Button and field heights |
| `--page` | 1440px | Widest page column |
| `--ease`, `--spring` | | Movement, small arrivals |

## Components
| Component | File | Notes |
|---|---|---|
| Player banner | `components/Banner.tsx` | Tall pennant (200×420 ratio), metallic rank frame, avatar, name, rank, 3 featured achievements |
| Rank emblem | `art/rankEmblems.ts`, `components/RankEmblem.tsx` | Pixel art, two units to a pixel. The player card with the // mark, a skyline of candles, the live price and the sign-in dial, in one colour of light per tier (`RankMark`), its metalwork for cards (`RankFrame`) and its city behind the player on the profile (`RankAura`). Each tier has more on it than the one below. Strokes under it show the division. Under 36 pixels only the card is drawn. With `live` it builds itself up and keeps ticking: the art marks each moving part (`Move`), `styles/rank.css` moves it. No fantasy heraldry: no wings, gems or crowns. It never stands for a player |
| Starting banners and Season Track patterns | `loot/banners-base.ts` | Pixel art. The pattern and accent colour are woven over the picture |
| Wire thumbnails | `components/art.tsx` | A pixel art mark per story *category* (globe, court, bell), never per sentiment: none is red or green or shows a rise or fall |
| Arena and mode pictures | `components/lobbyArt.tsx` | The city, shown as pixel art through `art/Pixelated.tsx`, and one mark per mode from `art/emblems.ts`; replace with commissioned art |
| Scenes (10) | `art/scenes.tsx` | One place per tab, 3000×900, drawn wide so an ultrawide window sees more of it. `currentColor` is the tint; `.quiet` darkens the middle where the page sits. Shown as pixel art through `art/Pixelated.tsx`: name anything that moves `ar-…` or `sc-…` so it stays live |
| Bosses | `boss/BossFigure.tsx`, `boss/arenas.tsx` | A sculpted character and an arena per boss. `sculpt.ts` works out the light, cast shadows, folds, surfaces (`fur`, `scale`, `groove`, `cloth`, `feather`, `shiny`) and the glow of the eyes, so a boss is only shapes and materials |
| Bots (5) | `art/bots.ts`, `art/BotFigure.tsx` | Pixel androids on the player avatars' 40 × 40 grid, with their pen, light and outline. What the bot buys picks the gear and colour: runner, diver, lookout, old screen, pilot. Greed lights 1 to 5 chest lamps: 4 adds gold trim, 5 is black and gold. Never from results |

## Page widths (PC)
Pages stay 1576 to 1760px wide in the middle. From 2300px, pages that hold a stage or a workbench go to 2200px and Loot to 1960px. Text sizes do not scale with the window; pictures and tiles take the room. Words never sit straight on a scene: use a panel of at least 90% opacity or darken the scene behind them.

## Layout
Trading grid: left 300px (coins + leaderboard; 330px from 1700px, 420px from 2300px), centre chart + bottom panel (262px), right 380px (order entry, with News always under it on windows at least 820px high; 390px and 440px). Coin and leaderboard text grows at the same steps.
Focus mode narrows sidebars and hides standings/intelligence; Advanced widens and adds analytics. Interface scale 80–130% via `--ui-scale`.

**The match and after it** (`styles/matchlook.css`, desktop, last in the order): panel headings are a lit band with a 2px foot, a pixel emblem (38px, 19px in smaller windows) and 18 to 23px capitals; panels carry four drawn pixel corners (`::after`, never a clip, because menus hang out of panels); main buttons have a light top edge and a dark foot. Match found, the tally, the safe and a new rank stand in the `stadium` scene. Results tabs use `--fill`, the height left under the headline.

## Not implemented
Draggable/resizable panels and saved workspace layouts; seasonal art rotation.
