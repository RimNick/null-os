import { emitAudio } from '../audio/hooks';
import { avatarOf, avatarUrl } from '../components/Avatar';
import { myAvatar } from '../state/avatar';
import { useMemo, useState, type ReactNode } from 'react';
import { createRng } from '../../core/rng';
import { BOT_ROSTER } from '../../core/match/bots';
import { FORMATS } from '../../core/match/match';
import { rankLabel } from '../../core/scoring/ranks';
import { CLAN_WAR_RULES, settleClanWar, type WarParticipant } from '../../core/clans/war';
import { CLAN_MEDALS, CLAN_XP, MEDAL_TIERS, bankMatches, clanLevel, matchXp, medalFor } from '../../core/clans/progress';
import { CREST_SHAPES, CREST_SYMBOLS, Crest, type CrestShape, type CrestSymbol } from '../components/Crest';
import { BannerArt } from '../components/art';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { signedUsd } from '../format';
import type { Clan } from '../state/local';
import { seasonBank, type Profile } from '../state/profile';
import { CupsPanel } from './Cups';
import './clans.css';

const COLORS = ['#baff86', '#edca77', '#b48cff', '#6fc3ff', '#ff8a7a', '#5fe0b5'];
const COLOR_NAMES = ['Green', 'Gold', 'Violet', 'Blue', 'Coral', 'Teal'];
const DAY = 86_400_000;
const usd = (v: number) => signedUsd(Math.abs(v)).replace('+', '');
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

function weekStart() {
  const d = new Date();
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

const ago = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};
const formatName = (f: string) => (FORMATS as Record<string, { label: string }>)[f]?.label ?? f;

type Tab = 'overview' | 'roster' | 'war' | 'progress' | 'cups' | 'manage';
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' }, { id: 'roster', label: 'Roster' }, { id: 'war', label: 'Clan War' }, { id: 'progress', label: 'Progress' }, { id: 'cups', label: 'Cups' },
];

/**
 * Clans. Laid out as a hub with sections (0.3.35): banner on the left, this week's war in the middle, roster on the right.
 * The clan lives on this device. Other members and the weekly rival are simulated stand-ins, always labelled, until clans
 * move to the online service. Cups come from the real server.
 */
