import { useEffect, useState } from 'react';
import { weekStart } from '../../core/clans/hq';
import { CLAN_RULES, mayManage, type ClanEvent, type ClanList, type ClanMemberView, type ClanRow, type ClanSort, type ClanView } from '../../core/clans/online';
import { emitAudio } from '../audio/hooks';
import { avatarOf, LivePicture } from '../components/Avatar';
import { Crest } from '../components/Crest';
import { Icon } from '../components/Icon';
import { signedUsd } from '../format';
import { clanNet, type ClanNet } from '../net/clans';
import type { Clan } from '../state/local';
import type { Profile } from '../state/profile';
import { CupsPanel } from './Cups';
import { ago, Ask, ClanShell, DAY, Duel, formatName, goalsSay, GoalsPlate, goTo, LeaveDialog, Manage, many, medalCount, Medals, NextMedals, SectionHead, timeLeft, tone, usd, weeklyGoals, type MenuItem } from './clanParts';

/** Online clans: real players, kept by the server (server/clans.ts). Nothing on these pages is simulated. */
const ROLE = { founder: 'Founder', officer: 'Officer', member: 'Member' } as const;
const face = (p: ClanMemberView) => p.avatar || avatarOf({ name: p.callsign });

// ---------------------------------------------------------------- top clans

