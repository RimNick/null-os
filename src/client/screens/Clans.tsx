import { useMemo, useState } from 'react';
import { createRng } from '../../core/rng';
import { BOT_ROSTER } from '../../core/match/bots';
import { rankLabel } from '../../core/scoring/ranks';
import { PageHead } from '../components/Spark';
import { signedUsd } from '../format';
import type { Clan } from '../state/local';
import { seasonBank, type Profile } from '../state/profile';

const COLORS = ['#baff86', '#edca77', '#b48cff', '#6fc3ff', '#ff8a7a', '#5fe0b5'];
const XP_PER_LEVEL = 1000;

/** Clan XP from your own ranked matches since you founded the clan: 100 per match, +100 for a win, +5 per LP gained. */
function clanXp(p: Profile, since: string) {
  return p.history.filter((h) => h.at >= since).reduce((a, h) => a + 100 + (h.victory ? 100 : 0) + Math.max(0, h.lp) * 5, 0);
}

function weekStart() {
  const d = new Date();
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Clans (first version, local). Found a clan on this device; other members are simulated stand-ins until the
 * online service exists. Clan Wars needs real players, so it is shown as unavailable.
 */
export function ClansScreen({ profile, clan, setClan }: { profile: Profile; clan: Clan | null; setClan: (c: Clan | null) => void }) {
  if (!clan) return <FoundClan profile={profile} onCreate={setClan} />;
  return <ClanHome profile={profile} clan={clan} onLeave={() => setClan(null)} />;
}

function FoundClan({ profile, onCreate }: { profile: Profile; onCreate: (c: Clan) => void }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [motto, setMotto] = useState('');
  const ok = name.trim().length >= 3 && /^[A-Z0-9]{2,4}$/.test(tag);
  return (
    <div className="page clans" data-testid="clans">
      <PageHead eyebrow="Clans · first version" title="Clans" sub="Found a clan, earn clan XP from your matches and complete weekly goals together. Clan Wars (10v10) arrives with online multiplayer." />
      <div className="cl-found">
        <section className="panel pad cl-form rise" style={{ ['--i' as string]: 0 }}>
          <h2>Found a clan</h2>
          <label className="cl-field"><span>Clan name</span><input value={name} maxLength={28} onChange={(e) => setName(e.target.value)} placeholder="e.g. Signal Room" data-testid="clan-name" /></label>
          <label className="cl-field"><span>Tag <span className="faint">2–4 letters or numbers</span></span><input value={tag} maxLength={4} onChange={(e) => setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="SIG" className="mono" data-testid="clan-tag" /></label>
          <div className="cl-field"><span>Colour</span><div className="cl-colors">{COLORS.map((c) => <button key={c} className={`cl-color ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Colour ${c}`} />)}</div></div>
          <label className="cl-field"><span>Motto <span className="faint">optional</span></span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} placeholder="Real markets. Trade together." /></label>
          <button className="btn primary" disabled={!ok} onClick={() => onCreate({ name: name.trim(), tag, color, motto: motto.trim(), createdAt: new Date().toISOString(), seed: `${tag}-${Date.now().toString(36)}` })} data-testid="clan-create">Found clan</button>
        </section>
        <section className="panel pad cl-preview rise" style={{ ['--i' as string]: 1 }}>
          <div className="caps faint">Preview</div>
          <div className="cl-crest" style={{ ['--clan' as string]: color }}><span className="mono">{tag || 'TAG'}</span></div>
          <h2 style={{ color }}>{name || 'Your clan'}</h2>
          <p className="dim">{motto || 'Your motto here.'}</p>
          <p className="faint">{profile.name} · founder</p>
          <div className="cl-na"><span className="tag na">Needs online service</span> Joining someone else's clan and inviting friends arrive with online multiplayer.</div>
        </section>
      </div>
    </div>
  );
}

function ClanHome({ profile, clan, onLeave }: { profile: Profile; clan: Clan; onLeave: () => void }) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const xp = clanXp(profile, clan.createdAt);
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const into = xp % XP_PER_LEVEL;
  const roster = useMemo(() => {
    const rng = createRng(`clan:${clan.seed}`);
    const names = [...BOT_ROSTER].map((b) => b.name);
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
    return names.slice(0, 5).map((n, i) => ({ name: n, role: i === 0 ? 'Officer' : 'Member' }));
  }, [clan.seed]);
  const since = weekStart();
  const week = profile.history.filter((h) => h.at >= since);
  const goals = [
    { label: 'Play 3 ranked matches', have: week.length, need: 3 },
    { label: 'Win a match', have: week.filter((h) => h.victory).length, need: 1 },
    { label: 'Finish 3 matches in profit', have: week.filter((h) => h.netReturn > 0).length, need: 3 },
  ];
  const mine = profile.history.filter((h) => h.at >= clan.createdAt);
  const bankSince = mine.reduce((a, h) => a + (h.profit ?? 0), 0);
  return (
    <div className="page clans" data-testid="clans" style={{ ['--clan' as string]: clan.color }}>
      <header className="cl-hero rise" style={{ ['--i' as string]: 0 }}>
        <div className="cl-crest big"><span className="mono">{clan.tag}</span></div>
        <div className="cl-hero-txt">
          <div className="caps faint">Clan · level {level}</div>
          <h1>{clan.name} <span className="mono cl-tag">[{clan.tag}]</span></h1>
          {clan.motto && <p className="dim">“{clan.motto}”</p>}
          <div className="cl-xp"><div className="cl-xp-bar"><i style={{ width: `${(into / XP_PER_LEVEL) * 100}%` }} /></div><span className="mono faint">{into} / {XP_PER_LEVEL} XP to level {level + 1}</span></div>
        </div>
        <div className="cl-hero-side">
          {confirmLeave
            ? <><span className="faint">Leave and delete this clan?</span><button className="btn small danger" onClick={onLeave}>Yes, leave</button><button className="btn small" onClick={() => setConfirmLeave(false)}>Cancel</button></>
            : <button className="btn small ghost" onClick={() => setConfirmLeave(true)}>Leave clan</button>}
        </div>
      </header>
      <div className="cl-grid">
        <section className="panel rise" style={{ ['--i' as string]: 1 }}>
          <div className="panel-h"><h3>Weekly goals</h3><span className="faint">Reset every Monday · from your matches</span></div>
          <div className="pad cl-goals">
            {goals.map((g) => {
              const done = g.have >= g.need;
              return (
                <div key={g.label} className={`cl-goal ${done ? 'done' : ''}`}>
                  <div className="cl-goal-top"><span>{done ? '✓ ' : ''}{g.label}</span><span className="mono faint">{Math.min(g.have, g.need)} / {g.need}</span></div>
                  <div className="cl-xp-bar"><i style={{ width: `${Math.min(1, g.have / g.need) * 100}%` }} /></div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel rise" style={{ ['--i' as string]: 2 }}>
          <div className="panel-h"><h3>Your contribution</h3><span className="faint">Since you founded the clan</span></div>
          <div className="pad cl-contrib">
            <div><span className="caps faint">Matches</span><b className="mono">{mine.length}</b></div>
            <div><span className="caps faint">Wins</span><b className="mono">{mine.filter((h) => h.victory).length}</b></div>
            <div><span className="caps faint">Clan XP</span><b className="mono">{xp}</b></div>
            <div><span className="caps faint">Earnings</span><b className={`mono ${bankSince > 0 ? 'up' : bankSince < 0 ? 'down' : ''}`}>{signedUsd(bankSince)}</b></div>
          </div>
          <p className="faint pad cl-xp-note">Clan XP: 100 per ranked match, +100 for a win, +5 for each LP gained.</p>
        </section>
        <section className="panel cl-roster rise" style={{ ['--i' as string]: 3 }}>
          <div className="panel-h"><h3>Members</h3><span className="faint">1 real · {roster.length} simulated</span></div>
          <div className="cl-members">
            <div className="cl-member me"><b>{profile.name}</b><span className="tag up">Founder</span><span className="faint">{rankLabel(profile.rank)} · {profile.rank.lp} LP</span><span className={`mono ${seasonBank(profile) > 0 ? 'up' : seasonBank(profile) < 0 ? 'down' : ''}`}>{signedUsd(seasonBank(profile))}</span></div>
            {roster.map((r) => <div key={r.name} className="cl-member"><b>{r.name}</b><span className="tag bot">Simulated</span><span className="faint">{r.role}</span><span className="faint">—</span></div>)}
          </div>
          <p className="faint pad">Simulated members fill the roster until online multiplayer exists. They have no rank or earnings.</p>
        </section>
        <section className="panel pad cl-wars rise" style={{ ['--i' as string]: 4 }}>
          <span className="tag na">Needs online multiplayer</span>
          <h2>Clan Wars</h2>
          <p className="dim">10 against 10, clan against clan, over a season. This needs real players on both sides, so it switches on with online multiplayer.</p>
          <button className="btn" disabled>Find a Clan War</button>
        </section>
      </div>
      <p className="faint small-note">Your clan lives on this device. Goals and XP use your local match history.</p>
    </div>
  );
}
