import { onAudio, type AudioEvent } from './hooks';
import { installAutoCues } from './autoCues';

/**
 * PROVISIONAL UI SOUND EFFECTS (0.3.1, requested by the owner for trade feedback).
 * Short, quiet Web Audio tones so trading has audible feedback before commissioned
 * audio exists. Replace by dropping files into public/assets/audio/<event>.ogg and listing
 * the event in AUDIO_FILES: a listed file always wins over the tone. Settings > Audio > "Provisional sound effects" turns this off.
 *
 * Market Wire uses one neutral cue for every headline (never positive/negative variants).
 * Win/loss cues follow trade TIER (quality), never a bullish/bearish market reading.
 */
type Tone = { f: number[]; d: number; type?: OscillatorType; gain?: number; gap?: number };
const TONES: Partial<Record<AudioEvent, Tone>> = {
  'ui.navigate': { f: [880], d: 0.03, type: 'sine', gain: 0.25 },
  'ui.confirm': { f: [660, 990], d: 0.05, type: 'sine', gain: 0.35 },
  'ui.error': { f: [220, 196], d: 0.08, type: 'triangle', gain: 0.4 },
  'match.found': { f: [523, 659, 784], d: 0.09, type: 'triangle', gain: 0.5 },
  'match.accept': { f: [784, 1046], d: 0.07, type: 'sine', gain: 0.4 },
  'match.live.start': { f: [392, 523, 784], d: 0.12, type: 'triangle', gain: 0.5 },
  'match.final_minute': { f: [440, 440], d: 0.14, type: 'square', gain: 0.18, gap: 0.1 },
  'match.countdown': { f: [1046], d: 0.04, type: 'sine', gain: 0.3 },
  'match.end': { f: [784, 523, 392], d: 0.14, type: 'triangle', gain: 0.45 },
  'order.submitted': { f: [740], d: 0.05, type: 'sine', gain: 0.3 },
  'order.filled': { f: [988, 1318], d: 0.05, type: 'sine', gain: 0.35 },
  'order.rejected': { f: [180], d: 0.12, type: 'square', gain: 0.15 },
  'order.cancelled': { f: [620, 520], d: 0.05, type: 'sine', gain: 0.25 },
  'trade.entry': { f: [660], d: 0.04, type: 'sine', gain: 0.2 },
  'trade.exit.crimson': { f: [330, 294], d: 0.09, type: 'triangle', gain: 0.3 },
  'trade.exit.silver': { f: [587], d: 0.08, type: 'sine', gain: 0.3 },
  'trade.exit.emerald': { f: [587, 784], d: 0.08, type: 'sine', gain: 0.35 },
  'trade.exit.amethyst': { f: [587, 784, 988], d: 0.08, type: 'sine', gain: 0.4 },
  'trade.exit.gold': { f: [784, 988, 1175, 1568], d: 0.08, type: 'triangle', gain: 0.45 },
  'wire.headline': { f: [700], d: 0.06, type: 'sine', gain: 0.18 },
  'wire.big': { f: [392, 392, 392], d: 0.12, type: 'sine', gain: 0.4 },
  'results.victory': { f: [523, 659, 784, 1046], d: 0.13, type: 'triangle', gain: 0.5 },
  'results.defeat': { f: [392, 330, 262], d: 0.16, type: 'triangle', gain: 0.4 },
  'results.lp.modifier': { f: [880], d: 0.03, type: 'sine', gain: 0.2 },
  'results.lp.total': { f: [660, 880], d: 0.08, type: 'sine', gain: 0.35 },
  'results.promotion': { f: [523, 659, 784, 1046, 1318], d: 0.11, type: 'triangle', gain: 0.5 },
};
// 0.3.4 match moments reuse existing provisional tones (no new synthesized sounds; commissioned files replace them).
TONES['moment.streak'] = TONES['trade.exit.amethyst'];
TONES['moment.high'] = TONES['results.lp.total'];
TONES['moment.stop'] = TONES['trade.exit.crimson'];
TONES['moment.target'] = TONES['trade.exit.emerald'];
TONES['moment.rank_up'] = TONES['ui.confirm'];
TONES['moment.lead'] = TONES['match.found'];
TONES['moment.rank_down'] = TONES['order.cancelled'];
TONES['moment.close'] = TONES['match.final_minute'];
const WIRE: AudioEvent[] = ['wire.headline', 'wire.big'];