export function ClansScreen({ profile, clan, setClan, onPlay, onSettings }: { profile: Profile; clan: Clan | null; setClan: (c: Clan | null) => void; onPlay: () => void; onSettings: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  if (!clan) return (
    <>
      <SubNav label="Clans" active={tab === 'cups' ? 'cups' : 'found'} onPick={(t) => setTab(t === 'cups' ? 'cups' : 'overview')} tabs={[{ id: 'found', label: 'Found a clan' }, { id: 'cups', label: 'Cups' }]} />
      {tab === 'cups' ? <div className="page clans"><CupsPanel clan={null} onSettings={onSettings} /></div> : <FoundClan profile={profile} onCreate={(c) => { emitAudio('clan.action'); setTab('overview'); setClan(c); }} />}
    </>
  );
  return (
    <div className="clan-app" style={{ ['--clan' as string]: clan.color }}>
      <SubNav label="Clan" tabs={TABS} active={tab} onPick={setTab}>
        <button className={`subnav-icon ${tab === 'manage' ? 'on' : ''}`} onClick={() => setTab('manage')} data-testid="sub-manage"><Icon name="gear" /> Manage</button>
      </SubNav>
      <div className="page clans" data-testid="clans" key={tab}>
        {tab === 'overview' && <Overview profile={profile} clan={clan} onPlay={onPlay} go={setTab} />}
        {tab === 'roster' && <Roster profile={profile} clan={clan} />}
        {tab === 'war' && <War profile={profile} clan={clan} onPlay={onPlay} />}
        {tab === 'progress' && <Progress profile={profile} clan={clan} />}
        {tab === 'cups' && <CupsPanel clan={clan} onSettings={onSettings} />}
        {tab === 'manage' && <Manage clan={clan} setClan={setClan} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- shared pieces

/** The clan's hanging banner, the same shape as the player banners in the arena. */
function ClanBanner({ clan, level, children }: { clan: Pick<Clan, 'name' | 'tag' | 'color' | 'motto' | 'shape' | 'symbol'>; level?: number; children?: ReactNode }) {
  return (
    <aside className="clan-banner" style={{ ['--clan' as string]: clan.color }}>
      <div className="clan-banner-art"><BannerArt id="obsidian" uid="clan" pattern="rays" accent={clan.color} /></div>
      <div className="clan-banner-in">
        <Crest uid="banner" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={124} />
        <span className="clan-banner-tag mono">{clan.tag || 'TAG'}</span>
        <h1>{clan.name || 'Your clan'}</h1>
        {level !== undefined && <span className="clan-level">Level {level}</span>}
        <p>{clan.motto}</p>
        {children}
      </div>
    </aside>
  );
}

function useTotals(profile: Profile, clan: Clan) {
  return useMemo(() => {
    const totals = bankMatches(clan.totals, clan.createdAt, profile.history);
    return { totals, ...clanLevel(totals.xp) };
  }, [clan, profile.history]);
}

const simulatedMembers = (clan: Clan) => {
  const rng = createRng(`clan:${clan.seed}`);
  const names = [...BOT_ROSTER].map((b) => b.name);
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  return names.slice(0, 5).map((n, i) => ({ name: n, role: i === 0 ? 'Officer' : 'Member' }));
};

const RIVALS: Array<[string, string]> = [['Bank of Mordor', 'MRDR'], ['Kevin & Associates', 'KEV'], ['The Grand Exchange', 'GEX'], ['Adeptus Economus', 'ADEP'], ['Bank of Noxus', 'NOX'], ['Signal Room', 'SIG'], ['Candle Cult', 'CULT'], ['Margin of Error', 'MOE']];

/**
 * This week's Clan War. The rules and the spoils are real code (core/clans/war.ts); the opponent is a simulated practice
 * clan, so the week shows the outcome but moves no Seasonal Bank. Real wars need clans on the online server.
 */
function warOf(profile: Profile, clan: Clan) {
  const since = weekStart();
  const start = Date.parse(since);
  const rng = createRng(`war:${clan.seed}:${Math.floor(start / (7 * DAY))}`);
  const pool = RIVALS.filter(([n, t]) => n !== clan.name && t !== clan.tag);
  const [name, tag] = pool[rng.int(0, pool.length - 1)];
  const elapsed = Math.min(1, (Date.now() - start) / (CLAN_WAR_RULES.durationDays * DAY));
  const pace = rng.range(150, 900); // the practice clan's simulated profit per day
  const mine = profile.history.filter((h) => h.at >= since);
  const myProfit = Math.round(mine.reduce((a, h) => a + (h.profit ?? 0), 0) * 100) / 100;
  const parts: WarParticipant[] = [
    { id: 'me', name: profile.name, clan: 'a', matches: mine.length, warProfit: myProfit, bank: seasonBank(profile) },
    { id: 'rival', name, clan: 'b', matches: 5, warProfit: Math.round(pace * CLAN_WAR_RULES.durationDays * elapsed * 100) / 100, bank: Math.round(rng.range(1500, 9000)) },
  ];
  const res = settleClanWar(parts);
  const days = Array.from({ length: CLAN_WAR_RULES.durationDays }, (_, i) => {
    const a = start + i * DAY, b = a + DAY;
    const own = mine.filter((h) => { const t = Date.parse(h.at); return t >= a && t < b; });
    return { label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i], profit: own.reduce((s, h) => s + (h.profit ?? 0), 0), matches: own.length, rival: pace * Math.max(0, Math.min(1, (Date.now() - a) / DAY)), today: Date.now() >= a && Date.now() < b, future: Date.now() < a };
  });
  const left = Math.max(0, start + CLAN_WAR_RULES.durationDays * DAY - Date.now());
  return {
    rival: { name, tag }, res, days, matches: mine.length, need: Math.max(0, CLAN_WAR_RULES.minMatches - mine.length),
    myDelta: res.transfers.find((t) => t.id === 'me')?.delta ?? 0, lead: res.scoreA - res.scoreB,
    left: left >= DAY ? `${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / 3_600_000)}h left` : `${Math.floor(left / 3_600_000)}h ${Math.floor((left % 3_600_000) / 60_000)}m left`,
  };
}
type WarView = ReturnType<typeof warOf>;

function warLine(w: WarView) {
  if (w.need > 0) return `Play ${w.need} more ranked ${w.need === 1 ? 'match' : 'matches'} to take part in this war.`;
  if (w.res.winner === 'draw') return 'Dead level.';
  return w.lead > 0 ? `You lead by ${usd(w.lead)}.` : `You trail by ${usd(w.lead)}.`;
}

/** Both clans head to head, mirrored, with the score line between them. */
function FaceOff({ clan, w, big }: { clan: Clan; w: WarView; big?: boolean }) {
  const a = Math.max(0, w.res.scoreA), b = Math.max(0, w.res.scoreB);
  const share = a + b > 0 ? a / (a + b) : 0.5;
  return (
    <div className={`clan-face ${big ? 'big' : ''}`}>
      <div className="clan-face-row">
        <div className="clan-side">
          <Crest uid="war-a" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={big ? 104 : 76} />
          <div><b>{clan.name}</b><span className={`mono clan-score ${tone(w.res.scoreA)}`}>{signedUsd(w.res.scoreA)}</span><span className="faint">{w.matches} {w.matches === 1 ? 'match' : 'matches'} this week</span></div>
        </div>
        <span className="clan-vs">VS</span>
        <div className="clan-side right">
          <div><b>{w.rival.name}</b><span className="mono clan-score">{signedUsd(w.res.scoreB)}</span><span className="faint">Simulated rival</span></div>
          <Crest uid="war-b" color="#d98f98" shape="spire" symbol="eye" size={big ? 104 : 76} />
        </div>
      </div>
      <div className="clan-tug" role="img" aria-label={`Your clan ${usd(w.res.scoreA)}, rival ${usd(w.res.scoreB)}`}><i style={{ width: `${Math.max(4, Math.min(96, share * 100))}%` }} /></div>
    </div>
  );
}

// ---------------------------------------------------------------- sections

/** One clan on its side of the war room: crest, name, score and the people standing for it. */
function Camp({ side, name, tag, score, note, crest, faces }: { side: 'a' | 'b'; name: string; tag: string; score: number; note: string; crest: ReactNode; faces: Array<{ name: string; code: string; me?: boolean }> }) {
  return (
    <section className={`wr-camp ${side}`}>
      <div className="wr-crest">{crest}</div>
      <span className="wr-tag mono">[{tag}]</span>
      <h2>{name}</h2>
      <b className={`wr-score mono ${tone(score)}`}>{signedUsd(score)}</b>
      <span className="wr-note">{note}</span>
      <div className="wr-line">{faces.map((f) => <img key={f.name} className={f.me ? 'me' : ''} src={avatarUrl(f.code, true)} alt={f.name} title={f.me ? f.name : `${f.name}, simulated`} draggable={false} />)}</div>
    </section>
  );
}

/** The war room (0.3.52): this week's war fills the hall, with your side against theirs; the clan's own progress runs along the bottom. */
function Overview({ profile, clan, onPlay, go }: { profile: Profile; clan: Clan; onPlay: () => void; go: (t: Tab) => void }) {
  const { totals, level, into, need } = useTotals(profile, clan);
  const w = useMemo(() => warOf(profile, clan), [profile, clan]);
  const members = useMemo(() => simulatedMembers(clan), [clan]);
  const rivals = useMemo(() => simulatedMembers({ ...clan, seed: `rival:${w.rival.tag}` }).filter((m) => !members.some((x) => x.name === m.name)), [clan, members, w.rival.tag]);
  const week = profile.history.filter((h) => h.at >= weekStart());
  const goals = [
    { label: 'Play 3 ranked matches', have: week.length, need: 3 },
    { label: 'Win a match', have: week.filter((h) => h.victory).length, need: 1 },
    { label: 'Finish 3 in profit', have: week.filter((h) => h.netReturn > 0).length, need: 3 },
  ];
  const recent = profile.history.filter((h) => h.at >= clan.createdAt).slice(0, 3);
  const a = Math.max(0, w.res.scoreA), b = Math.max(0, w.res.scoreB), share = a + b > 0 ? a / (a + b) : 0.5;
  const face = (n: string) => ({ name: n, code: avatarOf({ name: n, isBot: true }) });
  return (
    <div className="wr" data-testid="clan-war">
      <div className="wr-stage">
        <Camp side="a" name={clan.name} tag={clan.tag} score={w.res.scoreA} note={`${w.matches} ${w.matches === 1 ? 'match' : 'matches'} this week`} crest={<Crest uid="wr-a" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={260} />}
          faces={[...members.slice(0, 2).map((m) => face(m.name)), { name: profile.name, code: myAvatar(profile), me: true }, ...members.slice(2, 4).map((m) => face(m.name))]} />
        <div className="wr-mid">
          <span className="wr-left">{w.left}</span>
          <span className="wr-vs" aria-hidden><svg viewBox="0 0 200 200"><path d="M34 22l92 104 14-14 12 12-18 18 26 28-12 12-28-26-18 18-12-12 14-14L22 34V22z" fill="var(--clan)" /><path d="M166 22L74 126l-14-14-12 12 18 18-26 28 12 12 28-26 18 18 12-12-14-14L178 34V22z" fill="#d98f98" /><path d="M34 22l92 104-6 6L24 32zM166 22L74 126l6 6 96-100z" fill="#fff" fillOpacity=".25" /></svg></span>
          <h1>{w.need > 0 ? 'Join the war' : w.res.winner === 'draw' ? 'Dead level' : w.lead > 0 ? 'You lead by' : 'You trail by'}</h1>
          {w.need === 0 && w.res.winner !== 'draw' && <b className={`wr-lead mono ${w.lead > 0 ? 'up' : 'down'}`}>{usd(w.lead)}</b>}
          {w.need > 0 && <p>Play {w.need} more ranked {w.need === 1 ? 'match' : 'matches'} this week to take part.</p>}
          <button className="btn primary wr-go" onClick={onPlay}>Play for the clan</button>
          <button className="btn" onClick={() => go('war')}>War details</button>
        </div>
        <Camp side="b" name={w.rival.name} tag={w.rival.tag} score={w.res.scoreB} note="Simulated rival" crest={<Crest uid="wr-b" color="#d98f98" shape="spire" symbol="eye" size={260} />} faces={rivals.map((m) => face(m.name))} />
      </div>
      <div className="wr-tug" role="img" aria-label={`Your clan ${usd(w.res.scoreA)}, rival ${usd(w.res.scoreB)}`}><i style={{ width: `${Math.max(4, Math.min(96, share * 100))}%` }} /></div>
      <div className="wr-dock">
        <button className="wr-card" onClick={() => go('progress')}>
          <h3>Clan level</h3>
          <div className="wr-level"><span className="clan-diamond"><b>{level}</b></span><div><div className="clan-bar tall"><i style={{ width: `${(into / need) * 100}%` }} /></div><span>{into.toLocaleString()} of {need.toLocaleString()} XP</span><span>{totals.wins} wins in {totals.matches} matches</span></div></div>
        </button>
        <section className="wr-card">
          <h3>Weekly goals <span>new every Monday</span></h3>
          <ul className="wr-goals">{goals.map((g) => <li key={g.label} className={g.have >= g.need ? 'done' : ''}><i>{g.have >= g.need ? <Icon name="check" size={18} /> : null}</i><span>{g.label}</span><b className="mono">{Math.min(g.have, g.need)}/{g.need}</b></li>)}</ul>
        </section>
        <button className="wr-card" onClick={() => go('progress')}>
          <h3>Latest results</h3>
          {recent.length === 0 ? <p>Your ranked matches show here once you play one for the clan.</p> : <ul className="wr-goals">{recent.map((h) => <li key={h.at + h.seed} className={h.victory ? 'done' : ''}><i>{h.victory ? <Icon name="crown" size={16} /> : null}</i><span>{h.victory ? 'Victory' : `Placed ${h.placement} of ${h.competitors}`}, {formatName(h.format)}</span><b className={`mono ${tone(h.profit ?? 0)}`}>{signedUsd(h.profit ?? 0)}</b></li>)}</ul>}
        </button>
      </div>
      <p className="wr-foot">Practice war for paper money. The rival clan and the other members are simulated until clans go online.</p>
    </div>
  );
}

function Roster({ profile, clan }: { profile: Profile; clan: Clan }) {
  const { totals } = useTotals(profile, clan);
  const members = useMemo(() => simulatedMembers(clan), [clan]);
  return (
    <>
      <SectionHead title="Roster" sub={`1 player and ${members.length} simulated members, who hold places and have no rank, score or part in the war. Real players can join once clans go online.`} />
      <div className="clan-cards">
        <article className="clan-card me">
          <div className="clan-card-art"><BannerArt id={profile.banner} uid="roster-me" pattern={profile.pattern} accent={clan.color} /></div>
          <span className="clan-role">Founder</span>
          <img className="clan-card-face" src={avatarUrl(myAvatar(profile), true)} alt="" draggable={false} />
          <h3>{profile.name}</h3>
          <span className="clan-card-rank">{rankLabel(profile.rank)}</span>
          <dl>
            <div><dt>Clan XP</dt><dd>{totals.xp.toLocaleString()}</dd></div>
            <div><dt>Wins</dt><dd>{totals.wins} of {totals.matches}</dd></div>
            <div><dt>Earned</dt><dd className={tone(totals.profit)}>{signedUsd(totals.profit)}</dd></div>
          </dl>
        </article>
        {members.map((m, i) => (
          <article key={m.name} className="clan-card">
            <div className="clan-card-art"><BannerArt id={(['meridian', 'verdant', 'aurora', 'obsidian', 'meridian'] as const)[i % 5]} uid={`r-${m.name.replace(/\W/g, '')}`} /></div>
            <span className="clan-role">{m.role}</span>
            <img className="clan-card-face" src={avatarUrl(avatarOf({ name: m.name, isBot: true }), true)} alt="" draggable={false} />
            <h3>{m.name}</h3>
            <span className="clan-card-sim">Simulated</span>
          </article>
        ))}
      </div>
    </>
  );
}

function War({ profile, clan, onPlay }: { profile: Profile; clan: Clan; onPlay: () => void }) {
  const w = useMemo(() => warOf(profile, clan), [profile, clan]);
  const top = Math.max(1, ...w.days.flatMap((d) => [Math.abs(d.profit), d.rival]));
  return (
    <>
      <SectionHead title="Clan War" sub="Seven days, Monday to Sunday. The clan that earns the most in ranked matches wins."><span className="tag sim">Practice war, simulated rival</span><span className="clan-left">{w.left}</span></SectionHead>
      <section className="clan-war-card wide">
        <FaceOff clan={clan} w={w} big />
        <footer>
          <p>{warLine(w)}{w.need === 0 && w.myDelta > 0 && ` In a real war your share of the spoils would be ${usd(w.myDelta)}.`}{w.need === 0 && w.myDelta < 0 && ` In a real war you would hand over ${usd(w.myDelta)} of your Seasonal Bank.`}</p>
          <button className="btn primary" onClick={onPlay}>Play for the clan</button>
        </footer>
      </section>
      <div className="clan-two">
        <section className="clan-block">
          <header><h2>Day by day</h2><span className="clan-key"><i className="a" />Your clan<i className="b" />Simulated rival</span></header>
          <div className="clan-days">
            {w.days.map((d) => (
              <div key={d.label} className={`clan-day ${d.today ? 'today' : ''} ${d.future ? 'future' : ''}`} title={d.future ? 'Not played yet' : `${d.label}: you ${signedUsd(d.profit)} in ${d.matches} matches, rival ${signedUsd(d.rival)}`}>
                <span className={`mono ${tone(d.profit)}`}>{d.matches ? signedUsd(Math.round(d.profit)).replace(/\.\d+$/, '') : ''}</span>
                <div className="clan-day-bars"><i className={`a ${d.profit < 0 ? 'neg' : ''}`} style={{ height: `${(Math.abs(d.profit) / top) * 100}%` }} /><i className="b" style={{ height: `${(d.rival / top) * 100}%` }} /></div>
                <b>{d.today ? 'Today' : d.label}</b>
              </div>
            ))}
          </div>
        </section>
        <section className="clan-block">
          <header><h2>How it works</h2></header>
          <ol className="clan-rules">
            <li><b>Play {CLAN_WAR_RULES.minMatches}</b><span>ranked matches in the week to take part.</span></li>
            <li><b>Score</b><span>is the total profit of everyone who took part.</span></li>
            <li><b>Losers pay {Math.round(CLAN_WAR_RULES.spoilsShare * 100)}%</b><span>of a positive Seasonal Bank, ${CLAN_WAR_RULES.spoilsCap.toLocaleString()} at most. A bank at zero or below pays nothing.</span></li>
            <li><b>Winners split it</b><span>{Math.round(CLAN_WAR_RULES.participationShare * 100)}% equally, the rest by profit.</span></li>
          </ol>
          <p className="clan-note">Paper money only. This week's rival is simulated, so no Seasonal Bank changes. Real wars start when clans go online.</p>
        </section>
      </div>
    </>
  );
}

function Progress({ profile, clan }: { profile: Profile; clan: Clan }) {
  const { totals, level, into, need } = useTotals(profile, clan);
  const feed = profile.history.filter((h) => h.at >= clan.createdAt).slice(0, 12);
  const value = { matches: totals.matches, wins: totals.wins, profit: totals.profit };
  return (
    <>
      <SectionHead title="Progress" sub={`${CLAN_XP.match} XP for each ranked match, ${CLAN_XP.win} more for a win and ${CLAN_XP.perLp} for each LP gained.`} />
      <section className="clan-levelbar">
        <span className="clan-diamond"><b>{level}</b></span>
        <div><div className="clan-bar tall"><i style={{ width: `${(into / need) * 100}%` }} /></div><div className="clan-levelbar-t"><span>{into.toLocaleString()} / {need.toLocaleString()} XP</span><span>{(need - into).toLocaleString()} XP to level {level + 1}</span></div></div>
        <span className="clan-diamond next"><b>{level + 1}</b></span>
      </section>
      <div className="clan-two">
        <section className="clan-block">
          <header><h2>Clan medals</h2><span className="faint">For show, no effect in matches</span></header>
          <div className="clan-medals">
            {CLAN_MEDALS.map((m) => {
              const r = medalFor(value[m.id], m.steps);
              const show = (v: number) => (m.id === 'profit' ? `$${Math.round(v).toLocaleString()}` : Math.round(v).toLocaleString());
              return (
                <div key={m.id} className={`clan-medal t${r.earned}`}>
                  <span className="clan-medal-ic"><Icon name="trophy" size={30} /></span>
                  <b>{m.name}</b><span className="clan-medal-tier">{r.earned ? MEDAL_TIERS[r.earned - 1] : 'Not earned yet'}</span>
                  <span className="clan-medal-v mono">{m.id === 'profit' && value.profit < 0 ? '-' : ''}{show(Math.abs(value[m.id]))}</span><span className="faint">{m.unit}</span>
                  <div className="clan-bar"><i style={{ width: `${r.progress * 100}%` }} /></div>
                  <span className="faint">{r.next === null ? 'Top medal earned' : `${MEDAL_TIERS[r.earned]} at ${show(r.next)}`}</span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="clan-block">
          <header><h2>Recent matches</h2><span className="faint">What each one gave the clan</span></header>
          {feed.length === 0 ? <p className="clan-empty">Finish a ranked match and it appears here with the XP it earned.</p> : (
            <div className="clan-feed">{feed.map((h) => (
              <div key={h.at + h.seed} className={h.victory ? 'won' : ''}><i /><div><b>{h.victory ? 'Victory' : `Placed ${h.placement} of ${h.competitors}`}</b><span>{formatName(h.format)}, {ago(h.at)}</span></div><span className={`mono ${tone(h.profit ?? 0)}`}>{signedUsd(h.profit ?? 0)}</span><span className="mono clan-feed-xp">+{matchXp(h)} XP</span></div>
            ))}</div>
          )}
        </section>
      </div>
    </>
  );
}

function SectionHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return <header className="section-head"><div><h1>{title}</h1><p>{sub}</p></div>{children && <div className="section-end">{children}</div>}</header>;
}

// ---------------------------------------------------------------- founding and managing

type Look = { color: string; shape: CrestShape; symbol: CrestSymbol };
function CrestPicker({ look, set, part }: { look: Look; set: (l: Look) => void; part?: 'shape' | 'symbol' }) {
  return (
    <>
      {part !== 'symbol' && <>
      <div className="clan-field"><span>Colour</span><div className="clan-swatches">{COLORS.map((c, i) => <button type="button" key={c} className={c === look.color ? 'on' : ''} style={{ ['--c' as string]: c }} onClick={() => set({ ...look, color: c })} aria-label={COLOR_NAMES[i]} aria-pressed={c === look.color} />)}</div></div>
      <div className="clan-field"><span>Crest shape</span><div className="clan-picks">{(Object.keys(CREST_SHAPES) as CrestShape[]).map((s) => <button type="button" key={s} className={s === look.shape ? 'on' : ''} onClick={() => set({ ...look, shape: s })} aria-label={`Shape: ${s}`} aria-pressed={s === look.shape}><svg width="26" height="30" viewBox="0 0 100 116" aria-hidden><path d={CREST_SHAPES[s]} fill="none" stroke="currentColor" strokeWidth="7" /></svg></button>)}</div></div>
      </>}
      {part !== 'shape' && <div className="clan-field"><span>Symbol</span><div className="clan-picks">{(Object.keys(CREST_SYMBOLS) as CrestSymbol[]).map((s) => <button type="button" key={s} className={s === look.symbol ? 'on' : ''} onClick={() => set({ ...look, symbol: s })} aria-label={`Symbol: ${s}`} aria-pressed={s === look.symbol}><svg width="30" height="30" viewBox="16 26 68 64" aria-hidden><path d={CREST_SYMBOLS[s]} fill="currentColor" fillRule="evenodd" /></svg></button>)}</div></div>}
    </>
  );
}

function FoundClan({ profile, onCreate }: { profile: Profile; onCreate: (c: Clan) => void }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [motto, setMotto] = useState('');
  const [look, setLook] = useState<Look>({ color: COLORS[0], shape: 'hex', symbol: 'slash' });
  const nameOk = name.trim().length >= 3, tagOk = /^[A-Z0-9]{2,4}$/.test(tag);
  const create = () => nameOk && tagOk && onCreate({ name: name.trim(), tag, motto: motto.trim(), ...look, createdAt: new Date().toISOString(), seed: `${tag}-${Date.now().toString(36)}` });
  return (
    <div className="page clans" data-testid="clans">
      <div className="clan-found">
        <ClanBanner clan={{ name, tag, motto: motto || 'Your motto here.', ...look }}><p className="clan-founder">Founded by {profile.name}</p></ClanBanner>
        <form className="clan-form" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <header><h1>Found your clan</h1><p>Your banner updates as you go. The name and tag stay, everything else can be changed later.</p></header>
          <div className="clan-form-two">
            <label className="clan-field"><span>Clan name <i>3 letters or more</i></span><input value={name} maxLength={28} onChange={(e) => setName(e.target.value)} placeholder="Night Shift Capital" data-testid="clan-name" /></label>
            <label className="clan-field tag-field"><span>Tag <i>2 to 4</i></span><input value={tag} maxLength={4} onChange={(e) => setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="NSC" className="mono" data-testid="clan-tag" /></label>
          </div>
          <label className="clan-field"><span>Motto <i>optional</i></span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} placeholder="Real markets. Trade together." /></label>
          <CrestPicker look={look} set={setLook} />
          <div className="clan-form-go"><button className="btn primary big" disabled={!nameOk || !tagOk} data-testid="clan-create">Found clan</button><span className="faint">{!nameOk ? 'Give your clan a name.' : !tagOk ? 'Add a tag of 2 to 4 letters or numbers.' : 'Ready when you are.'}</span></div>
        </form>
        <ul className="clan-perks">
          <li><Icon name="chart" size={22} /><div><b>Level up together</b><span>Every ranked match earns clan XP.</span></div></li>
          <li><Icon name="target" size={22} /><div><b>Weekly goals</b><span>Three targets, new every Monday.</span></div></li>
          <li><Icon name="swords" size={22} /><div><b>Clan War</b><span>A {CLAN_WAR_RULES.durationDays} day fight for the bigger profit. Practice rivals for now.</span></div></li>
          <li><Icon name="trophy" size={22} /><div><b>Cups</b><span>Enter brackets on the online server.</span></div></li>
          <li className="off"><Icon name="lock" size={22} /><div><b>Inviting friends</b><span>Arrives when clans go online.</span></div></li>
        </ul>
      </div>
    </div>
  );
}

function Manage({ clan, setClan }: { clan: Clan; setClan: (c: Clan | null) => void }) {
  const [motto, setMotto] = useState(clan.motto);
  const [look, setLook] = useState<Look>({ color: clan.color, shape: clan.shape ?? 'hex', symbol: clan.symbol ?? 'slash' });
  const [sure, setSure] = useState(false);
  const changed = motto.trim() !== clan.motto || look.color !== clan.color || look.shape !== (clan.shape ?? 'hex') || look.symbol !== (clan.symbol ?? 'slash');
  return (
    <div className="cm">
      <section className="cm-side">
        <h1>Your colours</h1><p>Founded {new Date(clan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}, kept on this device.</p>
        <CrestPicker look={look} set={setLook} part="shape" />
        <div className="clan-leave">
          <div><b>Leave clan</b><span>Deletes the clan, its level and its medals. It can't be undone.</span></div>
          {sure ? <><button className="btn danger" onClick={() => setClan(null)}>Yes, delete it</button><button className="btn" onClick={() => setSure(false)}>Keep clan</button></> : <button className="btn" onClick={() => setSure(true)}>Leave clan</button>}
        </div>
      </section>
      <ClanBanner clan={{ ...clan, ...look, motto }} />
      <section className="cm-side">
        <CrestPicker look={look} set={setLook} part="symbol" />
        <label className="clan-field"><span>Motto</span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} /></label>
        <button className="btn primary cm-save" disabled={!changed} onClick={() => { emitAudio('clan.action'); setClan({ ...clan, ...look, motto: motto.trim() }); }}>{changed ? 'Raise the new banner' : 'Banner is up to date'}</button>
      </section>
    </div>
  );
}
