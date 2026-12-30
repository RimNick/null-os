import { useMemo, useState, type ReactNode } from 'react';
import { BOT_ROSTER, STRATEGIES } from '../../core/match/bots';
import { FORMATS } from '../../core/match/match';
import { rankLabel } from '../../core/scoring/ranks';
import { createRng } from '../../core/rng';
import { CLAN_WAR_RULES } from '../../core/clans/war';
import { clanLog, pastWars, rivalOf, warAt, weekStart, type LogEntry, type War } from '../../core/clans/hq';
import { CLAN_MEDALS, CLAN_XP, MEDAL_TIERS, bankMatches, clanLevel, medalFor, type ClanTotals } from '../../core/clans/progress';
import { emitAudio } from '../audio/hooks';
import { avatarOf, LivePicture } from '../components/Avatar';
import { CREST_SHAPES, CREST_SYMBOLS, Crest, type CrestShape, type CrestSymbol } from '../components/Crest';
import { BannerArt } from '../components/art';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { signedUsd } from '../format';
import { glide, glideWay } from '../glide/glide';
import { myAvatar } from '../state/avatar';
import type { Clan } from '../state/local';
import { seasonBank, type MatchSummary, type Profile } from '../state/profile';
import { CupsPanel } from './Cups';
import './clans.css';

const COLORS = ['#baff86', '#edca77', '#b48cff', '#6fc3ff', '#ff8a7a', '#5fe0b5'];
const COLOR_NAMES = ['Green', 'Gold', 'Violet', 'Blue', 'Coral', 'Teal'];
const RIVAL_COLOR = '#d98f98';
const DAY = 86_400_000;
const usd = (v: number) => signedUsd(Math.abs(v)).replace('+', '');
const whole = (v: number) => `$${Math.round(Math.abs(v)).toLocaleString()}`;
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const date = (at: string | number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const ago = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 43_200 ? `${Math.floor(m / 1440)}d ago` : date(iso);
};
const timeLeft = (ms: number) => (ms >= DAY ? `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / 3_600_000)}h left` : `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m left`);
const formatName = (f: string) => (FORMATS as Record<string, { label: string }>)[f]?.label ?? f;

type Tab = 'overview' | 'war' | 'roster' | 'progress' | 'cups' | 'manage';
const MENU: ReadonlyArray<{ id: Tab; label: string; icon: Parameters<typeof Icon>[0]['name'] }> = [
  { id: 'overview', label: 'Home', icon: 'menu' }, { id: 'war', label: 'Clan War', icon: 'swords' }, { id: 'roster', label: 'Members', icon: 'user' },
  { id: 'progress', label: 'Medals', icon: 'trophy' }, { id: 'cups', label: 'Cups', icon: 'crown' }, { id: 'manage', label: 'Edit banner', icon: 'edit' },
];

/**
 * Clans: the headquarters. The clan's banner and the menu stay on the left on every section, and each menu line says what is going on
 * there, so nothing has to be opened to find out. The clan lives on this device. Other members and the weekly rival are simulated
 * stand-ins, always labelled, until clans move to the online service. Cups come from the real server.
 */
