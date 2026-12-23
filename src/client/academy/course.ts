import { createRng } from '../../core/rng';
import type { Candle } from '../../core/market/types';
import type { ChartLevel, ChartMarker } from './CandleChart';

/**
 * Academy course content (0.3.6). "When to buy and sell": twelve lessons that teach reading a chart, finding entries,
 * sizing and protecting a trade, and getting out. Figures are generated, illustrative price paths (labelled so), not
 * real market data. Thresholds are common teaching rules of thumb, not trading advice.
 */
export type Figure = {
  path: Array<[number, number, number?]>; // [candles, drift per candle (fraction), volatility (fraction)]
  seed: string;
  start?: number;
  sma?: boolean; rsi?: boolean; volume?: boolean;
  levels?: (c: Candle[]) => ChartLevel[];
  markers?: (c: Candle[]) => ChartMarker[];
  /** Volume multipliers for specific candle indexes (breakouts). */
  volumeSpikes?: Record<number, number>;
  caption: string;
};
export type Quiz = { q: string; options: string[]; answer: number; why: string };
export type Lesson = { id: string; title: string; minutes: number; intro: string; body: string[]; keyPoints: string[]; figure?: Figure; quiz: Quiz[] };

/** Build illustrative candles from drift/volatility segments (seeded, deterministic). */
export function figureCandles(f: Figure): Candle[] {
  const r = createRng(`academy:${f.seed}`);
  let p = f.start ?? 100;
  const out: Candle[] = [];
  let i = 0;
  for (const [n, drift, vol = 0.006] of f.path) {
    for (let k = 0; k < n; k++, i++) {
      const open = p;
      const close = Math.max(0.01, open * (1 + drift + r.normal() * vol));
      const high = Math.max(open, close) * (1 + Math.abs(r.normal()) * vol * 0.6);
      const low = Math.min(open, close) * (1 - Math.abs(r.normal()) * vol * 0.6);
      const volume = (60 + r.next() * 50 + Math.abs(close - open) / open * 4000) * (f.volumeSpikes?.[i] ?? 1);
      out.push({ time: i * 300_000, open, high, low, close, volume });
      p = close;
    }
  }
  return out;
}

const maxHigh = (c: Candle[], a: number, b: number) => Math.max(...c.slice(a, b).map((x) => x.high));
const minLow = (c: Candle[], a: number, b: number) => Math.min(...c.slice(a, b).map((x) => x.low));
const lowestIdx = (c: Candle[], a: number, b: number) => { let k = a; for (let i = a; i < b; i++) if (c[i].low < c[k].low) k = i; return k; };
const highestIdx = (c: Candle[], a: number, b: number) => { let k = a; for (let i = a; i < b; i++) if (c[i].high > c[k].high) k = i; return k; };

