import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BOT_ROSTER, STRATEGIES } from '../../core/match/bots';
import { rankLabel } from '../../core/scoring/ranks';
import { createRng } from '../../core/rng';
import { CLAN_WAR_RULES } from '../../core/clans/war';
import { clanLog, pastWars, rivalOf, warAt, weekStart, type LogEntry, type War } from '../../core/clans/hq';
import { CLAN_RULES } from '../../core/clans/online';
import { bankMatches, type ClanTotals } from '../../core/clans/progress';
import { emitAudio } from '../audio/hooks';
import { avatarOf, LivePicture } from '../components/Avatar';
import { Crest } from '../components/Crest';
import { BannerArt } from '../components/art';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { signedUsd } from '../format';
import { clanNet, useClanNet } from '../net/clans';
import { myAvatar } from '../state/avatar';
import type { Clan } from '../state/local';
import { seasonBank, type MatchSummary, type Profile } from '../state/profile';
import { anyLook, Ask, ClanBanner, ClanShell, COLORS, CrestPicker, date, Duel, formatName, ago, goalsSay, GoalsPlate, goTo, LeaveDialog, Manage, many, medalCount, Medals, NextMedals, RIVAL_COLOR, SectionHead, timeLeft, tone, usd, DAY, weeklyGoals, whole, type Goal, type Look, type MenuItem } from './clanParts';
import { CupsPanel } from './Cups';
import { OnlineHeadquarters, TopClans } from './OnlineClans';
import './clans.css';

type Tab = 'overview' | 'war' | 'roster' | 'progress' | 'top' | 'cups' | 'manage';
type NoClan = 'find' | 'found' | 'cups';

/**
 * Clans. Three states: no clan (find one, found one, cups), an online clan of real players (OnlineClans.tsx), or a clan that lives on
 * this device only, whose other members and weekly rival are simulated stand-ins, always labelled. Cups come from the real server.
 */
export function ClansScreen({ profile, clan, setClan, onPlay, onSettings, onSignIn }: { profile: Profile; clan: Clan | null; setClan: (c: Clan | null) => void; onPlay: () => void; onSettings: () => void; onSignIn: () => void }) {
  const [out, setOut] = useState<NoClan>('find');
  const net = useClanNet(20_000);
  // Leaving a clan lands on the list of others, not on the form that made it.
  useEffect(() => { if (clan) setOut('find'); }, [clan]);
  if (!clan) return (
    <>
      <SubNav label="Clans" active={out} onPick={setOut} tabs={[{ id: 'find', label: 'Find a clan' }, { id: 'found', label: 'Found a clan' }, { id: 'cups', label: 'Cups' }]} />
      {out === 'cups' ? <div className="page clans"><CupsPanel clan={null} onSettings={onSettings} /></div>
        : out === 'found' ? <FoundClan profile={profile} online={!!net.account} onSignIn={onSignIn} onCreate={setClan} />
        : <div className="page clans hq-find" data-testid="clans"><TopClans local={null} onSignIn={onSignIn} onFound={() => setOut('found')} /></div>}
    </>
  );
  if (clan.online) return <OnlineHeadquarters {...{ profile, clan, net, onPlay, onSettings, onSignIn }} />;
  return <Headquarters {...{ profile, clan, setClan, onPlay, onSettings, onSignIn, signedIn: !!net.account }} />;
}

type Hq = { profile: Profile; clan: Clan; totals: ClanTotals; war: War; past: War[]; log: LogEntry<MatchSummary>[]; goals: Goal[]; members: Member[]; onOnline: () => void; go: (t: Tab) => void };

