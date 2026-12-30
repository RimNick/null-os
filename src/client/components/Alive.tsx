import { useEffect, useMemo, useRef, useState } from 'react';
import { SimulatedMarketSession } from '../../core/market/session';
import { buildUniverse } from '../../core/market/assets';
import { matchConfigFor } from '../../core/config';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import { ACHIEVEMENTS, type Profile } from '../state/profile';
import type { Clan, JournalEntry } from '../state/local';
import { breathe } from '../pace';
import { price as fmtPrice, signedPct, signedUsd } from '../format';

/**
 * "ALIVE" (0.3.5): ambient pieces that make the client feel live without inventing anything.
 * The lobby ticker runs a real local practice-market session (simulated, and labelled so); the activity feed
 * only lists things that actually happened on this device.
 */

type TickRow = { symbol: string; price: number; change: number; dir: 0 | 1 | -1 };

let lobbyMarket: { day: string; session: Promise<SimulatedMarketSession> } | null = null;
/** One lobby market a day, kept while you visit other screens. Making it again for every visit froze the screen each time you came back. */
function openLobbyMarket() {
  const day = new Date().toISOString().slice(0, 10);
  if (lobbyMarket?.day !== day) {
    const cfg = matchConfigFor('standard');
    lobbyMarket = { day, session: SimulatedMarketSession.inPieces(breathe, `lobby-${day}`, buildUniverse(), cfg.market, cfg.execution) };
  }
  return lobbyMarket.session;
}