/** The top list, with everything you need to get into a clan. Open to guests too, who can look but not join. */
export function TopClans({ local, inClan, onSignIn, onFound }: { /** The clan on this device a real one would replace. */ local: Clan | null; /** You are in an online clan. */ inClan?: boolean; onSignIn: () => void; onFound?: () => void }) {
  const [sort, setSort] = useState<ClanSort>('season');
  const [q, setQ] = useState('');
  const [list, setList] = useState<ClanList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [join, setJoin] = useState<{ row: Pick<ClanRow, 'name'>; body: Record<string, unknown> } | null>(null);
  const [code, setCode] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const signedIn = !!clanNet.get().account;
  useEffect(() => {
    let live = true;
    const load = () => clanNet.list(sort, q).then((l) => { if (live) { setList(l); setError(null); } }, (e: Error) => { if (live) setError(e.message); });
    const first = setTimeout(load, q ? 250 : 0), t = setInterval(() => { if (!document.hidden) void load(); }, 20_000);
    return () => { live = false; clearTimeout(first); clearInterval(t); };
  }, [sort, q, again]);
  const enter = async (body: Record<string, unknown>) => {
    setBusy(true); setNote(null);
    try { await clanNet.act('join', body); emitAudio('clan.action'); } catch (e) { setNote((e as Error).message); setJoin(null); setOpen(null); setBusy(false); setAgain((n) => n + 1); }
  };
  const want = (row: Pick<ClanRow, 'name'>, body: Record<string, unknown>) => { if (!signedIn) onSignIn(); else if (local) setJoin({ row, body }); else void enter(body); };
  const money = (r: ClanRow) => r[sort];
  return (
    <>
      <SectionHead title="Top clans" sub="Real clans only, by what their members earned in online matches. Winner Takes All doesn't count.">
        <div className="tc-seg" role="group" aria-label="Period">{([['season', 'This season'], ['week', 'This week']] as const).map(([id, label]) => <button key={id} className={sort === id ? 'on' : ''} aria-pressed={sort === id} onClick={() => setSort(id)} data-testid={`tc-${id}`}>{label}</button>)}</div>
      </SectionHead>
      <div className="tc">
        <section className="hq-plate tc-main">
          <header><input value={q} maxLength={28} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or tag" aria-label="Search clans" data-testid="tc-search" /><span>{list ? q ? `${list.clans.length} found` : many(list.total, 'clan', 'clans') : ''}</span></header>
          {error && !list ? <div className="tc-none" role="status"><b>The list is not available</b><p>{error}</p><button className="btn" onClick={() => setAgain((n) => n + 1)}>Try again</button></div>
            : !list ? <p className="tc-none" role="status">Loading clans.</p>
            : list.clans.length === 0 ? <div className="tc-none"><b>{q ? 'No clan by that name' : 'No clans yet'}</b><p>{q ? 'Check the spelling, or search for the tag.' : 'The first one to be founded starts at the top.'}</p>{!q && onFound && <button className="btn primary" onClick={onFound}>Found the first clan</button>}</div>
            : <ol>{list.clans.map((c) => {
              const mine = list.mine?.id === c.id;
              return (
                <li key={c.id} className={`${c.place <= 3 ? `p${c.place}` : ''} ${mine ? 'mine' : ''}`} style={{ ['--clan' as string]: c.color }}>
                  <button className="tc-row" onClick={() => setOpen(c.id)} data-testid="tc-row">
                    <b className="tc-place">{c.place}</b><Crest uid={`tc-${c.id}`} color={c.color} shape={c.shape} symbol={c.symbol} size={42} />
                    <span className="tc-name"><b>{c.name} <i className="mono">[{c.tag}]</i></b><small>{c.motto || `Level ${c.level}`}</small></span>
                    <span className="tc-n"><b>{c.members}/{CLAN_RULES.maxMembers}</b><small>members</small></span><span className="tc-n"><b>{c.level}</b><small>level</small></span>
                    <b className={`mono tc-money ${tone(money(c))}`}>{signedUsd(money(c))}</b>
                  </button>
                  {mine ? <span className="tc-you">Your clan</span> : inClan ? <button className="btn" onClick={() => setOpen(c.id)}>Look</button> : c.open ? <button className="btn primary" disabled={busy} onClick={() => want(c, { id: c.id })} data-testid="tc-join">Join</button> : <span className="tc-you">{c.members >= CLAN_RULES.maxMembers ? 'Full' : 'Invite only'}</span>}
                </li>
              );
            })}</ol>}
        </section>
        <aside>
          {note && <p className="hq-plate hq-err" role="alert">{note}</p>}
          {inClan ? list?.mine && <section className="hq-plate tc-mine"><h2>Your place</h2><b>{list.mine.place}<small> of {list.total}</small></b><p>{signedUsd(money(list.mine))} {sort === 'week' ? 'this week' : 'this season'}</p></section> : <>
            <section className="hq-plate"><header><h2>Got an invite?</h2></header>
              <form className="tc-code" onSubmit={(e) => { e.preventDefault(); if (code.trim()) want({ name: 'this clan' }, { code }); }}><input className="mono" value={code} maxLength={12} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="INVITE CODE" aria-label="Invite code" data-testid="tc-code" /><button className="btn primary" disabled={!code.trim() || busy}>Join</button></form>
              <p className="hq-quiet">Any member can send you the code of their clan.</p>
            </section>
            {!signedIn && <section className="hq-plate"><header><h2>Sign in to join</h2></header><p className="hq-quiet">Online clans are for players with a NULL account. Looking around is free.</p><button className="btn primary" onClick={onSignIn}>Sign in</button></section>}
            {onFound && <section className="hq-plate"><header><h2>Your own clan</h2></header><p className="hq-quiet">Pick a name and a crest, and invite up to {CLAN_RULES.maxMembers - 1} others.</p><button className="btn" onClick={onFound}>Found a clan</button></section>}
          </>}
          <section className="hq-plate"><header><h2>How the list works</h2></header><ul className="tc-how"><li>Every member's online profit and losses count, from the day they join.</li><li>What a player earned stays with the clan if they leave.</li><li>The week starts again on Monday, the season with every new season.</li></ul></section>
        </aside>
      </div>
      {open && <ClanCard id={open} canJoin={!inClan} busy={busy} onJoin={(c) => { setOpen(null); want(c, { id: c.id }); }} onClose={() => setOpen(null)} />}
      {join && local && <Ask title={`Join ${join.row.name}?`} text={`It takes the place of ${local.name}, the clan on this device. You can be in one clan at a time.`} yes="Join" busy={busy} onYes={() => void enter(join.body)} onClose={() => setJoin(null)} />}
    </>
  );
}

