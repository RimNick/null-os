import { emitAudio } from '../audio/hooks';
import { Avatar } from '../components/Avatar';
import { myAvatar } from '../state/avatar';
import { sparks } from '../components/sparks';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CURRENT_SEASON, seasonBank, seasonLevel, seasonXp, type Profile } from '../state/profile';
import { ACCENTS, BADGES, PATTERNS, SEASON_TRACK, TRACK_LEVELS, XP_PER_LEVEL, xpIntoLevel, type SeasonRecap, type TrackReward } from '../state/progression';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { BannerArt } from '../components/art';
import { rankLabel } from '../../core/scoring/ranks';
import { signedPct, signedUsd, usd } from '../format';
import { resetsAt, view, type ChallengeState, type ChallengeView } from '../state/challenges';
import { loadAcademy } from '../state/academy';
import { BankTab, BoardTab } from '../season/SeasonBank';
import { badgesOf } from '../state/cosmetics';
import './season.css';

/** What a level's reward is, in plain words. */
const KIND: Record<TrackReward['kind'], string> = { pattern: 'Banner pattern', accent: 'Banner accent', title: 'Title', badge: 'Badge' };
export const rewardName = (r: TrackReward) => r.name.replace(/^Title: /, '').replace(/ (pattern|accent)$/, '');

export type SeasonTab = 'track' | 'bank' | 'board' | 'challenges' | 'history';

/**
 * Season (0.3.6, laid out as a hub in 0.3.35): the free Season Track, daily and weekly challenges, badges and past seasons.
 * Every level is earned by playing ranked matches (Personal Trading adds a little). Nothing is for sale.
 */
export function SeasonScreen({ profile, onRecap, challenges, onClaim, initial, onSignIn, onPlay }: { /** Section to open first. */ initial?: SeasonTab; onSignIn?: () => void; onPlay?: () => void; profile: Profile; onRecap: (r: SeasonRecap) => void; challenges?: ChallengeState; onClaim?: (id: string) => void }) {
  const level = seasonLevel(profile);
  const ready = challenges ? view(challenges, loadAcademy()).filter((c) => c.done && !c.claimed).length : 0;
  const [tab, setTab] = useState<SeasonTab>(initial ?? (ready > 0 ? 'challenges' : 'track'));
  const now: SeasonRecap = { seasonId: CURRENT_SEASON.id, seasonName: CURRENT_SEASON.name, endedAt: '', matches: profile.season.matches, wins: profile.season.wins, lpNet: profile.season.lpNet, bank: seasonBank(profile), bestReturn: profile.season.bestReturn, level, rankLabel: rankLabel(profile.rank), badge: null };
  return (
    <>
      <SubNav label="Season" active={tab} onPick={setTab} tabs={[{ id: 'track', label: 'Season track' }, { id: 'bank', label: 'Seasonal Bank' }, { id: 'board', label: 'Leaderboard' }, { id: 'challenges', label: 'Challenges', badge: ready }, { id: 'history', label: 'Badges and history' }]}>
        <button onClick={() => onRecap(now)} data-testid="season-recap-now">Season so far</button>
      </SubNav>
      <div className="page season-page" data-testid="season" key={tab}>
        {tab === 'track' && <Track profile={profile} />}
        {tab === 'bank' && <BankTab onSignIn={onSignIn} onPlay={onPlay} onBoard={() => setTab('board')} />}
        {tab === 'board' && <BoardTab onSignIn={onSignIn} onPlay={onPlay} />}
        {tab === 'challenges' && challenges && <Challenges state={challenges} onClaim={(id) => onClaim?.(id)} />}
        {tab === 'history' && <History profile={profile} onRecap={onRecap} />}
      </div>
    </>
  );
}

