import type { Px } from './px';

/** Enlarges a small pixel drawing `k` times on a canvas, every pixel the same size. CSS then only shrinks it a little, smoothly. */
export class PixelScreen {
  private small = document.createElement('canvas');
  private s = this.small.getContext('2d')!;
  private data: ImageData;
  private c: CanvasRenderingContext2D;
  constructor(readonly canvas: HTMLCanvasElement, private p: Px, k: number) {
    this.small.width = p.w; this.small.height = p.h;
    if (canvas.width !== p.w * k || canvas.height !== p.h * k) { canvas.width = p.w * k; canvas.height = p.h * k; }
    this.c = canvas.getContext('2d', { alpha: false })!; this.c.imageSmoothingEnabled = false;
    this.data = new ImageData(new Uint8ClampedArray(p.d.buffer as ArrayBuffer), p.w, p.h);
  }
  show() { if (this.canvas.width === this.p.w) this.c.putImageData(this.data, 0, 0); else { this.s.putImageData(this.data, 0, 0); this.c.drawImage(this.small, 0, 0, this.canvas.width, this.canvas.height); } }
}
/** The drawing as a picture address. What stands still is shown as an image: a canvas is blended again by the graphics card on every frame. */
export function pictureOf(p: Px, k: number): string { const c = document.createElement('canvas'); new PixelScreen(c, p, k).show(); return c.toDataURL(); }

/** The player asked for less movement, in Windows or in Settings. */
export const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!document.querySelector('.reduced-motion') || document.documentElement.dataset.motion === 'still';
/** Pictures kept for the next time a screen opens, oldest out first. */
export class Shelf {
  private kept = new Map<string, string>();
  constructor(private most: number) {}
  get(key: string) { return this.kept.get(key); }
  put(key: string, url: string) { if (this.kept.size >= this.most) this.kept.delete(this.kept.keys().next().value!); this.kept.set(key, url); return url; }
}
