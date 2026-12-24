import { positionTag } from './tradeWords';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Avatar } from '../components/Avatar';
import { setText } from './setText';
import type { MatchView } from '../net/view';
import { price as fmtPrice, signedPct, signedUsd, usd } from '../format';

/**
 * Number that rolls to its new value (0.3.29). The text takes the up/down colour for a moment while it moves.
 * Written straight to the DOM node, so a rolling number does not re-render the match screen every frame.
 */
/** Writes a number one character to a box, so every digit can be as wide as the widest and a climbing number does not jitter (`.num-cells`). */
function putCells(node: HTMLElement, text: string) {
  while (node.childElementCount > text.length) node.lastChild!.remove();
  while (node.childElementCount < text.length) node.append(document.createElement('i'));
  [...text].forEach((c, i) => {
    const el = node.children[i] as HTMLElement;
    if (el.textContent === c) return;
    setText(el, c);
    el.className = c >= '0' && c <= '9' ? 'd' : '';
  });
}

export function RollNum({ value, format, className = '', disabled, cells }: { value: number; format: (v: number) => string; className?: string; disabled?: boolean; /** One box per character; see putCells. */ cells?: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const fmt = useRef(format);
  fmt.current = format;
  useLayoutEffect(() => {
    const node = el.current!;
    const from = shown.current;
    const put = (v: number) => { shown.current = v; const t = fmt.current(v); if (cells) putCells(node, t); else setText(node, t); };
    if (disabled || !Number.isFinite(from) || !Number.isFinite(value) || fmt.current(from) === fmt.current(value)) { put(value); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 380));
      put(k >= 1 ? value : from + (value - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    put(from);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, disabled, cells]);
  return <span ref={el} className={`roll-num ${cells ? 'num-cells' : ''} ${className}`} />;
}

/** Slides children to their new place when the order changes. Children need a `data-flip` key. */
export function useFlip(ref: RefObject<HTMLElement>, order: string, disabled?: boolean) {
  const last = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) { last.current.clear(); return; }
    const next = new Map<string, { x: number; y: number }>();
    for (const c of Array.from(box.children) as HTMLElement[]) {
      const key = c.dataset.flip;
      if (!key) continue;
      const at = { x: c.offsetLeft, y: c.offsetTop };
      next.set(key, at);
      const was = last.current.get(key);
      if (disabled || !was || (was.x === at.x && was.y === at.y)) continue;
      c.animate([{ transform: `translate(${was.x - at.x}px, ${was.y - at.y}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
    last.current = next;
  }, [order, disabled]); // eslint-disable-line react-hooks/exhaustive-deps
}

const centre = (el: Element | null) => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

/**
 * A small token that flies from one place to another on a curve: money into a coin when you buy, the result
 * back to your balance when you sell. Purely decorative; `onLand` runs when it arrives.
 */
export function flyToken(from: Element | null, to: Element | null, text: string, tone: string, onLand?: () => void) {
  const a = centre(from), b = centre(to);
  if (!a || !b) return;
  // Inside .match so the theme and scaled stage apply; coordinates are measured against it.
  const host = document.querySelector('.match');
  if (!host) return;
  const h = host.getBoundingClientRect();
  const scale = h.width / ((host as HTMLElement).offsetWidth || h.width) || 1;
  const at = (p: { x: number; y: number }) => ({ x: (p.x - h.left) / scale, y: (p.y - h.top) / scale });
  const s = at(a), e = at(b);
  const node = document.createElement('div');
  node.className = `fly-token mono ${tone}`;
  node.setAttribute('aria-hidden', 'true');
  node.textContent = text;
  host.appendChild(node);
  const lift = Math.min(150, 50 + Math.hypot(e.x - s.x, e.y - s.y) * 0.16);
  const frames = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const x = s.x + (e.x - s.x) * t, y = s.y + (e.y - s.y) * t - Math.sin(Math.PI * t) * lift;
    const size = t < 0.15 ? 0.6 + (t / 0.15) * 0.4 : t > 0.8 ? 1 - ((t - 0.8) / 0.2) * 0.45 : 1;
    return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${size})`, opacity: t < 0.08 ? t / 0.08 : t > 0.92 ? (1 - t) / 0.08 : 1 };
  });
  const anim = node.animate(frames, { duration: 620, easing: 'cubic-bezier(0.45, 0.05, 0.35, 1)', fill: 'both' });
  const end = () => node.remove();
  anim.onfinish = () => { end(); onLand?.(); };
  anim.oncancel = end;
}

/** One soft pulse on an element (used where a token lands). */
export function pulse(el: Element | null, tone: 'up' | 'down') {
  el?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)', color: `var(--${tone})` }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
}

/** Small confetti burst (canvas, ~2 s) for big wins, from both lower corners. Colours follow the trade tier. */
export function Confetti({ fire, colors }: { fire: number; colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!fire) return;
    const c = ref.current;
    if (!c) return;
    const w = (c.width = c.offsetWidth * devicePixelRatio);
    const h = (c.height = c.offsetHeight * devicePixelRatio);
    const ctx = c.getContext('2d')!;
    const parts = Array.from({ length: 96 }, (_, i) => ({
      x: i % 2 ? w * 0.02 : w * 0.98, y: h * 0.86, vx: (i % 2 ? 1 : -1) * (4 + Math.random() * 15) * devicePixelRatio, vy: (-12 - Math.random() * 14) * devicePixelRatio,
      round: i % 3 === 0, r: (2.5 + Math.random() * 3.5) * devicePixelRatio, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, col: colors[Math.floor(Math.random() * colors.length)],
    }));
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const age = (t - t0) / 2000;
      ctx.clearRect(0, 0, w, h);
      if (age >= 1) return;
      for (const p of parts) {
        p.vy += 0.45 * devicePixelRatio; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.globalAlpha = Math.min(1, (1 - age) * 1.8); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col;
        // Ribbons turn over as they fall; every third piece is a dot.
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.7, 0, Math.PI * 2); ctx.fill(); } else { ctx.scale(1, Math.cos(p.rot * 3)); ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); }
        ctx.restore();
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [fire]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="confetti" aria-hidden />;
}

