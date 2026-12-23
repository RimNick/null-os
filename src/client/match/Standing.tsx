import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BOUNTY_NAMES, type BountyClaim, type BountyLevel } from '../../core/match/bounty';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import { coins, sparks } from '../components/sparks';
import { clock, ordinal, signedUsd, usd } from '../format';
import { useCountUp } from '../screens/ResultsFx';
import type { MatchView } from '../net/view';
import { onTheLine } from './board';
import './standing.css';

/**
 * Last Trader Standing and the bounty on the leader, on screen (0.3.40): the knockout clock, the bounty tag, a card for
 * each bounty from a small Bronze badge up to the wanted poster, the payout, and what a knocked-out player sees. The
 * cards sit over the coin list (PC) or the lower side panel (phone), never over the chart or the trade buttons, and
 * never take the pointer. `bold` (full effects) adds movement, sparks and coins; the calm level only fades.
 */
const TIER = ['', 'bronze', 'silver', 'gold', 'wanted'] as const;

/** A sheriff's star, one per size. */
export function BountyStar({ level, size = 22 }: { level: BountyLevel; size?: number }) {
  if (!level) return null;
  const pts = Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6 - Math.PI / 2, r = i % 2 ? 9.2 : 15; return `${(16 + r * Math.cos(a)).toFixed(2)},${(16 + r * Math.sin(a)).toFixed(2)}`; }).join(' ');
  return (
    <svg className={`b-star ${TIER[level]}`} viewBox="0 0 32 32" width={size} height={size} role="img" aria-label={`${BOUNTY_NAMES[level]} bounty`}>
      <polygon points={pts} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="6.6" className="b-in" />
      <text x="16" y="19.7" textAnchor="middle" fontSize="10.5" fontWeight="800">$</text>
    </svg>
  );
}

const nameOf = (match: MatchView, id: string | null) => match.competitors.find((c) => c.id === id)?.name ?? '';

/** Header: when the next trader goes out and who that is right now. */
export function KnockoutStat({ match }: { match: MatchView }) {
  const line = onTheLine(match), next = match.nextOutMs, me = match.player.id;
  const mine = match.outs.find((o) => o.id === me);
  const secs = next === null ? null : Math.ceil(next / 1000);
  const danger = !!line && line.id === me && match.phase === 'live';
  const hot = danger && secs !== null && secs <= 10;
  useEffect(() => { if (hot) emitAudio('match.countdown'); }, [hot ? secs : null]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!line || next === null) return null;
  const holding = match.player.account.openPositions().length > 0;
  const idle = !mine && !holding && match.phase === 'live' && match.sittingOut.includes(me);
  return (
    <div className={`m-stat big ko-stat ${danger ? 'danger' : ''} ${hot ? 'hot' : ''}`} data-testid="knockout" title="Last place is knocked out each time this reaches zero. Anyone who has not held a trade this round goes first.">
      <span className="caps">{danger ? 'You go out in' : 'Next knockout'}</span>
      <span className="mono">{clock(next)} <span className="m-sub">{match.phase === 'prep' ? 'after the start' : danger ? (line.idle ? (holding ? 'hold your trade' : 'trade now') : `${usd(line.gap, 0)} behind`) : idle ? 'trade to stay in' : `Last: ${line.name}`}</span></span>
    </div>
  );
}

/** The strip above the leaderboard: the bounty on the leader, and the wait before a new leader is paid. */
export function BountyBar({ match }: { match: MatchView }) {
  const b = match.bounty, me = match.player.id;
  if (!b || match.phase !== 'live') return null;
  const wait = Math.ceil(b.holdMs / 1000), on = b.level > 0;
  return (
    <section className={`panel bounty-bar ${TIER[b.level]} ${on && b.challenger ? 'chased' : ''}`} data-testid="bounty" title="Take first place and hold it for a few seconds to collect the bounty. A leader who holds on to the end collects their own. The money comes from the game, never from the leader.">
      {on && <BountyStar level={b.level} size={30} />}
      <span className="bb-txt"><b>{!on ? 'No bounty yet' : b.level === 4 ? 'Most Wanted' : `${BOUNTY_NAMES[b.level]} bounty`}</b>
        <span>{!on ? (b.closed ? 'Too late for a new one' : 'It goes on whoever holds first') : b.challenger ? (b.challenger === me ? `Hold first: yours in ${wait}s` : `${nameOf(match, b.challenger)} gets it in ${wait}s`) : `${b.holder === me ? 'On you' : `On ${nameOf(match, b.holder)}`}${b.closed ? ', no more claims' : ''}`}</span></span>
      {on && <strong className="mono">{usd(b.amount, 0)}</strong>}
    </section>
  );
}

