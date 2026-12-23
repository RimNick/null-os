import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RARITY, RARITY_ORDER } from '../../core/loot/loot';
import type { LootRarity } from '../../core/cosmetics/loot-items';
import { seasonBanner, seasonItemName, type SeasonBannerId } from '../../core/season/items';
import { CURRENT_SEASON, MILESTONES, nextMilestone, PRIZE_RULES, SEASON_PRIZES, type BoardRow, type Milestone, type SeasonBoard, type SeasonStep } from '../../core/season/season';
import { Avatar, avatarOf } from '../components/Avatar';
import { BannerArt } from '../components/art';
import { Icon } from '../components/Icon';
import { ordinal, signedUsd, usd } from '../format';
import { online, useOnline } from '../net/online';
import './season-bank.css';

/** What the leaderboard screens know: still asking, the answer, or why there is none. */
type BoardState = { board: SeasonBoard | null; error: string | null };
const REFRESH_MS = 20_000;
let kept: SeasonBoard | null = null;
/** The global leaderboard, refreshed while a screen shows it. The last answer is shown at once on the next visit. */
export function useSeasonBoard(): BoardState & { retry: () => void } {
  const net = useOnline();
  const [s, set] = useState<BoardState>({ board: kept, error: null });
  const [n, again] = useState(0);
  useEffect(() => {
    let alive = true;
    const ask = async () => {
      try { const board = await online.seasonBoard(); kept = board; if (alive) set({ board, error: null }); }
      catch (e) { if (alive) set((cur) => ({ board: cur.board, error: e instanceof Error ? e.message : 'Could not load the leaderboard.' })); }
    };
    void ask();
    const id = setInterval(() => { if (!document.hidden) void ask(); }, REFRESH_MS);
    return () => { alive = false; clearInterval(id); };
  }, [net.account?.token, net.url, n]);
  return { ...s, retry: () => again((x) => x + 1) };
}

// ---------------------------------------------------------------- rewards
const chestName = (r: LootRarity, n: number) => `${n > 1 ? `${n} ` : ''}${RARITY[r].label}${n > 1 ? ' chests' : ' chest'}`;
export function rewardNames(m: Milestone): string[] {
  return [...(m.items ?? []).map((k) => `${seasonItemName(k)} ${k.startsWith('title:') ? 'title' : 'banner'}`), ...RARITY_ORDER.filter((r) => m.chests?.[r]).map((r) => chestName(r, m.chests![r]!))];
}
const bannerOf = (items?: string[]) => items?.find((k) => k.startsWith('banner:'))?.slice(7) as SeasonBannerId | undefined;
const titleOf = (items?: string[]) => { const k = items?.find((x) => x.startsWith('title:')); return k ? seasonItemName(k) : undefined; };

