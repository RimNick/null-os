import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CUSTOM_LIMITS, DEFAULT_CUSTOM_RULES, customMatchConfig, type CustomRules } from '../../core/config';
import type { CoinSet } from '../../core/market/assets';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import { usd } from '../format';

export type CustomSetup = CustomRules & { coinSet: CoinSet };

const COIN_SETS: Array<[CoinSet, string, string]> = [
  ['all', 'Every coin', 'The full list'],
  ['majors', 'Majors', 'BTC, ETH and the biggest coins'],
  ['large', 'Large caps', 'Deep, liquid markets'],
  ['small', 'Small caps', 'Thin and jumpy'],
];
const CAPITAL = [1_000, 5_000, 10_000, 50_000, 100_000, 1_000_000];

/**
 * Custom lobby (0.3.6): set your own rules for an unranked local match. Spot only, like every NULL match:
 * leverage and short selling are not offered.
 */
export function CustomLobbyModal(props: { format: MatchFormat; initial?: CustomSetup; multiAsset: boolean; onStart: (r: CustomSetup, multiAsset: boolean) => void; onClose: () => void }) {
  const onCloseRef = props.onClose;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onCloseRef]);
  const [r, setR] = useState<CustomSetup>(props.initial ?? { ...DEFAULT_CUSTOM_RULES, coinSet: 'all' });
  const [multi, setMulti] = useState(props.multiAsset);
  const set = <K extends keyof CustomSetup>(k: K, v: CustomSetup[K]) => setR({ ...r, [k]: v });
  const cfg = customMatchConfig(r);
  const speed = cfg.acceleration;
  return createPortal(
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal panel custom-modal" onClick={(e) => e.stopPropagation()} data-testid="custom-lobby">
        <div className="caps faint">Custom lobby · unranked · {FORMATS[props.format].label}</div>
        <h2>Your rules</h2>
        <p className="dim">No LP, rank or Seasonal Bank changes. Simulated opponents fill the other seats; the market is the practice market.</p>
        <div className="cl-grid">
          <label className="cl-row"><span>Starting cash</span>
            <span className="cl-chips">{CAPITAL.map((c) => <button key={c} className={r.startingCapital === c ? 'on' : ''} onClick={() => set('startingCapital', c)}>{c >= 1e6 ? '$1M' : usd(c, 0)}</button>)}</span>
          </label>
          <label className="cl-row"><span>Match length</span>
            <input type="range" min={CUSTOM_LIMITS.minutes[0]} max={CUSTOM_LIMITS.minutes[1]} step={1} value={r.minutes} onChange={(e) => set('minutes', Number(e.target.value))} aria-label="Match length in minutes" />
            <b className="mono">{r.minutes} min</b>
          </label>
          <label className="cl-row"><span>Market time</span>
            <input type="range" min={CUSTOM_LIMITS.marketHours[0]} max={CUSTOM_LIMITS.marketHours[1]} step={0.5} value={r.marketHours} onChange={(e) => set('marketHours', Number(e.target.value))} aria-label="Market hours" />
            <b className="mono">{r.marketHours} h</b>
          </label>
          <div className="cl-speed faint">Speed: <b className="mono">{speed.toFixed(speed < 10 ? 1 : 0)}×</b> {speed > 40 ? '(very fast)' : speed > 15 ? '(fast)' : speed < 6 ? '(slow and thoughtful)' : ''}</div>
          <label className="cl-row"><span>Preparation</span>
            <input type="range" min={CUSTOM_LIMITS.prep[0]} max={CUSTOM_LIMITS.prep[1]} step={10} value={r.prepSeconds} onChange={(e) => set('prepSeconds', Number(e.target.value))} aria-label="Preparation seconds" />
            <b className="mono">{r.prepSeconds} s</b>
          </label>
          <label className="cl-row"><span>Coins</span>
            <span className="cl-chips">{COIN_SETS.map(([k, l, d]) => <button key={k} className={r.coinSet === k ? 'on' : ''} onClick={() => set('coinSet', k)} title={d}>{l}</button>)}</span>
          </label>
          <label className="cl-row"><span>Other markets</span>
            <span className="cl-chips"><button className={!multi ? 'on' : ''} onClick={() => setMulti(false)}>Crypto only</button><button className={multi ? 'on' : ''} onClick={() => setMulti(true)}>Add stocks, forex and gold</button></span>
          </label>
          <label className="cl-row"><span>News</span>
            <span className="cl-chips">{(['off', 'normal', 'busy'] as const).map((k) => <button key={k} className={r.news === k ? 'on' : ''} onClick={() => set('news', k)}>{k === 'off' ? 'No news' : k === 'normal' ? 'Normal' : 'Busy'}</button>)}</span>
          </label>
          <label className="cl-row"><span>Volatility</span>
            <span className="cl-chips">{(['calm', 'normal', 'wild'] as const).map((k) => <button key={k} className={r.volatility === k ? 'on' : ''} onClick={() => set('volatility', k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</span>
          </label>
          <div className="cl-row"><span>Leverage</span><span className="faint">Not offered: NULL is spot-only paper trading.</span></div>
        </div>
        <div className="cl-actions">
          <button className="btn ghost" onClick={() => setR({ ...DEFAULT_CUSTOM_RULES, coinSet: 'all' })}>Reset</button>
          <span className="pf-fill" />
          <button className="btn" onClick={props.onClose}>Cancel</button>
          <button className="btn primary" onClick={() => props.onStart(r, multi)} data-testid="custom-start">Start custom match</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
