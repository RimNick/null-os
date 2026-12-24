/**
 * Music player: one track at a time, with fades between tracks.
 *
 * The match track is ONE piece in five layers (music.match.0 to .4) that start on the same sample and loop together. All
 * of them always run; `setMusicLevel` only turns layers up or down, on a bar line, so the music grows without a restart.
 * Which level a match is at comes from `matchMusic.ts`. Files are rendered by scripts/audio/render_music.py (results: render_audio.py).
 */
import type { AudioPlace } from './hooks';

export type MusicTrack = 'lobby' | 'match' | 'results' | 'intro';

/** The home theme belongs to the menus, the rest to the match. */
export const placeOf = (track: MusicTrack): AudioPlace => (track === 'lobby' ? 'menu' : 'match');

/** `pad`: seconds of the loop repeated on both sides of the file, so the seam is never at the edge of the encoding. */
interface TrackDef { files: string[]; loop: boolean; pad: number; fadeIn: number }
export const TRACKS: Record<MusicTrack, TrackDef> = {
  lobby: { files: ['music.lobby'], loop: true, pad: 0.1, fadeIn: 1.5 },
  match: { files: ['music.match.0', 'music.match.1', 'music.match.2', 'music.match.3', 'music.match.4'], loop: true, pad: 0.1, fadeIn: 0.3 },
  results: { files: ['music.results'], loop: true, pad: 0, fadeIn: 0.9 },
  /** Plays once: VS hit at 3.3 s, hands over to the match track at 5.7 s. */
  intro: { files: ['music.intro'], loop: false, pad: 0, fadeIn: 0.02 },
};
const LIFT = 'music.match.lift';
const RISER = 'music.match.riser';
/** Must equal the values in scripts/audio/render_music.py. */
export const MATCH_BEAT = 60 / 112;
export const MATCH_BAR = MATCH_BEAT * 4;
export const RISER_SECONDS = 10;
const INTRO_GATE = 5.7;
const FADE_OUT = 0.9;

/**
 * When a new layer comes in. The first one (trading opens) lands on the next beat; later ones wait for a bar line at
 * least one bar away, so the one-bar swell fits in front of it.
 */
export function layerEntry(elapsed: number, toLevel: number): { at: number; lift: boolean } {
  if (toLevel < 2) return { at: Math.ceil(elapsed / MATCH_BEAT) * MATCH_BEAT, lift: false };
  return { at: Math.ceil(elapsed / MATCH_BAR + 1) * MATCH_BAR, lift: true };
}

interface Playing {
  track: MusicTrack; out: GainNode; /** Volume of the menus or of matches. */ room: GainNode; tone: BiquadFilterNode; layers: GainNode[]; sources: AudioBufferSourceNode[];
  /** Clock time of the first sample. */
  t0: number; level: number; riser: AudioBufferSourceNode | null;
}
let volume = 0;
let places: Record<AudioPlace, number> = { menu: 1, match: 1 };
let wanted: MusicTrack | null = null;
let playing: Playing | null = null;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const raw = new Map<string, Promise<ArrayBuffer>>();
const decoded = new Map<string, Promise<AudioBuffer>>();

function load(file: string): Promise<ArrayBuffer> {
  let p = raw.get(file);
  if (!p) {
    p = fetch(`assets/audio/${file}.ogg`).then((r) => { if (!r.ok && r.status !== 0) throw new Error(`${file}: ${r.status}`); return r.arrayBuffer(); });
    p.catch(() => raw.delete(file)); // try again next time
    raw.set(file, p);
  }
  return p;
}
function buffer(file: string): Promise<AudioBuffer> {
  let p = decoded.get(file);
  if (!p) {
    p = load(file).then((b) => ctx!.decodeAudioData(b.slice(0))); // decoding empties the array it is given
    p.catch(() => decoded.delete(file));
    decoded.set(file, p);
  }
  return p;
}
/** Decoded audio is large (about 12 MB per half minute), so only what this track can need stays in memory. */
function keepOnly(track: MusicTrack) {
  const keep = new Set([...TRACKS[track].files, ...(track === 'intro' || track === 'match' ? [...TRACKS.match.files, LIFT, RISER] : [])]);
  for (const f of decoded.keys()) if (!keep.has(f)) decoded.delete(f);
}

function open(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof AudioContext === 'undefined' || typeof window === 'undefined') return null;
  try { ctx = new AudioContext(); } catch { return null; }
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  // Browsers keep audio stopped until the first click or key. The clock stands still until then, so nothing is missed.
  const wake = () => { if (ctx?.state === 'suspended' && !hiddenPhone()) void ctx.resume().catch(() => undefined); };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);
  // On a phone, leaving the app stops the music. On a PC it plays on behind other windows.
  document.addEventListener('visibilitychange', () => { if (hiddenPhone()) void ctx?.suspend().catch(() => undefined); else wake(); });
  return ctx;
}
function hiddenPhone() { return document.hidden && !!window.matchMedia?.('(pointer: coarse)').matches; }

function ramp(g: AudioParam, to: number, from: number, seconds: number) {
  g.cancelAndHoldAtTime?.(from);
  g.setTargetAtTime(to, from, Math.max(0.001, seconds / 4));
}
function stop(p: Playing, seconds: number, muffle = false) {
  const now = ctx!.currentTime;
  ramp(p.out.gain, 0, now, seconds);
  if (muffle) p.tone.frequency.setTargetAtTime(180, now, seconds / 4);
  for (const s of [...p.sources, ...(p.riser ? [p.riser] : [])]) { try { s.stop(now + seconds * 2); } catch { /* not started */ } }
}

