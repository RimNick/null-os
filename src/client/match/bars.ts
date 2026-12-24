/** The bars of the match chart. Flat shapes only: no blur, which is slow at ultrawide sizes. */
export type BarStyle = 'solid' | 'neon' | 'pixel' | 'blocks';
export type BarColors = { up: string; down: string; bg: string };
export type Bar = { x: number; w: number; open: number; close: number; high: number; low: number; up: boolean };

const mixIn = (a: string, b: string, t: number) => {
  if (![a, b].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return t < 0.5 ? a : b;
  const at = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
};

/** One bar, in pixels: `open`, `close`, `high` and `low` are heights on the canvas. */
export function drawBar(ctx: CanvasRenderingContext2D, b: Bar, c: BarColors, style: BarStyle) {
  const col = b.up ? c.up : c.down, top = Math.min(b.open, b.close), h = Math.max(2.5, Math.abs(b.open - b.close)), end = top + h;
  const box = (x: number, y: number, w: number, hh: number, r: number, f: string) => { ctx.fillStyle = f; ctx.beginPath(); ctx.roundRect(x, y, w, hh, Math.min(r, w / 2, hh / 2)); ctx.fill(); };
  const wick = (w: number, f: string) => { ctx.fillStyle = f; ctx.fillRect(b.x - w / 2, b.high, w, Math.max(0, top - b.high)); ctx.fillRect(b.x - w / 2, end, w, Math.max(0, b.low - end)); };
  if (style === 'solid') {
    wick(Math.max(1.5, Math.round(b.w / 7)), col);
    box(b.x - b.w / 2, top, b.w, h, 3, col);
  } else if (style === 'neon') {
    const w = Math.max(3, b.w * 0.62), a0 = ctx.globalAlpha;
    for (const [g, a] of [[0.55, 0.07], [0.35, 0.09], [0.17, 0.14]]) { ctx.globalAlpha = a0 * a; box(b.x - w / 2 - w * g, top - w * g, w * (1 + 2 * g), h + 2 * w * g, w * 2, col); }
    ctx.globalAlpha = a0;
    wick(Math.max(1.2, b.w / 9), col);
    box(b.x - w / 2, top, w, h, w, col);
    if (h > w * 0.7) box(b.x - w * 0.22, top + w * 0.28, w * 0.44, h - w * 0.56, w, mixIn(col, '#ffffff', 0.74));
  } else if (style === 'pixel') {
    const u = Math.max(1, Math.round(b.w / 5)), x0 = Math.round(b.x - u * 2.5), t = Math.round(top), hh = Math.max(u * 2, Math.round(h));
    ctx.fillStyle = mixIn(col, c.bg, 0.45); ctx.fillRect(x0 + u * 2, Math.round(b.high), u, t - Math.round(b.high)); ctx.fillRect(x0 + u * 2, t + hh, u, Math.max(0, Math.round(b.low) - t - hh));
    ctx.fillStyle = col; ctx.fillRect(x0, t, u * 5, hh);
    ctx.fillStyle = mixIn(col, c.bg, 0.42); ctx.fillRect(x0 + u * 4, t, u, hh); ctx.fillRect(x0, t + hh - u, u * 5, u);
    ctx.fillStyle = mixIn(col, '#ffffff', 0.62); ctx.fillRect(x0, t, u, hh - u); ctx.fillRect(x0, t, u * 4, u);
  } else {
    wick(Math.max(1, b.w / 9), mixIn(col, c.bg, 0.35));
    // The body is exact; the gaps between its lights sit on one grid shared by every bar.
    const step = Math.max(4, Math.round(b.w * 0.5)), gap = Math.max(1, Math.round(b.w / 8));
    const x0 = b.x - b.w / 2;
    for (let y0 = Math.floor(top / step) * step; y0 < end; y0 += step) {
      const a = Math.max(top, y0), z = Math.min(end, y0 + step - gap);
      if (z - a < 0.8 && h > step) continue;
      const k = Math.abs((a + z) / 2 - b.open) / Math.max(1, h); // brightest where the price ended up
      box(x0, a, b.w, Math.max(1.5, z - a), 1, mixIn(mixIn(col, c.bg, 0.45), mixIn(col, '#ffffff', 0.25), h > step * 2 ? k : 0.7));
    }
  }
}