/** A look into any clan: who is in it and what it has done. */
function ClanCard({ id, canJoin, busy, onJoin, onClose }: { id: string; canJoin: boolean; busy: boolean; onJoin: (c: ClanView) => void; onClose: () => void }) {
  const [c, setC] = useState<ClanView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { let live = true; clanNet.view(id).then((v) => { if (live) setC(v); }, (e: Error) => { if (live) setError(e.message); }); return () => { live = false; }; }, [id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal panel tc-card" role="dialog" aria-modal="true" aria-label={c?.name ?? 'Clan'} style={{ ['--clan' as string]: c?.color }} data-testid="clan-card">
        {!c ? <p>{error ?? 'Loading.'}</p> : <>
          <header><Crest uid="card" color={c.color} shape={c.shape} symbol={c.symbol} size={92} /><div><span className="mono">[{c.tag}]</span><h2>{c.name}</h2>{c.motto && <p>{c.motto}</p>}</div></header>
          <dl><div><dt>Level</dt><dd>{c.level}</dd></div><div><dt>This season</dt><dd className={tone(c.season)}>{signedUsd(c.season)}</dd></div><div><dt>This week</dt><dd className={tone(c.week)}>{signedUsd(c.week)}</dd></div><div><dt>Matches</dt><dd>{c.totals.matches.toLocaleString()}</dd></div></dl>
          <h3>{many(c.people.length, 'member', 'members')}</h3>
          <ul>{c.people.map((p) => <li key={p.callsign}><LivePicture code={face(p)} alt="" draggable={false} /><div><b>{p.callsign}</b><span>{ROLE[p.role]}{p.rank ? `, ${p.rank}` : ''}</span></div><b className={`mono ${tone(p.season)}`}>{signedUsd(p.season)}</b></li>)}</ul>
        </>}
        <footer><button className="btn" autoFocus onClick={onClose}>Close</button>{c && canJoin && c.open && <button className="btn primary" disabled={busy} onClick={() => onJoin(c)}>Join {c.name}</button>}{c && canJoin && !c.open && <span>Invite only</span>}</footer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- your online clan

type Tab = 'overview' | 'roster' | 'top' | 'progress' | 'cups' | 'manage';

export function OnlineHeadquarters({ profile, clan, net, onPlay, onSettings, onSignIn }: { profile: Profile; clan: Clan; net: ClanNet; onPlay: () => void; onSettings: () => void; onSignIn: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [leaving, setLeaving] = useState(false);
  const v = net.mine?.id === clan.online ? net.mine : null;
  const goals = weeklyGoals(profile), on = v?.people.filter((p) => p.online).length ?? 0;
  const menu: MenuItem<Tab>[] = [
    { id: 'overview', label: 'Home', icon: 'menu', says: goalsSay(goals) }, { id: 'roster', label: 'Members', icon: 'user', says: v ? `${v.people.length} of ${CLAN_RULES.maxMembers}, ${on} online` : 'Who is in it' },
    { id: 'top', label: 'Top clans', icon: 'chart', says: v ? `You are number ${v.place} this week` : 'Every real clan' }, { id: 'progress', label: 'Medals', icon: 'trophy', says: v ? medalCount(v.totals) : 'Earned together' },
    { id: 'cups', label: 'Cups', icon: 'crown', says: 'Clans against clans' }, { id: 'manage', label: 'Clan settings', icon: 'gear', says: v?.myRole === 'founder' ? 'Banner, invites, leaving' : 'Invites and leaving' },
  ];
  const go = goTo(menu, tab, setTab), leave = () => setLeaving(true);
  return (
    <ClanShell clan={clan} xp={v?.totals.xp ?? 0} menu={menu} tab={tab} setTab={setTab} onPlay={onPlay} onLeave={leave}>
      {tab === 'cups' ? <CupsPanel clan={clan} onSettings={onSettings} /> : tab === 'top' ? <TopClans local={null} inClan onSignIn={onSignIn} />
        : !v ? <div className="hq-plate tc-none" role="status"><b>{net.error ? 'Your clan is not available right now' : 'Asking the server for your clan'}</b>{net.error && <><p>{net.error}</p><button className="btn" onClick={() => void clanNet.refresh()}>Try again</button></>}</div>
        : tab === 'overview' ? <Home v={v} profile={profile} go={go} /> : tab === 'roster' ? <People v={v} />
        : tab === 'progress' ? <Medals clan={clan} profile={profile} totals={v.totals} season={v.season} /> : <Settings v={v} clan={clan} onLeave={leave} />}
      {leaving && <LeaveDialog clan={clan} others={(v?.people.length ?? 2) - 1} founder={v?.myRole === 'founder'} onLeave={async () => { await clanNet.act('leave'); emitAudio('clan.action'); }} onClose={() => setLeaving(false)} />}
    </ClanShell>
  );
}

function raceSays(v: ClanView) {
  const r = v.race;
  if (!r) return 'Yours is the only clan so far. The next one to be founded has you to beat.';
  if (r.place < v.place) return r.week === v.week ? `You are level with ${r.name}. Any profit puts you ahead.` : `Earn ${usd(r.week - v.week)} more to pass ${r.name} and become number ${r.place} this week.`;
  return r.week === v.week ? `${r.name} is level with you. Any profit puts you ahead.` : `You are first this week, ${usd(v.week - r.week)} ahead of ${r.name}.`;
}

function Home({ v, profile, go }: { v: ClanView; profile: Profile; go: (t: Tab) => void }) {
  const crest = (c: ClanRow, uid: string) => <Crest uid={uid} color={c.color} shape={c.shape} symbol={c.symbol} size={120} />;
  const left = timeLeft(weekStart(Date.now()) + 7 * DAY - Date.now()), r = v.race;
  // You first, then whoever is here now, then whoever earned most.
  const hall = [...v.people].sort((a, b) => Number(b.you) - Number(a.you) || Number(b.online) - Number(a.online) || b.season - a.season).slice(0, 6);
  return (
    <div className="hq-home">
      {r ? <Duel a={{ name: v.name, value: v.week, note: `Number ${v.place} this week`, crest: crest(v, 'race-a') }} b={{ name: r.name, value: r.week, note: `Number ${r.place} this week`, crest: crest(r, 'race-b') }} chip={left} verdict={r.week === v.week ? 'Dead level' : v.week > r.week ? 'You lead' : 'You chase'}><p>{raceSays(v)}</p><button className="btn" onClick={() => go('top')}>Top clans</button></Duel>
        : <section className="hq-war hq-alone"><h1>First of its kind</h1><p>{raceSays(v)} This week you earned <b className={`mono ${tone(v.week)}`}>{signedUsd(v.week)}</b>.</p></section>}
      <GoalsPlate goals={weeklyGoals(profile)} />
      <NextMedals totals={v.totals} onAll={() => go('progress')} />
      <section className="hq-plate hq-hall">
        <header><h2>In the hall</h2><button className="hq-link" onClick={() => go('roster')}>All members</button></header>
        <div className="hq-line hq-crew">
          {hall.map((p) => <figure key={p.callsign} className={p.you ? 'me' : ''}><LivePicture code={face(p)} cut alt="" draggable={false} /><figcaption><b>{p.callsign}</b><span>{p.online ? <i className="hq-on" /> : null}{p.online ? 'Online' : p.rank ?? ROLE[p.role]}</span></figcaption></figure>)}
          {v.people.length < 6 && <figure className="hq-invite"><Icon name="plus" size={40} /><Invite code={v.code!} /></figure>}
        </div>
      </section>
      <section className="hq-plate hq-log">
        <header><h2>Clan log</h2></header>
        <ul className="hq-feed">{(v.log ?? []).map((e, i) => <LogRow key={`${e.at}${e.kind}${i}`} e={e} />)}</ul>
      </section>
    </div>
  );
}

const SAID = { founded: 'founded the clan', joined: 'joined', left: 'left', removed: 'was removed', officer: 'is now an officer', member: 'is a member again', founder: 'is the new founder' } as const;
function LogRow({ e }: { e: ClanEvent }) {
  if (e.kind === 'match') return <li className={e.victory ? 'won' : ''}><i><Icon name={e.victory ? 'crown' : 'chart'} size={18} /></i><div><b>{e.who} {e.victory ? 'won' : `placed ${e.placement} of ${e.of}`}</b><span>{formatName(e.format)}, {ago(e.at)}</span></div><div className="mono"><b className={tone(e.profit)}>{signedUsd(e.profit)}</b><span>+{e.xp} XP</span></div></li>;
  const title = e.kind === 'level' ? `Clan reached level ${e.level}` : e.kind === 'medal' ? `${e.tier} medal: ${e.medal}` : `${e.who} ${SAID[e.kind]}`;
  const icon = e.kind === 'level' ? 'plus' : e.kind === 'medal' ? 'trophy' : e.kind === 'founded' ? 'swords' : 'user';
  return <li className={e.kind === 'level' || e.kind === 'medal' ? 'big' : e.kind === 'founded' ? 'big founded' : ''}><i><Icon name={icon} size={18} /></i><div><b>{title}</b><span>{ago(e.at)}</span></div></li>;
}

function Invite({ code }: { code: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const copy = () => { const p = navigator.clipboard?.writeText(code); if (p) p.then(() => setSaid('Copied. Send it to a friend.'), () => setSaid('Copying is blocked here. Type it out.')); else setSaid('Copying is blocked here. Type it out.'); };
  return <div className="hq-code"><span>Invite code</span><b className="mono" data-testid="clan-code">{code}</b><button className="btn" onClick={copy}>Copy</button><small role="status">{said ?? 'It works for anyone you give it to.'}</small></div>;
}

function People({ v }: { v: ClanView }) {
  const [ask, setAsk] = useState<{ p: ClanMemberView; do: 'kick' | 'founder' } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (what: 'kick' | 'role', body: Record<string, unknown>) => { setBusy(true); setError(null); try { await clanNet.act(what, body); emitAudio('clan.action'); } catch (e) { setError((e as Error).message); } setBusy(false); setAsk(null); };
  const boss = v.myRole === 'founder', manage = boss || v.myRole === 'officer';
  return (
    <>
      <SectionHead title="Members" sub={`${v.people.length} of ${CLAN_RULES.maxMembers} places taken. Sorted by what they earned for the clan this season.`} />
      {error && <p className="hq-plate hq-err" role="alert">{error}</p>}
      <div className="hq-roster">
        <section className="hq-plate">
          <table>
            <thead><tr><th>Player</th><th>Rank</th><th>This week</th><th>This season</th><th>Clan XP</th><th>Wins</th>{manage && <th><span className="hq-sr">Manage</span></th>}</tr></thead>
            <tbody>{v.people.map((p) => (
              <tr key={p.callsign} className={p.you ? 'me' : ''} data-testid="clan-member">
                <td><div className="hq-who"><LivePicture code={face(p)} alt="" draggable={false} /><div><b>{p.callsign}</b><span>{ROLE[p.role]}{p.online && <><i className="hq-on" />Online</>}</span></div></div></td>
                <td>{p.rank ?? 'Not known yet'}</td><td className={`mono ${tone(p.week)}`}>{signedUsd(p.week)}</td><td className={`mono ${tone(p.season)}`}>{signedUsd(p.season)}</td><td className="mono">{p.xp.toLocaleString()}</td><td>{p.wins} of {p.matches}</td>
                {manage && <td><div className="hq-acts">{!p.you && mayManage(v.myRole!, p.role) && <>
                  {boss && <button className="hq-link" disabled={busy} onClick={() => void run('role', { callsign: p.callsign, role: p.role === 'officer' ? 'member' : 'officer' })}>{p.role === 'officer' ? 'Back to member' : 'Make officer'}</button>}
                  {boss && <button className="hq-link" disabled={busy} onClick={() => setAsk({ p, do: 'founder' })}>Hand over</button>}
                  <button className="hq-link red" disabled={busy} onClick={() => setAsk({ p, do: 'kick' })}>Remove</button></>}</div></td>}
              </tr>))}</tbody>
          </table>
        </section>
        <aside><section className="hq-plate"><Invite code={v.code!} /></section><section className="hq-plate"><header><h2>Who may do what</h2></header><ul className="tc-how"><li>The founder edits the clan, names officers and can hand it over.</li><li>Officers can remove members.</li><li>Everyone can invite.</li></ul></section></aside>
      </div>
      {ask && <Ask title={ask.do === 'kick' ? `Remove ${ask.p.callsign}?` : `Hand the clan to ${ask.p.callsign}?`} text={ask.do === 'kick' ? `They leave the clan at once. What they earned stays. ${v.open ? 'The clan is open, so they can join again.' : 'They can come back with the invite code, unless you make a new one.'}` : 'They become the founder and you become an officer. Only they can hand it back.'} yes={ask.do === 'kick' ? 'Remove' : 'Hand over'} danger busy={busy} onYes={() => void (ask.do === 'kick' ? run('kick', { callsign: ask.p.callsign }) : run('role', { callsign: ask.p.callsign, role: 'founder' }))} onClose={() => setAsk(null)} />}
    </>
  );
}

function Settings({ v, clan, onLeave }: { v: ClanView; clan: Clan; onLeave: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const boss = v.myRole === 'founder';
  const edit = async (b: Record<string, unknown>) => { setBusy(true); setError(null); try { await clanNet.act('edit', b); } catch (e) { setError((e as Error).message); } setBusy(false); };
  const rest = (
    <>
      <div className="hq-door"><Invite code={v.code!} />{boss && <button className="btn" disabled={busy} onClick={() => void edit({ newCode: true })}>New code</button>}</div>
      {boss ? <label className="hq-check"><input type="checkbox" checked={v.open} disabled={busy} onChange={(e) => void edit({ open: e.target.checked })} data-testid="clan-open" /> Anyone can join. Switched off, players need the invite code.</label>
        : <p className="hq-quiet">{v.open ? 'Anyone can join this clan.' : 'Players need the invite code to join.'} Only the founder can change that and the banner.</p>}
      {error && <p className="hq-err" role="alert">{error}</p>}
      <div className="clan-leave"><div><b>Leave clan</b><span>You are asked once more before you go.</span></div><button className="btn danger" onClick={onLeave}>Leave clan</button></div>
    </>
  );
  if (boss) return <Manage title="Clan settings" clan={clan} onSave={(l) => clanNet.act('edit', l)}>{rest}</Manage>;
  return <><SectionHead title="Clan settings" sub={`You joined ${ago(v.people.find((p) => p.you)!.joinedAt)}.`} /><section className="hq-plate cm-side hq-mine">{rest}</section></>;
}