function Headquarters({ profile, clan, setClan, onPlay, onSettings, onSignIn, signedIn }: { profile: Profile; clan: Clan; setClan: (c: Clan | null) => void; onPlay: () => void; onSettings: () => void; onSignIn: () => void; signedIn: boolean }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [ask, setAsk] = useState<'leave' | 'online' | null>(null);
  const hq = useMemo(() => {
    const now = Date.now(), me = { name: profile.name, bank: seasonBank(profile) };
    const totals = bankMatches(clan.totals, clan.createdAt, profile.history);
    return {
      totals, war: warAt(clan, me, profile.history, weekStart(now), now), past: pastWars(clan, me, profile.history, now),
      log: clanLog(clan.createdAt, totals, profile.history), members: simulatedMembers(clan), goals: weeklyGoals(profile),
    };
  }, [profile, clan]);
  const menu: MenuItem<Tab>[] = [
    { id: 'overview', label: 'Home', icon: 'menu', says: goalsSay(hq.goals) }, { id: 'war', label: 'Clan War', icon: 'swords', says: warShort(hq.war) },
    { id: 'roster', label: 'Members', icon: 'user', says: `You and ${hq.members.length} simulated` }, { id: 'progress', label: 'Medals', icon: 'trophy', says: medalCount(hq.totals) },
    { id: 'top', label: 'Top clans', icon: 'chart', says: 'Real clans you can join' }, { id: 'cups', label: 'Cups', icon: 'crown', says: 'Clans against clans' }, { id: 'manage', label: 'Edit banner', icon: 'edit', says: 'Crest, colour and motto' },
  ];
  const onOnline = () => (signedIn ? setAsk('online') : onSignIn());
  const all: Hq = { profile, clan, ...hq, onOnline, go: goTo(menu, tab, setTab) };
  return (
    <ClanShell clan={clan} xp={hq.totals.xp} menu={menu} tab={tab} setTab={setTab} onPlay={onPlay} onLeave={() => setAsk('leave')} extra={<button className="btn" onClick={onOnline} data-testid="clan-online">Take it online</button>}>
      {tab === 'overview' && <Home {...all} />}
      {tab === 'war' && <WarRoom {...all} />}
      {tab === 'roster' && <Members {...all} />}
      {tab === 'progress' && <Medals {...all} />}
      {tab === 'top' && <TopClans local={clan} onSignIn={onSignIn} />}
      {tab === 'cups' && <CupsPanel clan={clan} onSettings={onSettings} />}
      {tab === 'manage' && <Manage clan={clan} onSave={(look) => setClan({ ...clan, ...look })} />}
      {ask === 'leave' && <LeaveDialog clan={clan} others={0} onLeave={() => setClan(null)} onClose={() => setAsk(null)} />}
      {ask === 'online' && <TakeOnline clan={clan} onClose={() => setAsk(null)} />}
    </ClanShell>
  );
}