function ChestMark({ rarity, count }: { rarity: LootRarity; count: number }) {
  return (
    <span className="sb-chest" style={{ ['--rc' as string]: RARITY[rarity].color }}>
      <svg viewBox="0 0 64 52" aria-hidden>
        <path d="M6 24V17C6 9 13 4 22 4h20c9 0 16 5 16 13v7z" fill="color-mix(in srgb, var(--rc) 34%, #141a17)" stroke="var(--rc)" strokeWidth="2" />
        <path d="M6 24h52v22a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="color-mix(in srgb, var(--rc) 20%, #0e1310)" stroke="var(--rc)" strokeWidth="2" />
        <path d="M16 5v44M48 5v44" stroke="var(--rc)" strokeWidth="2" opacity=".55" />
        <path d="M26 20h12v13l-6 4-6-4z" fill="var(--rc)" /><circle cx="32" cy="26" r="2.2" fill="#0e1310" />
      </svg>
      {count > 1 && <b>×{count}</b>}
    </span>
  );
}
/** A milestone's reward, drawn as what it is. */
function RewardArt({ m, big }: { m: Milestone; big?: boolean }) {
  const banner = bannerOf(m.items), title = titleOf(m.items), chest = RARITY_ORDER.find((r) => m.chests?.[r]);
  if (banner) return <span className="season-art-b"><BannerArt id={banner} uid={`sb-${banner}`} still={!big} /></span>;
  if (chest) return <ChestMark rarity={chest} count={m.chests![chest]!} />;
  return <span className="season-art-t">{big ? title : 'Title'}</span>;
}

// ---------------------------------------------------------------- shared pieces
/** Shown instead of your own numbers when there are none yet. */
function NotRanked({ onSignIn, signedIn, onPlay }: { onSignIn?: () => void; signedIn: boolean; onPlay?: () => void }) {
  return (
    <div className="sb-callout">
      <b>{signedIn ? 'Play one online match to get your place' : 'Sign in to climb'}</b>
      <p>{signedIn ? 'Ranked, Casual and Last Trader Standing all count. Winner Takes All moves it by the pot.' : 'Milestones and places are kept by the NULL server, so they need an account and online matches.'}</p>
      {signedIn ? onPlay && <button className="btn primary" onClick={onPlay}>Play</button> : onSignIn && <button className="btn primary" onClick={onSignIn} data-testid="board-signin">Sign in</button>}
    </div>
  );
}
function Trouble({ error, retry }: { error: string; retry: () => void }) {
  return <div className="sb-callout" role="status"><b>The leaderboard is not available</b><p>{error}</p><button className="btn" onClick={retry}>Try again</button></div>;
}
const daysLeft = (endsAt: string | null) => (endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - Date.now()) / 86_400_000)) : null);
const endText = (endsAt: string | null) => { const d = daysLeft(endsAt); return d === null ? '' : d === 0 ? 'The season is about to end' : `${d} ${d === 1 ? 'day' : 'days'} left`; };