let ctx: AudioContext | null = null;
let settings = { enabled: true, master: 0.8, wire: 0.5 };
/**
 * 0.3.6: every event ships a rendered file in public/assets/audio/<event>.ogg (scripts/audio/render_audio.py).
 * Only listed files are requested, so a missing file never produces load errors. Commissioned audio replaces
 * a file one-for-one under the same name. The TONES above remain the fallback if a file cannot play.
 */
export const AUDIO_FILES: AudioEvent[] = [
  'startup.flicker', 'startup.glow', 'startup.wordmark',
  'ui.navigate', 'ui.confirm', 'ui.error',
  'lobby.party.join', 'lobby.ready', 'lobby.find_match', 'match.found', 'match.accept',
  'match.prep.start', 'match.live.start', 'match.final_minute', 'match.countdown', 'match.end',
  'order.submitted', 'order.filled', 'order.rejected', 'order.cancelled',
  'trade.entry', 'trade.exit.crimson', 'trade.exit.silver', 'trade.exit.emerald', 'trade.exit.amethyst', 'trade.exit.gold',
  'wire.headline', 'wire.big',
  'results.victory', 'results.defeat', 'results.lp.modifier', 'results.lp.total', 'results.promotion',
  'moment.streak', 'moment.high', 'moment.stop', 'moment.target', 'moment.rank_up', 'moment.lead', 'moment.rank_down', 'moment.close',
  'ui.hover', 'ui.tab', 'ui.panel.open', 'ui.panel.close', 'ui.toggle.on', 'ui.toggle.off',
  'emote.laugh', 'emote.easy', 'emote.cheer', 'emote.cash', 'emote.shock', 'emote.panic', 'emote.cry', 'emote.respect',
  'intro.card', 'intro.slash', 'intro.rival', 'intro.versus', 'intro.gates',
  'social.message', 'social.invite', 'clan.action', 'queue.cancel', 'cosmetic.equip', 'cosmetic.unlock', 'profile.level_up',
];
/** Music loops (0.3.6). Played by setMusic(); one track at a time with a short crossfade. */
export type MusicTrack = 'lobby' | 'intro' | 'match' | 'results';
export const MUSIC_FILES: MusicTrack[] = ['lobby', 'match', 'results'];
const fileEls = new Map<AudioEvent, HTMLAudioElement>();

function tryFile(e: AudioEvent, vol: number): boolean {
  if (!AUDIO_FILES.includes(e)) return false;
  let el = fileEls.get(e);
  if (!el) { el = new Audio(`assets/audio/${e}.ogg`); el.preload = 'auto'; fileEls.set(e, el); }
  try {
    const n = el.cloneNode() as HTMLAudioElement; n.volume = Math.min(1, vol);
    const p = n.play();
    // If the file fails (missing codec, autoplay block), fall back to the tone once.
    if (p && typeof p.catch === 'function') p.catch(() => { fileFailed.add(e); });
    return !fileFailed.has(e);
  } catch { return false; }
}
const fileFailed = new Set<AudioEvent>();

/**
 * 0.3.26: cues that land on top of each other (a big sale fires the tier cue plus "target hit", "win streak",
 * "new high" and "in the lead" in the same instant) used to stack into one loud, shrill blast. The first cue plays
 * normally; each further cue inside STACK_MS plays quieter, and past MAX_STACK they are dropped.
 */
const STACK_MS = 350;
const STACK_DUCK = 0.45;
const MAX_STACK = 3;
let stack = { t: -Infinity, n: 0 };
function stackGain(): number {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - stack.t > STACK_MS) { stack = { t: now, n: 1 }; return 1; }
  stack.n += 1;
  return stack.n > MAX_STACK ? 0 : STACK_DUCK ** (stack.n - 1);
}

/** 0.3.28: the same cue repeated faster than this (fast menu clicking, bursts of fills) plays once. */
const REPEAT_MS = 90;
const lastPlayed = new Map<AudioEvent, number>();
function tooSoon(e: AudioEvent): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const last = lastPlayed.get(e) ?? -Infinity;
  if (now - last < REPEAT_MS) return true;
  lastPlayed.set(e, now);
  return false;
}

