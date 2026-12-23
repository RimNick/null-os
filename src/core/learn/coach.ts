import type { Candle } from '../market/types';
import type { CompletedTrade } from '../trading/types';
import type { PerformanceMetrics } from '../scoring/metrics';
import { entrySignals, type DrillSignal } from './drills';

/**
 * Coach (0.3.6): a rule-based review of a finished match. It reads each closed trade against the same signals the
 * Academy teaches (using only candles up to the moment of entry), then turns the match's numbers into a few plain
 * strengths, things to work on, and the lessons and drills that fit. It runs after settlement, on data every player
 * could already see by then. It is a coach, not a judge: notes are suggestions, never scores or LP.
 */
export type CoachTrade = {
  trade: CompletedTrade;
  entryIndex: number;
  exitIndex: number;
  signals: DrillSignal[];
  score: number;
  quality: 'strong' | 'ok' | 'weak';
  notes: string[];
};
export type CoachNote = { title: string; detail: string; lesson?: string };
export type CoachReport = {
  grade: 'A' | 'B' | 'C' | 'D';
  headline: string;
  strengths: CoachNote[];
  improve: CoachNote[];
  trades: CoachTrade[];
  best: CoachTrade | null;
  worst: CoachTrade | null;
  nextSteps: string[];
};

export type CoachInput = {
  trades: CompletedTrade[];
  metrics: PerformanceMetrics;
  candlesFor: (symbol: string) => Candle[];
  /** The session's biggest gainer, if the player did not trade it. */
  missedMover?: { symbol: string; change: number } | null;
};

