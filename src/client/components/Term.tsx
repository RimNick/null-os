import { useRef, useState, type ReactNode } from 'react';

/** Plain-language explanations for trading jargon, shown on hover / focus. */
export const GLOSSARY = {
  equity: 'Everything you have right now: your cash plus what your coins would sell for at the current price.',
  return: 'How much your money has grown or shrunk since the match started, after all costs.',
  cash: 'Money not in any coin. You can use it to buy.',
  spread: 'The gap between the price you can buy at (ask) and the price you can sell at (bid). You pay it each time you trade.',
  slippage: 'Bigger orders move the price against you while they fill. The preview estimates this before you trade.',
  fee: 'A small charge on every trade, a percentage of its value. It is taken from your cash.',
  maker: 'Maker fee: charged when your limit order waits in the market and someone trades against it.',
  taker: 'Taker fee: charged when your order fills straight away at the current price.',
  market: 'Market order: buy or sell straight away at the current price.',
  limit: 'Limit order: only buy at this price or lower (or sell at this price or higher). It waits until the price gets there.',
  stop: 'Stop-loss: automatically sells your coin if the price falls to this level, so a loss cannot keep growing.',
  target: 'Take profit: automatically sells your coin if the price rises to this level, locking in the gain.',
  short: 'A bet that the price falls. If it drops 10%, you win 10%. If it rises 10%, you lose 10%. You can never lose more than you put in.',
  boost: 'Multiplies the result of a trade, wins and losses. At 10x, a 5% move in your favour makes 50%, and a move of about 10% against you loses everything you put in.',
  wiped: 'The price at which a trade has used up everything you put in. It closes there and you get nothing back, but you never owe more.',
  trail: 'Trailing stop: follows the best price at the distance you choose and closes the trade when the price turns back by that much. It never moves the other way.',
  lp: 'League Points. They move your rank up or down after each match. Losing money never earns LP.',
  placement: 'Your place among all players, by return. Best return is 1st.',
  drawdown: 'The biggest drop from a high point while you played. Smaller is safer.',
  avg: 'Average price you paid per coin, including fees.',
  unrealised: 'Profit or loss on coins you still hold. It becomes real when you sell.',
  realised: 'Profit or loss already locked in by selling.',
  volatility: 'How much the price has been jumping around recently.',
  estimated: 'Historical prices are real, but the spread, depth and slippage are estimated because no historical order book exists.',
} as const;
export type TermKey = keyof typeof GLOSSARY;

/**
 * Dotted-underline word with a plain-language tooltip. The tip is positioned with `position: fixed`
 * from the word's on-screen box so panels with overflow clipping never cut it off.
 */
export function Term({ k, children, side = 'top' }: { k: TermKey; children: ReactNode; side?: 'top' | 'bottom' }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = side === 'bottom' || r.top < 120;
    const x = Math.max(150, Math.min(window.innerWidth - 150, r.left + r.width / 2));
    setPos({ x, y: below ? r.bottom + 8 : r.top - 8, below });
  };
  return (
    <span ref={ref} className="term" tabIndex={0} onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)}>
      {children}
      {pos && <span className={`term-tip ${pos.below ? 'bottom' : 'top'}`} role="tooltip" style={{ left: pos.x, top: pos.y }}>{GLOSSARY[k]}</span>}
    </span>
  );
}
