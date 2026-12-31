import type { FinishKind } from '../../core/cosmetics/finish-items';
import { DEFAULT_FINISH } from '../../core/cosmetics/finish-items';
import { Px } from '../art/px';
import { lookOf, SIDE, type Scene, type Stage } from './stage';
import { LOSSES as BASE_LOSSES } from './losses';
import { MORE_LOSSES } from './losses-more';
import { WINS as BASE_WINS } from './wins';
import { MORE_WINS } from './wins-more';

const WINS: Record<string, Scene> = { ...BASE_WINS, ...MORE_WINS }, LOSSES: Record<string, Scene> = { ...BASE_LOSSES, ...MORE_LOSSES };
export const sceneOf = (kind: FinishKind, id: string): Scene => (kind === 'win' ? WINS[id] ?? WINS[DEFAULT_FINISH.win] : LOSSES[id] ?? LOSSES[DEFAULT_FINISH.loss]);
export const hasScene = (kind: FinishKind, id: string) => !!(kind === 'win' ? WINS : LOSSES)[id];

/** Where the avatar stands: upper part of a full screen (the title and numbers go below), or the middle of a preview. */
export type Framing = 'screen' | 'preview';
/**
 * The grid for a box of `w` by `h` CSS pixels. Full screen: every pixel of the art covers a whole number of screen pixels and the
 * portrait is about 27% of the height. A preview is drawn at one size and enlarged `k` times, then shrunk to its box.
 */
export function gridFor(w: number, h: number, dpr: number, framing: Framing) {
  w = Math.max(1, w); h = Math.max(1, h);
  if (framing === 'screen') { const cell = Math.max(1, Math.round((Math.min(h * 0.27, w * 0.27) * dpr) / SIDE)), gw = Math.ceil((w * dpr) / cell), gh = Math.ceil((h * dpr) / cell); return { w: gw, h: gh, k: 1, cell, width: (gw * cell) / dpr, height: (gh * cell) / dpr }; }
  const s = SIDE / Math.min(h * 0.4, w * 0.3), gw = Math.round(w * s), gh = Math.round(h * s);
  return { w: gw, h: gh, k: Math.max(1, Math.min(4, Math.ceil((w * dpr) / gw - 0.05))), cell: 1, width: w, height: h };
}
/** One picture area for a scene. It keeps the parts that never change, so a later picture only draws what moves. */
export function stageFor(kind: FinishKind, id: string, code: string, w: number, h: number, framing: Framing) {
  const scene = sceneOf(kind, id), p = new Px(w, h), look = lookOf(code), kept = new Map<string, { px: Px; full: boolean }>(), x = Math.round(w / 2), y = Math.round(h * (framing === 'screen' ? 0.33 : 0.52));
  const paint = (t: number) => {
    const s: Stage = { p, w, h, t, x, y, fy: y + 54, look, keep: (name, draw) => {
      let l = kept.get(name);
      if (!l) { const px = new Px(w, h); draw(px); l = { px, full: px.d.every((v) => v !== 0) }; kept.set(name, l); }
      if (l.full) p.copy(l.px); else { const a = l.px.d, b = p.d; for (let i = 0; i < a.length; i++) if (a[i]) b[i] = a[i]; }
    } };
    p.d.fill(0xff0c0906); scene.draw(s);
    // The title and the numbers are read on the lower half.
    if (framing === 'screen') p.shade(h * 0.49, 0.62);
  };
  return { scene, p, paint };
}
