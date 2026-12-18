import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { MatchView } from '../net/view';
import { price as fmtPrice, signedPct, signedUsd, usd } from '../format';

/** Number that flashes green/red (theme up/down colours) when its value moves. */
export function FlashNum({ value, children, className = '', disabled }: { value: number; children: ReactNode; className?: string; disabled?: boolean }) {
  const prev = useRef(value);
  const [dir, setDir] = useState<'up' | 'down' | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const d = value - prev.current;
    prev.current = value;
    if (disabled || Math.abs(d) < 1e-9) return;
    setDir(d > 0 ? 'up' : 'down');
    setN((k) => k + 1);
  }, [value, disabled]);
  return <span key={n} className={`flash-num ${className} ${dir ? `flash-${dir}` : ''}`}>{children}</span>;
}

/** Small confetti burst (canvas, ~1.6 s) for big wins. Colours follow the trade tier. */
export function Confetti({ fire, colors }: { fire: number; colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!fire) return;
    const c = ref.current;
    if (!c) return;
    const w = (c.width = c.offsetWidth * devicePixelRatio);
    const h = (c.height = c.offsetHeight * devicePixelRatio);
    const ctx = c.getContext('2d')!;
    const parts = Array.from({ length: 110 }, () => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.2, y: h * 0.55, vx: (Math.random() - 0.5) * 14 * devicePixelRatio, vy: (-8 - Math.random() * 12) * devicePixelRatio,
      r: (3 + Math.random() * 4) * devicePixelRatio, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, col: colors[Math.floor(Math.random() * colors.length)],
    }));
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const age = (t - t0) / 1600;
      ctx.clearRect(0, 0, w, h);
      if (age >= 1) return;
      for (const p of parts) {
        p.vy += 0.45 * devicePixelRatio; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.globalAlpha = 1 - age; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [fire]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="confetti" aria-hidden />;
}

type Row = { id: string; name: string; r: number; isPlayer: boolean; tag?: string; sub?: boolean };
const ROW_H = 34;