type Row = { id: string; name: string; r: number; isPlayer: boolean; tag?: string; sub?: boolean; /** Avatar code (0.3.34); team rows have none. */ avatar?: string; /** 0.3.40: the bounty star. */ badge?: ReactNode; /** 0.3.40 Last Trader Standing: knocked out, or next to go. */ state?: 'out' | 'last' };

/** Live leaderboard: rows slide to their new place and show a rank-change badge. `emotes` are cards laid over a row; they move with it. */
export function Leaderboard({ rows, reducedMotion, onPick, emotes }: { rows: Row[]; reducedMotion?: boolean; emotes?: { key: number; row: string; card: ReactNode }[]; /** 0.3.10: watchers click a row to follow that seat. */ onPick?: (id: string) => void }) {
  const prevRank = useRef(new Map<string, number>());
  const [deltas, setDeltas] = useState<Map<string, { d: number; at: number }>>(new Map());
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const order = rows.map((r) => r.id).join('|');
  useLayoutEffect(() => {
    const now = Date.now();
    const moved = rows.flatMap((r, i) => {
      const before = prevRank.current.get(r.id);
      return before !== undefined && before !== i && !r.sub ? [[r.id, { d: before - i, at: now }] as const] : [];
    });
    prevRank.current = new Map(rows.map((r, i) => [r.id, i]));
    if (!moved.length) return;
    setDeltas((old) => new Map([...old, ...moved]));
    // Each badge clears on its own clock, even when the order changes again before then.
    timers.current.push(window.setTimeout(() => setDeltas((old) => new Map([...old].filter(([, v]) => v.at !== now))), 1800));
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps
  let place = 0;
  return (
    <div className={`lb ${reducedMotion ? 'still' : ''}`} style={{ height: `calc(${rows.length} * var(--lb-h))` }}>
      {rows.map((r, i) => {
        if (!r.sub) place++;
        const dl = deltas.get(r.id);
        return (
          <div key={r.id} className={`lb-row ${r.isPlayer ? 'me' : ''} ${r.sub ? 'sub' : ''} ${r.state ?? ''} ${dl ? (dl.d > 0 ? 'rose' : 'fell') : ''} ${onPick && !r.id.startsWith('team-') ? 'pick' : ''}`} style={{ transform: `translateY(calc(${i} * var(--lb-h)))` }}
            onClick={onPick && !r.id.startsWith('team-') && !r.isPlayer ? () => onPick(r.id) : undefined} title={onPick && !r.id.startsWith('team-') && !r.isPlayer ? `Follow ${r.name}` : undefined}>
            <span className="mono faint lb-place">{r.sub ? '' : place}</span>
            <span className="nm">{r.avatar && <Avatar code={r.avatar} size={r.sub ? 20 : 24} />}<span className="nm-t">{r.name}</span>{r.badge}{r.tag && <span className="tag bot">{r.tag}</span>}</span>
            {dl && <span className={`lb-delta ${dl.d > 0 ? 'up' : 'down'}`}>{dl.d > 0 ? '▲' : '▼'}{Math.abs(dl.d)}</span>}
            <span className={`mono ${r.r > 0 ? 'up' : r.r < 0 ? 'down' : ''}`}>{signedPct(r.r)}</span>
          </div>
        );
      })}
      {emotes?.map((e) => { const i = rows.findIndex((r) => r.id === e.row); return i < 0 ? null : <div key={`e${e.key}`} className={`lb-emote ${i === 0 ? 'first' : i === rows.length - 1 ? 'last' : ''}`} style={{ transform: `translateY(calc(${i} * var(--lb-h)))` }}>{e.card}</div>; })}
    </div>
  );
}

/** P&L ticker + portfolio allocation strip above the chart. */
export function PnlTicker({ match, onSymbol, reducedMotion }: { match: MatchView; onSymbol: (s: string) => void; reducedMotion?: boolean }) {
  const acct = match.player.account;
  const equity = acct.equity();
  const pos = acct.openPositions().map((p) => {
    const v = acct.valueOf(p);
    return { p, v, u: v - p.costBasis, px: acct.closePrice(p) };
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
        <RollNum value={unreal} format={signedUsd} disabled={reducedMotion} className={`mono ${unreal > 0 ? 'up' : unreal < 0 ? 'down' : ''}`} />
      </div>
      <div className="pt-chips">
        {pos.length === 0 && <span className="faint">No open positions. Press B to buy the selected asset.</span>}
        {pos.map((x, i) => (
          <button key={x.p.symbol} className={`pt-chip c${i % 5}`} onClick={() => onSymbol(x.p.symbol)}>
            <b>{x.p.symbol}{positionTag(x.p) ? ` ${positionTag(x.p)}` : ''}</b>
            <span className="mono faint">{fmtPrice(x.px)}</span>
            <RollNum value={x.u} format={(u) => `${signedUsd(u)} (${signedPct(u / x.p.costBasis)})`} disabled={reducedMotion} className={`mono ${x.u > 0 ? 'up' : x.u < 0 ? 'down' : ''}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

export const SHORTCUTS: Array<[string, string]> = [
  ['B', 'Switch to Buy'], ['S', 'Switch to Sell (or Down, in Casual)'], ['Enter', 'Submit the order'], ['X', 'Close your trade in the selected coin'], ['H', 'Close half of it'], ['R', 'Flip it: from a rise to a fall, or back (Casual)'], ['Shift + X', 'Close every trade'],
  ['1 / 2 / 3', 'Chart timeframe 1m / 5m / 15m'], ['C', 'Candles / line chart'], ['F', 'Favourite the selected asset'], ['/', 'Search assets'],
  ['↑ / ↓', 'Previous / next asset in the list'], ['Q W E', 'Amount 25% / 50% / all (Max)'], ['Esc', 'Clear search / close this panel'], ['T', 'Emotes: then 1 to 8 to use one'], ['?', 'Show or hide shortcuts'],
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
