import { useRef } from 'react';
import type { MatchView } from '../net/view';
import type { TradeTier } from '../../core/scoring/tiers';
import { price as fmtPrice, qty as fmtQty, signedUsd, upDown, usd } from '../format';
import { RollNum, useFlip } from './fx';
import type { Earn } from './climb';

/** A position that has just closed. Its card shows the result for a moment before it folds away. */
export type SoldCard = { id: string; symbol: string; pnl: number; ret: number; tier: TradeTier; earn: Earn; avg: number; from: number | null };

/** "Your coins": one card per coin you hold. New cards drop in, sold ones show their result, the rest slide over. */
export function PositionCards({ match, symbol, sold, earning, watching, reducedMotion, onPick, onClose }: {
  match: MatchView; symbol: string; sold: SoldCard[]; earning: Map<string, Earn>; watching: boolean; reducedMotion: boolean; onPick: (s: string) => void; onClose: (s: string) => void;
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
              <div className="pc-top"><b>{c.key}</b><span className="faint pc-name">Sold</span></div>
              <div className="pc-big mono earn-text">{signedUsd(c.sold.pnl)}</div>
              <div className="pc-soldret">{upDown(c.sold.ret)}</div>
            </div>
          );
        }
        const p = c.pos!;
        const v = p.quantity * m.quote(p.symbol).bid;
        const u = v - p.costBasis;
        const r = p.costBasis ? u / p.costBasis : 0;
        const tone = u > 0 ? 'up' : u < 0 ? 'down' : '';
        const prot = acct.openOrders().filter((o) => o.symbol === p.symbol && (o.type === 'stop_loss' || o.type === 'take_profit'));
        const name = m.assets.find((a) => a.symbol === p.symbol)?.name ?? '';
        return (
          <div key={p.symbol} data-flip={p.symbol} data-card={p.symbol} className={`pos-card earn-${earning.get(p.symbol) ?? 'even'} ${tone ? `is-${tone}` : ''} ${p.symbol === symbol ? 'on' : ''}`} onClick={() => onPick(p.symbol)} data-testid="position-card">
            <div className="pc-top"><b>{p.symbol}</b><span className="faint pc-name">{name}</span><span className={`chg-pill ${tone}`}>{upDown(r, 2)}</span></div>
            <RollNum value={u} format={signedUsd} disabled={reducedMotion} className="pc-big mono earn-text" />
            <div className="pc-rows">
              <span className="faint">You hold</span><span className="mono">{fmtQty(p.quantity)}</span>
              <span className="faint">You paid</span><span className="mono">{usd(p.costBasis)}</span>
              <span className="faint">Worth now</span><RollNum value={v} format={usd} disabled={reducedMotion} className="mono" />
            </div>
            {prot.length > 0 && <div className="pc-prot faint">{prot.map((o) => `${o.type === 'stop_loss' ? 'Stop-loss' : 'Take profit'} at ${fmtPrice(o.triggerPrice!)}`).join(' · ')}</div>}
            {!watching && <button className="btn pc-close" disabled={match.phase !== 'live'} onClick={(e) => { e.stopPropagation(); onClose(p.symbol); }} title={`Sell all your ${p.symbol} now (X)`}>Close · sell all</button>}
          </div>
        );
      })}
      {cards.length === 0 && (
        <div className="pos-empty">
          <b>You don't own any coins yet.</b>
          <span className="faint">{match.phase === 'prep' ? 'Look around now. When trading opens, pick a coin on the left and press Buy.' : 'Pick a coin on the left, choose an amount and press Buy. It will show up here.'}</span>
        </div>
      )}
    </div>
  );
}
