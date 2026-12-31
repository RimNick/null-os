import { Figures } from '../components/Figures';
import type { CSSProperties } from 'react';
import { canStake, POT_RULES, potOf, STAKES } from '../../core/match/pot';
import type { MatchResult } from '../../core/match/match';
import { signedUsd, usd } from '../format';
import type { MatchView } from '../net/view';
import { boardOrder } from './board';
import './pot.css';

/** Winner Takes All (0.3.52) on screen: choosing the stake, the pot during a match, and what became of it. */
const SEATS = 8;
const range = (stake: number) => ({ least: potOf(stake, 1, SEATS - 1).size, most: potOf(stake, SEATS, 0).size });
export const potRange = (stake: number) => { const r = range(stake); return `${usd(r.least, 0)} against bots only, up to ${usd(r.most, 0)} with eight players`; };
/** Why this player cannot enter, or null. */
export const stakeProblem = (bank: number, stake: number) => (canStake(bank, stake) ? null
  : canStake(bank, STAKES[0]) ? `Your Seasonal Bank has ${usd(bank, 0)}. Pick a smaller stake.`
    : `You need at least ${usd(STAKES[0], 0)} in your Seasonal Bank. Earn it in Ranked or Casual.`);

export function StakePicker({ stake, setStake, bank, className, disabled }: { stake: number; setStake: (s: number) => void; bank: number; className: string; disabled?: boolean }) {
  return (
    <div className={className} role="radiogroup" aria-label="Stake" data-testid="stakes">
      {STAKES.map((s) => <button key={s} role="radio" aria-checked={s === stake} className={s === stake ? 'on' : ''} disabled={disabled || !canStake(bank, s)} title={canStake(bank, s) ? undefined : `Needs ${usd(s, 0)} in your Seasonal Bank`} onClick={() => setStake(s)} data-testid={`stake-${s}`}>{usd(s, 0)}</button>)}
    </div>
  );
}

/** Where you stand for the pot right now. Open trades count: they are closed at the end. */
export function potStatus(match: MatchView): { text: string; good: boolean } | null {
  if (!match.pot) return null;
  const a = match.player.account, need = (match.config.minTrades ?? 0) - a.trades.length - a.openPositions().length;
  if (match.phase === 'prep') return { text: `${usd(match.pot.stake, 0)} from you`, good: false };
  if (need > 0) return { text: `${need} trade${need === 1 ? '' : 's'} to go`, good: false };
  return boardOrder(match)[0].id === match.player.id ? { text: 'yours right now', good: true } : { text: 'only 1st wins', good: false };
}
export function PotStat({ match }: { match: MatchView }) {
  const s = potStatus(match);
  if (!s || !match.pot) return null;
  return (
    <div className={`m-stat big pot-stat ${s.good ? 'good' : ''}`} data-testid="pot" title={`All the money in the match. First place takes it, their own included. Everyone else loses their ${usd(match.pot.stake, 0)} stake. You need ${POT_RULES.minTrades} trades to be able to win.`}>
      <span className="caps">Pot <i>· {s.text}</i></span><span className="mono">{usd(match.pot.size, 0)}</span>
    </div>
  );
}

/** Plain words for the results. */
export function potLine(r: MatchResult): string {
  const p = r.pot!;
  if (p.won) return `You keep your own ${usd(r.player.metrics.finalEquity, 0)} and take ${usd(p.size - r.player.metrics.finalEquity, 0)} from the others.`;
  const short = !r.forfeited && r.player.metrics.completedTrades < POT_RULES.minTrades;
  if (r.midMatch || r.forfeited) return `You left, so your money stays in the pot and your ${usd(p.stake, 0)} stake is gone.`;
  const first = r.competitors.find((c) => c.placement === 1);
  return `${first?.name ?? 'First place'} takes the ${usd(p.size, 0)} pot, with your ${usd(r.player.metrics.finalEquity, 0)} in it. You lose your ${usd(p.stake, 0)} stake.${short ? ` You needed ${POT_RULES.minTrades} trades to be able to win.` : ''}`;
}

/** The last card of the reveal: the stakes slide together, and go to you or away from you. */
export function PotCard({ result: r, on, bankAfter }: { result: MatchResult; on: boolean; bankAfter?: number }) {
  const p = r.pot!, won = p.won;
  return (
    <div className={`rv-card pot-card ${on ? 'in' : ''} ${won ? 'won' : 'gone'}`} data-testid="pot-card">
      <div className="caps">{won ? 'The pot is yours' : 'Your stake is gone'}</div>
      <div className={`rv-big mono ${won ? 'up' : 'down'}`}><Figures text={signedUsd(p.net)} /></div>
      <div className="pot-chips" aria-hidden>{r.competitors.map((c, i) => <i key={c.id} className={c.isPlayer ? 'me' : ''} style={{ '--i': i } as CSSProperties} />)}</div>
      {bankAfter !== undefined && <div className="rv-bank"><span className="caps faint">Season bank</span> <b className={`mono ${bankAfter > 0 ? 'up' : bankAfter < 0 ? 'down' : ''}`}>{signedUsd(bankAfter)}</b></div>}
    </div>
  );
}
