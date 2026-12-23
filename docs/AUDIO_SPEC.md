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

## Emotes

Eight files, `emote.<id>.ogg`, under 0.7 s, middle register, at the "quiet" loudness level. Other players' emotes play at 55% volume. Render only these with `NULL_AUDIO=emotes`. Rivalry call-outs reuse `moment.rank_up` and `moment.rank_down`; the ones about gaps are silent.

## Face-off

`intro.card`, `intro.slash`, `intro.rival`, `intro.versus` and `intro.gates` are impacts and air. Anything with a pitch is a D or an A, so they sit on the match music. Render only these with `NULL_AUDIO=intro`. The full face-off asks for the `intro` music track (silence until its file exists), the short one starts the match music at once.