type Show = { id: number } & ({ kind: 'level'; level: BountyLevel; holder: string; amount: number } | { kind: 'claim'; claim: BountyClaim });
const levelMs = [0, 1900, 2300, 2900, 4600];
const holdOf = (s: Show) => (s.kind === 'level' ? levelMs[s.level] : s.claim.level === 4 ? 4400 : 3000);
const LEVEL_SOUND: AudioEvent[] = ['moment.streak', 'moment.streak', 'moment.high', 'moment.high', 'moment.lead'];

/** Turns bounty changes into cards, one at a time. Whatever was already true when the screen opened makes no card. */
function useShows(match: MatchView): Show | null {
  const b = match.bounty;
  const seen = useRef({ holder: b?.holder ?? null, level: b?.level ?? 0, claims: b?.claims.length ?? 0 });
  const seq = useRef(0);
  const [queue, setQueue] = useState<Show[]>([]);
  const claims = b?.claims.length ?? 0, holder = b?.holder ?? null, level = b?.level ?? 0;
  useEffect(() => {
    if (!b) return;
    const was = seen.current;
    seen.current = { holder, level, claims };
    const next: Show[] = [];
    const claim = claims > was.claims ? b.claims[claims - 1] : null;
    // A leader paid at the final bell sees it in the final tally, not here.
    if (claim && claim.by !== claim.from) next.push({ id: ++seq.current, kind: 'claim', claim });
    // The payout card already says that the new leader carries a Bronze bounty.
    const grown = level > (was.holder === holder ? was.level : 0);
    if (holder && grown && !(claim && level === 1)) next.push({ id: ++seq.current, kind: 'level', level: level as BountyLevel, holder, amount: b.amount });
    if (next.length) setQueue((q) => [...q.filter((s, i) => i === 0 || s.kind === 'claim' || s.level > 2), ...next].slice(0, 3));
  }, [claims, holder, level]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = queue[0] ?? null;
  useEffect(() => {
    if (!now) return;
    const t = setTimeout(() => setQueue((q) => q.filter((x) => x !== now)), holdOf(now));
    return () => clearTimeout(t);
  }, [now]);
  return now;
}

const face = (match: MatchView, id: string) => { const c = match.competitors.find((x) => x.id === id); return c ? avatarOf(c) : avatarOf({ name: id }); };

function Poster({ match, holder, amount, paid }: { match: MatchView; holder: string; amount: number; paid?: string }) {
  return (
    <div className={`b-poster ${paid ? 'paid' : ''}`}>
      <i className="b-nail" aria-hidden />
      <div className="b-wanted">Wanted</div>
      <div className="b-most">Most wanted trader</div>
      <div className="b-photo"><Avatar code={face(match, holder)} size={120} /></div>
      <div className="b-name">{holder === match.player.id ? 'You' : nameOf(match, holder)}</div>
      <div className="b-reward"><span>Reward</span><b>{usd(amount, 0)}</b></div>
      <div className="b-how">{paid ? '\u00a0' : 'for taking first place'}</div>
      {paid && <div className="b-stamp">Claimed</div>}
    </div>
  );
}

const WHY = ['', 'has first place', 'keeps first place', 'is running this match', ''];

function LevelCard({ match, show }: { match: MatchView; show: Extract<Show, { kind: 'level' }> }) {
  const box = useRef<HTMLDivElement>(null);
  const mine = show.holder === match.player.id;
  useEffect(() => {
    emitAudio(LEVEL_SOUND[show.level]);
    if (show.level < 3) return;
    const t = setTimeout(() => sparks(box.current?.querySelector('.b-poster, .b-medal'), show.level === 4 ? '#e8c987' : 'var(--gold)', show.level === 4 ? 46 : 26, show.level === 4 ? 110 : 70), show.level === 4 ? 420 : 260);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`b-card level ${TIER[show.level]}`} ref={box} style={{ '--hold': `${levelMs[show.level]}ms` } as CSSProperties} data-testid={`bounty-${TIER[show.level]}`}>
      {show.level === 4 ? <Poster match={match} holder={show.holder} amount={show.amount} /> : (
        <>
          <div className="b-medal"><BountyStar level={show.level} size={[0, 44, 58, 76][show.level]} />{show.level >= 2 && <Avatar code={face(match, show.holder)} size={show.level === 3 ? 64 : 46} />}</div>
          <div className="b-txt"><b>{BOUNTY_NAMES[show.level]} bounty</b><strong className="mono">{usd(show.amount, 0)}</strong><span>{mine ? (show.level === 1 ? 'on you: hold on to first' : 'on you: they are coming') : `${nameOf(match, show.holder)} ${WHY[show.level]}`}</span></div>
        </>
      )}
    </div>
  );
}

function ClaimCard({ match, claim, bold }: { match: MatchView; claim: BountyClaim; bold: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const mine = claim.by === match.player.id, lost = claim.from === match.player.id, wanted = claim.level === 4;
  const [paid, setPaid] = useState(!wanted || !bold);
  const v = useCountUp(claim.amount, { play: paid, ms: 900, still: !bold });
  useEffect(() => { if (paid) return; const t = setTimeout(() => setPaid(true), 1500); return () => clearTimeout(t); }, [paid]);
  useEffect(() => {
    if (!paid) return;
    emitAudio(mine ? 'moment.target' : lost ? 'moment.rank_down' : 'moment.close');
    const q = (s: string) => box.current?.querySelector(s) ?? null;
    const n = 6 + claim.level * 4;
    coins(q('.b-from'), q('.b-by'), 'var(--gold)', n);
    const t = mine ? setTimeout(() => { sparks(q('.b-by'), 'var(--gold)', 30, 80); coins(q('.b-by'), document.querySelector('[data-money]'), 'var(--gold)', n); }, 900) : undefined;
    return () => clearTimeout(t);
  }, [paid]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`b-card claim ${TIER[claim.level]} ${mine ? 'mine' : ''}`} ref={box} style={{ '--hold': `${wanted ? 4400 : 3000}ms` } as CSSProperties} data-testid="bounty-claim">
      {!paid ? <Poster match={match} holder={claim.from} amount={claim.amount} paid="yes" /> : (
        <>
          <div className="b-pair"><span className="b-from"><Avatar code={face(match, claim.from)} size={52} /></span><BountyStar level={claim.level} size={34} /><span className="b-by"><Avatar code={face(match, claim.by)} size={72} /></span></div>
          <div className="b-txt"><b>{mine ? 'You claim the bounty' : `${nameOf(match, claim.by)} claims it`}</b><strong className="mono">{signedUsd(v).replace(/\.\d+$/, '')}</strong><span>{lost ? 'the bounty on you is gone' : `${BOUNTY_NAMES[claim.level]} bounty on ${nameOf(match, claim.from)}`}</span></div>
        </>
      )}
    </div>
  );
}

/** The bounty cards. Goes inside the part of the screen they may cover. */
export function BountyShow({ match, bold }: { match: MatchView; bold: boolean }) {
  const show = useShows(match);
  if (!show || match.phase === 'settled') return null;
  return (
    <div className={`bounty-show ${bold ? 'bold' : 'calm'}`} aria-live="polite" key={show.id}>
      {show.kind === 'level' ? <LevelCard match={match} show={show} /> : <ClaimCard match={match} claim={show.claim} bold={bold} />}
    </div>
  );
}

/** Calls `say` each time someone is knocked out (not for you: OutCard tells you). */
export function useKnockouts(match: MatchView, say: (title: string, sub: string) => void) {
  const seen = useRef(match.outs.length);
  const n = match.outs.length;
  useEffect(() => {
    const fresh = match.outs.slice(seen.current);
    seen.current = n;
    const last = fresh[fresh.length - 1];
    if (!last || match.phase !== 'live' || last.id === match.player.id) return;
    const left = match.competitors.length - n;
    emitAudio('moment.stop');
    say(`${nameOf(match, last.id)} is out`, match.isOut(match.player.id) ? `${left} left` : left === 2 ? 'Just the two of you now' : `You are through. ${left} left`);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** "You are out": keep watching, or go straight to your results. Shrinks to a bar once you choose to watch. */
export function OutCard({ match, bold, onResults }: { match: MatchView; bold: boolean; onResults: () => void }) {
  const [watch, setWatch] = useState(false);
  const mine = match.outs.find((o) => o.id === match.player.id);
  const out = !!mine;
  useEffect(() => { if (out) emitAudio('moment.stop'); }, [out]);
  if (!mine || match.phase !== 'live') return null;
  const of = match.competitors.length;
  const left = of - match.outs.length;
  const see = <button className="btn primary" onClick={onResults} data-testid="out-results">See my results</button>;
  if (watch) return <div className="out-bar" data-testid="out-bar"><span>You finished <b>{ordinal(mine.place)}</b>. Watching the last {left}.</span>{see}</div>;
  return (
    <div className={`out-back ${bold ? 'bold' : ''}`} data-testid="out-card">
      <div className="out-card" role="dialog" aria-label="You are out">
        <div className="out-face"><Avatar code={avatarOf(match.player)} size={112} /></div>
        <h2>You are out</h2>
        <p><b>{ordinal(mine.place)}</b> of {of}, with {usd(match.player.account.equity(), 0)}</p>
        <p className="faint">Your trades are closed and your money is locked in.</p>
        <div className="out-btns"><button className="btn" onClick={() => setWatch(true)} data-testid="out-watch">Keep watching</button>{see}</div>
      </div>
    </div>
  );
}
