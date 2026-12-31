import { useState } from 'react';
import { DEFAULT_MATCH } from '../../core/config';
import { DEFAULT_LP_CONFIG } from '../../core/scoring/lp';
import { SHORTCUTS } from '../match/fx';
import { pct, usd } from '../format';
import type { EmblemId } from '../art/emblems';
import { Emblem } from '../components/Reward';

/**
 * Academy: Basics (how to play NULL). Short, factual how-to-play lessons built from the live config values,
 * so the numbers shown always match the build. Longer optional lessons remain a later phase.
 */
const LESSONS = ['The match', 'Orders', 'Costs', 'Scoring and LP', 'Trade tiers', 'Market data', 'Shortcuts'] as const;
type Lesson = (typeof LESSONS)[number];
const MARK: Record<Lesson, EmblemId> = { 'The match': 'swords', Orders: 'swap', Costs: 'ingots', 'Scoring and LP': 'trophy', 'Trade tiers': 'gem', 'Market data': 'globe', Shortcuts: 'keys' };

export function BasicsView() {
  const [l, setL] = useState<Lesson>('The match');
  const lp = DEFAULT_LP_CONFIG;
  const ex = DEFAULT_MATCH.execution;
  return (
      <div className="ac-body">
        <nav className="ac-nav">
          {LESSONS.map((x, i) => <button key={x} className={l === x ? 'on' : ''} onClick={() => setL(x)}><span className="mono faint">{String(i + 1).padStart(2, '0')}</span> {x}</button>)}
        </nav>
        <article className="panel pad ac-card ac-rules">
          <Emblem id={MARK[l]} />
          {l === 'The match' && <>
            <h2>The match</h2>
            <p>Every player starts with <b>{usd(DEFAULT_MATCH.startingCapital, 0)}</b> of virtual capital. Paper trading only: no real money, no wallets, no exchange accounts.</p>
            <ol>
              <li><b>Preparation ({DEFAULT_MATCH.prepSeconds} s).</b> Study the market. Trading is locked. Press Ready to skip in local matches.</li>
              <li><b>Live ({DEFAULT_MATCH.matchSeconds / 60} minutes).</b> Two hours of market time replay at {DEFAULT_MATCH.acceleration}× speed. Everyone sees exactly the same prices.</li>
              <li><b>Final minute.</b> The timer turns urgent; the last ten seconds count down. Prices are never altered.</li>
              <li><b>Settlement.</b> Resting orders are cancelled and open positions are valued at the final bid. You are never forced to close early.</li>
            </ol>
            <p>You win by finishing with the best <b>net return</b> (after fees and slippage). In team formats the team score is the average return of its members.</p>
            <p className="faint">Ranked and Boss Battles: you buy, and sell what you hold. Casual, custom lobbies and Personal Trading also let you bet on a fall (Down) and boost a trade 2x, 5x or 10x. A trade can never lose more than you put in, and at most a quarter of your money can be in boosted trades at once.</p>
          </>}
          {l === 'Orders' && <>
            <h2>Orders</h2>
            <dl className="ac-dl">
              <dt>Market</dt><dd>Fills now at the ask (buy) or bid (sell), plus price impact for larger orders. Very large orders may only partly fill.</dd>
              <dt>Limit</dt><dd>Rests until the price reaches your limit, then fills at your limit price as a maker (a share of each tick's volume at most).</dd>
              <dt>Stop-loss</dt><dd>Sells your position when the bid falls to the trigger. Caps how far a trade can run against you.</dd>
              <dt>Take profit</dt><dd>Sells your position when the bid rises to the trigger. A stop-loss and take-profit on the same position cancel each other when one fills.</dd>
            </dl>
            <p>The trade panel starts simple: <b>Buy</b> or <b>Sell</b>, how much (slider or 25% / 50% / Max), a sentence that explains exactly what will happen, and one button. Limit, stop-loss and take-profit orders sit under <b>Advanced options</b>; every player can open it.</p>
            <p className="faint">With advanced options open, tick “Stop-loss” or “Take profit” on a buy to attach them automatically. Your average entry, stops and targets are drawn on the chart, and each coin you own gets a card under “Your coins” with a Close button.</p>
          </>}
          {l === 'Costs' && <>
            <h2>Costs</h2>
            <p>Every trade pays real costs, so churning hurts:</p>
            <ul>
              <li><b>Fees:</b> taker {pct(ex.takerFeeRate, 2)}, maker {pct(ex.makerFeeRate, 2)} of the trade value in synthetic matches; historical matches use the Binance spot schedule (0.10% both).</li>
              <li><b>Spread:</b> you buy at the ask and sell at the bid.</li>
              <li><b>Slippage:</b> bigger orders move the price against you (square-root impact). The order panel estimates it before you trade.</li>
            </ul>
            <p className="faint">Fees and slippage above {pct(lp.executionCosts.freeShareOfCapital, 1)} of starting capital also cost LP.</p>
          </>}
          {l === 'Scoring and LP' && <>
            <h2>Scoring and LP</h2>
            <p>League Points move your rank (Iron to NULL). The breakdown after each match shows every modifier.</p>
            <ul>
              <li><b>Placement:</b> {lp.placement.best > 0 ? '+' : ''}{lp.placement.best} for first down to {lp.placement.worst} for last, by net return.</li>
              <li><b>A loss never earns LP.</b> Positive placement points need a profit (full value from {pct(lp.placement.fullRewardAtReturn, 1)} net return), and a match that ends at a net loss can gain at most {lp.netLossMaxTotal} LP, even after a team win.</li>
              <li><b>Capital preservation:</b> up to +{lp.capitalPreservation.maxPoints} for a profitable match with a small drawdown while actually invested.</li>
              <li><b>Penalties:</b> severe drawdown (beyond {pct(lp.severeDrawdown.threshold, 0)}), single trades losing more than {pct(lp.oversizedLosses.maxLossShareOfCapital, 0)} of capital, and excess execution costs.</li>
              <li><b>Team:</b> {lp.team.best > 0 ? '+' : ''}{lp.team.best} to {lp.team.worst} by team placement (team formats only).</li>
            </ul>
            <p className="faint">Ordinary losing trades are never penalised by themselves, and there is no LP per trade, so trading more never earns more. Balancing values are provisional.</p>
          </>}
          {l === 'Trade tiers' && <>
            <h2>Trade tiers</h2>
            <p>Each closed trade gets a tier for <i>how</i> it was traded. Tiers are feedback only and never award LP.</p>
            <div className="ac-tiers">
              {[['gold', 'Large gain taken with little drawdown along the way.'], ['amethyst', 'Solid gain with good reward for the risk taken.'], ['emerald', 'A profitable trade.'], ['silver', 'Break-even after costs.'], ['crimson', 'A losing trade.']].map(([t, d]) => (
                <div key={t} className="ac-tier"><span className={`tier-chip tier-${t}`}>{t}</span><span>{d}</span></div>
              ))}
            </div>
            <p className="faint">Oversized positions (most of your equity in one trade) cannot rise above emerald.</p>
          </>}
          {l === 'Market data' && <>
            <h2>Market data</h2>
            <p><span className="tag sim">Synthetic practice</span> Generated prices and fictional news. Always available, even offline.</p>
            <p><span className="tag hist">Historical market</span> Genuine Binance spot prices and volumes from a hidden date, revealed after the match. Spreads, liquidity and slippage are estimated because there is no historical order book. Prepare a session once in <b>Settings → Market data</b> (desktop app); it then works offline.</p>
            <p className="faint">The game only ever shows data up to the current moment of the session. Nobody can see the future, bots included.</p>
          </>}
          {l === 'Shortcuts' && <>
            <h2>Keyboard shortcuts</h2>
            <div className="sc-grid">{SHORTCUTS.map(([k, d]) => <div key={k} className="sc-row"><kbd>{k}</kbd><span>{d}</span></div>)}</div>
            <p className="faint">Turn shortcuts off in Settings → Game.</p>
          </>}
          <div className="ac-foot">
            <button className="btn small" disabled={l === LESSONS[0]} onClick={() => setL(LESSONS[LESSONS.indexOf(l) - 1])}>‹ Previous</button>
            <button className="btn small" disabled={l === LESSONS[LESSONS.length - 1]} onClick={() => setL(LESSONS[LESSONS.indexOf(l) + 1])}>Next ›</button>
          </div>
        </article>
      </div>
  );
}
