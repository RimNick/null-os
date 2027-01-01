import { Figures } from '../components/Figures';
import { potLine } from '../match/Pot';
import type { SeasonStep } from '../../core/season/season';
import { SeasonStepCard } from '../season/SeasonBank';
import { twistById } from '../../core/match/twists';
import { TwistBadge } from '../twist/TwistIntro';
import { CLOSED_BY, positionTag } from '../match/tradeWords';
import { Award, Emblem } from '../components/Reward';
import { bossById, type BossId } from '../../core/boss/bosses';
import { BossTrophy } from '../boss/BossFigure';
import './bosses.css';
import { Scene } from '../art/scenes';
import './results.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MatchResult } from '../../core/match/match';
import { FORMATS } from '../../core/match/match';
import { rankLabel, type Rank } from '../../core/scoring/ranks';
import { ACHIEVEMENTS } from '../state/profile';
import { RankMark } from '../components/art';
import { Avatar, avatarOf, LivePicture } from '../components/Avatar';
import { Coin } from '../components/Coin';
import { Empty } from '../components/Empty';
import { emitAudio } from '../audio/hooks';
import { ordinal, pct, signedPct, signedUsd, simTime, upDown, usd, price as fmtPrice } from '../format';
import { CoachPanel, type CoachData } from '../academy/CoachPanel';
import { EquityStory, HighlightCards, RaceChart, RankBar, SlidingTabs, useCountUp } from './ResultsFx';
import { RevealSequence } from '../finish/Reveal';
import { DEFAULT_FINISH, type FinishPair } from '../../core/cosmetics/finish-items';
import type { ReviewData } from '../match/review';
import { Term } from '../components/Term';
import { useReward } from '../loot/AfterMatch';
import type { MatchLoot } from '../loot/bank';
import type { Profile, XpGain } from '../state/profile';
import { XpCard } from '../components/Level';
import { myAvatar } from '../state/avatar';
import { CandleChart, type ChartStyle } from '../match/Chart';
import type { RecapEntry } from '../match/recap';
import type { ReplayClip } from '../../core/scoring/replay';
import { ReplayButton } from '../replay/BestTrades';

type Tab = 'overview' | 'coach' | 'recap' | 'lp' | 'trades' | 'highlights';
type Reveal = { openMs: number; endMs: number; dates: string[] } | { error: string } | null;

const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Historical sessions reveal their real date only now, after settlement. */
function useReveal(result: MatchResult): Reveal {
  const [rev, setRev] = useState<Reveal>(null);
  useEffect(() => {
    if (result.marketSource.kind !== 'historical' || !window.nullData) return;
    window.nullData.reveal(result.marketSource.packId).then(
      (s) => setRev({ openMs: s.openMs, endMs: s.endMs, dates: s.dates }),
      (e: Error) => setRev({ error: e.message }),
    );
  }, [result]);
  return rev;
}

function SessionSource({ result, reveal }: { result: MatchResult; reveal: Reveal }) {
  const p = result.provenance;
  if (p.kind !== 'historical') return <span title="Prices and news were made by a simulator, not taken from history. No real money.">practice market</span>;
  return (
    <span className="session-source">
      <span className="tag hist">Historical market</span>{' '}
      {reveal && 'openMs' in reveal ? <b data-testid="revealed-date">{p.providerName} {p.market} · {day(reveal.openMs)} · {utc(reveal.openMs)}–{utc(reveal.endMs)} UTC</b> : <span className="faint">{p.providerName} {p.market}</span>}
    </span>
  );
}

const EVENT_LABEL: Record<string, string> = {
  crash: 'Market crash', rally: 'Sudden rally', false_breakout: 'False breakout', liquidity_crisis: 'Liquidity crisis', recovery: 'Recovery',
  economic_announcement: 'Economic announcement', exchange_development: 'Exchange development', volume_surge: 'Volume surge', noise: 'No material market effect',
  explosion: 'Coin explosion', fakeout: 'Fake-out', coin_crash: 'Coin crash', market_wave: 'Market-wide swing', false_rumour: 'False rumour',
};