/**
 * 0.3.33: a cue that already covers the same click. Solo, the Find match button fires lobby.ready and then
 * lobby.find_match in the same instant, which sounded like a click followed by a second chime. The second is dropped.
 */
const SUPERSEDED_BY: Partial<Record<AudioEvent, AudioEvent>> = { 'lobby.find_match': 'lobby.ready' };
const SUPERSEDE_MS = 150;
function covered(e: AudioEvent): boolean {
  const by = SUPERSEDED_BY[e];
  if (!by) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return now - (lastPlayed.get(by) ?? -Infinity) < SUPERSEDE_MS;
}

/** `payload.gain` (0 to 1) plays a cue quieter, for example another player's emote. */
function play(e: AudioEvent, payload?: unknown) {
  if (!settings.enabled || covered(e) || tooSoon(e)) return;
  // Hovers never count toward (or get ducked by) the stack, so moving the mouse can't quieten a real click.
  const vol = settings.master * (WIRE.includes(e) ? settings.wire : 1) * (e === 'ui.hover' ? 1 : stackGain()) * Math.min(1, (payload as { gain?: number } | undefined)?.gain ?? 1);
  if (vol <= 0) return;
  if (tryFile(e, vol)) return;
  const tone = TONES[e];
  if (!tone || typeof AudioContext === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.005;
    tone.f.forEach((f, i) => {
      const start = t0 + i * (tone.d + (tone.gap ?? 0.015));
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = tone.type === 'square' ? 'triangle' : tone.type ?? 'sine';
      o.frequency.value = f > 1000 ? f / 2 : f; // keep fallback tones out of the shrill register
      const peak = 0.08 * (tone.gain ?? 0.3) * vol; // 0.3.26: softer fallback tones
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + tone.d + 0.08);
      o.connect(g).connect(ctx!.destination);
      o.start(start);
      o.stop(start + tone.d + 0.1);
    });
  } catch { /* audio unavailable */ }
}

let unsub: (() => void) | null = null;
export function configureAudio(s: { enabled: boolean; master: number; wire: number; music?: boolean; musicVolume?: number }) {
  settings = { enabled: s.enabled, master: s.master, wire: s.wire };
  musicCfg = { on: s.music ?? true, vol: s.musicVolume ?? 0.35 };
  unsub ??= onAudio((e, payload) => play(e, payload)) as () => void;
  installAutoCues();
  applyMusic();
}

// ---------------- Music ----------------
let musicCfg = { on: true, vol: 0.35 };
let wanted: MusicTrack | null = null;
let current: { track: MusicTrack; el: HTMLAudioElement } | null = null;
const FADE_MS = 900;
function fade(el: HTMLAudioElement, to: number, done?: () => void) {
  const from = el.volume; const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / FADE_MS);
    el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
    if (k < 1) requestAnimationFrame(step); else done?.();
  };
  requestAnimationFrame(step);
}
function musicVolume() { return musicCfg.on ? Math.min(1, musicCfg.vol * settings.master) : 0; }
function applyMusic() {
  if (typeof Audio === 'undefined') return;
  const vol = musicVolume();
  const target = vol > 0 ? wanted : null;
  if (current && current.track === target) { current.el.volume = vol; if (current.el.paused) void current.el.play().catch(() => undefined); return; }
  if (current) { const old = current.el; fade(old, 0, () => old.pause()); current = null; }
  if (!target || !MUSIC_FILES.includes(target)) return;
  const el = new Audio(`assets/audio/music.${target}.ogg`);
  el.loop = true; el.volume = 0;
  current = { track: target, el };
  // Browsers block autoplay until the first user gesture; retry on the next click/key.
  el.play().then(() => fade(el, vol)).catch(() => {
    const retry = () => { if (current?.el === el) el.play().then(() => fade(el, musicVolume())).catch(() => undefined); };
    window.addEventListener('pointerdown', retry, { once: true });
    window.addEventListener('keydown', retry, { once: true });
  });
}
/** Choose the music for the current screen (null = silence). */
export function setMusic(track: MusicTrack | null) {
  if (wanted === track) return;
  wanted = track;
  applyMusic();
}
