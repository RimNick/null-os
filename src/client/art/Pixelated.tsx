import { useEffect, useRef, useState, type ReactNode } from 'react';
import './pixelated.css';

/** What moves, and words, stay drawings of their own on top of the picture. */
const LIVE = "[class^='ar-'], [class^='sc-'], .dk-steam, .scene-cup, text";
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const made = new Map<string, HTMLCanvasElement>();

/** Draws the still part of a scene once, small, with few colours. Soft light becomes a pattern of pixels instead of a smooth fade. */
async function make(svg: SVGSVGElement, color: string, cell: number): Promise<HTMLCanvasElement> {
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
    const i = (y * w + x) * 4, t = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
    // Steps are finer in the dark, where the eye sees them most.
    for (let k = 0; k < 3; k++) { const v = Math.sqrt(d[i + k] / 255) * 30; d[i + k] = Math.min(1, Math.floor(v + t) / 30) ** 2 * 255; }
    d[i + 3] = Math.round((Math.floor((d[i + 3] / 255) * 8 + t) / 8) * 255);
  }
  g.putImageData(data, 0, 0);
  return c;
}

/**
 * Shows a vector scene as pixel art. The picture is worked out once for each scene and colour and then kept, so it costs
 * less than the drawing it replaces; only the parts that move are still drawn as vectors. If it can't be made, the drawing shows.
 */
export function Pixelated({ name, className = '', fit = 'ground', cell = 4, children }: { name: string; className?: string; /** Fills its box and stands on the bottom edge, or is centred in it, or shows whole from the top edge. */ fit?: 'ground' | 'middle' | 'top'; /** Drawing units to one pixel. A scene is 900 units high, so a pixel is about 5 on a full HD screen. */ cell?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<HTMLCanvasElement>(null), shown = useRef(''), [state, setState] = useState<'wait' | 'done' | 'plain'>('wait');
  // Runs after every render: the light of a scene can change with the mode or the page's own colour.
  useEffect(() => {
    let off = false;
    const run = () => {
      const svg = box.current?.querySelector('svg'); if (!svg || off) return;
      const color = getComputedStyle(svg).color, key = `${name}|${color}`; if (shown.current === key) return;
      const show = (c: HTMLCanvasElement) => { const v = view.current; if (!v || off) return; v.width = c.width; v.height = c.height; v.getContext('2d')!.drawImage(c, 0, 0); shown.current = key; setState('done'); };
      const had = made.get(key); if (had) { show(had); return; }
      make(svg, color, cell).then((c) => { made.set(key, c); show(c); }).catch(() => { if (!off) setState('plain'); });
    };
    run(); const later = setTimeout(run, 500); // after a colour has finished fading
    return () => { off = true; clearTimeout(later); };
  });
  return <div ref={box} className={`pixelated ${state} ${fit} ${className}`} aria-hidden><canvas ref={view} />{children}</div>;
}
