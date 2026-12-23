import type { FillReason, Position } from '../../core/trading/types';
import type { ChartMarker } from './Chart';

/** Words for trades that can go either way (0.3.40), in one place so every screen says the same thing. */

/** "Down 5x", "Down", "Up 10x", or nothing for a plain buy. */
export const positionTag = (p: Pick<Position, 'short' | 'boost'>) => (p.short || p.boost ? `${p.short ? 'Down' : 'Up'}${p.boost ? ` ${p.boost}x` : ''}` : '');

const CLOSED: Partial<Record<FillReason, string>> = { stop_loss: 'Stop-loss', take_profit: 'Target', trailing_stop: 'Trailing stop', wiped: 'Wiped out', settlement: 'Match end' };
type Marked = Pick<ChartMarker, 'kind' | 'reason' | 'short'>;
export const fillLabel = (m: Marked) => (m.kind === 'entry' ? (m.short ? 'Bet down' : 'Bought') : CLOSED[m.reason] ?? (m.short ? 'Closed' : 'Sold'));
/** One or two letters inside a chart marker. */
export const fillMark = (m: Marked) => (m.kind === 'entry' ? (m.short ? 'D' : 'B') : ({ stop_loss: 'SL', take_profit: 'TP', trailing_stop: 'TS', wiped: '✕' } as Partial<Record<FillReason, string>>)[m.reason] ?? (m.short ? 'C' : 'S'));

/** "How it closed" in the trade lists. */
export const CLOSED_BY: Record<FillReason, string> = { order: 'You closed it', stop_loss: 'Stop-loss', take_profit: 'Take profit', trailing_stop: 'Trailing stop', wiped: 'Wiped out', settlement: 'Match end' };
export const ORDER_NAME: Record<string, string> = { market: 'Market', limit: 'Limit', stop_loss: 'Stop-loss', take_profit: 'Take profit', trailing_stop: 'Trailing stop' };
