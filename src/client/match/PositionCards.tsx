import { useRef } from 'react';
import type { MatchView } from '../net/view';
import type { TradeTier } from '../../core/scoring/tiers';
import type { Rarity } from '../../core/scoring/rarity';
import { price as fmtPrice, qty as fmtQty, signedPct, signedUsd, upDown, usd } from '../format';
import { RollNum, useFlip } from './fx';
import type { Earn } from './climb';
import { trailOf, trailSteps } from './actions';
import { positionTag } from './tradeWords';
import { Coin } from '../components/Coin';
import { Empty } from '../components/Empty';
import { Term } from '../components/Term';

/** A position that has just closed. Its card shows the result for a moment before it folds away. */
export type SoldCard = { id: string; symbol: string; pnl: number; ret: number; tier: TradeTier; earn: Earn; avg: number; from: number | null; wiped?: boolean; tag?: string; rarity?: Rarity };

/** Exits on the card's last line, as the chart names them. */
const SHORT_NAME: Record<string, string> = { stop_loss: 'Stop', take_profit: 'Target', trailing_stop: 'Trail' };

/** One-tap trades offered on each card (see actions.ts). */
export type CardActions = { onShare: (s: string, share: number) => void; onFlip: (s: string) => void; onTrail: (s: string, pct: number | null) => void };

