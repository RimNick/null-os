# Audio specification

No sounds ship in this milestone, by design. Professional audio will be commissioned. The client emits named events through
`src/client/audio/hooks.ts` (`emitAudio`, `onAudio`); a future audio engine subscribes and plays assets. Volumes (master, Market Wire)
are already stored in settings.

## Events
| Event | When | Direction |
|---|---|---|
| startup.flicker / startup.glow / startup.wordmark | Startup stages | Electrical crackle → warm swell → quiet resolve |
| ui.navigate, ui.confirm, ui.error | Navigation and generic UI | Subtle, short |
| lobby.party.join, lobby.ready, lobby.find_match | Lobby actions | |
| match.found, match.accept | Queue | Distinct, attention-getting |
| match.prep.start, match.live.start | Phase changes | |
| match.final_minute | Final 60 s | Begin subtle soundtrack transition (intensity, not alarm) |
| match.end | Settlement begins | |
| order.submitted / filled / rejected / cancelled | Orders | Professional, dry |
| trade.entry | Position opened | |
| trade.exit.crimson / silver / emerald / amethyst / gold | Trade closed, by tier | Escalating richness; crimson muted, never mocking |
| wire.big | Big news and its recap (0.3.39) | Same neutral cue for good and bad news |
| wire.headline | Not played since 0.3.39 (small stories are silent) | **One neutral cue for every story.** Never vary by sentiment |
| results.victory / results.defeat | Outcome | Triumphant / sombre cinematic |
| results.lp.modifier, results.lp.total, results.promotion | LP reveal | |

Rule: no positive/negative variants for news. Players interpret information themselves.

## Music

Player: `src/client/audio/music.ts`. Score: `scripts/audio/render_music.py` (original, D minor throughout, deterministic).

| Track | Where | Notes |
|---|---|---|
| music.lobby | Every menu | Home theme, 70 bpm, 82 s loop |
| music.intro | Match intro | Plays once. VS hit at 3.3 s, match music from 5.7 s |
| music.match.0 to .4 | Match | Five layers of one 34 s piece at 112 bpm, always in step |
| music.match.lift | Before layers 2, 3 and 4 | One bar of swell, then a soft crash on the bar line |
| music.match.riser | Last 10 seconds | Ends when the clock does; everything drops away for match.end |
| music.results | Results | From `render_audio.py` |

`musicLevel` (`matchMusic.ts`) sets how many layers play: only the first before trading opens, then one more at the opening and at each
third of the time up to the last minute, and all five in the last minute. It looks at the clock only, never at prices, places or news.
Personal Trading stops at three layers. On a phone the music stops while the app is in the background.

## Volumes

Settings, Audio: **Master** scales everything. **Menus** and **Matches** each scale all music and sound effects in that place. The balance
inside a place is Music volume, Sound effects on or off, and Market Wire. A match runs from the line-up to its results. Sound effects follow
the screen (`setAudioPlace`), music follows its track (`placeOf` in `music.ts`), so a fading track keeps its own volume. Letting go of
either slider plays one sound at that volume. The phone has both under More, and the in-game menu (Esc) has both too.

## Emotes

Eight files, `emote.<id>.ogg`, under 0.7 s, middle register, at the "quiet" loudness level. Other players' emotes play at 55% volume. Render only these with `NULL_AUDIO=emotes`. Rivalry call-outs reuse `moment.rank_up` and `moment.rank_down`; the ones about gaps are silent.

## Face-off

`intro.card`, `intro.slash`, `intro.rival`, `intro.versus` and `intro.gates` are impacts and air. Anything with a pitch is a D or an A, so they sit on the match music. Render only these with `NULL_AUDIO=intro`. The full face-off asks for the `intro` music track (silence until its file exists), the short one starts the match music at once.

## Money into the bank

`bank.open`, `bank.pour` and `bank.shut`: steel, paper and air. `bank.pour` has one flick per note on the timetable in `src/client/finish/vault-plan.ts`, climbing C major, so change the file and the timetable together. Render only these with `NULL_AUDIO=bank`. Skipping cuts the riffle (`stopAudio`), and `primeAudio` loads all three ahead so they start on the frame.