export function ClansScreen({ profile, clan, setClan, onPlay, onSettings }: { profile: Profile; clan: Clan | null; setClan: (c: Clan | null) => void; onPlay: () => void; onSettings: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  if (!clan) return (
    <>
      <SubNav label="Clans" active={tab === 'cups' ? 'cups' : 'found'} onPick={(t) => setTab(t === 'cups' ? 'cups' : 'overview')} tabs={[{ id: 'found', label: 'Found a clan' }, { id: 'cups', label: 'Cups' }]} />
      {tab === 'cups' ? <div className="page clans"><CupsPanel clan={null} onSettings={onSettings} /></div> : <FoundClan profile={profile} onCreate={(c) => { emitAudio('clan.action'); setTab('overview'); setClan(c); }} />}
    </>
  );
  return <Headquarters {...{ profile, clan, setClan, onPlay, onSettings, tab, setTab }} />;
}

type Hq = { profile: Profile; clan: Clan; totals: ClanTotals; war: War; past: War[]; log: LogEntry<MatchSummary>[]; goals: Goal[]; members: Member[]; onPlay: () => void; go: (t: Tab) => void };
type Goal = { label: string; have: number; need: number };

function Headquarters({ profile, clan, setClan, onPlay, onSettings, tab, setTab }: { profile: Profile; clan: Clan; setClan: (c: Clan | null) => void; onPlay: () => void; onSettings: () => void; tab: Tab; setTab: (t: Tab) => void }) {
  const hq = useMemo(() => {
    const now = Date.now(), start = weekStart(now), me = { name: profile.name, bank: seasonBank(profile) };
    const totals = bankMatches(clan.totals, clan.createdAt, profile.history);
    const week = profile.history.filter((h) => Date.parse(h.at) >= start);
    return {
      totals, war: warAt(clan, me, profile.history, start, now), past: pastWars(clan, me, profile.history, now),
      log: clanLog(clan.createdAt, totals, profile.history), members: simulatedMembers(clan),
      goals: [
        { label: 'Play 3 matches', have: week.length, need: 3 },
        { label: 'Win a match', have: week.filter((h) => h.victory).length, need: 1 },
        { label: 'Finish 3 in profit', have: week.filter((h) => h.netReturn > 0).length, need: 3 },
      ],
    };
  }, [profile, clan]);
  const go = (t: Tab) => { if (t === tab) return; emitAudio('ui.tab'); glide(() => setTab(t), 'section', glideWay(MENU.map((x) => x.id), tab, t), 'y'); };
  const { level, into, need } = clanLevel(hq.totals.xp);
  const medals = CLAN_MEDALS.reduce((n, m) => n + medalFor(hq.totals[m.id], m.steps).earned, 0);
  const says: Record<Tab, string> = {
    overview: `${hq.goals.filter((g) => g.have >= g.need).length} of ${hq.goals.length} weekly goals done`,
    war: warShort(hq.war), roster: `You and ${hq.members.length} simulated`, progress: `${medals} of ${CLAN_MEDALS.length * MEDAL_TIERS.length} earned`,
    cups: 'Clans against clans', manage: 'Crest, colour and motto',
  };
  const all: Hq = { profile, clan, ...hq, onPlay, go };
  return (
    <div className="clan-app hq" style={{ ['--clan' as string]: clan.color }}>
      <div className="page clans hq-page" data-testid="clans">
        <aside className="hq-side">
          <header className="hq-id">
            <Crest uid="hq" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={96} />
            <div><span className="mono">[{clan.tag}]</span><h1>{clan.name}</h1></div>
            {clan.motto && <p>{clan.motto}</p>}
            <div className="hq-lv"><b>Level {level}</b><span className="mono">{into.toLocaleString()} / {need.toLocaleString()} XP</span><div className="clan-bar"><i style={{ width: `${(into / need) * 100}%` }} /></div></div>
          </header>
          <nav className="hq-menu" aria-label="Clan">
            {MENU.map((m) => <button key={m.id} className={tab === m.id ? 'on' : ''} aria-current={tab === m.id ? 'page' : undefined} onClick={() => go(m.id)} data-testid={`sub-${m.id}`}><Icon name={m.icon} size={24} /><b>{m.label}</b><span>{says[m.id]}</span></button>)}
          </nav>
          <button className="btn primary hq-play" onClick={onPlay}>Play for the clan</button>
        </aside>
        <div className="hq-main" key={tab}>
          {tab === 'overview' && <Home {...all} />}
          {tab === 'war' && <WarRoom {...all} />}
          {tab === 'roster' && <Members {...all} />}
          {tab === 'progress' && <Medals {...all} />}
          {tab === 'cups' && <CupsPanel clan={clan} onSettings={onSettings} />}
          {tab === 'manage' && <Manage clan={clan} setClan={setClan} />}
        </div>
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

const ART = ['meridian', 'verdant', 'aurora', 'obsidian', 'meridian'] as const;
type Member = { name: string; role: string; style: string };
/** The bots that hold places in the clan. What is said about them is how they really trade in matches (core/match/bots.ts). */
const simulatedMembers = (clan: Pick<Clan, 'seed'>): Member[] => {
  const rng = createRng(`clan:${clan.seed}`);
  const bots = [...BOT_ROSTER];
  for (let i = bots.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [bots[i], bots[j]] = [bots[j], bots[i]]; }
  return bots.slice(0, 5).map((b, i) => ({ name: b.name, role: i === 0 ? 'Officer' : 'Member', style: b.strategy }));
};
const STYLE_SAYS: Record<string, string> = {
  momentum: 'Buys the coins rising fastest and rides them.', passive: 'Buys the two biggest coins and holds on.', meanReversion: 'Buys what just fell and sells the bounce.',
  random: 'Buys on a whim, sometimes far too much.', trend: 'Follows steady trends with careful sizes.', speculative: 'Chases small coins that swing hard.',
  breakout: 'Waits for a price to break out, then jumps in.', newsReader: 'Trades the headlines on the Market Wire.', bounceHunter: 'Hunts for the turn after a sharp drop.',
  scalper: 'Many quick trades for small gains.', rotation: 'Moves the money to the strongest sector.',
};

function warShort(w: War) {
  if (w.need > 0) return `Play ${w.need} more to take part`;
  if (w.res.winner === 'draw') return 'Dead level';
  return `You ${w.lead > 0 ? 'lead' : 'trail'} by ${whole(w.lead)}`;
}

function SectionHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return <header className="section-head"><div><h1>{title}</h1><p>{sub}</p></div>{children && <div className="section-end">{children}</div>}</header>;
}

/** Both clans head to head: the one lit thing on Home and in the war room. */
function FaceOff({ clan, war: w, children }: { clan: Clan; war: War; children: ReactNode }) {
  const a = Math.max(0, w.res.scoreA), b = Math.max(0, w.res.scoreB), share = a + b > 0 ? a / (a + b) : 0.5;
  return (
    <section className="hq-war" data-testid="clan-war">
      <div className="hq-foes">
        <div className="hq-foe">
          <Crest uid="war-a" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={120} />
          <div><h2>{clan.name}</h2><b className={`mono ${tone(w.res.scoreA)}`}>{signedUsd(w.res.scoreA)}</b><span>{many(w.matches, 'match', 'matches')} this week</span></div>
        </div>
        <div className="hq-verdict"><span>{timeLeft(w.msLeft)}</span><h1>{w.need > 0 ? 'Join the war' : w.res.winner === 'draw' ? 'Dead level' : w.lead > 0 ? 'You lead' : 'You trail'}</h1></div>
        <div className="hq-foe b">
          <div><h2>{w.rival.name}</h2><b className="mono">{signedUsd(w.res.scoreB)}</b><span>Simulated rival</span></div>
          <Crest uid="war-b" color={RIVAL_COLOR} shape="spire" symbol="eye" size={120} />
        </div>
      </div>
      <div className="hq-tug" role="img" aria-label={`Your clan ${usd(w.res.scoreA)}, rival ${usd(w.res.scoreB)}`}><i style={{ width: `${Math.max(4, Math.min(96, share * 100))}%` }} /></div>
      <footer>{children}</footer>
    </section>
  );
}

/** What to do next in the war, in one sentence. */
function warAdvice(w: War) {
  if (w.need > 0) return `Play ${many(w.need, 'more match', 'more matches')} this week and your profit counts against ${w.rival.name}.`;
  const pace = `${w.rival.name} makes about ${whole(w.rival.pace)} a day.`;
  if (w.res.winner === 'draw') return `Any profit puts you ahead. ${pace}`;
  return w.lead > 0 ? `You are ${usd(w.lead)} ahead. ${pace}` : `Earn ${usd(w.lead)} more to take the lead. ${pace}`;
}

const medalValue = (id: string, v: number) => (id === 'profit' ? `${v < 0 ? '-' : ''}${whole(v)}` : Math.round(v).toLocaleString());

function LogRow({ e }: { e: LogEntry<MatchSummary> }) {
  if (e.kind === 'match') {
    const h = e.match;
    return <li className={h.victory ? 'won' : ''}><i><Icon name={h.victory ? 'crown' : 'chart'} size={18} /></i><div><b>{h.victory ? 'Victory' : `Placed ${h.placement} of ${h.competitors}`}</b><span>{formatName(h.format)}, {ago(h.at)}</span></div><div className="mono"><b className={tone(h.profit ?? 0)}>{signedUsd(h.profit ?? 0)}</b><span>+{e.xp} XP</span></div></li>;
  }
  const [icon, title] = e.kind === 'level' ? ['plus', `Clan reached level ${e.level}`] as const : e.kind === 'medal' ? ['trophy', `${e.tier} medal: ${e.medal}`] as const : ['swords', 'Clan founded'] as const;
  return <li className={`big ${e.kind}`}><i><Icon name={icon} size={18} /></i><div><b>{title}</b><span>{e.kind === 'founded' ? new Date(e.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ago(e.at)}</span></div></li>;
}

// ---------------------------------------------------------------- sections

/** Everything at a glance: the war, this week's goals, the medals closest to being earned, who is in the clan and what happened last. */
function Home({ profile, clan, totals, war, goals, members, log, go }: Hq) {
  const next = CLAN_MEDALS.map((m) => ({ m, v: totals[m.id], r: medalFor(totals[m.id], m.steps) })).sort((a, b) => Number(a.r.next === null) - Number(b.r.next === null) || b.r.progress - a.r.progress);
  return (
    <div className="hq-home">
      <FaceOff clan={clan} war={war}><p>{warAdvice(war)}</p><button className="btn" onClick={() => go('war')}>Open the war</button></FaceOff>
      <section className="hq-plate hq-goals">
        <header><h2>Weekly goals</h2><span>New every Monday</span></header>
        <ul>{goals.map((g) => <li key={g.label} className={g.have >= g.need ? 'done' : ''}><i>{g.have >= g.need && <Icon name="check" size={18} />}</i><span>{g.label}</span><b className="mono">{Math.min(g.have, g.need)}/{g.need}</b></li>)}</ul>
      </section>
      <section className="hq-plate hq-next">
        <header><h2>Next medals</h2><button className="hq-link" onClick={() => go('progress')}>All medals</button></header>
        <ul>{next.map(({ m, v, r }) => <li key={m.id} className={`t${r.next === null ? 3 : r.earned + 1}`}><Icon name="trophy" size={26} /><div><b>{r.next === null ? `${m.name} complete` : `${MEDAL_TIERS[r.earned]} ${m.name}`}</b><span className="mono">{medalValue(m.id, v)}{r.next !== null && ` / ${medalValue(m.id, r.next)}`}</span><div className="clan-bar"><i style={{ width: `${r.progress * 100}%` }} /></div></div></li>)}</ul>
      </section>
      <section className="hq-plate hq-hall">
        <header><h2>In the hall</h2><button className="hq-link" onClick={() => go('roster')}>All members</button></header>
        <div className="hq-line">
          {[...members.slice(0, 2), null, ...members.slice(2)].map((m, i) => (m
            ? <figure key={m.name}><div className="hq-art"><BannerArt id={ART[i % ART.length]} uid={`h-${i}`} /></div><LivePicture code={avatarOf({ name: m.name, isBot: true })} cut alt="" draggable={false} /><figcaption><b>{m.name}</b><span>Simulated</span></figcaption></figure>
            : <figure key="me" className="me"><div className="hq-art"><BannerArt id={profile.banner} uid="h-me" pattern={profile.pattern} accent={clan.color} /></div><LivePicture code={myAvatar(profile)} cut alt="" draggable={false} /><figcaption><b>{profile.name}</b><span>{rankLabel(profile.rank)}</span></figcaption></figure>))}
        </div>
      </section>
      <section className="hq-plate hq-log">
        <header><h2>Clan log</h2></header>
        <ul className="hq-feed">{log.slice(0, 14).map((e) => <LogRow key={`${e.kind}${e.at}${e.kind === 'medal' ? e.medal : ''}`} e={e} />)}</ul>
      </section>
    </div>
  );
}

function WarRoom({ clan, war: w, past }: Hq) {
  const after = w.start + CLAN_WAR_RULES.durationDays * DAY, next = rivalOf(clan, after);
  const top = Math.max(1, ...w.days.flatMap((d) => [Math.abs(d.profit), d.rival]));
  return (
    <>
      <SectionHead title="Clan War" sub="Monday to Sunday. The clan that earns the most wins."><span className="tag sim">Practice war, simulated rival</span></SectionHead>
      <FaceOff clan={clan} war={w}><p>{warAdvice(w)}{w.need === 0 && w.myDelta > 0 && ` In a real war your share of the spoils would be ${usd(w.myDelta)}.`}{w.need === 0 && w.myDelta < 0 && ` In a real war you would hand over ${usd(w.myDelta)} of your Seasonal Bank.`}</p></FaceOff>
      <div className="hq-cols">
        <section className="hq-plate">
          <header><h2>Day by day</h2><span className="clan-key"><i className="a" />Your clan<i className="b" />Rival</span></header>
          <div className="clan-days">
            {w.days.map((d) => (
              <div key={d.label} className={`clan-day ${d.today ? 'today' : ''} ${d.future ? 'future' : ''}`} title={d.future ? 'Not played yet' : `${d.label}: you ${signedUsd(d.profit)} in ${many(d.matches, 'match', 'matches')}, rival ${signedUsd(d.rival)}`}>
                <span className={`mono ${tone(d.profit)}`}>{d.matches ? signedUsd(Math.round(d.profit)).replace(/\.\d+$/, '') : ''}</span>
                <div className="clan-day-bars"><i className={`a ${d.profit < 0 ? 'neg' : ''}`} style={{ height: `${(Math.abs(d.profit) / top) * 100}%` }} /><i className="b" style={{ height: `${(d.rival / top) * 100}%` }} /></div>
                <b>{d.today ? 'Today' : d.label}</b>
              </div>
            ))}
          </div>
        </section>
        <div className="hq-stack">
          <section className="hq-plate hq-past">
            <header><h2>Wars</h2></header>
            <ul><li className="next"><b>Next</b><div><span>{next.name}</span><small>Starts {date(after)}</small></div><span className="mono">{whole(next.pace)} a day</span></li>{past.map((p) => {
              const [mark, cls] = p.need > 0 ? ['Sat out', ''] : p.res.winner === 'draw' ? ['Draw', ''] : p.lead > 0 ? ['Won', 'won'] : ['Lost', 'lost'];
              return <li key={p.start} className={cls}><b>{mark}</b><div><span>{p.rival.name}</span><small>Week of {date(p.start)}</small></div><span className="mono">{p.need > 0 ? many(p.matches, 'match', 'matches') : `${signedUsd(p.res.scoreA)} to ${signedUsd(p.res.scoreB)}`}</span></li>;
            })}</ul>
            {past.length === 0 && <p className="hq-quiet">This is your first war. The result is kept here when the week ends.</p>}
          </section>
          <section className="hq-plate">
            <header><h2>How it works</h2></header>
            <ol className="clan-rules">
              <li><b>Play {CLAN_WAR_RULES.minMatches}</b><span>matches in the week to take part. Bots and custom lobbies don't count.</span></li>
              <li><b>Score</b><span>is the total profit of everyone who took part.</span></li>
              <li><b>Losers pay {Math.round(CLAN_WAR_RULES.spoilsShare * 100)}%</b><span>of a positive Seasonal Bank, ${CLAN_WAR_RULES.spoilsCap.toLocaleString()} at most.</span></li>
              <li><b>Winners split it</b><span>{Math.round(CLAN_WAR_RULES.participationShare * 100)}% equally, the rest by profit.</span></li>
            </ol>
            <p className="clan-note">Paper money only. While the rival is simulated, no Seasonal Bank changes.</p>
          </section>
        </div>
      </div>
    </>
  );
}

function Members({ profile, clan, totals, members }: Hq) {
  const kept = profile.history.filter((h) => h.at >= clan.createdAt);
  const best = kept.reduce<number | null>((b, h) => (h.profit !== undefined && (b === null || h.profit > b) ? h.profit : b), null);
  return (
    <>
      <SectionHead title="Members" sub="Simulated members hold the places until clans go online. They add nothing to your score or XP." />
      <div className="hq-members">
        <article className="hq-me">
          <div className="hq-art"><BannerArt id={profile.banner} uid="roster-me" pattern={profile.pattern} accent={clan.color} /></div>
          <LivePicture code={myAvatar(profile)} cut alt="" draggable={false} />
          <div className="hq-me-in">
            <span className="hq-role">Founder</span><h2>{profile.name}</h2><span className="hq-rank">{rankLabel(profile.rank)}</span>
            <dl>
              <div><dt>Clan XP</dt><dd>{totals.xp.toLocaleString()}</dd></div>
              <div><dt>Wins</dt><dd>{totals.wins} of {totals.matches}</dd></div>
              <div><dt>Earned</dt><dd className={tone(totals.profit)}>{signedUsd(totals.profit)}</dd></div>
              <div><dt>Best recent match</dt><dd className={tone(best ?? 0)}>{best === null ? 'None yet' : signedUsd(best)}</dd></div>
            </dl>
          </div>
        </article>
        <div className="hq-others">
          {members.map((m, i) => (
            <article key={m.name}>
              <div className="hq-art"><BannerArt id={ART[i % ART.length]} uid={`r-${m.name.replace(/\W/g, '')}`} /></div>
              <LivePicture code={avatarOf({ name: m.name, isBot: true })} cut alt="" draggable={false} />
              <div><span className="hq-role">{m.role}, simulated</span><h2>{m.name}</h2><b>{STRATEGIES[m.style].label}</b><p>{STYLE_SAYS[m.style]}</p></div>
            </article>
          ))}
          <article className="hq-open"><Icon name="lock" size={34} /><div><h2>Your friends</h2><p>Inviting real players arrives when clans go online.</p></div></article>
        </div>
      </div>
    </>
  );
}

function Medals({ clan, profile, totals }: Hq) {
  const { level, into, need } = clanLevel(totals.xp);
  const kept = profile.history.filter((h) => h.at >= clan.createdAt && h.profit !== undefined);
  const best = kept.length ? Math.max(...kept.map((h) => h.profit!)) : null;
  const facts: Array<[string, string, string]> = [
    ['Matches', totals.matches.toLocaleString(), ''], ['Win rate', totals.matches ? `${Math.round((totals.wins / totals.matches) * 100)}%` : 'None yet', ''],
    ['Earned', signedUsd(totals.profit), tone(totals.profit)], ['Per match', totals.matches ? signedUsd(totals.profit / totals.matches) : 'None yet', totals.matches ? tone(totals.profit) : ''],
    ['Best recent match', best === null ? 'None yet' : signedUsd(best), tone(best ?? 0)],
  ];
  return (
    <>
      <SectionHead title="Medals" sub="Earned by the clan over its whole life. For show, with no effect in matches." />
      <section className="hq-plate hq-level">
        <span className="clan-diamond"><b>{level}</b></span>
        <div><div className="clan-bar tall"><i style={{ width: `${(into / need) * 100}%` }} /></div><p><span>{(need - into).toLocaleString()} XP to level {level + 1}</span><span>{CLAN_XP.match} XP a match, {CLAN_XP.win} more for a win, {CLAN_XP.perLp} for each LP gained</span></p></div>
        <span className="clan-diamond next"><b>{level + 1}</b></span>
      </section>
      <div className="hq-case">
        {CLAN_MEDALS.map((m) => {
          const v = totals[m.id], r = medalFor(v, m.steps);
          return (
            <section key={m.id} className="hq-plate">
              <header><h2>{m.name}</h2><span className="mono">{medalValue(m.id, v)}</span></header>
              <ol>{m.steps.map((step, i) => <li key={step} className={`t${i + 1} ${i < r.earned ? 'got' : i === r.earned ? 'now' : ''}`}><i><Icon name="trophy" size={44} /></i><div><b>{MEDAL_TIERS[i]}</b><span>{medalValue(m.id, step)} {m.unit}</span>{i === r.earned && <div className="clan-bar"><i style={{ width: `${r.progress * 100}%` }} /></div>}</div><em>{i < r.earned ? 'Earned' : i === r.earned ? `${medalValue(m.id, step - v)} to go` : ''}</em></li>)}</ol>
            </section>
          );
        })}
      </div>
      <dl className="hq-facts">{facts.map(([k, v, t]) => <div key={k}><dt>{k}</dt><dd className={`mono ${t}`}>{v}</dd></div>)}</dl>
    </>
  );
}

// ---------------------------------------------------------------- founding and managing

type Look = { color: string; shape: CrestShape; symbol: CrestSymbol };
function CrestPicker({ look, set }: { look: Look; set: (l: Look) => void }) {
  return (
    <>
      <div className="clan-field"><span>Colour</span><div className="clan-swatches">{COLORS.map((c, i) => <button type="button" key={c} className={c === look.color ? 'on' : ''} style={{ ['--c' as string]: c }} onClick={() => set({ ...look, color: c })} aria-label={COLOR_NAMES[i]} aria-pressed={c === look.color} />)}</div></div>
      <div className="clan-field"><span>Crest shape</span><div className="clan-picks">{(Object.keys(CREST_SHAPES) as CrestShape[]).map((s) => <button type="button" key={s} className={s === look.shape ? 'on' : ''} onClick={() => set({ ...look, shape: s })} aria-label={`Shape: ${s}`} aria-pressed={s === look.shape}><svg width="26" height="30" viewBox="0 0 100 116" aria-hidden><path d={CREST_SHAPES[s]} fill="none" stroke="currentColor" strokeWidth="7" /></svg></button>)}</div></div>
      <div className="clan-field"><span>Symbol</span><div className="clan-picks">{(Object.keys(CREST_SYMBOLS) as CrestSymbol[]).map((s) => <button type="button" key={s} className={s === look.symbol ? 'on' : ''} onClick={() => set({ ...look, symbol: s })} aria-label={`Symbol: ${s}`} aria-pressed={s === look.symbol}><svg width="30" height="30" viewBox="16 26 68 64" aria-hidden><path d={CREST_SYMBOLS[s]} fill="currentColor" fillRule="evenodd" /></svg></button>)}</div></div>
    </>
  );
}

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const anyLook = (): Look => ({ color: pick(COLORS), shape: pick(Object.keys(CREST_SHAPES) as CrestShape[]), symbol: pick(Object.keys(CREST_SYMBOLS) as CrestSymbol[]) });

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
          <div className="clan-form-go"><button className="btn primary big" disabled={!nameOk || !tagOk} data-testid="clan-create">Found clan</button><span className="faint">{!nameOk ? 'Give your clan a name.' : !tagOk ? 'Add a tag of 2 to 4 letters or numbers.' : 'Ready when you are.'}</span><button type="button" className="btn clan-dice" onClick={() => setLook(anyLook())}><Icon name="dice" size={18} /> Surprise me</button></div>
        </form>
        <ul className="clan-perks">
          <li className="clan-perks-h"><h2>What a clan gives you</h2></li>
          <li><Icon name="trophy" size={22} /><div><b>Level up together</b><span>Every match earns clan XP, and medals to show for it.</span></div></li>
          <li><Icon name="target" size={22} /><div><b>Weekly goals</b><span>Three targets, new every Monday.</span></div></li>
          <li><Icon name="swords" size={22} /><div><b>Clan War</b><span>A {CLAN_WAR_RULES.durationDays} day fight for the bigger profit. Practice rivals for now.</span></div></li>
          <li><Icon name="crown" size={22} /><div><b>Cups</b><span>Enter brackets on the online server.</span></div></li>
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
    <>
      <SectionHead title="Edit banner" sub={`Founded ${new Date(clan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. The name and tag stay.`} />
      <div className="cm">
        <ClanBanner clan={{ ...clan, ...look, motto }} />
        <section className="hq-plate cm-side">
          <CrestPicker look={look} set={setLook} />
          <label className="clan-field"><span>Motto</span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} /></label>
          <div className="cm-go">
            <button className="btn primary cm-save" disabled={!changed} onClick={() => { emitAudio('clan.action'); setClan({ ...clan, ...look, motto: motto.trim() }); }}>{changed ? 'Raise the new banner' : 'Banner is up to date'}</button>
            <button type="button" className="btn clan-dice" onClick={() => setLook(anyLook())}><Icon name="dice" size={18} /> Surprise me</button>
          </div>
          <div className="clan-leave">
            <div><b>Leave clan</b><span>Deletes the clan, its level and its medals. It can't be undone.</span></div>
            {sure ? <><button className="btn danger" onClick={() => setClan(null)}>Yes, delete it</button><button className="btn" onClick={() => setSure(false)}>Keep clan</button></> : <button className="btn" onClick={() => setSure(true)}>Leave clan</button>}
          </div>
        </section>
      </div>
    </>
  );
}