/** Founds the same clan on the server. Its level starts again, because the server only counts matches it has seen. */
function TakeOnline({ clan, onClose }: { clan: Clan; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    try { await clanNet.act('create', { name: clan.name, tag: clan.tag, motto: clan.motto, color: clan.color, shape: clan.shape, symbol: clan.symbol }); emitAudio('clan.action'); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return <Ask title={`Take ${clan.name} online?`} text="Friends can join it and it gets a place among the top clans. It starts at level 1 with no medals, because the server only counts online matches it has seen itself. The simulated members and the practice war go." yes="Take it online" busy={busy} error={error} onYes={() => void go()} onClose={onClose} />;
}

// ---------------------------------------------------------------- shared pieces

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

/** What to do next in the war, in one sentence. */
function warAdvice(w: War) {
  if (w.need > 0) return `Play ${many(w.need, 'more match', 'more matches')} this week and your profit counts against ${w.rival.name}.`;
  const pace = `${w.rival.name} makes about ${whole(w.rival.pace)} a day.`;
  if (w.res.winner === 'draw') return `Any profit puts you ahead. ${pace}`;
  return w.lead > 0 ? `You are ${usd(w.lead)} ahead. ${pace}` : `Earn ${usd(w.lead)} more to take the lead. ${pace}`;
}

function FaceOff({ clan, war: w, children }: { clan: Clan; war: War; children: ReactNode }) {
  return (
    <Duel a={{ name: clan.name, value: w.res.scoreA, note: `${many(w.matches, 'match', 'matches')} this week`, crest: <Crest uid="war-a" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={120} /> }}
      b={{ name: w.rival.name, value: w.res.scoreB, note: 'Simulated rival', crest: <Crest uid="war-b" color={RIVAL_COLOR} shape="spire" symbol="eye" size={120} /> }}
      chip={timeLeft(w.msLeft)} verdict={w.need > 0 ? 'Join the war' : w.res.winner === 'draw' ? 'Dead level' : w.lead > 0 ? 'You lead' : 'You trail'}>{children}</Duel>
  );
}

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
  return (
    <div className="hq-home">
      <FaceOff clan={clan} war={war}><p>{warAdvice(war)}</p><button className="btn" onClick={() => go('war')}>Open the war</button></FaceOff>
      <GoalsPlate goals={goals} />
      <NextMedals totals={totals} onAll={() => go('progress')} />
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

function Members({ profile, clan, totals, members, onOnline }: Hq) {
  const kept = profile.history.filter((h) => h.at >= clan.createdAt);
  const best = kept.reduce<number | null>((b, h) => (h.profit !== undefined && (b === null || h.profit > b) ? h.profit : b), null);
  return (
    <>
      <SectionHead title="Members" sub="Simulated members hold the places while the clan is on this device only. They add nothing to your score or XP." />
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
          <article className="hq-open"><Icon name="plus" size={34} /><div><h2>Your friends</h2><p>Real players can join once the clan is online.</p><button className="btn" onClick={onOnline}>Take it online</button></div></article>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- founding and managing

function FoundClan({ profile, online, onSignIn, onCreate }: { profile: Profile; /** Signed in: the clan is founded on the server, for real players. */ online: boolean; onSignIn: () => void; onCreate: (c: Clan) => void }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [motto, setMotto] = useState('');
  const [open, setOpen] = useState(true);
  const [look, setLook] = useState<Look>({ color: COLORS[0], shape: 'hex', symbol: 'slash' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOk = name.trim().length >= 3, tagOk = /^[A-Z0-9]{2,4}$/.test(tag), ok = nameOk && tagOk && !busy;
  const here = () => { if (!ok) return; emitAudio('clan.action'); onCreate({ name: name.trim(), tag, motto: motto.trim(), ...look, createdAt: new Date().toISOString(), seed: `${tag}-${Date.now().toString(36)}` }); };
  const create = async () => {
    if (!ok) return;
    if (!online) return here();
    setBusy(true); setError(null);
    try { await clanNet.act('create', { name: name.trim(), tag, motto: motto.trim(), ...look, open }); emitAudio('clan.action'); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <div className="page clans" data-testid="clans">
      <div className="clan-found">
        <ClanBanner clan={{ name, tag, motto: motto || 'Your motto here.', ...look }}><p className="clan-founder">Founded by {profile.name}</p></ClanBanner>
        <form className="clan-form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <header><h1>Found your clan</h1><p>The name and tag stay, everything else can be changed later.</p></header>
          <div className="clan-form-two">
            <label className="clan-field"><span>Clan name <i>3 letters or more</i></span><input value={name} maxLength={28} onChange={(e) => setName(e.target.value)} placeholder="Night Shift Capital" data-testid="clan-name" /></label>
            <label className="clan-field tag-field"><span>Tag <i>2 to 4</i></span><input value={tag} maxLength={4} onChange={(e) => setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="NSC" className="mono" data-testid="clan-tag" /></label>
          </div>
          <label className="clan-field"><span>Motto <i>optional</i></span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} placeholder="Real markets. Trade together." /></label>
          <CrestPicker look={look} set={setLook} />
          {online ? <label className="hq-check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Anyone can join. Switched off, players need your invite code.</label>
            : <p className="hq-where"><span>You are playing as a guest, so this clan lives on this device with simulated members.</span><button type="button" className="hq-link" onClick={onSignIn}>Sign in for a real one</button></p>}
          {error && <p className="hq-err" role="alert">{error} <button type="button" className="hq-link" onClick={here}>Found it on this device only</button></p>}
          <div className="clan-form-go"><button className="btn primary big" disabled={!ok} data-testid="clan-create">Found clan</button><span className="faint">{!nameOk ? 'Give your clan a name.' : !tagOk ? 'Add a tag of 2 to 4 letters or numbers.' : 'Ready when you are.'}</span><button type="button" className="btn clan-dice" onClick={() => setLook(anyLook())}><Icon name="dice" size={18} /> Surprise me</button></div>
        </form>
        <ul className="clan-perks">
          <li className="clan-perks-h"><h2>What a clan gives you</h2></li>
          <li><Icon name="user" size={22} /><div><b>Up to {CLAN_RULES.maxMembers} real players</b><span>Online clans only. Send friends your invite code.</span></div></li>
          <li><Icon name="chart" size={22} /><div><b>Top clans</b><span>Every online match moves you up or down the list.</span></div></li>
          <li><Icon name="trophy" size={22} /><div><b>Level up together</b><span>Clan XP, and medals to show for it.</span></div></li>
          <li><Icon name="target" size={22} /><div><b>Weekly goals</b><span>Three targets, new every Monday.</span></div></li>
          <li><Icon name="swords" size={22} /><div><b>A race every week</b><span>Online against the clan ahead of you, on this device against a practice rival.</span></div></li>
        </ul>
      </div>
    </div>
  );
}
