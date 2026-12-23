import type { FinishKind } from '../../core/cosmetics/finish-items';
import { DEFAULT_FINISH } from '../../core/cosmetics/finish-items';
import { faceOf, type Scene } from './engine';
import { CHEST_LOSSES, CHEST_WINS } from './chest-scenes';
import { LOSSES as BASE_LOSSES } from './losses';
import { WINS as BASE_WINS } from './wins';

const WINS: Record<string, Scene> = { ...BASE_WINS, ...CHEST_WINS }, LOSSES: Record<string, Scene> = { ...BASE_LOSSES, ...CHEST_LOSSES };

export const sceneOf = (kind: FinishKind, id: string): Scene => (kind === 'win' ? WINS[id] ?? WINS[DEFAULT_FINISH.win] : LOSSES[id] ?? LOSSES[DEFAULT_FINISH.loss]);
export const hasScene = (kind: FinishKind, id: string) => !!(kind === 'win' ? WINS : LOSSES)[id];

/** Where the avatar stands: upper part of a full screen (the title and numbers go below), or the middle of a preview. */
export type Framing = 'screen' | 'preview';
export function paint(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, kind: FinishKind, id: string, code: string, framing: Framing) {
  const S = framing === 'screen' ? Math.min(h * 0.27, w * 0.2) : Math.min(h * 0.4, w * 0.3);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  sceneOf(kind, id).draw({ c: ctx, w, h, t, x: w / 2, y: h * (framing === 'screen' ? 0.33 : 0.52), S, face: faceOf(code) });
  ctx.restore();
}
