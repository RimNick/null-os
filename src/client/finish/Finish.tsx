import { useEffect, useRef, useState } from 'react';
import type { FinishKind } from '../../core/cosmetics/finish-items';
import { pictureOf, PixelScreen, Shelf } from '../art/screen';
import { breathe } from '../pace';
import { gridFor, sceneOf, stageFor, type Framing } from './scenes';

/** Pictures a second. The scenes are pixel art and step like it; more would only cost more. */
const FPS = 30;
type Props = { kind: FinishKind; id: string; code: string; framing?: Framing; at?: number; loop?: number; className?: string };

/** Plays a win or loss animation on a player's avatar. `at` freezes it at one moment; `loop` starts over after that many seconds. */
export function FinishCanvas(p: Props) { return p.at === undefined ? <Playing {...p} /> : <Picture {...p} at={p.at} />; }

function Playing({ kind, id, code, framing = 'screen', loop, className = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, box = cv.parentElement!;
    let raf = 0, was = '', stage: ReturnType<typeof stageFor>, screen: PixelScreen, tick = -1;
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const n = Math.floor(((now - t0) / 1000) * FPS), g = gridFor(box.clientWidth, box.clientHeight, window.devicePixelRatio || 1, framing), key = `${g.w}|${g.h}|${g.k}|${g.width}`;
      if (n === tick && key === was) return;
      if (key !== was) { was = key; stage = stageFor(kind, id, code, g.w, g.h, framing); screen = new PixelScreen(cv, stage.p, g.k); cv.style.width = `${g.width}px`; cv.style.height = `${g.height}px`; cv.style.imageRendering = g.k === 1 && framing === 'screen' ? 'pixelated' : ''; }
      tick = n; const t = Math.max(0, n) / FPS; stage.paint(loop ? t % loop : t); screen.show();
    };
    frame(t0);
    return () => cancelAnimationFrame(raf);
  }, [kind, id, code, framing, loop]);
  return <canvas ref={ref} className={`finish-canvas ${className}`} aria-hidden />;
}

const shelf = new Shelf(140);
/** Pictures are drawn one after the other with room for the screen in between, so opening a long list never stops the menus. */
let line: Promise<void> = Promise.resolve();
function Picture({ kind, id, code, framing = 'preview', at, className = '' }: Props & { at: number }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = ref.current!; let gone = false, was = '';
    const show = () => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      const g = gridFor(w, h, window.devicePixelRatio || 1, framing), key = `${kind}:${id}|${code}|${at}|${framing}|${g.w}|${g.h}|${g.k}`; if (key === was) return; was = key;
      const had = shelf.get(key); if (had) { el.src = had; return; }
      line = line.then(async () => { if (gone || key !== was) return; await breathe(); const s = stageFor(kind, id, code, g.w, g.h, framing); s.paint(at); const url = shelf.put(key, pictureOf(s.p, framing === 'screen' ? g.k * g.cell : g.k)); if (!gone) el.src = url; }).catch(() => undefined);
    };
    let ro: ResizeObserver | null = null;
    // Only what is in view, or nearly.
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); show(); ro = new ResizeObserver(show); ro.observe(el); }, { rootMargin: '300px' });
    io.observe(el);
    return () => { gone = true; io.disconnect(); ro?.disconnect(); };
  }, [kind, id, code, framing, at]);
  return <img ref={ref} className={`finish-canvas ${className}`} alt="" aria-hidden draggable={false} />;
}

/** True once the scene's big moment has landed. */
export function useLanded(kind: FinishKind, id: string, skip = false) {
  const [on, setOn] = useState(skip);
  useEffect(() => {
    if (skip) { setOn(true); return; }
    setOn(false);
    const t = setTimeout(() => setOn(true), sceneOf(kind, id).hit * 1000);
    return () => clearTimeout(t);
  }, [kind, id, skip]);
  return on;
}
