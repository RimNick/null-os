import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { beats, type ReplayClip } from '../../core/scoring/replay';
import { MATCH_BEAT } from '../audio/music';
import { drawReplay, fontsReady, type Who } from './draw';

/**
 * A replay as an MP4 (H.264, and AAC sound where the system can make it), which is what X and phones play. Frames are drawn and encoded one after
 * the other, not filmed from the screen, so a slow PC only takes longer: no frame is ever missed.
 */
export type VideoSize = { w: number; h: number; fps: number };
export const FULL: VideoSize = { w: 1920, h: 1080, fps: 60 };
export const PHONE: VideoSize = { w: 1280, h: 720, fps: 30 };
export class NoEncoder extends Error {}

const H264 = ['avc1.64002a', 'avc1.4d402a', 'avc1.42002a', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
async function videoConfig(s: VideoSize): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of H264) {
    const cfg: VideoEncoderConfig = { codec, width: s.w, height: s.h, framerate: s.fps, bitrate: s.w > 1300 ? 9_000_000 : 4_500_000, avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(cfg).catch(() => null))?.supported) return cfg;
  }
  return null;
}
export const canMakeVideo = (s: VideoSize) => videoConfig(s).then((c) => !!c);

const RATE = 48_000;
/** The match music and the game's own buy and sell sounds, laid under the clip. */
async function sound(c: ReplayClip): Promise<AudioBuffer> {
  const b = beats(c), ctx = new OfflineAudioContext(2, Math.ceil(b.end * RATE), RATE);
  const file = async (name: string) => ctx.decodeAudioData(await (await fetch(`assets/audio/${name}.ogg`)).arrayBuffer());
  const [low, bass, drums, tune, buy, sell] = await Promise.all(['music.match.0', 'music.match.1', 'music.match.2', 'music.match.3', 'trade.entry', `trade.exit.${c.tier}`].map(file));
  const play = (buf: AudioBuffer, at: number, vol: number, from = 0, stop?: number) => {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = vol; src.connect(g).connect(ctx.destination); src.start(at, from);
    if (stop !== undefined) { g.gain.setValueAtTime(vol, Math.max(at, stop - 1.4)); g.gain.linearRampToValueAtTime(0, stop); }
  };
  // The drums come in on the beat closest to the buy.
  const drop = Math.max(0, Math.round(b.buy / MATCH_BEAT) * MATCH_BEAT), pad = 0.1;
  play(low, 0, 0.4, pad, b.end); play(bass, 0, 0.4, pad, b.end);
  play(drums, drop, 0.42, pad + drop, b.end); play(tune, drop, 0.42, pad + drop, b.end);
  play(buy, b.buy, 0.75); play(sell, b.sell, 0.95);
  return ctx.startRendering();
}

type Sound = Array<{ chunk: EncodedAudioChunk; meta?: EncodedAudioChunkMetadata }>;
/** The encoded sound, or null: a video without sound is better than none. */
async function encodeSound(c: ReplayClip): Promise<Sound | null> {
  const cfg: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 160_000 };
  if (typeof AudioEncoder === 'undefined' || !(await AudioEncoder.isConfigSupported(cfg).catch(() => null))?.supported) return null;
  let enc: AudioEncoder | null = null;
  try {
    const buf = await sound(c), got: Sound = [];
    let failed = false;
    enc = new AudioEncoder({ output: (chunk, meta) => got.push({ chunk, meta }), error: () => { failed = true; } });
    enc.configure(cfg);
    const l = buf.getChannelData(0), r = buf.getChannelData(1), size = 4800;
    for (let i = 0; i < buf.length; i += size) {
      const n = Math.min(size, buf.length - i), data = new Float32Array(n * 2);
      data.set(l.subarray(i, i + n)); data.set(r.subarray(i, i + n), n);
      const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data });
      enc.encode(a); a.close();
    }
    await Promise.race([enc.flush(), new Promise((_, no) => setTimeout(() => no(new Error('sound took too long')), 15_000))]);
    return failed || !got.length || !got[0].meta?.decoderConfig?.description ? null : got;
  } catch { return null; } finally { if (enc && enc.state !== 'closed') enc.close(); }
}

export async function makeVideo(c: ReplayClip, who: Who, s: VideoSize, onProgress: (k: number) => void, signal: AbortSignal): Promise<{ blob: Blob; sound: boolean }> {
  const cfg = await videoConfig(s);
  if (!cfg) throw new NoEncoder('No H.264 encoder');
  await fontsReady();
  const audio = await encodeSound(c);
  const canvas = document.createElement('canvas');
  canvas.width = s.w; canvas.height = s.h;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const target = new ArrayBufferTarget();
  const mux = new Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', video: { codec: 'avc', width: s.w, height: s.h, frameRate: s.fps }, ...(audio ? { audio: { codec: 'aac' as const, sampleRate: RATE, numberOfChannels: 2 } } : {}) });
  let error: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => mux.addVideoChunk(chunk, meta), error: (e) => { error = e; } });
  try {
    enc.configure(cfg);
    const total = Math.round(beats(c).end * s.fps);
    for (let i = 0; i < total; i++) {
      drawReplay(ctx, c, who, i / s.fps);
      const f = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / s.fps), duration: Math.round(1e6 / s.fps) });
      enc.encode(f, { keyFrame: i % (s.fps * 2) === 0 }); f.close();
      // Let the encoder catch up and the page breathe.
      do { await new Promise((ok) => setTimeout(ok, 0)); if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); if (error) throw error; } while (enc.encodeQueueSize > 6);
      if (i % 6 === 0) onProgress(i / total);
    }
    await enc.flush();
    if (error) throw error;
    for (const a of audio ?? []) mux.addAudioChunk(a.chunk, a.meta);
    mux.finalize();
    return { blob: new Blob([target.buffer], { type: 'video/mp4' }), sound: !!audio };
  } finally { if (enc.state !== 'closed') enc.close(); }
}