function apply() {
  const target = wanted && volume * places[placeOf(wanted)] > 0 ? wanted : null;
  if (playing?.track === target) return;
  if (playing) {
    const p = playing; playing = null;
    const played = ctx!.currentTime - p.t0;
    // The intro rings out over the start of the match music, unless it was skipped.
    if (p.track !== 'intro' || target !== 'match') stop(p, FADE_OUT);
    else if (played < INTRO_GATE - 0.3) stop(p, 0.25);
  }
  // Get the match music ready early, also when the menus themselves are silent.
  if (wanted === 'lobby' && volume * places.match > 0) for (const f of [...TRACKS.intro.files, ...TRACKS.match.files, LIFT, RISER]) void load(f).catch(() => undefined);
  if (!target) return;
  const c = open();
  if (!c) return;
  if (c.state === 'suspended' && !hiddenPhone()) void c.resume().catch(() => undefined);
  keepOnly(target);
  const def = TRACKS[target];
  const out = c.createGain(); const tone = c.createBiquadFilter();
  tone.type = 'lowpass'; tone.frequency.value = 20_000;
  const room = c.createGain(); room.gain.value = places[placeOf(target)];
  out.gain.value = 0;
  tone.connect(out).connect(room).connect(master!);
  const p: Playing = { track: target, out, room, tone, sources: [], t0: -1, level: 0, riser: null, layers: def.files.map((_, i) => { const g = c.createGain(); g.gain.value = i === 0 ? 1 : 0; g.connect(tone); return g; }) };
  playing = p;
  def.files.forEach((file, i) => {
    void buffer(file).then((buf) => {
      if (playing !== p) return;
      if (p.t0 < 0) { p.t0 = c.currentTime + 0.03; ramp(out.gain, 1, p.t0, def.fadeIn); }
      const src = c.createBufferSource();
      src.buffer = buf; src.loop = def.loop;
      const length = buf.duration - 2 * def.pad;
      src.loopStart = def.pad; src.loopEnd = def.pad + length;
      src.connect(p.layers[i]);
      // A layer that is ready later than the first one joins at the same point in the piece.
      const when = Math.max(p.t0, c.currentTime + 0.03);
      src.start(when, def.pad + ((when - p.t0) % length));
      p.sources.push(src);
    }).catch(() => undefined); // no music rather than an error
  });
  // Get the next pieces ready, so the match music starts on time.
  if (target === 'intro') for (const f of [...TRACKS.match.files, LIFT, RISER]) void buffer(f).catch(() => undefined);
  if (target === 'match') for (const f of [LIFT, RISER]) void buffer(f).catch(() => undefined);
}

/** Music volume after master, and the volumes of the menus and of matches, each 0 to 1. A track at zero stops. */
export function configureMusic(vol: number, by: Record<AudioPlace, number> = places) {
  volume = vol; places = by;
  if (ctx && playing && places[placeOf(playing.track)] > 0) playing.room.gain.setTargetAtTime(places[placeOf(playing.track)], ctx.currentTime, 0.05);
  if (ctx && master && vol > 0) master.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
  apply();
}
/** Choose the music for the current screen (null = silence). Asking for the track that is already on does nothing. */
export function setMusic(track: MusicTrack | null) {
  if (wanted === track) return;
  wanted = track;
  apply();
}

function oneShot(p: Playing, file: string, start: (src: AudioBufferSourceNode) => void) {
  void buffer(file).then((buf) => {
    if (playing !== p) return;
    const src = ctx!.createBufferSource(); src.buffer = buf; src.connect(p.tone); start(src);
  }).catch(() => undefined);
}
/** How many match layers are on: 0 (waiting) to 4 (the last minute). */
export function setMusicLevel(level: number) {
  const p = playing;
  if (!p || p.track !== 'match' || p.t0 < 0 || p.level === level) return;
  const now = ctx!.currentTime; const from = p.level;
  p.level = level;
  if (level === from + 1) {
    const e = layerEntry(Math.max(0, now - p.t0), level);
    const at = p.t0 + e.at;
    ramp(p.layers[level].gain, 1, Math.max(now, at - 0.02), 0.04);
    if (e.lift) oneShot(p, LIFT, (src) => { const s = at - MATCH_BAR; const t = ctx!.currentTime; src.start(Math.max(s, t), Math.max(0, t - s)); });
    return;
  }
  // Joining a match that is already under way, or a new match: no build-up, just the right level.
  p.layers.forEach((g, i) => ramp(g.gain, i <= level ? 1 : 0, now, 1.2));
}
/** Call while the last seconds run: a climb that ends exactly when the clock does. */
export function setMusicCountdown(remainingMs: number) {
  const p = playing;
  const left = remainingMs / 1000;
  if (!p || p.track !== 'match' || p.t0 < 0 || p.riser || left > RISER_SECONDS || left < 0.5) return;
  const src0 = ctx!.createBufferSource(); p.riser = src0; // claims the slot while the file decodes
  const asked = ctx!.currentTime;
  oneShot(p, RISER, (src) => { p.riser = src; src.start(ctx!.currentTime, RISER_SECONDS - left + (ctx!.currentTime - asked)); });
}
/** The clock hit zero: the music drops away at once and leaves the room to the closing sound. */
export function endMatchMusic() {
  if (wanted !== 'match') return;
  wanted = null;
  if (playing) { const p = playing; playing = null; stop(p, 0.45, true); }
}