// ---------------------------------------------------------------- the bank
type Go = { onSignIn?: () => void; onPlay?: () => void; onBoard?: () => void };
/** The Seasonal Bank and its milestones. */
export function BankTab({ onSignIn, onPlay, onBoard }: Go) {
  const { board, error, retry } = useSeasonBoard(), signedIn = !!useOnline().account;
  const you = board?.you ?? null, bank = you?.net ?? 0, reached = you?.reached ?? [];
  const next = nextMilestone(reached, bank);
  const [picked, pick] = useState<number | null>(null);
  const shown = MILESTONES.find((m) => m.at === picked) ?? next ?? MILESTONES[MILESTONES.length - 1];
  const got = reached.includes(shown.at);
  const from = [...MILESTONES].reverse().find((m) => m.at < (next?.at ?? Infinity))?.at ?? 0;
  const part = next ? Math.max(0, Math.min(1, (bank - (next === MILESTONES[0] ? 0 : from)) / (next.at - (next === MILESTONES[0] ? 0 : from)))) : 1;
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = rail.current, at = el?.querySelector<HTMLElement>('.next'); if (el && at) el.scrollLeft = at.offsetLeft - el.clientWidth / 2 + at.clientWidth / 2; }, [next?.at]);
  const move = (d: number) => rail.current?.scrollBy({ left: d * rail.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="sb" data-testid="bank-tab">
      <div className="season-hero">
        <div className="season-hero-txt">
          <h1>Seasonal Bank</h1>
          <p>Everything you win or lose in online matches this season, with Autopilot profits at half. Reach a milestone once and its reward is yours, even if the bank drops again.</p>
          {you ? <>
            <div className={`sb-total mono ${bank < 0 ? 'down' : ''}`} data-testid="bank-total">{signedUsd(bank)}</div>
            <div className="season-level-t"><b>{next ? `${usd(next.at - bank, 0)} to ${rewardNames(next).join(' and ')}` : 'Every milestone reached'}</b><span>{next && usd(next.at, 0)}</span></div>
            <div className="clan-bar tall"><i style={{ width: `${part * 100}%` }} /></div>
            {you.place !== null && <button className="sb-place" onClick={onBoard}><span>Global leaderboard</span><b>{ordinal(you.place)} of {board!.players}</b><span>{you.ahead ? `${usd(you.ahead.gap)} to pass ${you.ahead.name}` : 'Nobody is ahead of you'}</span><i aria-hidden>›</i></button>}
          </> : error ? <Trouble error={error} retry={retry} /> : board ? <NotRanked signedIn={signedIn} onSignIn={onSignIn} onPlay={onPlay} /> : <p className="faint" role="status">Loading your bank…</p>}
        </div>
        <div className="season-feature" key={shown.at}>
          <RewardArt m={shown} big />
          <div><span className={`season-state ${got ? 'got' : ''}`}>{got ? 'Yours' : shown.at === next?.at ? 'Next reward' : 'Milestone'}</span><h2>{usd(shown.at, 0)}</h2>{rewardNames(shown).map((n) => <p key={n}>{n}</p>)}{shown.items && <p className="faint">Only the Seasonal Bank gives this.</p>}</div>
        </div>
      </div>
      <div className="season-rail-wrap">
        <button className="season-arrow" onClick={() => move(-1)} aria-label="Earlier milestones">‹</button>
        <div className="season-rail" ref={rail}>
          {MILESTONES.map((m) => {
            const has = reached.includes(m.at), isNext = m.at === next?.at;
            return (
              <button key={m.at} className={`season-step sb-step ${has ? 'got' : ''} ${isNext ? 'next' : ''} ${shown.at === m.at ? 'on' : ''}`} onClick={() => pick(m.at)} aria-label={`${usd(m.at, 0)}: ${rewardNames(m).join(' and ')}${has ? ', reached' : ''}`}>
                <span className="season-card"><RewardArt m={m} /><span className="season-card-n">{titleOf(m.items) && !bannerOf(m.items) ? titleOf(m.items) : rewardNames(m)[0]}</span>{has && <span className="season-tick"><Icon name="check" size={14} /></span>}</span>
                <span className="season-line"><i style={{ width: `${has ? 100 : isNext ? part * 100 : 0}%` }} /></span>
                <span className="season-n mono">{usd(m.at, 0)}</span>
              </button>
            );
          })}
        </div>
        <button className="season-arrow" onClick={() => move(1)} aria-label="Later milestones">›</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the leaderboard
const face = (r: { name: string; avatar?: string }) => avatarOf({ name: r.name, avatar: r.avatar });
const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
function Row({ r }: { r: BoardRow }) {
  return (
    <li className={r.you ? 'you' : ''} data-testid={r.you ? 'board-you' : undefined}>
      <b className="sb-n">{r.place}</b><Avatar code={face(r)} size={36} /><span className="sb-name">{r.name}{r.you && <em>You</em>}</span>
      <span className="sb-m">{r.matches} {r.matches === 1 ? 'match' : 'matches'}</span><span className={`mono sb-net ${tone(r.net)}`}>{signedUsd(r.net)}</span>
    </li>
  );
}
function Podium({ rows }: { rows: BoardRow[] }) {
  return (
    <ol className="sb-podium">
      {[rows[1], rows[0], rows[2]].map((r, i) => {
        const place = [2, 1, 3][i];
        return (
          <li key={place} className={`p${place} ${r?.you ? 'you' : ''}`} style={{ order: i }}>
            {r ? <><Avatar code={face(r)} size={place === 1 ? 104 : 80} /><b>{r.name}</b><span className={`mono ${tone(r.net)}`}>{signedUsd(r.net)}</span></> : <span className="sb-open">Open</span>}
            <i><span>{place}</span></i>
          </li>
        );
      })}
    </ol>
  );
}
/** The global leaderboard, your own place in it, and what the top places win. */
export function BoardTab({ onSignIn, onPlay }: Go) {
  const { board, error, retry } = useSeasonBoard(), signedIn = !!useOnline().account;
  if (!board) return <div className="sb">{error ? <Trouble error={error} retry={retry} /> : <p className="faint" role="status">Loading the leaderboard…</p>}</div>;
  const you = board.you, rest = board.top.slice(3), inTop = you?.place != null && you.place <= board.top.length;
  const prizes = SEASON_PRIZES[board.season.id] ?? [];
  return (
    <div className="sb sb-board" data-testid="board-tab">
      <section>
        <header className="sb-head"><div><h1>Global leaderboard</h1><p>Most earned in {board.season.name}. {board.players} {board.players === 1 ? 'player' : 'players'}, real people only.</p></div>{board.season.endsAt && <span>{endText(board.season.endsAt)}</span>}</header>
        {board.players === 0 ? <div className="sb-callout"><b>Nobody is ranked yet</b><p>The first online match of the season takes first place.</p></div> : <>
          <Podium rows={board.top} />
          {rest.length > 0 && <ol className="sb-rows">{rest.map((r) => <Row key={r.place} r={r} />)}</ol>}
          {you && !inTop && you.around.length > 0 && <><div className="sb-gap" aria-hidden>···</div><ol className="sb-rows">{you.around.map((r) => <Row key={r.place} r={r} />)}</ol></>}
        </>}
      </section>
      <aside>
        {you?.place != null ? (
          <div className="sb-you">
            <span>Your place</span><b className="sb-big">{ordinal(you.place)}</b><span className={`mono ${tone(you.net)}`}>{signedUsd(you.net)}</span>
            {you.ahead ? <div className="sb-rival"><Avatar code={face(you.ahead)} size={48} /><p><b>{usd(you.ahead.gap)}</b> to pass <b>{you.ahead.name}</b> for {ordinal(you.ahead.place)}</p></div> : <p className="sb-lead">Nobody is ahead of you. Everybody is coming.</p>}
          </div>
        ) : <NotRanked signedIn={signedIn} onSignIn={onSignIn} onPlay={onPlay} />}
        {prizes.length > 0 && <section className="sb-prizes">
          <h2>When the season ends</h2><p>Won once, by these places, and never given again.</p>
          <ul>{prizes.map((t) => { const b = bannerOf(t.items); return (
            <li key={t.upTo}>
              <span className="sb-prize-art">{b ? <BannerArt id={b} uid={`pz-${b}`} still={t.upTo !== 1} /> : <Icon name="trophy" size={26} />}</span>
              <div><b>{t.label}</b>{b && <span>{seasonBanner(b)!.name} banner{seasonBanner(b)!.animated ? ', animated' : ''}</span>}<span>{titleOf(t.items)} title</span></div>
            </li>); })}</ul>
          <p className="faint">Needs {PRIZE_RULES.minMatches} finished online matches and a total above $0. Higher places also get the prizes below them.</p>
        </section>}
        <p className="faint sb-rules">Ranked, Casual and Last Trader Standing count, boosted wins in full. Profits the Autopilot makes count half, its losses in full. Winner Takes All adds the pot or takes your stake, whatever you made in the match. Matches on this PC against bots and custom lobbies do not count.</p>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- after a match
/** What an online match did for the bank's milestones and your place. */
export function SeasonStepCard({ step, bank, onBoard }: { step: SeasonStep; bank: number; onBoard?: () => void }) {
  const reached = MILESTONES.filter((m) => step.reached.includes(m.at));
  const next = MILESTONES.find((m) => m.at === step.next);
  const up = step.place !== null && step.placeBefore !== null ? step.placeBefore - step.place : 0;
  const cell = (label: string, main: ReactNode, sub: ReactNode, cls = '') => <div className={cls}><span>{label}</span><b>{main}</b><em>{sub}</em></div>;
  return (
    <div className="sb-step-card" data-testid="season-step">
      {reached.map((m) => <div key={m.at} className="sb-won"><span className="sb-won-art"><RewardArt m={m} /></span><div><span>Milestone reached: {usd(m.at, 0)}</span><b>{rewardNames(m).join(' and ')}</b></div></div>)}
      {step.place !== null && cell('Global leaderboard', <>{ordinal(step.place)}{up !== 0 && <i className={up > 0 ? 'up' : 'down'}>{up > 0 ? '▲' : '▼'} {Math.abs(up)}</i>}</>, step.ahead ? `${usd(step.ahead.gap)} to pass ${step.ahead.name}` : 'Nobody is ahead of you')}
      {next && cell('Next milestone', usd(next.at, 0), `${usd(next.at - bank, 0)} to ${rewardNames(next).join(' and ')}`)}
      {onBoard && <button className="btn" onClick={onBoard}>Leaderboard</button>}
    </div>
  );
}

/** Days left, for places that only need the clock. */
export const seasonEnds = () => endText(CURRENT_SEASON.endsAt);
