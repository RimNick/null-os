import { memo, useEffect, useRef } from 'react';
import type { EntryRule } from '../../core/workshop/strategy';
import { paint } from '../boss/BossFigure';
import { botLayers } from './bots';

/** The colour of each kind of bot, for the bench and its words. */
export const BOT_LOOK: Record<EntryRule['kind'], { color: string }> = {
  momentum: { color: '#baff86' }, dip: { color: '#8fd0ff' }, breakout: { color: '#d9b3ff' }, trend: { color: '#8df0dc' }, rocket: { color: '#ffb56b' },
};

/** A player's bot, drawn from its rules (art/bots.ts): what it buys picks the android, its greed picks the lamps and trim. Never from results. */
export const BotFigure = memo(function BotFigure({ kind, greed = 3, className = '' }: { kind: EntryRule['kind']; greed?: number; className?: string }) {
  const body = useRef<HTMLCanvasElement>(null), head = useRef<HTMLCanvasElement>(null), signal = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const p = botLayers(kind, greed);
    if (body.current) paint(body.current, p.body, p.size);
    if (head.current) paint(head.current, p.head, p.size);
    if (signal.current) paint(signal.current, p.signal, p.size);
  }, [kind, greed]);
  return <span className={`bot-fig k-${kind} ${className}`} style={{ color: greed >= 5 ? '#ffc45e' : BOT_LOOK[kind].color }} aria-hidden><span className="bot-top"><canvas ref={body} /><span className="bot-head"><canvas ref={head} /><canvas ref={signal} className="bot-signal" /></span></span></span>;
});
