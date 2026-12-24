import { memo, useEffect, useRef } from 'react';
import type { EntryRule } from '../../core/workshop/strategy';
import { paint } from '../boss/BossFigure';
import { botPixels } from './bots';

/** The colour of each kind of bot, for the bench and its words. */
export const BOT_LOOK: Record<EntryRule['kind'], { color: string }> = {
  momentum: { color: '#b6ff7a' }, dip: { color: '#7fc4f0' }, breakout: { color: '#bf8cf0' }, trend: { color: '#f0c465' }, rocket: { color: '#5fe0a0' },
};

/** A player's bot, sculpted from its rules (art/bots.ts): what it buys picks the character, its greed picks the metal. Never from results. */
export const BotFigure = memo(function BotFigure({ kind, greed = 3, className = '' }: { kind: EntryRule['kind']; greed?: number; className?: string }) {
  const body = useRef<HTMLCanvasElement>(null), glow = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const p = botPixels(kind, greed); if (body.current) paint(body.current, p.body, p.size); if (glow.current) paint(glow.current, p.glow, p.size); }, [kind, greed]);
  return <span className={`bot-fig k-${kind} ${className}`} style={{ color: BOT_LOOK[kind].color }} aria-hidden><span className="bot-top"><canvas ref={body} /><canvas ref={glow} className="bot-glow" /></span></span>;
});