function Track({ profile }: { profile: Profile }) {
  const xp = seasonXp(profile), level = seasonLevel(profile), into = xpIntoLevel(xp);
  const daysLeft = Math.max(0, Math.ceil((Date.parse(CURRENT_SEASON.endsAt) - Date.now()) / 86_400_000));
  const next = SEASON_TRACK.find((r) => r.level > level);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = SEASON_TRACK.find((r) => r.level === picked) ?? next ?? SEASON_TRACK[SEASON_TRACK.length - 1];
  const got = shown.level <= level;
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rail.current, at = el?.querySelector<HTMLElement>('.next, .got:last-of-type');
    if (el && at) el.scrollLeft = at.offsetLeft - el.clientWidth / 2 + at.clientWidth / 2;
  }, []);
  const move = (d: number) => rail.current?.scrollBy({ left: d * rail.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <>
      <div className="season-hero">
        <div className="season-hero-txt">
          <h1>{CURRENT_SEASON.name}</h1>
          <p>{daysLeft} days left. The track is free, and every reward is earned by playing and yours to keep.</p>
          <div className="season-level"><span className="clan-diamond"><b>{level}</b></span>
            <div>
              <div className="season-level-t"><b>{level >= TRACK_LEVELS ? 'Track complete' : `Level ${level} of ${TRACK_LEVELS}`}</b><span>{level >= TRACK_LEVELS ? `${xp.toLocaleString()} XP this season` : `${into} / ${XP_PER_LEVEL} XP`}</span></div>
              <div className="clan-bar tall"><i style={{ width: `${level >= TRACK_LEVELS ? 100 : (into / XP_PER_LEVEL) * 100}%` }} /></div>
            </div>
          </div>
          <dl className="season-how">
            <div><dt>120</dt><dd>for a ranked match</dd></div><div><dt>Up to 80</dt><dd>for your placing</dd></div><div><dt>60</dt><dd>for a win</dd></div><div><dt>Up to 60</dt><dd>for profit</dd></div><div><dt>40</dt><dd>for a Personal session</dd></div>
          </dl>
        </div>
        <div className="season-feature" key={shown.id}>
          <RewardArt r={shown} big face={<Avatar code={myAvatar(profile)} size={80} />} />
          <div><span className={`season-state ${got ? 'got' : ''}`}>{got ? 'Unlocked' : shown.level === next?.level ? 'Next reward' : `Unlocks at level ${shown.level}`}</span><h2>{rewardName(shown)}</h2><p>{KIND[shown.kind]}, level {shown.level}</p>{!got && <p>{((shown.level - level) * XP_PER_LEVEL - into).toLocaleString()} XP to go</p>}</div>
        </div>
      </div>
      <div className="season-rail-wrap">
        <button className="season-arrow" onClick={() => move(-1)} aria-label="Earlier levels">‹</button>
        <div className="season-rail" ref={rail}>
          {Array.from({ length: TRACK_LEVELS }, (_, i) => i + 1).map((lv) => {
            const r = SEASON_TRACK.find((x) => x.level === lv);
            const cls = `season-step ${lv <= level ? 'got' : ''} ${lv === level + 1 ? 'next' : ''} ${r ? '' : 'bare'} ${r && shown.level === lv ? 'on' : ''}`;
            const fill = lv <= level ? 100 : lv === level + 1 ? (into / XP_PER_LEVEL) * 100 : 0;
            return (
              <button key={lv} className={cls} disabled={!r} onClick={() => setPicked(lv)} aria-label={r ? `Level ${lv}: ${r.name}` : `Level ${lv}`}>
                <span className="season-card">{r && <><RewardArt r={r} /><span className="season-card-n">{rewardName(r)}</span>{lv <= level && <span className="season-tick"><Icon name="check" size={14} /></span>}</>}</span>
                <span className="season-line"><i style={{ width: `${fill}%` }} /></span>
                <span className="season-n">{lv}</span>
              </button>
            );
          })}
        </div>
        <button className="season-arrow" onClick={() => move(1)} aria-label="Later levels">›</button>
      </div>
    </>
  );
}