/** Scrolling ticker fed by a simulated practice market that moves on while you are in the lobby. */
export function MarketTicker({ paused, still }: { paused?: boolean; still?: boolean }) {
  const [session, setSession] = useState<SimulatedMarketSession | null>(null);
  const prev = useRef<Record<string, number>>({});
  const read = (from: SimulatedMarketSession): TickRow[] => from.assets.slice(0, 18).map(({ symbol: s }) => {
    const st = from.stats(s);
    const p0 = prev.current[s];
    const dir: 0 | 1 | -1 = p0 === undefined || p0 === st.price ? 0 : st.price > p0 ? 1 : -1;
    prev.current[s] = st.price;
    return { symbol: s, price: st.price, change: st.changeSession, dir };
  });
  const [rows, setRows] = useState<TickRow[]>([]);
  useEffect(() => {
    let gone = false;
    void openLobbyMarket().then((m) => { if (!gone) { setSession(m); setRows(read(m)); } });
    return () => { gone = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (paused || !session) return;
    const t = setInterval(() => {
      for (let i = 0; i < 3 && !session.isFinished; i++) session.advance();
      setRows(read(session));
    }, 1200);
    return () => clearInterval(t);
  }, [paused, session]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = rows.map((r) => (
    <span key={r.symbol} className={`tk-item ${r.dir > 0 ? 'flash-up' : r.dir < 0 ? 'flash-down' : ''}`}>
      <b>{r.symbol}</b> <span className="mono">{fmtPrice(r.price)}</span>{' '}
      <span className={`mono ${r.change > 0 ? 'up' : r.change < 0 ? 'down' : 'faint'}`}>{r.change > 0 ? '▲' : r.change < 0 ? '▼' : '•'} {signedPct(r.change, 2)}</span>
    </span>
  ));
  return (
    <div className={`ticker ${paused ? 'paused' : ''} ${still ? 'still' : ''}`} data-testid="ticker" aria-label="Practice market ticker (simulated)">
      <span className="tk-label caps"><i className="live-dot" /> Practice market · simulated</span>
      <div className="tk-track"><div className="tk-belt">{items}{items}</div></div>
    </div>
  );
}

type Activity = { at: number; icon: string; tone: 'up' | 'down' | 'gold' | 'info'; title: string; sub?: string };

const ago = (ms: number) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
};

/** Everything that happened on this device, newest first: matches, achievements, practice sessions, clan. */
export function ActivityFeed({ profile, journal, clan, limit = 8 }: { profile: Profile; journal: JournalEntry[]; clan: Clan | null; limit?: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);
  const items = useMemo(() => {
    const out: Activity[] = [];
    for (const h of profile.history) {
      const label = FORMATS[h.format as MatchFormat]?.label ?? h.format;
      out.push({ at: Date.parse(h.at), icon: h.victory ? '♛' : '◆', tone: h.victory ? 'gold' : 'down',
        title: `${h.victory ? 'Victory' : 'Defeat'}, ${label} · ${(FORMATS[h.format as MatchFormat]?.teamSize ?? 1) > 1 ? 'you ' : ''}${h.placement}${['th', 'st', 'nd', 'rd'][h.placement % 10 > 3 || [11, 12, 13].includes(h.placement % 100) ? 0 : h.placement % 10]} of ${h.competitors}`,
        sub: `${h.profit !== undefined ? signedUsd(h.profit) : signedPct(h.netReturn)} · ${h.lp >= 0 ? '+' : ''}${h.lp} LP` });
    }
    for (const [id, at] of Object.entries(profile.achievements)) {
      const a = ACHIEVEMENTS.find((x) => x.id === id);
      if (a) out.push({ at: Date.parse(at), icon: '★', tone: 'gold', title: `Achievement: ${a.name}`, sub: a.description });
    }
    for (const j of journal) out.push({ at: Date.parse(j.at), icon: '◎', tone: j.profit >= 0 ? 'up' : 'down', title: 'Personal Trading session', sub: `${signedUsd(j.profit)} · ${j.trades} ${j.trades === 1 ? 'trade' : 'trades'}` });
    if (clan && !clan.online) out.push({ at: Date.parse(clan.createdAt), icon: '⬢', tone: 'info', title: `Founded ${clan.name} [${clan.tag}]` });
    return out.filter((x) => Number.isFinite(x.at)).sort((a, b) => b.at - a.at).slice(0, limit);
  }, [profile, journal, clan, limit]);
  return (
    <div className="activity" data-testid="activity">
      {items.length === 0 && <div className="faint act-empty">Your matches, achievements and practice sessions will show up here.</div>}
      {items.map((x, i) => (
        <div key={`${x.at}-${i}`} className={`act-row ${x.tone}`} style={{ ['--i' as string]: i }}>
          <span className="act-icon" aria-hidden>{x.icon}</span>
          <div className="act-body"><div className="act-title">{x.title}</div>{x.sub && <div className="act-sub faint mono">{x.sub}</div>}</div>
          <span className="act-time faint">{ago(x.at)}</span>
        </div>
      ))}
    </div>
  );
}

/** Slow drifting price line behind the lobby, generated once from a seeded random walk (purely decorative). */
export function AmbientLine({ disabled }: { disabled?: boolean }) {
  const d = useMemo(() => {
    let v = 50, s = 7; const ys: number[] = [];
    for (let i = 0; i < 60; i++) { s = (s * 9301 + 49297) % 233280; v += ((s / 233280) - 0.5) * 7; v = Math.max(18, Math.min(82, v)); ys.push(v); }
    ys.push(ys[0]);
    const pts: string[] = [];
    for (let k = 0; k < 2; k++) ys.forEach((y, i) => { if (k === 1 && i === 0) return; pts.push(`${pts.length ? 'L' : 'M'}${(k * 1000 + i * 1000 / 60).toFixed(1)} ${y.toFixed(1)}`); });
    return pts.join('');
  }, []);
  return (
    <svg className={`ambient-line ${disabled ? 'still' : ''}`} viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id="amb-g" x1="0" x2="1"><stop offset="0" stopColor="var(--null-green)" stopOpacity="0" /><stop offset="0.5" stopColor="var(--null-green)" stopOpacity="0.5" /><stop offset="1" stopColor="var(--null-green)" stopOpacity="0" /></linearGradient></defs>
      <g className="amb-move"><path d={d} fill="none" stroke="url(#amb-g)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" /></g>
    </svg>
  );
}
