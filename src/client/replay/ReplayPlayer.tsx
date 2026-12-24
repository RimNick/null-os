import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { beats, type ReplayClip } from '../../core/scoring/replay';
import type { Profile } from '../state/profile';
import { myAvatar } from '../state/avatar';
import { avatarUrl } from '../components/Avatar';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { signedUsd } from '../format';
import { drawReplay, fontsReady, type Who } from './draw';
import { canMakeVideo, FULL, makeVideo, NoEncoder, PHONE } from './video';
import { canShareSheet, download, fileName, inApp, postOnX, shareSheet } from './share';
import './replay.css';

const loadPortrait = (code: string) => new Promise<HTMLImageElement | null>((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = avatarUrl(code); });
/** Your name and portrait, as they are now. */
export function useWho(profile: Profile): Who {
  const code = myAvatar(profile), [portrait, setPortrait] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let on = true;
    void loadPortrait(code).then((im) => { if (on) setPortrait(im); });
    return () => { on = false; };
  }, [code]);
  return { name: profile.name, portrait };
}

type Work = null | { k: number; stop: () => void };

export function ReplayPlayer({ clip, profile, still, phone, onClose }: { clip: ReplayClip; profile: Profile; /** Reduced motion: opens on the result and waits for Play. */ still?: boolean; phone?: boolean; onClose: () => void }) {
  const who = useWho(profile), end = beats(clip).end - 0.4; // stops before the picture goes dark
  const canvas = useRef<HTMLCanvasElement>(null), slider = useRef<HTMLInputElement>(null);
  const at = useRef(still ? end : 0), looks = useRef(who);
  looks.current = who;
  const [playing, setPlaying] = useState(!still);
  const [work, setWork] = useState<Work>(null), [video, setVideo] = useState<Blob | null>(null), [note, setNote] = useState('');
  const [able, setAble] = useState(true);
  const size = phone ? PHONE : FULL, sheet = !!phone && canShareSheet();
  const busy = useRef<AbortController | null>(null);

  const show = () => {
    const c = canvas.current; if (!c) return;
    const w = Math.max(320, Math.min(1920, Math.round(c.clientWidth * devicePixelRatio))), h = Math.round((w * 9) / 16);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    drawReplay(c.getContext('2d', { alpha: false })!, clip, looks.current, at.current);
    if (slider.current) slider.current.value = String(at.current);
  };
  useEffect(() => { void fontsReady().then(show); void canMakeVideo(size).then(setAble); return () => busy.current?.abort(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(show, [who.portrait]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const ro = new ResizeObserver(show); ro.observe(canvas.current!); return () => ro.disconnect(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing) return;
    const b = beats(clip), cues: Array<[number, AudioEvent]> = [[b.buy, 'trade.entry'], [b.sell, `trade.exit.${clip.tier}`]];
    let raf = 0, last = performance.now();
    const step = (now: number) => {
      const was = at.current; at.current = Math.min(end, was + Math.min(0.1, (now - last) / 1000)); last = now;
      for (const [t, e] of cues) if (was < t && at.current >= t) emitAudio(e);
      show();
      if (at.current >= end) setPlaying(false); else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = () => { if (!playing && at.current >= end) at.current = 0; setPlaying(!playing); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); toggle(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  /** Post on X saves the video too, unless that has been done. */
  const kept = useRef(false);
  const keep = (v: Blob) => { kept.current = true; download(v, fileName(clip)); };
  /** The video, made once and then reused. */
  const make = async (): Promise<Blob | null> => {
    if (video) return video;
    const stop = new AbortController(); busy.current = stop;
    setPlaying(false); setNote(''); setWork({ k: 0, stop: () => stop.abort() });
    try {
      // Save can be pressed before the portrait on screen has loaded.
      const me = { name: profile.name, portrait: looks.current.portrait ?? await loadPortrait(myAvatar(profile)) };
      const made = await makeVideo(clip, me, size, (k) => setWork({ k, stop: () => stop.abort() }), stop.signal);
      if (stop.signal.aborted) return null;
      setVideo(made.blob);
      return made.blob;
    } catch (e) {
      if (!stop.signal.aborted) setNote(e instanceof NoEncoder ? 'Videos cannot be made on this device. The PC game can.' : 'The video could not be made. Try again.');
      return null;
    } finally { busy.current = null; setWork(null); }
  };
  const saveIt = async () => { const v = await make(); if (v) { keep(v); setNote('Video ready.'); } };
  const post = async () => { const v = await make(); if (!v) return; if (!kept.current) keep(v); postOnX(clip); setNote('X is open in your browser. Add the saved video to your post.'); };
  const [ready, setReady] = useState(false);
  const share = async () => {
    const had = !!video, v = await make(); if (!v) return;
    // A browser only opens its share menu right after a tap, so after making the video it asks for one more.
    if (!had && !inApp()) { setReady(true); return; }
    try { await shareSheet(v, clip); } catch (e) { if (!/cancel|abort/i.test(`${(e as Error).name} ${(e as Error).message}`)) setNote('The share menu could not be opened.'); }
  };

  return createPortal(
    <div className={`rp-back ${phone ? 'phone' : ''}`} role="dialog" aria-modal="true" aria-label={`Replay: ${clip.symbol} ${signedUsd(clip.pnl)}`} onClick={onClose} data-testid="replay-player">
      <div className="rp" onClick={(e) => e.stopPropagation()}>
        <canvas ref={canvas} onClick={toggle} />
        <div className="rp-bar">
          <button className="rp-btn" onClick={toggle} disabled={!!work} data-testid="replay-play">{playing ? 'Pause' : 'Play'}</button>
          <input ref={slider} type="range" min={0} max={end} step={0.01} defaultValue={at.current} disabled={!!work} aria-label="Position" onChange={(e) => { setPlaying(false); at.current = Number(e.target.value); show(); }} />
          {work ? <>
            <span className="rp-work" role="status">Making the video, {Math.round(work.k * 100)}%</span>
            <button className="rp-btn" onClick={work.stop}>Stop</button>
          </> : able && (sheet
            ? <button className="rp-btn main" onClick={() => void share()} data-testid="replay-share">{ready ? 'Share now' : inApp() ? 'Save or share' : 'Share'}</button>
            : <>
              {!phone && <button className="rp-btn" onClick={() => void post()} data-testid="replay-x">Post on X</button>}
              <button className="rp-btn main" onClick={() => void saveIt()} data-testid="replay-save">Save video</button>
            </>)}
          <button className="rp-btn" onClick={onClose} data-testid="replay-close">Close</button>
        </div>
        {(note || !able) && <p className="rp-note" role="status">{note || 'Videos cannot be made on this device. The PC game can.'}</p>}
      </div>
    </div>,
    document.body,
  );
}