/** A reward drawn as what it is: a banner for patterns and accents, the words for a title, a medal for a badge. */
export function RewardArt({ r, big, face }: { r: TrackReward; big?: boolean; face?: ReactNode }) {
  const uid = `${big ? 'big' : 'st'}-${r.id}`;
  if (r.kind === 'pattern') return <span className="season-art-b"><BannerArt id="obsidian" uid={uid} pattern={r.id} accent="#baff86" />{face}</span>;
  if (r.kind === 'accent') return <span className="season-art-b"><BannerArt id="obsidian" uid={uid} accent={ACCENTS.find((a) => a.id === r.id)?.color} />{face}</span>;
  if (r.kind === 'badge') return <span className="season-art-m"><svg viewBox="0 0 24 24" aria-hidden><path d="M12 1.5 20.5 6v6c0 5-4 8.7-8.5 10.5C7.5 20.7 3.5 17 3.5 12V6Z" fill="none" stroke="currentColor" strokeWidth="1.2" /><path d="M12 6.5l1.700 3.500 3.800.5-2.800 2.700.7 3.800-3.400-1.800L8.600 17l.7-3.800-2.800-2.700 3.800-.5Z" fill="currentColor" /></svg></span>;
  return <span className="season-art-t">{big ? rewardName(r) : 'Title'}</span>;
}

function History({ profile, onRecap }: { profile: Profile; onRecap: (r: SeasonRecap) => void }) {
  const badges = badgesOf(profile, Object.keys(BADGES)), past = profile.pastSeasons ?? [], level = seasonLevel(profile), s = profile.season;
  return (
    <div className="season-hist">
      <section>
        <h2>Your badges</h2>
        <p>Earned at track levels 10, 20 and 30, and for finishing a season you played in.</p>
        <div className="season-badges">
          {Object.entries(BADGES).map(([k, b]) => {
            const at = Number(b.name.match(/Level (\d+)/)?.[1] ?? 0), have = badges.some((x) => x.replace(/^s\d+_/, 's0_') === k) || (at > 0 && level >= at);
            return <div key={k} className={`season-badge tone-${b.tone} ${have ? 'got' : 'off'}`}><BadgeShield mark={at ? String(at) : '★'} /><b>{b.name.replace(/^Season 0 · /, '')}</b>
              <span>{have ? 'Earned' : at ? `${at - level} levels to go` : 'Finish the season'}</span></div>;
          })}
          {badges.filter((b) => !(b.replace(/^s\d+_/, 's0_') in BADGES) || !b.startsWith('s0_')).map((b) => <div key={b} className="season-badge got"><Badge id={b} /></div>)}
        </div>
      </section>
      <section>
        <h2>This season so far</h2>
        <p>{CURRENT_SEASON.name}, counted from your ranked matches.</p>
        <dl className="season-now">
          <div><dt>Matches</dt><dd>{s.matches}</dd></div><div><dt>Wins</dt><dd>{s.wins}</dd></div>
          <div><dt>Season bank</dt><dd className={seasonBank(profile) > 0 ? 'up' : seasonBank(profile) < 0 ? 'down' : ''}>{signedUsd(seasonBank(profile))}</dd></div>
          <div><dt>LP</dt><dd>{s.lpNet >= 0 ? '+' : '−'}{Math.abs(s.lpNet)}</dd></div>
          <div><dt>Rank</dt><dd>{rankLabel(profile.rank)}</dd></div><div><dt>Track level</dt><dd>{level}</dd></div>
        </dl>
        <h2 className="season-past-h">Past seasons</h2>
        {past.length === 0 && <p>{CURRENT_SEASON.name} is your first. Its recap lands here when it ends.</p>}
        {past.map((r) => (
          <button key={r.seasonId} className="ps-row" onClick={() => onRecap(r)}><b>{r.seasonName}</b><span className="faint">{r.matches} matches, level {r.level}, {r.rankLabel}</span><b className={`mono ${r.bank >= 0 ? 'up' : 'down'}`}>{signedUsd(r.bank)}</b></button>
        ))}
      </section>
    </div>
  );
}