export const COURSE: Lesson[] = [
  {
    id: 'candles', title: 'Reading a candle chart', minutes: 3,
    intro: 'Every decision in NULL starts with the chart. Learn to read one candle, then a row of them.',
    body: [
      'Each **candle** covers one slice of time (one minute, five minutes, an hour). The thick **body** runs from the price at the start of that slice (the **open**) to the price at the end (the **close**). Green means it closed higher than it opened; red means lower.',
      'The thin **wicks** show the highest and lowest prices reached. A long upper wick means buyers pushed up but sellers drove it back down before the close. A long lower wick means the opposite: a dip that was bought.',
      'One candle tells you little. A **row** of them tells a story: are closes getting higher, are the wicks getting longer, is the body shrinking as a move runs out of steam? In NULL you can switch timeframe on the chart; a longer timeframe shows the bigger picture, a shorter one the detail.',
      '**Volume** (bars at the bottom) is how much traded. Moves on heavy volume matter more than moves on thin volume, because more money agreed with them.',
    ],
    keyPoints: ['Body = open to close; wicks = the extremes.', 'Long wicks show rejection.', 'Read rows of candles, not single ones.', 'Heavy volume gives a move more weight.'],
    figure: { seed: 'candles', path: [[18, 0.002], [6, -0.004, 0.009], [16, 0.003]], volume: true, caption: 'Illustrative chart: a rise, a sharp dip on bigger candles, and a recovery.' },
    quiz: [
      { q: 'A candle has a small green body and a very long lower wick. What happened in that time slice?', options: ['Price only went up', 'Price dropped a long way, then buyers pushed it back up to close higher', 'Nobody traded', 'Price closed at its low'], answer: 1, why: 'The long lower wick is the low that was reached; the green body shows it closed above where it opened. The dip was bought.' },
      { q: 'Why does volume matter?', options: ['It does not', 'Moves with more trading behind them are more meaningful', 'High volume always means price goes up', 'Volume shows the spread'], answer: 1, why: 'Volume tells you how much money took part. A breakout on heavy volume is more convincing than one on almost no trading.' },
    ],
  },
  {
    id: 'trends', title: 'Trends', minutes: 4,
    intro: 'The single most useful question before any trade: which way is this market going?',
    body: [
      'An **uptrend** makes **higher highs and higher lows**: each push goes further than the last, and each dip stops above the previous dip. A **downtrend** makes lower highs and lower lows. Anything else is a **range** (sideways).',
      'The **20-candle moving average** (the line on NULL charts and in these lessons) smooths the noise. When it slopes up and price stays above it, the trend is up. When it slopes down with price below, the trend is down. Flat average, price crossing back and forth: no trend.',
      'Trading **with** the trend puts the odds on your side. In an uptrend, dips tend to get bought; in a downtrend, bounces tend to get sold. In Ranked you can only buy, so a downtrend usually means: stay in cash and wait. In Casual you can also press **Down** to bet on the fall.',
      'Trends end. The first warning is a **lower low** in an uptrend (a dip that breaks below the previous dip), or price closing below the average and staying there.',
    ],
    keyPoints: ['Higher highs and higher lows = uptrend.', 'Rising 20 average with price above it = uptrend.', 'Buy dips in uptrends; sit out downtrends.', 'A lower low is the first sign an uptrend is over.'],
    figure: { seed: 'trend2', path: [[10, 0.004], [5, -0.003], [10, 0.005], [5, -0.003], [10, 0.005], [4, -0.002], [8, 0.004]], sma: true,
      markers: (c) => [{ i: highestIdx(c, 5, 14), kind: 'note', label: 'High' }, { i: lowestIdx(c, 12, 20), kind: 'buy', label: 'Higher low' }, { i: highestIdx(c, 20, 30), kind: 'note', label: 'Higher high' }, { i: lowestIdx(c, 28, 36), kind: 'buy', label: 'Higher low' }],
      caption: 'Illustrative uptrend: each dip holds above the last one, and price stays above its rising average.' },
    quiz: [
      { q: 'Price makes a new high, dips, and the dip stops above the previous dip. That is…', options: ['A downtrend', 'An uptrend: higher high and higher low', 'A range', 'A crash'], answer: 1, why: 'Higher highs plus higher lows is the definition of an uptrend.' },
      { q: 'The 20 average is falling and price is below it. In a Ranked match, the usual best move is…', options: ['Buy as much as possible', 'Wait in cash, or only take small, quick trades with tight stops', 'Short sell it', 'Buy because it is cheap now'], answer: 1, why: 'You cannot bet on a fall in Ranked, so a downtrend mostly means patience. "Cheap" can get cheaper.' },
    ],
  },
  {
    id: 'levels', title: 'Support and resistance', minutes: 4,
    intro: 'Prices remember. Levels where the market turned before tend to matter again.',
    body: [
      '**Support** is a price where falling prices stopped and turned up before: buyers were waiting there. **Resistance** is a price where rising prices stopped and turned down: sellers were waiting.',
      'Find them by looking for **swing lows and highs** (turning points) that line up, and round numbers. The more times a level held, and the more volume traded there, the stronger it is.',
      'Levels give you a **plan**. Buying just above support means your stop can sit just below it: if support breaks you were wrong, and the loss is small. Buying right under resistance gives you little room before sellers show up.',
      'When a level **breaks**, it often flips: old resistance becomes new support. A clean break, then a pullback that holds on the old level, is one of the most reliable entries there is.',
    ],
    keyPoints: ['Support = where dips were bought; resistance = where rallies were sold.', 'Buy near support, not under resistance.', 'Put stops just beyond the level that proves you wrong.', 'Broken resistance often becomes support.'],
    figure: { seed: 'range4', path: [[8, 0.004], [6, -0.005], [7, 0.005], [6, -0.005], [7, 0.005], [6, -0.004], [8, 0.006, 0.007]], volume: true,
      levels: (c) => [{ price: maxHigh(c, 0, 40), label: 'Resistance', kind: 'resistance' }, { price: minLow(c, 6, 40), label: 'Support', kind: 'support' }],
      caption: 'Illustrative range: price bounces between support and resistance, then breaks out.' },
    quiz: [
      { q: 'You want to buy. Price is right under a resistance level that has rejected it three times. Best idea?', options: ['Buy now, it is going up', 'Wait for a clean break above resistance (or a dip to support)', 'Buy double', 'Set a stop above resistance'], answer: 1, why: 'Right under strong resistance there is little room to profit and sellers are likely. Waiting for a break or a better price improves the trade.' },
      { q: 'Where does a stop belong if you buy just above support?', options: ['Just below support', 'Far below, at 50% down', 'Just above your entry', 'No stop needed'], answer: 0, why: 'If support breaks, your reason for the trade is gone. A stop just below it keeps the loss small.' },
    ],
  },
  {
    id: 'rsi', title: 'Momentum and RSI', minutes: 4,
    intro: 'How hard is the market pushing? Momentum tells you when a move is hot, and when it is tiring.',
    body: [
      '**RSI** (Relative Strength Index) compares recent up moves to recent down moves on a 0 to 100 scale. Above **70** is called **overbought**: the move has been very strong. Below **30** is **oversold**: selling has been heavy.',
      'Overbought does **not** mean "sell now". In strong trends RSI can stay above 70 for a long time. What it does mean is that a new buy there is late: the easy part of the move is done and a pullback is more likely.',
      'Oversold in an **uptrend** or range often marks a washed-out dip worth buying. Oversold in a **downtrend** is a "falling knife": it can stay oversold while price keeps dropping.',
      '**Divergence**: price makes a higher high but RSI makes a lower high. The push is weakening. It is a warning to tighten stops or take some profit, not a signal on its own.',
    ],
    keyPoints: ['RSI > 70: hot, late to buy. RSI < 30: washed out.', 'Overbought is not a sell signal by itself.', 'Oversold dips in uptrends are opportunities; in downtrends they are traps.', 'Divergence = weakening push.'],
    figure: { seed: 'rsi3', path: [[14, 0.001], [12, 0.008, 0.004], [6, 0.002], [10, -0.006, 0.008]], rsi: true, sma: true, caption: 'Illustrative: a hot rally pushes RSI above 70, then momentum fades and price rolls over.' },
    quiz: [
      { q: 'RSI is 82 after a huge rally. What does that tell you?', options: ['Sell short immediately', 'The move is very strong but a new buy is late; risk of a pullback is higher', 'Price must fall within one candle', 'Nothing at all'], answer: 1, why: 'Overbought describes strength, not timing. It argues against chasing, not for an instant reversal.' },
      { q: 'RSI is 24 and the 20 average is falling steeply. Good time to buy?', options: ['Yes, oversold always bounces', 'Careful: oversold in a downtrend can keep falling', 'Yes, with your whole balance', 'RSI does not work on crypto'], answer: 1, why: 'In a downtrend, oversold can last. Wait for the trend to turn or for a level to hold.' },
    ],
  },
  {
    id: 'volume', title: 'Volume and breakouts', minutes: 4,
    intro: 'Breakouts can start big moves, or trap the people who chased them. Volume helps tell which.',
    body: [
      'A **breakout** is price closing beyond a level it has respected (resistance, a range top, the high of the day). When it works, it often runs fast because everyone who was waiting buys at once.',
      'A **fakeout** pokes through the level, then falls back inside. The people who bought the poke become sellers, which pushes it down harder.',
      'Look for: a **close** beyond the level (not just a wick), **volume well above average** on the breakout candle, and ideally a **retest**: price comes back to the broken level and it holds.',
      'In NULL, big news moves also come with heavy volume and wide spreads. Let the first candle finish before you decide; the spread costs you on both sides.',
    ],
    keyPoints: ['Breakout = a close beyond the level.', 'Real breakouts usually come with heavy volume.', 'A retest that holds is a safer entry than the first candle.', 'Wicks through a level that close back inside are fakeouts.'],
    figure: { seed: 'break2', path: [[10, 0.003], [6, -0.003], [6, 0.003], [6, -0.003], [6, 0.003], [3, 0.012, 0.005], [3, -0.004], [6, 0.007]], volume: true, volumeSpikes: { 37: 3.5, 38: 2.8, 39: 2.2 },
      levels: (c) => [{ price: maxHigh(c, 0, 36), label: 'Range top', kind: 'resistance' }],
      markers: (c) => [{ i: 37, kind: 'buy', label: 'Breakout' }, { i: lowestIdx(c, 40, 44), kind: 'buy', label: 'Retest' }],
      caption: 'Illustrative breakout: a close above the range top on heavy volume, then a retest that holds.' },
    quiz: [
      { q: 'Price wicks above resistance but closes back below it, on low volume. That looks like…', options: ['A confirmed breakout', 'A likely fakeout', 'A trend reversal down', 'Support'], answer: 1, why: 'No close above the level and no volume: the breakout was not accepted.' },
      { q: 'The safest breakout entry is usually…', options: ['The very first tick through the level', 'After a close above it, ideally on a retest that holds', 'Before the breakout, just in case', 'When RSI is 95'], answer: 1, why: 'Waiting for the close and the retest costs a little price but filters out many fakeouts.' },
    ],
  },
  {
    id: 'entries', title: 'When to buy: stacking signals', minutes: 5,
    intro: 'No single signal is enough. Good entries happen where several reasons line up.',
    body: [
      'Before you click Buy, run a four-question checklist: **1. Trend**: is it up (or at least not down)? **2. Location**: am I buying a pullback, near support, or after a confirmed breakout, rather than chasing a candle that already ran? **3. Confirmation**: is there a green candle, a bounce, volume? **4. Room**: is there space to the next resistance, at least twice the distance to my stop?',
      'Three or four "yes" answers: a high-quality setup. One or two: a coin flip, so trade smaller or wait. Zero: do not trade. **Waiting is a position.** In a 15-minute match, the best players often make only a handful of trades.',
      'Wait for the **candle to close** before acting on a signal. Halfway through a candle, a bounce can still turn into a breakdown.',
      'Practise this in **Chart drills**: you see a real or practice chart up to a moment, decide Buy or Wait, and see what happened next. The drill grades your process (did the signals support the choice) separately from the outcome (luck plays a part in every single trade).',
    ],
    keyPoints: ['Trend, location, confirmation, room.', '3 or 4 yes: trade. 1 or 2: smaller or wait. 0: no.', 'Act on closed candles.', 'Waiting is a position.'],
    figure: { seed: 'pullback1', path: [[12, 0.005], [6, -0.004], [3, 0.004], [10, 0.006]], sma: true,
      markers: (c) => [{ i: lowestIdx(c, 12, 19) + 1, kind: 'buy', label: 'Pullback to the average + green close' }],
      levels: (c) => [{ price: minLow(c, 12, 20), label: 'Dip low (stop below)', kind: 'support' }],
      caption: 'Illustrative pullback entry: uptrend, dip to the rising average, a green candle closes, room above.' },
    quiz: [
      { q: 'Trend up, price pulled back to the rising average, a green candle just closed on good volume, and the last high is far above. How many checklist boxes is that?', options: ['One', 'Two', 'All four', 'None'], answer: 2, why: 'Trend (up), location (pullback), confirmation (green close, volume) and room (far to the last high): all four.' },
      { q: 'Price has gone up 9 candles in a row, RSI 80, far above the average. You feel you are missing out. Best move?', options: ['Buy now with everything', 'Wait for a pullback; chasing extended moves is a poor location', 'Sell what you do not have', 'Buy and remove your stop'], answer: 1, why: 'That is FOMO talking. The location is poor (stretched, overbought). Let it come back to you.' },
    ],
  },
  {
    id: 'risk', title: 'Stops and position size', minutes: 5,
    intro: 'How much you buy matters as much as what you buy. This lesson is the one that keeps you in the game.',
    body: [
      'Decide your **stop before you buy**: the price that proves your idea wrong (just below support, or below the last swing low). Not a random percentage.',
      'Then decide how much of your account you are willing to lose if the stop is hit. A common rule is **1% (at most 2%)**. With NULL\'s $10,000 that is $100 to $200 per trade.',
      '**Position size = money at risk ÷ distance to stop.** Example: risk $100, stop 4% below entry. $100 ÷ 0.04 = **$2,500** position. If the stop is only 2% away, you can buy $5,000 for the same $100 risk. Tight, logical stops let you trade bigger safely.',
      'This is why NULL\'s LP system penalises single trades that lose more than a large share of your capital and severe drawdowns: big unprotected bets are how accounts blow up. In the trade panel, open **Advanced options** and tick Stop-loss on your buy to attach the stop automatically.',
    ],
    keyPoints: ['Stop first, then size.', 'Risk 1% (max 2%) of your account per trade.', 'Size = risk ÷ stop distance.', 'Attach the stop when you buy.'],
    figure: { seed: 'risk1', path: [[14, 0.003], [5, -0.003], [12, 0.004]], sma: true,
      levels: (c) => { const e = c[20].close; const s = minLow(c, 14, 20) * 0.997; return [{ price: e, label: 'Entry', kind: 'entry' }, { price: s, label: 'Stop', kind: 'stop' }, { price: e + 2 * (e - s), label: 'Target 2R', kind: 'target' }]; },
      markers: () => [{ i: 20, kind: 'buy', label: 'Buy' }],
      caption: 'Illustrative trade plan: stop under the dip low, target at twice the risk (2R).' },
    quiz: [
      { q: 'Account $10,000, risk 1%, stop 5% below entry. Position size?', options: ['$500', '$1,000', '$2,000', '$10,000'], answer: 2, why: '1% of $10,000 = $100. $100 ÷ 0.05 = $2,000.' },
      { q: 'Where should a stop go?', options: ['Wherever feels comfortable', 'At the price that proves the trade idea wrong, like just below support', 'Exactly 10% below entry, always', 'Stops are for beginners'], answer: 1, why: 'A stop is a statement: "if price gets here, I was wrong". Tie it to the chart, then size the trade to it.' },
    ],
  },
  {
    id: 'profit', title: 'Taking profit', minutes: 4,
    intro: 'A trade is not a win until you sell. Plan the exit before the entry.',
    body: [
      '**Risk-to-reward (R)**: if your stop risks $100, a target that would make $200 is **2R**. Aim for trades where the target is at least 2R away. Then you can be wrong more often than right and still come out ahead: win 40% of 2R trades and you are profitable.',
      'Good targets: the **next resistance**, the previous high, or a round number. If the next resistance is closer than 2R, the trade probably is not worth it.',
      '**Scaling out**: sell part (say half) at the first target, move your stop to your entry price on the rest, and let it run. You lock in profit and keep a free ride on a bigger move.',
      'Signs to take profit early: RSI very overbought **at** resistance, a big upper wick on heavy volume, or the market\'s clock (in NULL\'s final minute, open positions are valued at the bid; there is no bonus for holding).',
    ],
    keyPoints: ['Target at least 2R.', '40% win rate at 2R is profitable.', 'Targets at the next resistance.', 'Scale out and move the stop to break-even.'],
    figure: { seed: 'tp2', path: [[10, 0.001], [14, 0.006], [4, 0.0], [8, -0.004]], rsi: true,
      levels: (c) => [{ price: maxHigh(c, 0, 10) * 1.09, label: 'Prior resistance', kind: 'resistance' }],
      markers: (c) => [{ i: 10, kind: 'buy', label: 'Buy' }, { i: highestIdx(c, 20, 28), kind: 'sell', label: 'Take profit' }],
      caption: 'Illustrative: sell into resistance while RSI is overbought, before momentum fades.' },
    quiz: [
      { q: 'You risk $100 per trade with 2R targets. You win 4 trades out of 10. Result (before fees)?', options: ['−$200', '$0', '+$200', '+$800'], answer: 2, why: '4 × $200 = $800 won, 6 × $100 = $600 lost. Net +$200.' },
      { q: 'Your target is 3R away but there is strong resistance at 1R. What do you do?', options: ['Take the trade anyway', 'Skip it, or plan to take profit at resistance and only trade if that is still at least 2R', 'Remove the stop', 'Buy more'], answer: 1, why: 'The market decides where sellers are, not your spreadsheet. Plan around the resistance.' },
    ],
  },
  {
    id: 'exits', title: 'Exits and trailing stops', minutes: 4,
    intro: 'Let winners run, cut losers short. Trailing stops do the first part for you.',
    body: [
      'A **trailing stop** follows price up. A simple rule: keep your stop just under the **most recent swing low**. Each time the trend makes a higher low, move the stop up to it. You never move a stop down.',
      'Exit when the reason you bought is gone: a **lower low**, two closes **below the 20 average**, or a breakdown through support. Do not wait for it to "come back".',
      'Selling too early is as costly as holding too long. If the trend is intact (higher lows, above the average) and nothing broke, the default is to **hold** and let the trailing stop do its job.',
      'Practise this with **exit drills**: you already own a coin and must decide Hold or Sell.',
    ],
    keyPoints: ['Trail the stop under each new higher low.', 'Never move a stop down.', 'Exit when the reason for the trade breaks.', 'No sell signal? Hold.'],
    figure: { seed: 'trail3', path: [[8, 0.005], [4, -0.003], [8, 0.005], [4, -0.003], [8, 0.005], [4, -0.003], [6, -0.008, 0.008]], sma: true,
      markers: (c) => [{ i: 2, kind: 'buy', label: 'Buy' }, { i: lowestIdx(c, 8, 14), kind: 'note', label: 'Stop up' }, { i: lowestIdx(c, 20, 26), kind: 'note', label: 'Stop up' }, { i: Math.min(c.length - 1, 39), kind: 'sell', label: 'Lower low: out' }],
      caption: 'Illustrative trailing stop: raised under each higher low, then a lower low ends the trade.' },
    quiz: [
      { q: 'The trend makes a new higher low. Your trailing stop should…', options: ['Move up to just under that new low', 'Move down for more room', 'Be removed', 'Stay at the original stop forever'], answer: 0, why: 'Raising the stop to each new higher low locks in more of the move.' },
      { q: 'You are up 6%, the trend is intact and nothing has broken. Best default?', options: ['Sell immediately before it disappears', 'Hold and keep trailing the stop', 'Buy with your whole balance', 'Remove the stop'], answer: 1, why: 'No sell signal means hold. Cutting winners early is the most common way traders keep wins small.' },
    ],
  },
  {
    id: 'news', title: 'News and volatility', minutes: 3,
    intro: 'News moves markets fast. It also widens spreads and shakes out impatient traders.',
    body: [
      'When big news hits, the first candles are chaotic: wide wicks, both directions, and **spreads widen** (you pay more to get in and out). The first move is often partly reversed.',
      'A sensible approach: **let the first candle or two close**. If the move holds (price stays beyond a level on volume), there is often a better, calmer entry. If it fades back, you avoided a trap.',
      'In NULL, the **Market Wire** shows headlines in neutral colours on purpose: it never tells you if news is good or bad. In synthetic matches the headlines are fictional; in historical matches there is no news feed, because we never attach invented stories to real price moves.',
      'Higher volatility means your stop needs more room, so **trade smaller** in fast markets to keep the same dollar risk. This matters most in **Blitz**, where four hours of market fly by in five minutes.',
    ],
    keyPoints: ['Let the first news candle close.', 'Spreads widen in fast markets.', 'Wider stops, smaller size.', 'Market Wire is neutral: judge the price reaction, not the headline.'],
    figure: { seed: 'news1', path: [[16, 0.001, 0.004], [1, 0.03, 0.01], [3, -0.006, 0.014], [12, 0.003, 0.006]], volume: true, volumeSpikes: { 16: 5, 17: 3.5, 18: 2.5 }, caption: 'Illustrative news spike: a big candle, a partial give-back, then a calmer trend.' },
    quiz: [
      { q: 'A headline hits and a coin jumps 4% in one candle. Best first step?', options: ['Buy instantly with a market order', 'Let the candle close and watch whether the move holds', 'Sell everything you own', 'Ignore price, read the headline again'], answer: 1, why: 'The first candle is the noisiest and most expensive (wide spreads). Patience usually gets a better price or saves you from a fake move.' },
      { q: 'The market is twice as volatile as usual. To keep the same dollar risk you should…', options: ['Trade the same size', 'Trade bigger', 'Trade smaller with a wider stop', 'Not use stops'], answer: 2, why: 'Size = risk ÷ stop distance. A wider stop means a smaller position.' },
    ],
  },
  {
    id: 'mind', title: 'Trading psychology', minutes: 3,
    intro: 'Most mistakes are not chart mistakes. They are emotional ones.',
    body: [
      '**FOMO** (fear of missing out): buying because something has already gone up a lot. The fix is the checklist: if location is bad, it is a no.',
      '**Revenge trading**: after a loss, jumping straight back in bigger to "win it back". The fix: after a stop-out, wait for a fresh setup. Losses are a normal cost of trading.',
      '**Overtrading**: every trade in NULL pays fees and spread. Ten mediocre trades cost more than one good one. LP never rewards trading more.',
      '**Moving stops**: lowering your stop because price is near it turns a small loss into a big one. Decide once, respect it.',
      'Keep a **journal**. Personal Trading saves every session with notes; write what you did and why. Patterns show up within a week.',
    ],
    keyPoints: ['FOMO → run the checklist.', 'After a loss, wait for a fresh setup.', 'Fewer, better trades.', 'Never move a stop down.', 'Journal every session.'],
    quiz: [
      { q: 'You just hit your stop on a good setup. What now?', options: ['Immediately buy again, twice as big', 'Accept it as a normal cost, wait for the next good setup', 'Stop using stops', 'Quit the match'], answer: 1, why: 'A good setup that loses is still a good trade. Revenge trading turns one small loss into several.' },
      { q: 'Which of these does NULL\'s LP system reward?', options: ['Making as many trades as possible', 'Net profit with controlled risk', 'Holding the most coins', 'Never selling'], answer: 1, why: 'There is no LP per trade. Placement by net return, plus capital preservation, minus penalties for severe drawdown and oversized losses.' },
    ],
  },
  {
    id: 'plan', title: 'Your trading plan', minutes: 3,
    intro: 'Put it together: a short plan you follow every match.',
    body: [
      '**Before the match (preparation phase):** scan for coins in clear uptrends (rising average) and mark their support and resistance. Pick two or three to watch. Use the favourites star.',
      '**Entry:** only when the four-question checklist says three or four yes. Decide stop and target first. Size so the stop costs 1% to 2%.',
      '**Managing:** trail your stop under higher lows. Take partial profit at the first target. Exit when the trend breaks.',
      '**After the match:** read the Coach review. Which trades followed the plan? Which did not? Write one thing to do differently next time.',
      'Then practise: **Chart drills** for decisions, **Personal Trading** (pause any time) for whole sessions, and ranked when you are ready.',
    ],
    keyPoints: ['Prepare a short watch-list.', 'Checklist, then stop, then size.', 'Trail, scale out, exit on breaks.', 'Review with the Coach after every match.'],
    quiz: [
      { q: 'What should you decide BEFORE clicking Buy?', options: ['Only the coin', 'Entry reason, stop, target and size', 'Nothing, decide later', 'How you will spend the profit'], answer: 1, why: 'A trade without a stop and target is a hope, not a plan.' },
      { q: 'What is the best use of the preparation phase?', options: ['Wait for live trading', 'Build a short watch-list of trending coins and mark their levels', 'Buy as early as possible', 'Change the theme'], answer: 1, why: 'Trading is locked during preparation; it is the time to plan so the live minutes are for executing.' },
    ],
  },
];

export const COURSE_INDEX = Object.fromEntries(COURSE.map((l, i) => [l.id, i])) as Record<string, number>;
export const lessonByTitle = (title: string) => COURSE.find((l) => l.title === title || l.title.startsWith(title));