export function Results(props: {
  /** 0.3.57: the match's best trade as a clip. */
  replay?: ReplayClip | null;
  /** 0.3.44: what the rewards wheel gave this match. */
  loot?: MatchLoot | null;
  profile: Profile;
  setProfile: (p: Profile) => void;
  result: MatchResult;
  /** 0.3.38: the player's win and loss animations. */
  finish?: FinishPair;
  rankBefore: Rank;
  rankAfter: Rank;
  promoted: boolean;
  demoted: boolean;
  newAchievements: string[];
  reducedMotion: boolean;
  /** Calm effects: no standings reveal or rank-up screen. */
  calm?: boolean;
  onLobby: () => void;
  recap?: RecapEntry[];
  review?: ReviewData | null;
  /** Seasonal Bank before and after this match (ranked only). */
  bankBefore?: number;
  bankAfter?: number;
  /** Played on the server. */
  online?: boolean;
  /** Online: milestones reached and your place on the global leaderboard. */
  season?: SeasonStep;
  onBoard?: () => void;
  theme?: string;
  chartStyle?: ChartStyle;
  /** Coach review (0.3.6). */
  coach?: CoachData | null;
  /** XP this match gave (0.3.69). */
  gain?: XpGain;
  /** Challenges this match completed (0.3.7). */
  challenges?: string[];
  /** Market Event recaps (0.3.7). */
  events?: Array<{ title: string; body: string }>;
  onLesson?: (title: string) => void;
  onDrills?: () => void;
  /** The Rematch button (built by App). */
  rematch?: ReactNode;
}) {
  const r = props.result;
  const pl = r.player;
  const personal = r.mode === 'personal';
  const bots = r.mode === 'bots';
  /** Unranked: custom lobbies and matches against bots only. */
  const custom = r.mode === 'custom' || bots;
  /** 0.3.18 Casual: like ranked, with the Seasonal Bank, but no LP. */
  const standing = r.mode === 'standing';
  const pot = r.pot ?? null;
  const casual = r.mode === 'casual' || standing || r.mode === 'winner';
  const boss = r.mode === 'boss' ? r.boss ?? null : null;
  /** Personal Trading and Boss Battles: you alone (Kevin aside), no LP. */
  const solo = personal || !!boss;
  const [stage, setStage] = useState<'sequence' | 'details'>(props.reducedMotion || personal ? 'details' : 'sequence');
  const [tab, setTab] = useState<Tab>('overview');
  const reveal = useReveal(r);

  const [prevTab, setPrevTab] = useState<Tab>('overview');
  const still = props.reducedMotion;
  const review = props.review ?? null;
  const reward = useReward({ loot: props.loot, victory: r.victory, still: still || !!props.calm, profile: props.profile, setProfile: props.setProfile });
  const sayOutcome = () => emitAudio(r.victory ? 'results.victory' : 'results.defeat');
  // With the reveal, the outcome cue waits until the outcome itself is on screen.
  useEffect(() => { if (stage === 'details') sayOutcome(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (stage === 'sequence') {
    return (
      <RevealSequence result={r} finish={props.finish ?? DEFAULT_FINISH} art={(tier, size, division) => <RankMark tier={tier} size={size} division={division} live />} calm={props.calm} onOutcome={sayOutcome}
        bankBefore={props.bankBefore} bankAfter={props.bankAfter} online={props.online} rankBefore={props.rankBefore} rankAfter={props.rankAfter} promoted={props.promoted} demoted={props.demoted} onDone={() => setStage('details')} />
    );
  }
  if (reward.stage) return <>{reward.stage}</>;

  const m = pl.metrics;
  const profit = m.finalEquity - m.startingCapital;
  const tradeSum = pl.trades.reduce((a, t) => a + t.netPnl, 0);
  const order: Tab[] = (solo ? ['overview', 'coach', 'recap', 'trades'] : custom || casual ? ['overview', 'coach', 'recap', 'trades', 'highlights'] : ['overview', 'coach', 'recap', 'lp', 'trades', 'highlights']).filter((t) => t !== 'coach' || !!props.coach) as Tab[];
  const dir = order.indexOf(tab) >= order.indexOf(prevTab) ? 'fwd' : 'back';
  const go = (t: Tab) => { setPrevTab(tab); setTab(t); };
  const TAB_LABEL: Record<Tab, string> = { overview: 'Overview', coach: 'Coach', recap: 'Trades on the chart', lp: 'LP breakdown', trades: 'All trades', highlights: 'Highlights' };
  return (
    <>
    <Scene id="stadium" quiet={false} tint={personal ? 'var(--historical)' : r.victory ? 'var(--gold)' : '#d9959d'} />
    <div className={`results ${personal ? 'personal' : r.victory ? 'victory' : 'defeat'} ${still ? 'still' : ''}`} data-testid="results">
      <header className="results-hero">
        <div className="rh-title">
          <LivePicture className="rh-figure" code={avatarOf(r.competitors.find((c) => c.isPlayer) ?? { name: pl.name })} cut />
          <div>
            <h1>{personal ? (r.forfeited ? 'Session ended early' : 'Session complete') : r.forfeited && !boss ? 'Forfeited' : boss ? (boss.won ? `${boss.name} defeated` : `${boss.name} wins`) : r.victory ? 'Victory' : 'Defeat'}</h1>
            <div className="dim rh-sub">{personal ? 'Personal Trading · practice only, no LP' : boss ? 'Boss Battle · no LP' : custom ? `${bots ? 'Against bots' : 'Custom lobby'} · ${FORMATS[r.format].label} · unranked, no LP` : standing ? 'Last Trader Standing · no LP' : pot ? `Winner Takes All · ${usd(pot.stake, 0)} stake · no LP` : casual ? `Casual · ${FORMATS[r.format].label} · no LP` : FORMATS[r.format].label} · <SessionSource result={r} reveal={reveal} />{twistById(r.twist) ? <> <TwistBadge twist={twistById(r.twist)!} /></> : null}{r.autopilot?.length ? <> <span className="tag" title="A trading model traded for you in this match (casual modes only)">Autopilot: {r.autopilot.join(', ')}</span></> : null}</div>
            {r.provenance.kind === 'historical' && (
              <div className="faint small-note">{r.provenance.attribution}. Prices and volumes are genuine; fills, spreads and slippage were estimated (no historical order book).</div>
            )}
          </div>
        </div>
        {solo ? (
        <div className="rh-stats stagger">
          <HeroStat i={0} label="Profit" value={signedUsd(profit)} cls={profit > 0 ? 'up' : profit < 0 ? 'down' : ''} sub={upDown(m.netReturn)} count={profit} still={still} />
          <HeroStat i={1} label="Finished trades" value={String(m.completedTrades)} sub={m.winRate === null ? 'none finished' : `${pct(m.winRate, 0)} won`} />
          <HeroStat i={2} label={<Term k="drawdown" side="bottom">Biggest dip</Term>} value={pct(m.maxDrawdown)} sub="from your high point" />
        </div>
        ) : (
        <div className={`rh-stats stagger ${pot ? 'pot' : ''}`}>
          <HeroStat i={0} label={<Term k="placement" side="bottom">Place</Term>} value={ordinal(pl.placement)} sub={`of ${r.competitors.length}${pl.teamPlacement ? ` · team ${ordinal(pl.teamPlacement)} of ${r.teams.length}` : ''}`} />
          <HeroStat i={1} label={<Term k="return" side="bottom">{pot ? 'Match profit' : 'Profit'}</Term>} value={signedUsd(profit)} cls={profit > 0 ? 'up' : profit < 0 ? 'down' : ''} sub={upDown(m.netReturn)} count={profit} still={still} />
          {pot ? <HeroStat i={2} label="The pot" value={signedUsd(pot.net)} cls={pot.net > 0 ? 'up' : 'down'} sub={pot.won ? `${usd(pot.size, 0)}, less your stake` : 'your stake'} count={pot.net} still={still} /> : custom || casual ? <HeroStat i={2} label="Trades won" value={m.completedTrades ? `${Math.round((m.winRate ?? 0) * m.completedTrades)} of ${m.completedTrades}` : 'None'} sub={m.completedTrades ? `${pct(m.winRate ?? 0, 0)} of your trades` : 'no trades this match'} /> : <HeroStat i={2} label={<Term k="lp" side="bottom">League Points</Term>} value={`${pl.lp.total >= 0 ? '+' : '−'}${Math.abs(pl.lp.total)} LP`} cls={pl.lp.total > 0 ? 'lp-pos' : pl.lp.total < 0 ? 'lp-neg' : ''} sub={pl.lp.total === 0 ? 'your rank stays put' : pl.lp.total > 0 ? 'added to your rank' : 'taken from your rank'} />}
          {props.bankAfter !== undefined && !custom && <HeroStat i={3} label={<span title="Seasonal Bank: net earnings this season beyond the $10,000 each match starts with">Season bank</span>} value={signedUsd(props.bankAfter)} cls={props.bankAfter > 0 ? 'up' : props.bankAfter < 0 ? 'down' : ''} sub={`was ${signedUsd(props.bankBefore ?? 0)}`} count={props.bankAfter} countFrom={props.bankBefore} still={still} />}
        </div>
        )}
        <div className="rh-rank">
          {custom ? <p className="faint rh-note">{bots ? 'Against bots' : 'Custom lobby'}: your rank and Seasonal Bank are unchanged.</p>
            : pot ? <p className="faint rh-note">{potLine(r)}</p>
            : casual ? <p className="faint rh-note">{r.bankRelief ? `A teammate left your team short, so ${usd(r.bankRelief)} of your loss was kept off your Seasonal Bank.` : `${pl.bounty ? `Your profit includes ${usd(pl.bounty, 0)} in bounties. It` : 'Your profit'} counts towards your Seasonal Bank${r.autopilotCut ? `, less ${usd(r.autopilotCut)}: Autopilot profits count half` : ''}.`} Your rank and LP are unchanged.</p>
            : personal ? <p className="faint rh-note">Saved to your Personal Trading journal. Practice sessions never change your rank or Seasonal Bank.</p>
            : boss ? <p className="faint rh-note">{boss.won ? `Trophy earned: ${boss.trophy}.` : 'Meet every objective to win the trophy.'} Boss Battles never change your rank or Seasonal Bank.</p>
            : <RankBar before={props.rankBefore} after={props.rankAfter} promoted={props.promoted} demoted={props.demoted} play still={still} />}
          <div className="rh-go">
          {props.rematch}
          <button className={`btn ${props.rematch ? '' : 'primary'} rh-lobby`} onClick={props.onLobby} data-testid="return-lobby">{personal ? 'Back to Personal Trading' : boss ? 'Back to Boss Battles' : 'Return to lobby'}</button>
          </div>
        </div>
        {boss && (
          <div className="res-boss" style={{ ['--bc' as string]: bossById(boss.id)?.color }} data-testid="res-boss">
            <BossTrophy id={boss.id as BossId} won={boss.won} />
            <div className="rb-trophy"><span className="faint">{boss.won ? 'Trophy won' : 'Trophy still to win'}</span><b>{boss.trophy}</b></div>
            <ul>{boss.checks.map((c) => <li key={c.label}><span className={c.met ? 'ok' : 'no'}>{c.met ? '✓' : '✗'}</span> {c.label}: <b className="mono">{c.value}</b> <span className="faint">(needed {c.target})</span></li>)}</ul>
          </div>
        )}
        {props.season && <SeasonStepCard step={props.season} bank={props.bankAfter ?? 0} onBoard={props.onBoard} />}
        {reward.line && <div className="res-strip">{reward.line}</div>}
        {!!props.challenges?.length && <div className="res-chal" data-testid="res-challenges"><span className="faint">Challenge complete:</span>{props.challenges.map((c) => <span key={c} className="tag">✓ {c}</span>)}<span className="faint">Claim the XP on the Season page.</span></div>}
      </header>
      {!!props.gain?.parts.length && <XpCard gain={props.gain} code={myAvatar(props.profile)} still={still} />}
      <SlidingTabs tabs={order.map((t) => [t, `tab-${t}`] as [Tab, string])} value={tab} onChange={go} label={(t) => TAB_LABEL[t]} />
      <div className={`results-body tab-anim ${dir}`} key={tab}>
        {tab === 'overview' && (
          <div className="ov2">
            <section className="panel ov-story">
              <div className="panel-h"><h3>Your match</h3><span className="faint">Each dot is a trade. Bigger dot, bigger trade.</span></div>
              <EquityStory result={r} review={review} still={still} />
            </section>
            <section className="panel ov-race">
              <div className="panel-h"><h3>{solo && r.competitors.length === 1 ? "Your session" : "The race"}</h3><span className="faint">{solo && r.competitors.length === 1 ? "Just you and the market" : solo ? "You and Kevin" : "Top three and you"}</span></div>
              {review ? <RaceChart review={review} still={still} /> : <div className="pad faint">Not available for this match.</div>}
            </section>
            <HighlightCards result={r} review={review} replay={props.replay && <ReplayButton clip={props.replay} profile={props.profile} still={still} />} />
            <section className="panel ov-numbers">
              <div className="panel-h"><h3>By the numbers</h3></div>
              <div className="ov-stats2 stagger">
                <Stat i={0} label="Final money" value={usd(m.finalEquity)} />
                <Stat i={1} label={<Term k="drawdown">Biggest dip</Term>} value={pct(m.maxDrawdown)} />
                <Stat i={2} label="Trades won" value={m.winRate === null ? '—' : pct(m.winRate, 0)} />
                <Stat i={3} label="Finished trades" value={String(m.completedTrades)} />
                <Stat i={4} label="Wins ÷ losses" value={m.profitFactor === null ? (m.grossProfit > 0 ? 'No losses' : '—') : m.profitFactor.toFixed(2)} />
                <Stat i={5} label={<><Term k="fee">Fees</Term> + <Term k="slippage">slippage</Term></>} value={usd(m.feesPaid + m.slippagePaid)} />
                <Stat i={6} label="Time invested" value={pct(m.avgExposure, 0)} />
                <Stat i={7} label="Starting money" value={usd(m.startingCapital, 0)} />
              </div>
            </section>
            <section className="panel ov-stand2">
              <div className="panel-h"><h3>{r.midMatch ? 'Standings when you left' : 'Final standings'}</h3></div>
              <Standings result={r} still={still} />
            </section>
          </div>
        )}
        {tab === 'coach' && props.coach && <CoachPanel data={props.coach} onLesson={(t) => props.onLesson?.(t)} onDrills={() => props.onDrills?.()} />}
        {tab === 'coach' && !!props.events?.length && (
          <section className="panel me-recaps" data-testid="event-recaps">
            <div className="panel-h"><h3>Market events this match</h3><span className="faint">What happened, now that it's over</span></div>
            <div className="pad me-list">{props.events.map((e, i) => <div key={i} className="me-item"><b>{e.title.replace(/^Recap · /, '')}</b><p className="dim">{e.body}</p></div>)}</div>
          </section>
        )}
        {tab === 'recap' && <Recap entries={props.recap ?? []} theme={props.theme} chartStyle={props.chartStyle} />}
        {tab === 'lp' && <LpBreakdown {...props} />}
        {tab === 'trades' && (
          pl.trades.length === 0 ? <div className="panel res-nil"><Empty icon="chart" title="No trades this match">You held cash from start to finish. Next time, one small trade is enough to get going.</Empty></div> :
          <div className="all-trades">
          <div className="panel">
          <table className="grid trades-table">
            <thead><tr><th>Tier</th><th>Coin</th><th>Opened</th><th>Closed</th><th>Closed at</th><th>Result</th><th><Term k="drawdown">Worst point</Term></th><th>Share of money</th><th>How it closed</th></tr></thead>
            <tbody>
              {pl.trades.map((t, i) => (
                <tr key={t.id} className="row-in" style={{ ['--i' as string]: i }}>
                  <td><span className={`tier-chip tier-${t.tier}`}>{t.tier}</span></td><td><span className="cell-coin"><Coin symbol={t.symbol} size={26} /><b>{t.symbol}</b> <span className="faint">{positionTag(t)}</span></span></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td>
                  <td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)} ({positionTag(t) ? signedPct(t.netReturn, 1) : upDown(t.netReturn, 1)})</td>
                  <td className="mono">{pct(t.maxAdverse)}</td><td className="mono">{pct(t.peakExposure, 0)}</td><td>{CLOSED_BY[t.closedBy]}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5}>{pl.trades.length} trade{pl.trades.length === 1 ? '' : 's'}, {pl.trades.filter((t) => t.netPnl > 0).length} won</td><td className={`mono ${tradeSum > 0 ? 'up' : tradeSum < 0 ? 'down' : ''}`}>{signedUsd(tradeSum)}</td><td colSpan={3} className="faint">after fees</td></tr></tfoot>
          </table>
          </div>
          {/* With a few trades the table is short: your money through the match, with each trade on it, takes the rest of the page. */}
          {pl.trades.length <= 6 && <section className="panel at-story"><div className="panel-h"><h3>Your money, trade by trade</h3><span className="faint">Each dot is a trade. Bigger dot, bigger trade.</span></div><EquityStory result={r} review={review} still={still} /></section>}
          </div>
        )}
        {tab === 'highlights' && <Highlights result={r} newAchievements={props.newAchievements} />}
      </div>
    </div>
    </>
  );
}


function HeroStat({ label, value, sub, cls = '', i, count, countFrom = 0, still }: { label: ReactNode; value: string; sub: string; cls?: string; i: number; count?: number; countFrom?: number; still?: boolean }) {
  const v = useCountUp(count ?? 0, { ms: 1200, from: countFrom, still: still || count === undefined });
  return (
    <div className="rh-stat" style={{ ['--i' as string]: i }}>
      <div className="caps faint">{label}</div>
      <div className={`mono rh-v ${cls}`}><Figures text={count === undefined || still ? value : signedUsd(v)} /></div>
      <div className="faint rh-s">{sub}</div>
    </div>
  );
}

/** Final standings with a return bar for each competitor (bars grow from the zero line). */
function Standings({ result: r, still }: { result: MatchResult; still: boolean }) {
  const rows = [...r.competitors].sort((a, b) => a.placement - b.placement);
  const max = Math.max(0.001, ...rows.map((c) => Math.abs(c.metrics.netReturn)));
  return (
    <div className={`stand2 ${still ? 'still' : ''}`}>
      {rows.map((c, i) => {
        const v = c.metrics.netReturn;
        const w = (Math.abs(v) / max) * 50;
        return (
          <div key={c.id} className={`st2-row ${c.isPlayer ? 'me' : ''}`} style={{ ['--i' as string]: i }}>
            <span className="mono st2-place">{ordinal(c.placement)}</span>
            <span className="st2-name"><Avatar code={avatarOf(c)} size={28} />{c.isPlayer ? `${c.name} (you)` : c.name}{c.isBot && <span className="tag bot" title={c.strategy}>Bot</span>}{FORMATS[r.format].teamSize > 1 && <span className="faint st2-team">{r.teams[c.teamId].name}</span>}</span>
            <span className="st2-bar"><i className={v >= 0 ? 'pos' : 'neg'} style={{ width: `${w}%`, [v >= 0 ? 'left' : 'right']: '50%' }} /></span>
            <span className={`mono st2-v ${v > 0 ? 'up' : v < 0 ? 'down' : ''}`}>{signedPct(v)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Stat({ label, value, cls = '', i = 0 }: { label: ReactNode; value: string; cls?: string; i?: number }) {
  return <div className="stat" style={{ ['--i' as string]: i }}><div className="caps faint">{label}</div><div className={`mono stat-v ${cls}`}>{value}</div></div>;
}

function LpBreakdown(props: { result: MatchResult; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; reducedMotion: boolean }) {
  const lp = props.result.player.lp;
  const [shown, setShown] = useState(props.reducedMotion ? lp.modifiers.length : 0);
  const done = shown >= lp.modifiers.length;
  const timer = useRef<number>();
  useEffect(() => {
    if (done) { emitAudio('results.lp.total'); if (props.promoted) emitAudio('results.promotion'); return; }
    timer.current = window.setTimeout(() => { emitAudio('results.lp.modifier'); setShown((s) => s + 1); }, 650);
    return () => clearTimeout(timer.current);
  }, [shown, done, props.promoted]);
  return (
    <div className="lp">
      <section className="panel lp-sheet">
        <div className="panel-h"><h3>How your LP was worked out</h3>{!done && <button className="btn small" onClick={() => setShown(lp.modifiers.length)}>Skip</button>}</div>
        <div className="lp-list">
          {lp.modifiers.slice(0, shown).map((x) => (
            <div key={x.key} className={`lp-row ${x.points >= 0 ? 'pos' : 'neg'}`}>
              <div><b>{x.label}</b><div className="faint">{x.detail}</div></div>
              <div className={`mono lp-pts ${x.points >= 0 ? 'lp-pos' : 'lp-neg'}`}>{x.points >= 0 ? '+' : ''}{x.points} LP</div>
            </div>
          ))}
          {done && (
            <div className="lp-row lp-total">
              <div><b>Total</b>{lp.clamped && <div className="faint">Kept within the limits for one match</div>}</div>
              <div className={`mono lp-pts ${lp.total >= 0 ? 'lp-pos' : 'lp-neg'}`}>{lp.total >= 0 ? '+' : ''}{lp.total} LP</div>
            </div>
          )}
        </div>
      </section>
      <div className="panel rank-prog">
        <RankMark tier={(done ? props.rankAfter : props.rankBefore).tier} division={(done ? props.rankAfter : props.rankBefore).division} size={220} live />
        <div className="rank-from">Before this match: {rankLabel(props.rankBefore)}, {props.rankBefore.lp} LP</div>
        <b className="rank-now">{rankLabel(done ? props.rankAfter : props.rankBefore)}</b>
        <RankBar key={done ? 'after' : 'before'} before={props.rankBefore} after={done ? props.rankAfter : props.rankBefore} promoted={done && props.promoted} demoted={done && props.demoted} play={done} still={props.reducedMotion || !done} />
        <p className="faint">LP comes from where you finish, not from single trades. Matches on this PC are saved on this PC; online matches get their LP from the server.</p>
      </div>
    </div>
  );
}

function Highlights({ result, newAchievements }: { result: MatchResult; newAchievements: string[] }) {
  const t = result.player.trades;
  const best = [...t].sort((a, b) => b.netPnl - a.netPnl)[0];
  const worst = [...t].sort((a, b) => a.netPnl - b.netPnl)[0];
  const biggest = [...t].sort((a, b) => b.entryCost - a.entryCost)[0];
  const protectedExits = t.filter((x) => x.usedProtectiveOrder).length;
  const events = result.provenance.kind === 'historical' ? [] : result.events.filter((e) => e.type !== 'noise');
  return (
    <div className="hl">
      <section className="panel hl-col">
        <div className="panel-h"><h3>Your trades</h3></div>
        {t.length === 0 ? <Empty icon="chart" title="No trades this match" /> : <ul className="hl-list">
          {best && best.netPnl > 0 && <li><Coin symbol={best.symbol} size={34} /><div><b>Best trade</b><span>{best.symbol} {positionTag(best)}</span></div><strong className="mono up">{signedUsd(best.netPnl)}</strong></li>}
          {worst && worst.netPnl < 0 && <li><Coin symbol={worst.symbol} size={34} /><div><b>Biggest loss</b><span>{worst.symbol} {positionTag(worst)}</span></div><strong className="mono down">{signedUsd(worst.netPnl)}</strong></li>}
          {biggest && <li><Coin symbol={biggest.symbol} size={34} /><div><b>Biggest position</b><span>{biggest.symbol}, {pct(biggest.peakExposure, 0)} of your money</span></div><strong className="mono">{usd(biggest.entryCost, 0)}</strong></li>}
          <li><Emblem id="target" /><div><b>Closed by a stop or target</b><span>Set before the price got there</span></div><strong className="mono">{protectedExits} of {t.length}</strong></li>
        </ul>}
      </section>
      <section className="panel hl-col hl-events">
        <div className="panel-h"><h3>What moved the market</h3>{events.length > 0 && <span className="faint">{events.length} events, now it is over</span>}</div>
        {result.provenance.kind === 'historical'
          ? <Empty icon="chart" title="Real market history">This match replayed genuine prices, so the moves were the market's own. No news was shown.</Empty>
          : events.length === 0 ? <Empty icon="chart" title="A quiet session">Nothing out of the ordinary happened.</Empty>
          : <ol className="hl-list">{events.map((e) => <li key={e.id}><time className="mono">{simTime(e.time).slice(0, 5)}</time><div><b>{EVENT_LABEL[e.type]}</b><span>{e.title.replace(/^Market event · /, '')}</span></div></li>)}</ol>}
      </section>
      <section className="panel hl-col">
        <div className="panel-h"><h3>Achievements</h3></div>
        {newAchievements.length === 0 ? <Empty icon="trophy" title="No new ones this time">The full list is on your Profile, under Badges.</Empty>
          : <ul className="hl-list">{newAchievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id)!; return <li key={id} className="won"><Award id={a.id} /><div><b>{a.name}</b><span>{a.description}</span></div></li>; })}</ul>}
      </section>
    </div>
  );
}

const IND = { ema20: true, ema50: false, bollinger: false, volume: true };

/** Best and worst trade of the match, each on its asset's chart with entries/exits and the holding period shaded. */
function Recap({ entries, theme, chartStyle }: { entries: RecapEntry[]; theme?: string; chartStyle?: ChartStyle }) {
  if (!entries.length) return <div className="panel res-nil" data-testid="recap-empty"><Empty icon="chart" title="No finished trades to show">Your best and worst trade appear here on the chart, with where you got in and out.</Empty></div>;
  return (
    <div className="recap" data-testid="recap">
      {entries.map((e) => (
        <section key={e.kind} className={`panel recap-card ${e.kind}`}>
          <div className="panel-h">
            <h3><Coin symbol={e.trade.symbol} size={28} />{recapTitle(e)}: {e.trade.symbol} {positionTag(e.trade)}</h3>
            <span><span className={`tier-chip tier-${e.trade.tier}`}>{e.trade.tier}</span> <b className={`mono ${e.trade.netPnl > 0 ? 'up' : e.trade.netPnl < 0 ? 'down' : ''}`}>{signedUsd(e.trade.netPnl)} ({signedPct(e.trade.netReturn)})</b></span>
          </div>
          <div className="recap-chart">
            <CandleChart candles={e.candles} timeframeSec={e.timeframeSec} indicators={IND} markers={e.markers} headlines={[]} sessionOpen={e.sessionOpen} staticView style={chartStyle} themeKey={theme}
              highlights={[{ from: e.trade.openedTime, to: e.trade.closedTime, kind: e.kind, label: recapTitle(e) }]} />
          </div>
          <div className="recap-facts mono">
            <span><span className="faint">Held</span> {simTime(e.trade.openedTime)} → {simTime(e.trade.closedTime)}</span>
            <span><span className="faint">Entry</span> {fmtPrice(e.trade.avgEntryPrice)}</span>
            <span><span className="faint">Exit</span> {fmtPrice(e.trade.avgExitPrice)}</span>
            <span><span className="faint">Worst point</span> {pct(e.trade.maxAdverse)}</span>
            <span><span className="faint">Best point</span> {pct(e.trade.maxFavourable)}</span>
            <span><span className="faint">Fees</span> {usd(e.trade.fees)}</span>
            <span><span className="faint">Closed by</span> {CLOSED_BY[e.trade.closedBy]}</span>
          </div>
          <p className="faint recap-note">{lesson(e)}</p>
        </section>
      ))}
    </div>
  );
}

const recapTitle = (e: RecapEntry) => (e.kind === 'best' ? (e.trade.netPnl > 0 ? 'Best trade' : 'Smallest loss') : e.trade.netPnl >= 0 ? 'Smallest win' : 'Worst trade');

/** Plain, factual reading of the trade (no advice, no predictions). */
function lesson(e: RecapEntry) {
  const t = e.trade;
  if (t.closedBy === 'wiped') return `The price moved far enough against this ${positionTag(t)} trade to use up everything put into it.`;
  if (e.kind === 'best') {
    if (t.netReturn < 0 && t.maxFavourable < 0.005) return `This trade was never in profit. Its lowest point while open was ${pct(t.maxAdverse)}.`;
    if (t.maxFavourable > t.netReturn + 0.01) return `This trade was up ${pct(t.maxFavourable)} at its best and closed at ${pct(t.netReturn)}: part of the move was given back before the exit.`;
    if (t.usedProtectiveOrder) return 'Protected with a stop-loss or take-profit order while it was open.';
    return `Closed close to its best point (${pct(t.maxFavourable)}).`;
  }
  if (t.maxAdverse < -0.03 && !t.usedProtectiveOrder) return `It fell as far as ${pct(t.maxAdverse)} with no stop-loss attached. A protective order caps how far a trade can run against you.`;
  if (t.fees > Math.abs(t.netPnl) * 0.5) return `Fees were ${usd(t.fees)}, a large share of the result: short in-and-out trades pay the spread and fees twice.`;
  return `Lowest point while open was ${pct(t.maxAdverse)}.`;
}