export function Badge({ id }: { id: string }) {
  const key = id.replace(/^s\d+_/, 's0_');
  const b = BADGES[key];
  const season = id.match(/^s(\d+)_/)?.[1] ?? '0';
  return <span className={`badge tone-${b?.tone ?? 'silver'}`} title={b?.name.replace('Season 0', `Season ${season}`) ?? id}><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 2L20 6V12C20 17 16 20.5 12 22C8 20.5 4 17 4 12V6Z" fill="currentColor" /></svg>{b?.name.replace('Season 0', `Season ${season}`) ?? id}</span>;
}

/** A season badge at full size: a shield in the badge's own metal with the level it marks. */
function BadgeShield({ mark }: { mark: string }) {
  return (
    <svg className="season-shield" viewBox="0 0 100 116" aria-hidden>
      <path d="M50 3 95 22V58C95 86 74 104 50 113 26 104 5 86 5 58V22Z" fill="color-mix(in srgb, currentColor 18%, var(--bg))" stroke="currentColor" strokeWidth="4" />
      <path d="M50 14 85 29V58C85 80 69 94 50 102 31 94 15 80 15 58V29Z" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M50 14V102C31 94 15 80 15 58V29Z" fill="currentColor" fillOpacity="0.1" />
      <text x="50" y="72" textAnchor="middle" fontSize="38" fontWeight="600" fill="currentColor">{mark}</text>
    </svg>
  );
}

/** End-of-season (or season-so-far) recap. */
export function RecapModal({ recap, onClose, live }: { recap: SeasonRecap; onClose: () => void; live?: boolean }) {
  useEffect(() => { emitAudio('ui.panel.open'); return () => emitAudio('ui.panel.close'); }, []);
  const wr = recap.matches ? recap.wins / recap.matches : null;
  const lines = useMemo(() => [
    recap.matches === 0 ? 'No ranked matches yet this season.' : `${recap.matches} ranked ${recap.matches === 1 ? 'match' : 'matches'}, ${recap.wins} ${recap.wins === 1 ? 'win' : 'wins'}${wr !== null ? ` (${Math.round(wr * 100)}%)` : ''}.`,
    `Seasonal Bank ${signedUsd(recap.bank)}${recap.bank >= 5000 ? ': a vault-worthy season.' : recap.bank > 0 ? ': in the green.' : recap.bank < 0 ? ': room to grow next season.' : '.'}`,
    `Net ${recap.lpNet >= 0 ? '+' : ''}${recap.lpNet} LP, finishing at ${recap.rankLabel}.`,
    recap.bestReturn !== null ? `Best single match: ${signedPct(recap.bestReturn)}.` : '',
    `Season Track level ${recap.level} of ${TRACK_LEVELS}.`,
  ].filter(Boolean), [recap, wr]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal panel recap-modal" onClick={(e) => e.stopPropagation()} data-testid="recap-modal">
        <h2>{recap.seasonName} {live ? 'so far' : 'complete'}</h2>
        <div className="recap-grid">
          <div><span className="caps faint">Matches</span><b className="mono">{recap.matches}</b></div>
          <div><span className="caps faint">Wins</span><b className="mono">{recap.wins}</b></div>
          <div><span className="caps faint">Season bank</span><b className={`mono ${recap.bank >= 0 ? 'up' : 'down'}`}>{signedUsd(recap.bank)}</b></div>
          <div><span className="caps faint">Net LP</span><b className="mono">{recap.lpNet >= 0 ? '+' : ''}{recap.lpNet}</b></div>
          <div><span className="caps faint">Rank</span><b>{recap.rankLabel}</b></div>
          <div><span className="caps faint">Track level</span><b className="mono">{recap.level}</b></div>
        </div>
        <ul className="recap-lines">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        {recap.badge && <div className="recap-badge">Badge earned: <Badge id={recap.badge} /></div>}
        {!live && <p className="faint">Your rank and lifetime stats carry over. The Seasonal Bank and Season Track start fresh, and every reward you unlocked stays yours.</p>}
        <button className="btn primary" onClick={onClose}>{live ? 'Close' : 'On to the new season'}</button>
      </div>
    </div>
  );
}

