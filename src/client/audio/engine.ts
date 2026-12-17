import { onAudio, type AudioEvent } from './hooks';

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
const WIRE: AudioEvent[] = ['wire.headline'];

let ctx: AudioContext | null = null;
let settings = { enabled: true, master: 0.8, wire: 0.5 };
/**
 * Commissioned audio: put public/assets/audio/<event>.ogg in place and list the event here.
 * Only listed files are requested, so a missing file never produces load errors.
 */
export const AUDIO_FILES: AudioEvent[] = [];
const fileEls = new Map<AudioEvent, HTMLAudioElement>();

function tryFile(e: AudioEvent, vol: number): boolean {
  if (!AUDIO_FILES.includes(e)) return false;
  let el = fileEls.get(e);
  if (!el) { el = new Audio(`assets/audio/${e}.ogg`); el.preload = 'auto'; fileEls.set(e, el); }
  try { const n = el.cloneNode() as HTMLAudioElement; n.volume = Math.min(1, vol); void n.play(); return true; } catch { return false; }
}

function play(e: AudioEvent) {
  if (!settings.enabled) return;
  const vol = settings.master * (WIRE.includes(e) ? settings.wire : 1);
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
      o.type = tone.type ?? 'sine';
      o.frequency.value = f;
      const peak = 0.12 * (tone.gain ?? 0.3) * vol;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + tone.d + 0.08);
      o.connect(g).connect(ctx!.destination);
      o.start(start);
      o.stop(start + tone.d + 0.1);
    });
  } catch { /* audio unavailable */ }
}

let unsub: (() => void) | null = null;
export function configureAudio(s: { enabled: boolean; master: number; wire: number }) {
  settings = s;
  unsub ??= onAudio((e) => play(e)) as () => void;
}