/** "Your coins": one card per coin you hold. New cards drop in, sold ones show their result, the rest slide over. */
export function PositionCards({ match, symbol, sold, earning, watching, reducedMotion, onPick, actions }: {
  match: MatchView; symbol: string; sold: SoldCard[]; earning: Map<string, Earn>; watching: boolean; reducedMotion: boolean; onPick: (s: string) => void; actions: CardActions;
}) {
  const m = match.market;
  const acct = match.player.account;
  const box = useRef<HTMLDivElement>(null);
  const places = useRef<string[]>([]);
  const held = acct.openPositions();
  const cards: Array<{ key: string; pos?: (typeof held)[number]; sold?: SoldCard }> = held.map((p) => ({ key: p.symbol, pos: p }));
  // A sold card keeps the place it had, unless that coin was bought again straight away.
  for (const s of sold) {
    if (cards.some((c) => c.key === s.symbol)) continue;
    const at = places.current.indexOf(s.symbol);
    cards.splice(at < 0 ? cards.length : at, 0, { key: s.symbol, sold: s });
  }
  places.current = cards.map((c) => c.key);
  useFlip(box, places.current.join('|'), reducedMotion);

  return (
    <div className="pos-cards" data-testid="position-cards" ref={box}>
      {cards.map((c) => {
        if (c.sold) {
          return (
            <div key={`sold-${c.sold.id}`} data-flip={c.key} data-card={c.key} className={`pos-card sold earn-${c.sold.earn}`} data-testid="sold-card">
              <div className="pc-top"><Coin symbol={c.key} size={26} /><b>{c.key}</b><span className="faint pc-name">{c.sold.wiped ? 'Wiped out' : 'Closed'}</span></div>
              <div className="pc-big mono earn-text">{signedUsd(c.sold.pnl)}</div>
              <div className="pc-soldret">{c.sold.tag ? `${c.sold.tag} · ${signedPct(c.sold.ret, 1)}` : upDown(c.sold.ret)}</div>
            </div>
          );
        }
        const p = c.pos!;
        const v = acct.valueOf(p);
        const u = v - p.costBasis;
        const tag = positionTag(p), wipe = acct.wipePrice(p), px = acct.closePrice(p);
        const trail = trailOf(match, p.symbol);
        const r = p.costBasis ? u / p.costBasis : 0;
        const tone = u > 0 ? 'up' : u < 0 ? 'down' : '';
        const prot = acct.openOrders().filter((o) => o.symbol === p.symbol && (o.type === 'stop_loss' || o.type === 'take_profit' || o.type === 'trailing_stop'));
        const name = m.assets.find((a) => a.symbol === p.symbol)?.name ?? '';
        return (
          <div key={p.symbol} data-flip={p.symbol} data-card={p.symbol} className={`pos-card earn-${earning.get(p.symbol) ?? 'even'} ${tone ? `is-${tone}` : ''} ${p.symbol === symbol ? 'on' : ''}`} onClick={() => onPick(p.symbol)} data-testid="position-card">
            <div className="pc-top">
              <Coin symbol={p.symbol} size={34} />
              <span className="pc-id"><b>{p.symbol}{tag ? <span className={`pc-tag ${p.short ? 'down' : 'up'}`} data-testid="position-tag">{tag}</span> : null}</b><span className="faint pc-name">{name}</span></span>
              <span className="pc-now"><RollNum value={u} format={signedUsd} disabled={reducedMotion} className="pc-big mono earn-text" /><span className={`pc-ret mono ${tone}`}>{tag ? signedPct(r, 1) : upDown(r, 2)}</span></span>
            </div>
            <div className="pc-rows">
              <div><span className="faint">{tag ? 'Put in' : 'Paid'}</span><span className="mono">{usd(p.costBasis)}</span></div>
              <div><span className="faint">Worth now</span><RollNum value={v} format={usd} disabled={reducedMotion} className="mono" /></div>
              {wipe !== null
                ? <div><span className="faint"><Term k="wiped">Wiped out</Term></span><span className={`mono ${Math.abs(wipe / px - 1) < 0.03 ? 'down' : ''}`} title={`${signedPct(wipe / px - 1)} from here`}>{fmtPrice(wipe)}</span></div>
                : <div><span className="faint">You hold</span><span className="mono">{fmtQty(p.quantity)}</span></div>}
            </div>
            {!watching && (
              <div className="pc-acts" onClick={(e) => e.stopPropagation()}>
                <button className="btn pc-close" disabled={match.phase !== 'live'} onClick={() => actions.onShare(p.symbol, 1)} title={`Close your whole ${p.symbol} trade now (X)`} data-testid="card-close">{tag ? 'Close all' : 'Sell all'}</button>
                <button className="btn pc-close" disabled={match.phase !== 'live'} onClick={() => actions.onShare(p.symbol, 0.5)} title="Close half of it now (H)" data-testid="card-half">Half</button>
                {match.rules.short && <button className="btn pc-flip" disabled={match.phase !== 'live'} onClick={() => actions.onFlip(p.symbol)} title={`Close it and bet on a ${p.short ? 'rise' : 'fall'} instead (R)`} data-testid="card-flip">Flip {p.short ? '↑' : '↓'}</button>}
              </div>
            )}
            {!watching && match.trailing && (
              <div className="pc-trail" onClick={(e) => e.stopPropagation()}>
                <span className="faint"><Term k="trail">Trail</Term></span>
                <div className="seg" role="radiogroup" aria-label={`Trailing stop on ${p.symbol}`}>
                  <button role="radio" aria-checked={!trail} className={trail ? '' : 'on'} disabled={match.phase !== 'live'} onClick={() => trail && actions.onTrail(p.symbol, null)}>Off</button>
                  {[...new Set([...trailSteps(p), ...(trail ? [trail.trailPct!] : [])])].sort((a, b) => a - b).map((t) => <button key={t} role="radio" aria-checked={trail?.trailPct === t} className={trail?.trailPct === t ? 'on' : ''} disabled={match.phase !== 'live'} onClick={() => actions.onTrail(p.symbol, t)} data-testid={`trail-${t}`}>{+(t * 100).toFixed(1)}%</button>)}
                </div>
              </div>
            )}
            {prot.length > 0 && <div className="pc-prot faint">{prot.map((o) => `${SHORT_NAME[o.type]} ${fmtPrice(o.triggerPrice!)}`).join(' · ')}</div>}
          </div>
        );
      })}
      {cards.length === 0 && (
        <Empty icon="collection" title="No open trades yet">{match.phase === 'prep' ? 'Look around now. When trading opens, pick a coin on the left and make your first trade.' : 'Pick a coin on the left, choose an amount and trade. It shows up here with its profit, live.'}</Empty>
      )}
    </div>
  );
}
