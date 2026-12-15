# Animation specification

All animation respects reduced motion (Settings: Follow system / On / Off). Under reduced motion, CSS animations are cut to ~0 ms,
particles are not rendered, and cinematic sequences are replaced by static states. Animations never block controls; overlays are skippable.

| Moment | Implementation | Duration | Skip |
|---|---|---|---|
| Startup, first launch | Each slash flickers on its own irregular keyframe track (steps), then 18px blurred glow, then wordmark rises | ~3.6 s | Click / any key |
| Startup, returning | Same, compressed | ~1.3 s | Click / any key |
| Startup, reduced motion | Static logo and wordmark | 0.7 s | Click / any key |
| Lobby | Particles (rising slowly), banners slide in on party change and re-centre via flex | 0.45 s | n/a |
| Queue | Spinner, accept countdown ring, loading bar | 1.7 s / 10 s / 2.2 s | Cancel / Decline |
| Market Wire | New items slide/fade in at top; if the reader has scrolled, position is preserved and a "N new stories" pill appears | 0.5 s | n/a |
| Trade feedback | Tier-coloured inner glow flash on chart + tier toast; entry/exit triangles on chart | 1.2 s | non-blocking |
| Final minute | Timer grows and brightens; slow atmospheric inset vignette pulse | continuous | n/a |
| Settlement | Overlay | 1.6 s | n/a |
| Victory | Gold radial light, rising gold sparks, emblem reveal (scale + brightness), title, LP | 3.6 s auto | Click / any key |
| Defeat | Crimson radial, slow red embers, dark-red metallic emblem; positive LP stays green | 3.6 s auto | Click / any key |
| LP breakdown | Modifiers appear one by one (650 ms), then total and rank bar | ~0.65 s × n | Skip button |

Pending for animators: final logo flicker timing, emblem 3D/metal shaders, spark/ember systems, seasonal key art motion.