export const PATTERN_NAMES = Object.fromEntries(PATTERNS.map((p) => [p.id, p.name]));

const left = (t: Date) => {
  const ms = Math.max(0, t.getTime() - Date.now());
  const h = Math.floor(ms / 3_600_000);
  return h >= 48 ? `${Math.floor(h / 24)} days` : h >= 1 ? `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m` : `${Math.ceil(ms / 60_000)}m`;
};

/** Daily and weekly challenges (0.3.7): free goals that pay Season Track XP. */
function Challenges({ state, onClaim }: { state: ChallengeState; onClaim: (id: string) => void }) {
  const rows = view(state, loadAcademy());
  const r = resetsAt(new Date());
  const col = (period: 'daily' | 'weekly', title: string, reset: Date) => {
    const list = rows.filter((x) => x.period === period);
    return (
      <section className="season-chal">
        <header><h2>{title}</h2><span>{list.filter((x) => x.done).length} of {list.length} done, resets in {left(reset)}</span></header>
        {list.map((x) => <ChallengeRow key={x.id} c={x} onClaim={() => onClaim(x.id)} />)}
      </section>
    );
  };
  const waiting = rows.filter((x) => x.done && !x.claimed).reduce((a, x) => a + x.xp, 0), open = rows.filter((x) => !x.done).reduce((a, x) => a + x.xp, 0);
  return (
    <div data-testid="challenges">
      <header className="section-head"><div><h1>Challenges</h1><p>Free goals for extra Season Track XP. Everyone gets the same ones.</p></div><div className="ch-pot">{waiting > 0 && <div className="now"><b>{waiting}</b><span>XP to collect now</span></div>}<div><b>{open}</b><span>XP still to win</span></div></div></header>
      <div className="season-chals">{col('daily', 'Daily', r.day)}{col('weekly', 'Weekly', r.week)}</div>
    </div>
  );
}
function ChallengeRow({ c, onClaim }: { c: ChallengeView; onClaim: () => void }) {
  const have = Math.max(0, Math.min(c.have, c.need));
  const fmt = (n: number) => (c.money ? usd(n, 0) : String(Math.floor(n)));
  return (
    <div className={`ch-row ${c.done ? 'done' : ''} ${c.claimed ? 'claimed' : ''}`} data-testid={`challenge-${c.id}`}>
      <span className="ch-ic" style={{ ['--p' as string]: `${(have / c.need) * 100}%` }}><Icon name={c.done ? 'check' : /profit|\$/i.test(c.text) ? 'chart' : /drill|Academy/i.test(c.text) ? 'target' : /half|win|first/i.test(c.text) ? 'trophy' : /trade|drawdown/i.test(c.text) ? 'target' : 'swords'} size={46} /></span>
      <div className="ch-main">
        <span className="ch-text">{c.text}</span>
        <div className="ch-bar"><i style={{ width: `${(have / c.need) * 100}%` }} /></div>
        <span className="mono faint ch-count">{fmt(have)} / {fmt(c.need)}</span>
      </div>
      {c.claimed ? <span className="ch-xp claimed mono">✓ +{c.xp} XP</span>
        : c.done ? <button className="btn small primary" onClick={(e) => { sparks(e.currentTarget, 'var(--gold)', 30, 110); onClaim(); }} data-testid={`claim-${c.id}`}>Claim +{c.xp} XP</button>
        : <span className="ch-xp mono faint">+{c.xp} XP</span>}
    </div>
  );
}