const idxAt = (c: Candle[], t: number) => { let k = 0; for (let i = 0; i < c.length; i++) if (c[i].time <= t) k = i; return k; };
const p = (x: number, d = 1) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(d)}%`;
const usd = (x: number) => '$' + Math.round(x).toLocaleString('en-US');

export function buildCoach(input: CoachInput): CoachReport {
  const { metrics: m, trades } = input;
  const cap = m.startingCapital;
  const ct: CoachTrade[] = trades.map((t) => {
    const c = input.candlesFor(t.symbol);
    const ei = Math.max(0, idxAt(c, t.openedTime) - 1); // the last closed candle before the entry
    const xi = idxAt(c, t.closedTime);
    const signals = c.length > 25 && ei >= 20 ? entrySignals(c, ei) : [];
    const dir = t.short ? -1 : 1; // what supports a buy argues against a bet on a fall
    const score = signals.reduce((a, s) => a + s.lean, 0) * dir;
    const notes: string[] = [];
    const givenBack = t.maxFavourable - t.netReturn;
    if (score >= 2) notes.push(t.short ? 'Good entry: the chart supported a fall here.' : 'Good entry: the chart supported buying here.');
    else if (score <= -1) notes.push(`Weak entry: ${signals.filter((s) => s.lean * dir < 0).map((s) => s.label.toLowerCase()).join(', ')}.`);
    if (t.netPnl > 0 && givenBack > 0.02 && t.maxFavourable > 0.03) notes.push(`It was up ${p(t.maxFavourable)} at best and you kept ${p(t.netReturn)}. A trailing stop would have kept more.`);
    if (t.netPnl < 0 && !t.usedProtectiveOrder && -t.netPnl > cap * 0.015) notes.push(`Lost ${((-t.netPnl / cap) * 100).toFixed(1)}% of your capital with no stop attached. Decide the stop before you open a trade.`);
    if (t.closedBy === 'wiped') notes.push(`Wiped out${t.boost ? ` at ${t.boost}x` : ''}: the price moved far enough against you to use up the whole stake. A lower boost or a stop leaves you something to trade with.`);
    if (t.peakExposure > 0.6) notes.push(`${Math.round(t.peakExposure * 100)}% of your equity in one coin. Size from your stop: risk 1 to 2% per trade.`);
    if (t.netPnl < 0 && t.maxAdverse < -0.06) notes.push(`It went ${p(t.maxAdverse)} against you before you got out. Exit when the reason for the trade breaks.`);
    if (t.netPnl > 0 && t.netReturn > 0.01 && t.maxAdverse > -0.01) notes.push('Clean trade: in profit almost from the start.');
    return { trade: t, entryIndex: ei, exitIndex: xi, signals, score, quality: score >= 2 ? 'strong' : score <= -1 ? 'weak' : 'ok', notes };
  });

  const strengths: CoachNote[] = [];
  const improve: CoachNote[] = [];
  const n = trades.length;
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const avgWin = wins.length ? wins.reduce((a, t) => a + t.netPnl, 0) / wins.length : 0;
  const avgLoss = losses.length ? -losses.reduce((a, t) => a + t.netPnl, 0) / losses.length : 0;
  const strong = ct.filter((x) => x.quality === 'strong').length;
  const weak = ct.filter((x) => x.quality === 'weak').length;

  if (m.netReturn > 0) strengths.push({ title: 'Finished in profit', detail: `Net ${p(m.netReturn, 2)} after all costs.` });
  if (n === 0) {
    improve.push(m.avgExposure > 0.05
      ? { title: 'Nothing closed', detail: 'You held positions but never closed a trade, so there is little to review. Plan an exit (stop and target) with every buy.', lesson: 'Taking profit' }
      : { title: 'No trades', detail: 'Waiting is fine when nothing sets up, but a whole match in cash cannot win. Use the preparation phase to pick two or three trending coins to watch.', lesson: 'Your trading plan' });
  }
  if (n > 0 && strong / n >= 0.5) strengths.push({ title: 'Picky entries', detail: `${strong} of ${n} entries lined up with the trend and a good location. That is the habit that wins over time.` });
  if (n > 0 && weak / n >= 0.4) improve.push({ title: 'Entries against the chart', detail: `${weak} of ${n} entries had more signals against buying than for it (falling trend, stretched price or resistance overhead). Run the four-question checklist first.`, lesson: 'When to buy: stacking signals' });
  if (wins.length && losses.length && avgWin >= 1.5 * avgLoss) strengths.push({ title: 'Winners bigger than losers', detail: `Average win ${usd(avgWin)} vs average loss ${usd(avgLoss)}. You can be wrong often and still come out ahead.` });
  if (wins.length && losses.length && avgLoss > 1.3 * avgWin) improve.push({ title: 'Losers bigger than winners', detail: `Average loss ${usd(avgLoss)} vs average win ${usd(avgWin)}. Cut losers at the stop and give winners room (aim for 2R).`, lesson: 'Taking profit' });
  if (m.protectedTradeShare !== null && m.protectedTradeShare >= 0.6) strengths.push({ title: 'Protected trades', detail: `${Math.round(m.protectedTradeShare * 100)}% of trades had a stop or target attached.` });
  else if (n >= 2 && (m.protectedTradeShare ?? 0) < 0.3) improve.push({ title: 'Use stops', detail: 'Most trades had no protective order. Tick Stop-loss under Advanced options when you buy, placed below support.', lesson: 'Stops and position size' });
  if (m.executionCostPct > 0.008) improve.push({ title: 'Costs added up', detail: `Fees and slippage cost ${(m.executionCostPct * 100).toFixed(2)}% of your capital over ${n} trades. Fewer, better trades keep more.`, lesson: 'Trading psychology' });
  else if (n >= 2) strengths.push({ title: 'Low costs', detail: `Fees and slippage were only ${(m.executionCostPct * 100).toFixed(2)}% of capital.` });
  if (m.maxDrawdown > 0.08) improve.push({ title: 'Deep drawdown', detail: `Your account fell ${(m.maxDrawdown * 100).toFixed(1)}% from its high at one point. Smaller positions and firm stops keep the dips shallow.`, lesson: 'Stops and position size' });
  else if (m.maxDrawdown < 0.02 && m.avgExposure > 0.15) strengths.push({ title: 'Steady account', detail: `Biggest dip only ${(m.maxDrawdown * 100).toFixed(1)}% while you were invested.` });
  if (m.maxExposure > 0.9 && n > 0) improve.push({ title: 'All-in positions', detail: 'At times nearly all your equity sat in positions. Size each trade from its stop instead.', lesson: 'Stops and position size' });
  const gaveBack = ct.filter((x) => x.trade.netPnl > 0 && x.trade.maxFavourable - x.trade.netReturn > 0.02 && x.trade.maxFavourable > 0.03).length;
  if (gaveBack >= 1) improve.push({ title: 'Gave back profits', detail: `${gaveBack} winning ${gaveBack === 1 ? 'trade was' : 'trades were'} well up at one point and closed with much less. Trail your stop under each higher low.`, lesson: 'Exits and trailing stops' });
  if (input.missedMover && input.missedMover.change > 0.04) improve.push({ title: `Missed ${input.missedMover.symbol}`, detail: `${input.missedMover.symbol} gained ${p(input.missedMover.change)} this session. Scan the market list for coins with a rising average during preparation.`, lesson: 'Trends' });

  const scored = ct.slice().sort((a, b) => b.trade.netPnl - a.trade.netPnl);
  const best = scored.length && scored[0].trade.netPnl > 0 ? scored[0] : null;
  const worst = scored.length && scored[scored.length - 1].trade.netPnl < 0 ? scored[scored.length - 1] : null;

  let points = 0;
  points += m.netReturn > 0 ? 2 : m.netReturn > -0.01 ? 1 : 0;
  points += n ? (strong / n >= 0.5 ? 2 : weak / n < 0.4 ? 1 : 0) : 0;
  points += m.maxDrawdown < 0.05 ? 1 : 0;
  points += (m.protectedTradeShare ?? 0) >= 0.5 ? 1 : 0;
  const grade: CoachReport['grade'] = points >= 5 ? 'A' : points >= 4 ? 'B' : points >= 2 ? 'C' : 'D';
  const headline = n === 0 ? 'A quiet match. Next time, find one good setup and take it.'
    : grade === 'A' ? 'Disciplined trading. Keep doing exactly this.'
    : grade === 'B' ? 'Solid match with one or two habits to tighten.'
    : grade === 'C' ? 'Some good moments. A few changes would make a big difference.'
    : 'A tough one. Focus on the first thing below and the rest follows.';

  const lessons = Array.from(new Set(improve.map((x) => x.lesson).filter((x): x is string => !!x)));
  const nextSteps = [
    ...(improve[0] ? [`Next match, focus on one thing: ${improve[0].title.charAt(0).toLowerCase()}${improve[0].title.slice(1)}.`] : []),
    ...lessons.slice(0, 2).map((l) => `Read “${l}” in the Academy.`),
    weak > 0 || n === 0 ? 'Play 10 entry drills to practise when to buy.' : 'Play 10 exit drills to practise holding winners and cutting losers.',
  ];
  return { grade, headline, strengths: strengths.slice(0, 4), improve: improve.slice(0, 4), trades: ct, best, worst, nextSteps };
}
