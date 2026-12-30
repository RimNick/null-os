/**
 * AUDIO EVENT HOOKS (see docs/AUDIO_SPEC.md).
 * No synthesized audio ships in this milestone. Every audio-worthy moment emits a
 * named event; the future audio engine subscribes and plays commissioned assets.
 * Market Wire uses ONE neutral cue for every headline (never positive/negative variants).
 */
export type AudioEvent =
  | 'startup.flicker' | 'startup.glow' | 'startup.wordmark'
  | 'ui.navigate' | 'ui.confirm' | 'ui.error'
  | 'lobby.party.join' | 'lobby.ready' | 'lobby.find_match' | 'match.found' | 'match.accept'
  | 'match.prep.start' | 'match.live.start' | 'match.final_minute' | 'match.countdown' | 'match.end'
  | 'order.submitted' | 'order.filled' | 'order.rejected' | 'order.cancelled'
  | 'trade.entry' | 'trade.exit.crimson' | 'trade.exit.silver' | 'trade.exit.emerald' | 'trade.exit.amethyst' | 'trade.exit.gold'
  | 'wire.headline' | 'wire.big'
  | 'results.victory' | 'results.defeat' | 'results.lp.modifier' | 'results.lp.total' | 'results.promotion'
  | 'moment.streak' | 'moment.high' | 'moment.stop' | 'moment.target' | 'moment.rank_up' | 'moment.lead' | 'moment.rank_down' | 'moment.close'
  // 0.3.33 client cues (League-style set)
  | 'ui.hover' | 'ui.tab' | 'ui.panel.open' | 'ui.panel.close' | 'ui.toggle.on' | 'ui.toggle.off'
  | 'social.message' | 'social.invite' | 'clan.action' | 'queue.cancel'
  // Emotes: one short sound each, the same for everyone (other players' play quieter)
  | 'emote.laugh' | 'emote.easy' | 'emote.cheer' | 'emote.cash' | 'emote.shock' | 'emote.panic' | 'emote.cry' | 'emote.respect'
  // The face-off before a match: hits and air only, the music carries the notes
  | 'intro.card' | 'intro.slash' | 'intro.rival' | 'intro.versus' | 'intro.gates'
  // The match's earnings going into the Seasonal Bank: the vault opens, the notes riffle in, the door shuts
  | 'bank.open' | 'bank.pour' | 'bank.shut'
  | 'cosmetic.equip' | 'cosmetic.unlock' | 'profile.level_up';

/** Where a sound belongs: each has its own volume. The line-up and the results count as the match. */
export type AudioPlace = 'menu' | 'match';

type Listener = (e: AudioEvent, payload?: unknown) => void;
const listeners = new Set<Listener>();
export const audioLog: Array<{ e: AudioEvent; t: number }> = [];

export function emitAudio(e: AudioEvent, payload?: unknown) {
  audioLog.push({ e, t: performance.now() });
  if (audioLog.length > 200) audioLog.shift();
  for (const l of listeners) l(e, payload);
}
export function onAudio(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** Cuts a sound that is still playing, when the player skips what it belongs to. */
type Control = { stop: (e: AudioEvent) => void; prime: (e: AudioEvent) => void };
let control: Control | null = null;
export const controlAudio = (c: Control) => { control = c; };
export const stopAudio = (e: AudioEvent) => control?.stop(e);
/** Loads sounds ahead, for a moment where the sound must start on the exact frame. */
export const primeAudio = (...es: AudioEvent[]) => es.forEach((e) => control?.prime(e));
/** One sound at the volume of that place, after its slider is moved: from the menus you would not hear a match otherwise. */
export const previewPlace = (place: AudioPlace) => emitAudio(place === 'match' ? 'order.filled' : 'ui.confirm', { place });
