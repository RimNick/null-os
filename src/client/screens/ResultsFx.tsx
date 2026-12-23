import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar, avatarOf } from '../components/Avatar';
import type { MatchResult } from '../../core/match/match';
import { rankLabel, type Rank } from '../../core/scoring/ranks';
import { emitAudio } from '../audio/hooks';
import { RANK_METAL } from '../components/art';
import { sparks } from '../components/sparks';
import { ordinal, price as fmtPrice, signedUsd, simTime, upDown, usd } from '../format';
import type { ReviewData } from '../match/review';

type Trade = MatchResult['player']['trades'][number];

/** Animated number: eases from `from` to `to` once `play` turns true. */
export function useCountUp(to: number, { play = true, ms = 1100, from = 0, still = false } = {}) {
  const [v, setV] = useState(still ? to : from);
  useEffect(() => {
    if (still) { setV(to); return; }
    if (!play) { setV(from); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setV(from + (to - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, play, ms, from, still]);
  return v;
}

/**
 * Rank progress bar. Fills from the old LP to the new LP; on a promotion it fills to the end, the rank
 * label changes, then it fills again from zero (a demotion runs the other way).
 */
export function RankBar({ before, after, promoted, demoted, play, still }: { before: Rank; after: Rank; promoted: boolean; demoted: boolean; play: boolean; still: boolean }) {
  const divs = before.division !== null && after.division !== null;
  const [phase, setPhase] = useState<0 | 1 | 2>(still ? 2 : 0); // 0 old rank, 1 crossing, 2 new rank
  useEffect(() => {
    if (still || !play) return;
    if (!promoted && !demoted) { const t = setTimeout(() => setPhase(2), 60); return () => clearTimeout(t); }
    const a = setTimeout(() => setPhase(1), 60);
    const b = setTimeout(() => setPhase(2), 1000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [play, promoted, demoted, still]);
  const shownRank = phase === 2 ? after : before;
  let width = before.lp;
  let instant = false;
  if (phase === 1) width = promoted ? 100 : 0;
  if (phase === 2) width = after.lp;
  if (phase === 2 && (promoted || demoted)) instant = false;
  const lp = useCountUp(phase === 2 ? after.lp : before.lp, { play: true, ms: 800, from: before.lp, still });
  return (
    <div className={`rank-bar ${promoted && phase === 2 ? 'promoted' : ''} ${demoted && phase === 2 ? 'demoted' : ''}`} data-testid="rank-bar">
      <div className="rank-bar-top">
        <b className="rank-name" key={rankLabel(shownRank)}>{rankLabel(shownRank)}</b>
        <span className="mono rank-lp">{Math.round(lp)}{divs ? ' / 100' : ''} LP</span>
        {phase === 2 && promoted && <span className="tag up rank-tag">Promoted</span>}
        {phase === 2 && demoted && <span className="tag down rank-tag">Demoted</span>}
      </div>
      {divs && (
        <div className="rank-track">
          {phase !== 2 || (!promoted && !demoted) ? <i className="rank-ghost" style={{ left: `${Math.min(100, before.lp)}%` }} /> : null}
          <div className={`rank-fill ${instant ? 'instant' : ''}`} key={phase === 2 && (promoted || demoted) ? 'new' : 'old'}
            style={{ width: `${Math.max(0, Math.min(100, width))}%`, ['--from' as string]: `${phase === 2 && promoted ? 0 : phase === 2 && demoted ? 100 : before.lp}%` }} />
        </div>
      )}
    </div>
  );
}

type RaceRow = { key: string; place: number; name: string; ret: number; me: boolean; avatar?: string };

/** Final standings for the reveal: people, or teams (average return) in team formats. */
function raceRows(r: MatchResult): RaceRow[] {
  const rows = r.player.teamPlacement
    ? r.teams.map((t) => { const m = r.competitors.filter((c) => c.teamId === t.teamId); return { key: `t${t.teamId}`, place: t.placement, name: t.name, ret: m.reduce((s, c) => s + c.metrics.netReturn, 0) / Math.max(1, m.length), me: t.teamId === r.player.teamId }; })
    : r.competitors.map((c) => ({ key: c.id, place: c.placement, name: c.name, ret: c.metrics.netReturn, me: c.isPlayer, avatar: avatarOf(c) }));
  return rows.sort((a, b) => a.place - b.place);
}

/** The final standings turn over one by one, from last place up to first, slower near the top (0.3.31). */
function RaceReveal({ rows, onDone }: { rows: RaceRow[]; onDone: () => void }) {
  const [open, setOpen] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const left = rows.length - open;
  useEffect(() => {
    const t = setTimeout(() => (left > 0 ? setOpen((n) => n + 1) : done.current()), open === 0 ? 800 : left === 0 ? 1100 : left === 1 ? 1050 : left === 2 ? 760 : left === 3 ? 560 : 380);
    return () => clearTimeout(t);
  }, [open, left]);
  const mine = useRef<HTMLDivElement>(null);
  const mePlace = rows.findIndex((x) => x.me);
  useEffect(() => { if (open > 0) emitAudio('results.lp.modifier'); if (rows.length - open === mePlace) sparks(mine.current, 'var(--null-green)', 34, 90); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="race-reveal" data-testid="race">
      <div className="caps">Final standings</div>
      <div className="race-rows">
        {rows.map((x, i) => {
          const shown = i >= left;
          return (
            <div key={x.key} ref={x.me ? mine : undefined} className={`race-row ${shown ? 'in' : ''} ${i === left - 1 ? 'next' : ''} ${shown && x.me ? 'me' : ''} ${i === 0 ? 'first' : ''}`}>
              <span className="mono race-place">{ordinal(x.place)}</span>
              {shown ? <><b className="race-who">{x.avatar && <Avatar code={x.avatar} size={40} />}{x.name}{x.me && <em>You</em>}</b><span className={`mono ${x.ret > 0 ? 'up' : x.ret < 0 ? 'down' : ''}`}>{upDown(x.ret)}</span></> : <i aria-hidden />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A new rank: the badge changes metal and the new name lands. Only shown for a real promotion. */
function RankUp({ before, after, art }: { before: Rank; after: Rank; art: (tier: Rank['tier'], size: number) => ReactNode }) {
  const [turned, setTurned] = useState(false);
  const badge = useRef<HTMLDivElement>(null);
  const light = RANK_METAL[after.tier][1];
  useEffect(() => { const t = setTimeout(() => { setTurned(true); emitAudio('results.promotion'); sparks(badge.current, light, 48, 220); }, 900); return () => clearTimeout(t); }, [light]);
  const tierUp = before.tier !== after.tier;
  return (
    <div className={`rankup ${turned ? 'turned' : ''} ${tierUp ? 'tier-up' : ''}`} style={{ ['--metal' as string]: light }} data-testid="rank-up">
      <div className="hit-rays" aria-hidden />
      <div className="rankup-badge" ref={badge}>{art(turned ? after.tier : before.tier, 260)}</div>
      <div className="caps">{turned ? (tierUp ? 'New tier' : 'Rank up') : 'Your rank'}</div>
      <div className="rankup-name" key={turned ? 'new' : 'old'}>{rankLabel(turned ? after : before)}</div>
    </div>
  );
}

/**
 * Full-screen reveal: the standings from last to first, then the outcome, place, profit, LP and (after a promotion) the
 * new rank. Click or any key skips ahead. `calm` starts at the outcome.
 */
export function RevealSequence(props: {
  result: MatchResult; emblem: ReactNode; art: (tier: Rank['tier'], size: number) => ReactNode; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean;
  calm?: boolean; onOutcome: () => void; onDone: () => void; background: (known: boolean) => ReactNode; bankBefore?: number; bankAfter?: number;
}) {
  const { result: r } = props;
  const pl = r.player;
  const rows = useMemo(() => raceRows(r), [r]);
  const [racing, setRacing] = useState(!props.calm && !r.forfeited && !r.midMatch && rows.length > 1);
  const [rankUp, setRankUp] = useState(false);
  const [step, setStep] = useState(0);
  const done = useRef(props.onDone);
  done.current = props.onDone;
  const outcome = useRef(props.onOutcome);
  outcome.current = props.onOutcome;
  useEffect(() => {
    if (racing) return;
    outcome.current();
    const ts = [1300, 2300, 3400, 5200].map((ms, i) => setTimeout(() => setStep((s) => Math.max(s, i + 1)), ms));
    return () => ts.forEach(clearTimeout);
  }, [racing]);
  // After the numbers: a promotion gets its own screen, then the match review opens.
  const leave = () => { if (props.promoted && !props.calm && !rankUp) setRankUp(true); else done.current(); };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    if (step < 4) return;
    const t = setTimeout(() => leaveRef.current(), rankUp ? 4200 : props.promoted && !props.calm ? 900 : 3200);
    return () => clearTimeout(t);
  }, [step, rankUp]); // eslint-disable-line react-hooks/exhaustive-deps
  const advance = () => (racing ? setRacing(false) : step < 4 ? setStep(4) : leave());
  useEffect(() => {
    const k = (e: KeyboardEvent) => { e.preventDefault(); advance(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  const ret = pl.metrics.netReturn;
  const profit = pl.metrics.finalEquity - pl.metrics.startingCapital;
  const place = useCountUp(pl.placement, { play: step >= 1, ms: 700, from: r.competitors.length });
  const money = useCountUp(profit, { play: step >= 2, ms: 1200 });
  const lp = useCountUp(pl.lp.total, { play: step >= 3, ms: 1000 });
  const skip = step >= 4;
  if (racing || rankUp) {
    return (
      <div className="outcome unknown" onClick={advance} data-testid="outcome">
        {props.background(false)}
        <div className="outcome-inner">{racing ? <RaceReveal rows={rows} onDone={() => setRacing(false)} /> : <RankUp before={props.rankBefore} after={props.rankAfter} art={props.art} />}</div>
        <div className="startup-skip rv-hint">{racing ? 'Click or press any key to skip' : 'Click or press any key to see your match review'}</div>
      </div>
    );
  }
  return (
    <div className={`outcome ${r.victory ? 'victory' : 'defeat'} rv-step-${step}`} onClick={advance} data-testid="outcome">
      {props.background(true)}
      <div className="outcome-inner">
        <div className="outcome-emblem">{props.emblem}</div>
        <h1>{r.victory ? 'Victory' : 'Defeat'}</h1>
        <div className="rv-row">
          <div className={`rv-card ${step >= 1 ? 'in' : ''}`}>
            <div className="caps">Your place</div>
            <div className="rv-big mono">{ordinal(Math.round(skip ? pl.placement : place))}</div>
            <div className="rv-sub">of {r.competitors.length}{pl.teamPlacement ? ` · team ${ordinal(pl.teamPlacement)}` : ''}</div>
          </div>
          <div className={`rv-card ${step >= 2 ? 'in' : ''}`}>
            <div className="caps">Profit</div>
            <div className={`rv-big mono ${profit > 0 ? 'up' : profit < 0 ? 'down' : ''}`}>{signedUsd(skip ? profit : money)}</div>
            <div className="rv-sub">{upDown(ret)} on {usd(pl.metrics.startingCapital, 0)}</div>
            {props.bankAfter !== undefined && <div className="rv-bank"><span className="caps faint">Season bank</span> <b className={`mono ${props.bankAfter > 0 ? 'up' : props.bankAfter < 0 ? 'down' : ''}`}>{signedUsd(skip || step >= 3 ? props.bankAfter : (props.bankBefore ?? 0) + (step >= 2 ? money : 0))}</b></div>}
          </div>
          <div className={`rv-card ${step >= 3 ? 'in' : ''}`}>
            <div className="caps">League Points</div>
            <div className={`rv-big mono ${pl.lp.total >= 0 ? 'lp-pos' : 'lp-neg'}`}>{pl.lp.total >= 0 ? '+' : '−'}{Math.abs(Math.round(skip ? pl.lp.total : lp))} LP</div>
            <RankBar before={props.rankBefore} after={props.rankAfter} promoted={props.promoted} demoted={props.demoted} play={step >= 3} still={false} />
          </div>
        </div>
      </div>
      <div className={`startup-skip rv-hint ${skip ? 'ready' : ''}`}>{skip ? 'Click or press any key to see your match review' : 'Click or press any key to skip'}</div>
    </div>
  );
}

// ------------------------------------------------------------------ equity story

const W = 1000, H = 300, PAD_T = 22, PAD_B = 26;

/** Your money over time, with every trade marked where it closed (green won, red lost) and where it opened. */
export function EquityStory({ result, review, still }: { result: MatchResult; review: ReviewData | null; still: boolean }) {
  const curve = result.playerEquityCurve;
  const start = result.player.metrics.startingCapital;
  const n = curve.length;
  const sampleMs = review?.sampleMs ?? 0;
  const open = review?.sessionOpen ?? 0;
  const idxOf = (t: number) => (sampleMs ? Math.max(0, Math.min(n - 1, Math.round((t - open) / sampleMs))) : 0);
  const { lo, hi } = useMemo(() => {
    let lo = start, hi = start;
    for (const v of curve) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const pad = (hi - lo) * 0.12 || start * 0.002;
    return { lo: lo - pad, hi: hi + pad };
  }, [curve, start]);
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (v: number) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
  const path = useMemo(() => {
    const step = Math.max(1, Math.floor(n / 600));
    let d = '';
    for (let i = 0; i < n; i += step) d += `${d ? 'L' : 'M'}${x(i).toFixed(1)} ${y(curve[i]).toFixed(1)}`;
    d += `L${x(n - 1).toFixed(1)} ${y(curve[n - 1]).toFixed(1)}`;
    return d;
  }, [curve, lo, hi]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = curve[n - 1] ?? start;
  const up = end >= start;
  const trades = sampleMs ? result.player.trades : [];
  const maxAbs = Math.max(1, ...trades.map((t) => Math.abs(t.netPnl)));
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; trade?: Trade } | null>(null);
  const onMove = (e: React.MouseEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    setHover((h) => (h?.trade ? h : { i: Math.max(0, Math.min(n - 1, i)) }));
  };
  const peak = review?.peak, trough = review?.trough;
  const hv = hover ? curve[hover.i] : null;
  return (
    <div className={`eq-story ${still ? 'still' : ''}`} ref={wrap} onMouseMove={onMove} onMouseLeave={() => setHover(null)} data-testid="equity-story">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="eq-svg">
        <defs>
          <linearGradient id="eqfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={up ? 'var(--up)' : 'var(--down)'} stopOpacity="0.28" />
            <stop offset="100%" stopColor={up ? 'var(--up)' : 'var(--down)'} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={PAD_T + f * (H - PAD_T - PAD_B)} y2={PAD_T + f * (H - PAD_T - PAD_B)} className="eq-grid" />)}
        <line x1="0" x2={W} y1={y(start)} y2={y(start)} className="eq-start" />
        <path d={`${path} L${W} ${H} L0 ${H} Z`} fill="url(#eqfill)" className="eq-area" />
        <path d={path} pathLength={1} className={`eq-line ${up ? 'up' : 'down'}`} vectorEffect="non-scaling-stroke" />
        {hover && <line x1={x(hover.i)} x2={x(hover.i)} y1={0} y2={H} className="eq-cross" />}
      </svg>
      <span className="eq-label eq-start-label mono" style={{ top: `${(y(start) / H) * 100}%` }}>Start {usd(start, 0)}</span>
      {peak && peak.equity > start && <span className="eq-pin peak mono" style={{ left: `${Math.max(5, Math.min(93, (x(peak.index) / W) * 100))}%`, top: `${(y(peak.equity) / H) * 100}%` }}>High {usd(peak.equity, 0)}</span>}
      {trough && trough.equity < start && <span className="eq-pin low mono" style={{ left: `${Math.max(5, Math.min(93, (x(trough.index) / W) * 100))}%`, top: `${(y(trough.equity) / H) * 100}%` }}>Low {usd(trough.equity, 0)}</span>}
      {trades.map((t, k) => {
        const i0 = idxOf(t.openedTime), i1 = idxOf(t.closedTime);
        const size = 9 + 9 * Math.sqrt(Math.abs(t.netPnl) / maxAbs);
        return (
          <span key={t.id}>
            <i className="eq-entry" style={{ left: `${(x(i0) / W) * 100}%`, top: `${(y(curve[i0]) / H) * 100}%`, animationDelay: `${0.6 + k * 0.08}s` }} />
            <button className={`eq-dot ${t.netPnl > 0 ? 'win' : t.netPnl < 0 ? 'loss' : ''}`} aria-label={`${t.symbol} ${signedUsd(t.netPnl)}`}
              style={{ left: `${(x(i1) / W) * 100}%`, top: `${(y(curve[i1]) / H) * 100}%`, width: size, height: size, animationDelay: `${0.8 + k * 0.08}s` }}
              onMouseEnter={() => setHover({ i: i1, trade: t })} onMouseLeave={() => setHover(null)} />
          </span>
        );
      })}
      {hover && hv !== null && (
        <div className={`eq-tip ${(hover.i / n) > 0.7 ? 'left' : ''}`} style={{ left: `${(x(hover.i) / W) * 100}%`, top: `${(y(hv) / H) * 100}%` }}>
          {hover.trade ? <>
            <b>{hover.trade.symbol}</b> <span className={hover.trade.netPnl > 0 ? 'up' : hover.trade.netPnl < 0 ? 'down' : ''}>{signedUsd(hover.trade.netPnl)} ({upDown(hover.trade.netReturn, 1)})</span>
            <div className="faint">Bought {fmtPrice(hover.trade.avgEntryPrice)} at {simTime(hover.trade.openedTime)}, sold {fmtPrice(hover.trade.avgExitPrice)} at {simTime(hover.trade.closedTime)}</div>
          </> : <>
            <b className="mono">{usd(hv)}</b> <span className={hv > start ? 'up' : hv < start ? 'down' : ''}>{upDown(hv / start - 1)}</span>
            {sampleMs > 0 && <div className="faint mono">{simTime(open + hover.i * sampleMs)}</div>}
          </>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ race

const RACE_COLORS = ['var(--gold)', 'var(--silver)', 'var(--amethyst)', 'var(--historical)'];

/** Return over time for the top three and you. */
export function RaceChart({ review, still }: { review: ReviewData; still: boolean }) {
  const lines = review.race;
  const all = lines.flatMap((l) => l.returns);
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  const pad = (hi - lo) * 0.1 || 0.002;
  lo -= pad; hi += pad;
  const w = 600, h = 260;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * h;
  let other = 0;
  return (
    <div className={`race ${still ? 'still' : ''}`} data-testid="race-chart">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="race-svg">
        <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="eq-start" />
        {lines.map((l) => {
          const color = l.isPlayer ? 'var(--null-green)' : RACE_COLORS[other++ % RACE_COLORS.length];
          const d = l.returns.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, l.returns.length - 1)) * w).toFixed(1)} ${y(v).toFixed(1)}`).join('');
          return <path key={l.id} d={d} className={`race-line ${l.isPlayer ? 'me' : ''}`} style={{ stroke: color }} vectorEffect="non-scaling-stroke" pathLength={1} />;
        })}
      </svg>
      <div className="race-legend">
        {(() => { let o = 0; return lines.map((l) => {
          const color = l.isPlayer ? 'var(--null-green)' : RACE_COLORS[o++ % RACE_COLORS.length];
          const last = l.final;
          return <div key={l.id} className={`race-item ${l.isPlayer ? 'me' : ''}`}><i style={{ background: color }} /><span className="mono faint">{ordinal(l.placement)}</span><span className="race-nm"><Avatar code={avatarOf(l)} size={20} />{l.isPlayer ? 'You' : l.name}</span><span className={`mono ${last > 0 ? 'up' : last < 0 ? 'down' : ''}`}>{upDown(last)}</span></div>;
        }); })()}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ highlight cards

export function HighlightCards({ result, review }: { result: MatchResult; review: ReviewData | null }) {
  const t = result.player.trades;
  const best = [...t].sort((a, b) => b.netPnl - a.netPnl)[0];
  const worst = [...t].sort((a, b) => a.netPnl - b.netPnl)[0];
  const m = result.player.metrics;
  const mover = review ? ([review.topGainer, review.topLoser].filter(Boolean) as NonNullable<ReviewData['topGainer']>[]).sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0] : undefined;
  return (
    <div className="hl-cards stagger" data-testid="highlight-cards">
      <div className="hl-card best" style={{ ['--i' as string]: 0 }}>
        <div className="caps">Best trade</div>
        {best && best.netPnl > 0 ? <>
          <div className="hl-big"><b>{best.symbol}</b> <span className="mono up">{signedUsd(best.netPnl)}</span></div>
          <div className="faint">{upDown(best.netReturn, 1)} · held {simTime(best.openedTime)}–{simTime(best.closedTime)}</div>
          <span className={`tier-chip tier-${best.tier}`}>{best.tier}</span>
        </> : <div className="faint hl-empty">{t.length ? 'No winning trade this match.' : 'No trades this match.'}</div>}
      </div>
      <div className="hl-card worst" style={{ ['--i' as string]: 1 }}>
        <div className="caps">Toughest trade</div>
        {worst && worst.netPnl < 0 ? <>
          <div className="hl-big"><b>{worst.symbol}</b> <span className="mono down">{signedUsd(worst.netPnl)}</span></div>
          <div className="faint">{upDown(worst.netReturn, 1)} · worst point {upDown(worst.maxAdverse, 1)}</div>
          <span className="faint hl-note">{worst.usedProtectiveOrder ? 'A stop-loss or take profit closed it.' : 'No stop-loss was attached.'}</span>
        </> : <div className="faint hl-empty">{t.length ? 'No losing trade. Clean match.' : 'No trades this match.'}</div>}
      </div>
      <div className="hl-card mover" style={{ ['--i' as string]: 2 }}>
        <div className="caps">Biggest move in the market</div>
        {mover ? <>
          <div className="hl-big"><b>{mover.symbol}</b> <span className={`mono ${mover.change > 0 ? 'up' : 'down'}`}>{upDown(mover.change, 1)}</span></div>
          <div className="faint">{mover.name} over the whole session</div>
          <span className={`tag ${mover.traded ? 'up' : ''}`}>{mover.traded ? 'You traded it' : 'You did not trade it'}</span>
        </> : <div className="faint hl-empty">The market barely moved.</div>}
      </div>
      <div className="hl-card peak" style={{ ['--i' as string]: 3 }}>
        <div className="caps">Your high point</div>
        <div className="hl-big mono">{usd(review?.peak.equity ?? m.finalEquity)}</div>
        <div className="faint">{upDown((review?.peak.equity ?? m.finalEquity) / m.startingCapital - 1)} at best · biggest dip {(m.maxDrawdown * 100).toFixed(1)}%</div>
        <span className="faint hl-note">Finished at {usd(m.finalEquity)}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ tabs

/** Tab bar with a sliding underline. */
export function SlidingTabs<T extends string>({ tabs, value, onChange, label }: { tabs: Array<[T, string]>; value: T; onChange: (t: T) => void; label: (t: T) => string }) {
  const ref = useRef<HTMLElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLButtonElement>(`[data-tab="${value}"]`);
    if (el) setBar({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value]);
  return (
    <nav className="tabs results-tabs" ref={ref}>
      {tabs.map(([t, testid]) => <button key={t} data-tab={t} className={value === t ? 'on' : ''} onClick={() => onChange(t)} data-testid={testid}>{label(t)}</button>)}
      {bar && <span className="tab-ink" style={{ transform: `translateX(${bar.left}px)`, width: bar.width }} />}
    </nav>
  );
}