/** Live leaderboard: rows slide to their new place and show a rank-change badge. */
export function Leaderboard({ rows, reducedMotion, onPick }: { rows: Row[]; reducedMotion?: boolean; /** 0.3.10: watchers click a row to follow that seat. */ onPick?: (id: string) => void }) {
  const prevRank = useRef(new Map<string, number>());
  const [deltas, setDeltas] = useState<Map<string, { d: number; at: number }>>(new Map());
  const order = rows.map((r) => r.id).join('|');
  useLayoutEffect(() => {
    const next = new Map<string, { d: number; at: number }>();
    const now = Date.now();
    rows.forEach((r, i) => {
      const before = prevRank.current.get(r.id);
      if (before !== undefined && before !== i && !r.sub) next.set(r.id, { d: before - i, at: now });
    });
    prevRank.current = new Map(rows.map((r, i) => [r.id, i]));
    if (next.size) {
      setDeltas((old) => new Map([...old, ...next]));
      const t = setTimeout(() => setDeltas((old) => new Map([...old].filter(([, v]) => now - v.at < 0 || v.at !== now))), 2200);
      return () => clearTimeout(t);
    }
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps
  let place = 0;
  return (
    <div className={`lb ${reducedMotion ? 'still' : ''}`} style={{ height: rows.length * ROW_H }}>
      {rows.map((r, i) => {
        if (!r.sub) place++;
        const dl = deltas.get(r.id);
        return (
          <div key={r.id} className={`lb-row ${r.isPlayer ? 'me' : ''} ${r.sub ? 'sub' : ''} ${dl ? (dl.d > 0 ? 'rose' : 'fell') : ''} ${onPick && !r.id.startsWith('team-') ? 'pick' : ''}`} style={{ transform: `translateY(${i * ROW_H}px)` }}
            onClick={onPick && !r.id.startsWith('team-') && !r.isPlayer ? () => onPick(r.id) : undefined} title={onPick && !r.id.startsWith('team-') && !r.isPlayer ? `Follow ${r.name}` : undefined}>
            <span className="mono faint lb-place">{r.sub ? '' : place}</span>
            <span className="nm">{r.name}{r.tag && <span className="tag bot">{r.tag}</span>}</span>
            {dl && <span className={`lb-delta ${dl.d > 0 ? 'up' : 'down'}`}>{dl.d > 0 ? '▲' : '▼'}{Math.abs(dl.d)}</span>}
            <span className={`mono ${r.r > 0 ? 'up' : r.r < 0 ? 'down' : ''}`}>{signedPct(r.r)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** P&L ticker + portfolio allocation strip above the chart. */
export function PnlTicker({ match, onSymbol, reducedMotion }: { match: MatchView; onSymbol: (s: string) => void; reducedMotion?: boolean }) {
  const acct = match.player.account;
  const m = match.market;
  const equity = acct.equity();
  const pos = acct.openPositions().map((p) => {
    const q = m.quote(p.symbol);
    const v = p.quantity * q.bid;
    return { p, v, u: v - p.costBasis, px: q.bid };
  }).sort((a, b) => b.v - a.v);
  const cashShare = equity > 0 ? acct.cash / equity : 1;
  const unreal = pos.reduce((s, x) => s + x.u, 0);
  return (
    <div className="pnl-ticker" data-testid="pnl-ticker">
      <div className="pt-alloc" title={`Cash ${(cashShare * 100).toFixed(0)}%`}>
        <div className="pt-bar">
          <i className="cash" style={{ width: `${Math.max(0, cashShare * 100)}%` }} />
          {pos.map((x, i) => <i key={x.p.symbol} className={`pos c${i % 5}`} style={{ width: `${(x.v / Math.max(1, equity)) * 100}%` }} title={`${x.p.symbol} ${((x.v / equity) * 100).toFixed(0)}%`} />)}
        </div>
        <span className="caps faint">Cash {usd(acct.cash, 0)}</span>
      </div>
      <div className="pt-total">
        <span className="caps faint">Open P&amp;L</span>
        <FlashNum value={unreal} disabled={reducedMotion} className={`mono ${unreal > 0 ? 'up' : unreal < 0 ? 'down' : ''}`}>{signedUsd(unreal)}</FlashNum>
      </div>
      <div className="pt-chips">
        {pos.length === 0 && <span className="faint">No open positions. Press B to buy the selected asset.</span>}
        {pos.map((x, i) => (
          <button key={x.p.symbol} className={`pt-chip c${i % 5}`} onClick={() => onSymbol(x.p.symbol)}>
            <b>{x.p.symbol}</b>
            <span className="mono faint">{fmtPrice(x.px)}</span>
            <FlashNum value={x.u} disabled={reducedMotion} className={`mono ${x.u > 0 ? 'up' : x.u < 0 ? 'down' : ''}`}>{signedUsd(x.u)} ({signedPct(x.u / x.p.costBasis)})</FlashNum>
          </button>
        ))}
      </div>
    </div>
  );
}

export const SHORTCUTS: Array<[string, string]> = [
  ['B', 'Switch to Buy'], ['S', 'Switch to Sell'], ['Enter', 'Submit the order'], ['X', 'Close position in the selected asset'],
  ['1 / 2 / 3', 'Chart timeframe 1m / 5m / 15m'], ['C', 'Candles / line chart'], ['F', 'Favourite the selected asset'], ['/', 'Search assets'],
  ['↑ / ↓', 'Previous / next asset in the list'], ['Q W E', 'Amount 25% / 50% / all (Max)'], ['Esc', 'Clear search / close this panel'], ['?', 'Show or hide shortcuts'],
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal panel shortcuts" onClick={(e) => e.stopPropagation()} data-testid="shortcut-help">
        <h2>Keyboard shortcuts</h2>
        <div className="sc-grid">
          {SHORTCUTS.map(([k, d]) => <div key={k} className="sc-row"><kbd>{k}</kbd><span>{d}</span></div>)}
        </div>
        <p className="faint">Shortcuts never trigger while you type in a field (except Enter and Esc). Turn them off in Settings → Display.</p>
        <button className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
