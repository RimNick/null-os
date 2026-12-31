import { useEffect, useRef, useState, type ReactNode } from 'react';
import './pixelated.css';

/** What moves, and words, stay drawings of their own on top of the picture. */
const LIVE = "[class^='ar-'], [class^='sc-'], .dk-steam, .scene-cup, text";
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** What each value becomes at each place of the pattern, worked out once. Steps are finer in the dark, where the eye sees them most. */
const STEP = new Uint8ClampedArray(4096), FADE = new Uint8ClampedArray(4096);
for (let p = 0; p < 16; p++) for (let v = 0; v < 256; v++) {
  const t = (p + 0.5) / 16;
  STEP[p * 256 + v] = Math.min(1, Math.floor(Math.sqrt(v / 255) * 30 + t) / 30) ** 2 * 255;
  FADE[p * 256 + v] = Math.round((Math.floor((v / 255) * 8 + t) / 8) * 255);
}
const made = new Map<string, string>();

/** Draws the still part of a scene once, small, with few colours. Soft light becomes a pattern of pixels instead of a smooth fade. */
async function make(svg: SVGSVGElement, color: string, cell: number): Promise<string> {
  const [, , W, H] = svg.getAttribute('viewBox')!.split(' ').map(Number), w = Math.round(W / cell), h = Math.round(H / cell);
  const copy = svg.cloneNode(true) as SVGSVGElement, from = [...svg.querySelectorAll('*')], to = [...copy.querySelectorAll('*')];
  // Leave out what stays a drawing, and what the page hides.
  from.forEach((e, i) => { if (e.matches(LIVE) || (!e.closest('defs') && getComputedStyle(e).display === 'none')) to[i].replaceWith(); });
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h));
  copy.setAttribute('preserveAspectRatio', 'none'); copy.setAttribute('shape-rendering', 'crispEdges'); copy.style.color = color;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h), d = data.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, k = BAYER[(y % 4) * 4 + (x % 4)] * 256;
    d[i] = STEP[k + d[i]]; d[i + 1] = STEP[k + d[i + 1]]; d[i + 2] = STEP[k + d[i + 2]]; d[i + 3] = FADE[k + d[i + 3]];
  }
  g.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

/**
 * Shows a vector scene as pixel art. The picture is worked out once for each scene and colour and then kept, so it costs
 * less than the drawing it replaces; only the parts that move are still drawn as vectors. If it can't be made, the drawing shows.
 *
 * It is an <img>, never a <canvas>: the browser gives every canvas a layer of its own, and the graphics card then has to blend
 * a window-sized layer, and another for whatever lies over it, on every frame (0.3.67 did, and lost many frames on large screens).
 */
export function Pixelated({ name, className = '', fit = 'ground', cell = 4, children }: { name: string; className?: string; /** Fills its box and stands on the bottom edge, or is centred in it, or shows whole from the top edge. */ fit?: 'ground' | 'middle' | 'top'; /** Drawing units to one pixel. A scene is 900 units high, so a pixel is about 5 on a full HD screen. */ cell?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<HTMLImageElement>(null), shown = useRef(''), [state, setState] = useState<'wait' | 'done' | 'still' | 'plain'>('wait');
  // Runs after every render: the light of a scene can change with the mode or the page's own colour.
  useEffect(() => {
    let off = false;
    const run = () => {
      const svg = box.current?.querySelector('svg'); if (!svg || off) return;
      const color = getComputedStyle(svg).color, key = `${name}|${color}`; if (shown.current === key) return;
      const show = (url: string) => { const v = view.current; if (!v || off) return; v.src = url; shown.current = key; setState(svg.querySelector(LIVE) ? 'done' : 'still'); };
      const had = made.get(key); if (had) { show(had); return; }
      make(svg, color, cell).then((c) => { made.set(key, c); show(c); }).catch(() => { if (!off) setState('plain'); });
    };
    run(); const later = setTimeout(run, 650); // after a colour has finished fading
    return () => { off = true; clearTimeout(later); };
  });
  return <div ref={box} className={`pixelated ${state} ${fit} ${className}`} aria-hidden><img ref={view} alt="" decoding="sync" draggable={false} />{children}</div>;
}
