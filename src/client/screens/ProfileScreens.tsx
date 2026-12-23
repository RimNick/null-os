import { emitAudio } from '../audio/hooks';
import { useState, type ReactNode } from 'react';
import { online, useOnline } from '../net/online';
import { ACCENTS, BADGES, PATTERNS, SEASON_TRACK, TITLES, TRACK_LEVELS, XP_PER_LEVEL, titleName, xpIntoLevel } from '../state/progression';
import { Avatar } from '../components/Avatar';
import { AVATAR_ITEMS } from '../../core/cosmetics/avatar-items';
import { myAvatar, ownedCount } from '../state/avatar';
import { badgesOf, owns } from '../state/cosmetics';
import { FinishPicker } from '../finish/FinishPicker';
import { Badge } from './Season';
import { ProfileCardModal, ProfileCharts } from './ProfileExtras';
import { ACHIEVEMENTS, BANNERS, CURRENT_SEASON, EMBLEMS, seasonBank, seasonLevel, seasonXp, type MatchSummary, type Profile } from '../state/profile';
import { Spark } from '../components/Spark';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { rankLabel, RANK_TIERS, type RankTier } from '../../core/scoring/ranks';
import { myBanner, PlayerBanner } from '../components/Banner';
import { AchievementIcon, BannerArt, Emblem } from '../components/art';
import { ordinal, pct, signedPct, signedUsd } from '../format';
import { FORMATS, type MatchFormat } from '../../core/match/match';

export function effectiveBorder(p: Profile): RankTier {
  return p.border === 'auto' ? p.rank.tier : p.border;
}

type ProfileTab = 'overview' | 'matches' | 'stats' | 'achievements';
const formatLabel = (f: string) => FORMATS[f as MatchFormat]?.label ?? f;
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const ago = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};

/** Profile (hub layout, 0.3.35): who you are on the left, then overview, match history, stats and achievements. */
export function ProfileScreen({ profile, clanName, clanTag, onGo }: { profile: Profile; clanName?: string; clanTag?: string; onGo?: (where: 'play' | 'academy' | 'season' | 'avatar') => void }) {
  const [card, setCard] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('overview');
  return (
    <>
      <SubNav label="Profile" active={tab} onPick={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'matches', label: 'Match history' }, { id: 'stats', label: 'Stats' }, { id: 'achievements', label: 'Achievements' }]}>
        <button onClick={() => onGo?.('avatar')} data-testid="edit-avatar">Edit avatar</button>
        <button onClick={() => setCard(true)} data-testid="open-card">Profile card</button>
      </SubNav>
      <div className="page me-page" key={tab}>
        {tab === 'overview' && <ProfileOverview profile={profile} clanName={clanName} clanTag={clanTag} onGo={onGo} go={setTab} />}
        {tab === 'matches' && <MatchHistory profile={profile} onPlay={() => onGo?.('play')} />}
        {tab === 'stats' && <ProfileStats profile={profile} onGo={onGo} />}
        {tab === 'achievements' && <Achievements profile={profile} />}
      </div>
      {card && <ProfileCardModal profile={profile} clanTag={clanTag} onClose={() => setCard(false)} />}
    </>
  );
}

function ProfileOverview({ profile, clanName, clanTag, onGo, go }: { profile: Profile; clanName?: string; clanTag?: string; onGo?: (where: 'play' | 'academy' | 'season' | 'avatar') => void; go: (t: ProfileTab) => void }) {
  const badges = badgesOf(profile, Object.keys(BADGES));
  const bank = seasonBank(profile), s = profile.season;
  const level = seasonLevel(profile), into = xpIntoLevel(seasonXp(profile));
  // Seasonal Bank over the season's recorded matches (oldest first). History keeps the last 25 matches.
  const seasonHist = [...profile.history].reverse().filter((h) => h.profit !== undefined && h.season === CURRENT_SEASON.id);
  const bankLine = seasonHist.reduce<number[]>((acc, h) => [...acc, (acc[acc.length - 1] ?? 0) + (h.profit ?? 0)], [0]);
  const bankStart = bank - (bankLine[bankLine.length - 1] ?? 0);
  const earned = Object.keys(profile.achievements).length;
  return (
    <div className="me-hub">
      <aside className="me-banner"><PlayerBanner uid="profile" seasonBank={bank} clanTag={clanTag} {...myBanner(profile)} border={effectiveBorder(profile)} /></aside>
      <div className="me-main">
        <header className="me-head">
          <button className="pf-me" onClick={() => onGo?.('avatar')} title="Edit avatar" data-testid="profile-avatar"><Avatar code={myAvatar(profile)} size={112} label="Your avatar. Edit it" /></button>
          <div>
            <h1>{profile.name}</h1>
            <p className="me-sub">{titleName(profile.title) && <b>{titleName(profile.title)}</b>}<span>{clanName ? `${clanName} [${clanTag}]` : 'No clan yet'}</span></p>
            {profile.motto && <p className="me-motto">{profile.motto}</p>}
            {badges.length > 0 && <div className="badge-row">{badges.map((b) => <Badge key={b} id={b} />)}</div>}
          </div>
        </header>
        <div className="me-pillars">
          <section className="me-pillar rank">
            <div className="me-pillar-ic"><Emblem id="twin-slash" tier={profile.rank.tier} size={96} /></div>
            <span>Rank</span><h2>{rankLabel(profile.rank)}</h2>
            <div className="ss-bar"><i style={{ width: `${profile.rank.division === null ? 100 : Math.min(100, profile.rank.lp)}%` }} /></div>
            <p>{profile.rank.division !== null ? `${profile.rank.lp} of 100 LP` : `${profile.rank.lp} LP`}, best {rankLabel(profile.highestRank)}</p>
          </section>
          <section className="me-pillar bank" title="Net earnings this season beyond the $10,000 every match starts with. Goes up and down with your results; resets each season.">
            <div className="me-pillar-ic">{bankLine.length > 1 ? <Spark series={[{ values: bankLine.map((v) => v + bankStart), cls: bank >= 0 ? 'up' : 'down' }]} baseline={0} height={96} /> : <Icon name="chart" size={64} />}</div>
            <span>Seasonal Bank</span><h2 className={`mono ${tone(bank)}`} data-testid="profile-bank">{signedUsd(bank)}</h2>
            <p>{s.matches ? `${s.wins} wins in ${s.matches} matches` : 'Play a ranked match to start it'}</p>
          </section>
          <button className="me-pillar season" onClick={() => onGo?.('season')}>
            <div className="me-pillar-ic"><span className="clan-diamond"><b>{level}</b></span></div>
            <span>{CURRENT_SEASON.name} track</span><h2>Level {level}</h2>
            <div className="ss-bar"><i style={{ width: `${level >= TRACK_LEVELS ? 100 : (into / XP_PER_LEVEL) * 100}%` }} /></div>
            <p>{level >= TRACK_LEVELS ? 'Track complete' : `${into} of ${XP_PER_LEVEL} XP`}</p>
          </button>
          <button className="me-pillar ach-p" onClick={() => go('achievements')}>
            <div className="me-pillar-ic"><Icon name="trophy" size={76} /></div>
            <span>Achievements</span><h2>{earned} of {ACHIEVEMENTS.length}</h2>
            <div className="ss-bar"><i style={{ width: `${(earned / ACHIEVEMENTS.length) * 100}%` }} /></div>
            <p>{earned === ACHIEVEMENTS.length ? 'All earned' : 'See what is left'}</p>
          </button>
        </div>
        <section className="me-recent">
          <header><h2>Recent matches</h2>{profile.history.length > 0 && <button className="clan-more" onClick={() => go('matches')}>View match history</button>}</header>
          {profile.history.length === 0
            ? <div className="me-empty"><p>Your results, climb and earnings show up here after your first ranked match.</p><button className="btn primary" onClick={() => onGo?.('play')}>Play a match</button></div>
            : <div className="me-rows">{profile.history.slice(0, 4).map((h) => <MatchRow key={h.at + h.seed} h={h} />)}</div>}
        </section>
      </div>
    </div>
  );
}

function MatchRow({ h }: { h: MatchSummary }) {
  return (
    <div className={`me-row ${h.victory ? 'won' : ''}`}>
      <i />
      <div><b>{h.victory ? 'Victory' : 'Defeat'}</b><span>{ago(h.at)}</span></div>
      <div><b>{formatLabel(h.format)}</b><span>{h.market === 'historical' ? 'Historical market' : 'Practice market'}</span></div>
      <div><b>{ordinal(h.placement)}</b><span>of {h.competitors}</span></div>
      <div><b className={`mono ${tone(h.profit ?? 0)}`}>{h.profit === undefined ? 'Not recorded' : signedUsd(h.profit)}</b><span className="mono">{signedPct(h.netReturn)}</span></div>
      <div><b>{h.trades}</b><span>{h.trades === 1 ? 'trade' : 'trades'}</span></div>
      <div className="end"><b className={`mono ${tone(h.lp)}`}>{h.lp >= 0 ? '+' : ''}{h.lp} LP</b></div>
    </div>
  );
}

function MatchHistory({ profile, onPlay }: { profile: Profile; onPlay: () => void }) {
  const [result, setResult] = useState<'all' | 'won' | 'lost'>('all');
  const [format, setFormat] = useState('all');
  const all = profile.history;
  const list = all.filter((h) => (result === 'all' || h.victory === (result === 'won')) && (format === 'all' || h.format === format));
  const wins = list.filter((h) => h.victory).length;
  const profit = list.reduce((a, h) => a + (h.profit ?? 0), 0), lp = list.reduce((a, h) => a + h.lp, 0);
  const used = [...new Set(all.map((h) => h.format))];
  return (
    <>
      <header className="section-head">
        <div><h1>Match history</h1><p>Your last {all.length === 25 ? '25' : all.length || ''} ranked {all.length === 1 ? 'match' : 'matches'} on this device.</p></div>
        {all.length > 0 && <div className="section-end">
          <div className="seg" role="radiogroup" aria-label="Result">{([['all', 'All'], ['won', 'Wins'], ['lost', 'Losses']] as const).map(([k, t]) => <button key={k} role="radio" aria-checked={result === k} className={result === k ? 'on' : ''} onClick={() => setResult(k)}>{t}</button>)}</div>
          <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Format"><option value="all">Every format</option>{used.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}</select>
        </div>}
      </header>
      {all.length === 0 ? <div className="me-empty tall"><Icon name="chart" size={56} /><p>No ranked matches yet. Finish one and it lands here with its result, profit and LP.</p><button className="btn primary big" onClick={onPlay}>Play a match</button></div> : <>
        <dl className="me-sum"><div><dt>Shown</dt><dd>{list.length}</dd></div><div><dt>Wins</dt><dd>{wins} of {list.length}</dd></div><div><dt>Profit</dt><dd className={`mono ${tone(profit)}`}>{signedUsd(profit)}</dd></div><div><dt>LP</dt><dd className={`mono ${tone(lp)}`}>{lp >= 0 ? '+' : ''}{lp}</dd></div></dl>
        <div className="me-rows">{list.map((h) => <MatchRow key={h.at + h.seed} h={h} />)}{list.length === 0 && <div className="me-empty"><p>No matches fit these filters.</p></div>}</div>
      </>}
    </>
  );
}

function ProfileStats({ profile, onGo }: { profile: Profile; onGo?: (where: 'play' | 'academy' | 'season') => void }) {
  const s = profile.season, l = profile.lifetime, bank = seasonBank(profile);
  const none = 'None yet';
  const tiers = ['gold', 'amethyst', 'emerald', 'silver', 'crimson'] as const;
  const most = Math.max(1, ...tiers.map((t) => l.tierCounts[t] ?? 0));
  return (
    <>
      <header className="section-head"><div><h1>Stats</h1><p>Counted on this device from your ranked matches.</p></div></header>
      <ProfileCharts profile={profile} onGo={onGo} />
      <div className="me-stats">
        <section><h2>{CURRENT_SEASON.name}</h2>
          <div className="kv"><span>Matches</span><b className="mono">{s.matches}</b></div>
          <div className="kv"><span>Wins</span><b className="mono">{s.wins}</b></div>
          <div className="kv"><span>Net LP</span><b className="mono">{s.lpNet >= 0 ? '+' : ''}{s.lpNet}</b></div>
          <div className="kv"><span>Best return</span><b className="mono">{s.bestReturn === null ? none : signedPct(s.bestReturn)}</b></div>
          <div className="kv"><span>Seasonal Bank</span><b className={`mono ${tone(bank)}`}>{signedUsd(bank)}</b></div>
        </section>
        <section><h2>Lifetime</h2>
          <div className="kv"><span>Matches</span><b className="mono">{l.matches}</b></div>
          <div className="kv"><span>Win rate</span><b className="mono">{l.matches ? pct(l.wins / l.matches, 0) : none}</b></div>
          <div className="kv"><span>Trades in profit</span><b className="mono">{l.trades ? `${l.profitableTrades} of ${l.trades}` : none}</b></div>
          <div className="kv"><span>Best return</span><b className="mono">{l.bestReturn === null ? none : signedPct(l.bestReturn)}</b></div>
          <div className="kv"><span>Worst return</span><b className="mono">{l.worstReturn === null ? none : signedPct(l.worstReturn)}</b></div>
        </section>
        <section><h2>Trade tiers</h2>
          {tiers.map((t) => <div className="kv tier" key={t}><span><span className={`tier-dot tier-${t}`} /> {t}</span><span className="me-tierbar"><i className={`tier-${t}`} style={{ width: `${((l.tierCounts[t] ?? 0) / most) * 100}%` }} /></span><b className="mono">{l.tierCounts[t] ?? 0}</b></div>)}
        </section>
      </div>
    </>
  );
}

function Achievements({ profile }: { profile: Profile }) {
  const got = (id: string) => profile.achievements[id];
  const list = [...ACHIEVEMENTS].sort((a, b) => Number(!!got(b.id)) - Number(!!got(a.id)));
  const n = ACHIEVEMENTS.filter((a) => got(a.id)).length;
  return (
    <>
      <header className="section-head"><div><h1>Achievements</h1><p>{n} of {ACHIEVEMENTS.length} earned. Feature up to three on your banner from Collection.</p></div></header>
      <div className="me-ach">{list.map((a) => (
        <article key={a.id} className={got(a.id) ? 'got' : ''}><span><AchievementIcon icon={a.icon} size={34} /></span><div><b>{a.name}</b><p>{a.description}</p><small>{got(a.id) ? `Earned ${new Date(got(a.id)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Not earned yet'}</small></div></article>
      ))}</div>
    </>
  );
}

export function CollectionScreen({ profile, setProfile, onAvatar, still, initial }: { profile: Profile; setProfile: (p: Profile) => void; onAvatar: () => void; /** Reduced motion. */ still?: boolean; initial?: CollectionTab }) {
  const [name, setName] = useState(profile.name);
  // 0.3.16: when signed in online, the player name is the account's callsign (one name everywhere).
  const net = useOnline();
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const saveName = async () => {
    setNameMsg(null);
    if (net.account) {
      try { const cs = await online.renameAccount(name.trim()); setProfile({ ...profile, name: cs }); setName(cs); setNameMsg('Saved. This is your name online too.'); }
      catch (x) { setNameMsg((x as Error).message); }
      return;
    }
    const n = name.trim().slice(0, 24); if (n) setProfile({ ...profile, name: n });
  };
  const [motto, setMotto] = useState(profile.motto ?? '');
  const accentColor = ACCENTS.find((a) => a.id === profile.accent && a.id !== 'default')?.color;
  const toggleFeatured = (id: string) => {
    const f = profile.featured.includes(id) ? profile.featured.filter((x) => x !== id) : profile.featured.length < 3 ? [...profile.featured, id] : profile.featured;
    setProfile({ ...profile, featured: f });
  };
  const [tab, setTab] = useState<CollectionTab>(initial ?? 'avatar');
  const [mineOnly, setMineOnly] = useState(false);
  const has = (key: string) => owns(profile, key);
  const count = (keys: string[]) => `${keys.filter(has).length} of ${keys.length} unlocked`;
  /** Unlocked items first, so what you can use is never hidden among locked ones. */
  const order = <T extends { id: string }>(kind: string, list: readonly T[]) => [...list].sort((a, b) => Number(has(`${kind}:${b.id}`)) - Number(has(`${kind}:${a.id}`))).filter((x) => !mineOnly || has(`${kind}:${x.id}`));
  const needs = (unlock: string | null) => `Earn ${ACHIEVEMENTS.find((a) => a.id === unlock)?.name ?? 'an achievement'}`;
  const tiers = RANK_TIERS.map((t) => ({ id: t }));
  return (
    <>
      <SubNav label="Collection" active={tab} onPick={setTab} tabs={[{ id: 'avatar', label: 'Avatar' }, { id: 'finish', label: 'Win and loss' }, { id: 'banner', label: 'Banner' }, { id: 'emblem', label: 'Emblem and border' }, { id: 'titles', label: 'Titles' }, { id: 'featured', label: 'Featured' }, { id: 'name', label: 'Name and motto' }]}>
        {(tab === 'banner' || tab === 'emblem' || tab === 'titles') && <label className="subnav-check"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />Unlocked only</label>}
      </SubNav>
      <div className="page me-page">
        <div className={`me-hub ${tab === 'finish' ? 'wide' : ''}`}>
          <aside className="me-banner" hidden={tab === 'finish'}><PlayerBanner uid="preview" seasonBank={seasonBank(profile)} {...myBanner(profile)} border={effectiveBorder(profile)} /></aside>
          <div className="col-main" key={tab}>
            {tab === 'avatar' && <div className="col-avatar">
              <Avatar code={myAvatar(profile)} size={260} />
              <div><h1>Your avatar</h1><p>Shown on your profile and every leaderboard.</p>
                <div className="col-prog"><div className="ss-bar"><i style={{ width: `${(ownedCount(profile) / AVATAR_ITEMS.length) * 100}%` }} /></div><span>{ownedCount(profile)} of {AVATAR_ITEMS.length} parts and colours unlocked</span></div>
                <button className="btn primary big" onClick={onAvatar} data-testid="open-avatar">Open avatar maker</button></div>
            </div>}
            {tab === 'finish' && <FinishPicker profile={profile} setProfile={setProfile} still={still} />}
            {tab === 'banner' && <>
              <Picker title="Background" note={count(BANNERS.map((b) => `banner:${b.id}`))}>{order('banner', BANNERS).map((b) => (
                <Tile key={b.id} name={b.name} on={profile.banner === b.id} lock={has(`banner:${b.id}`) ? null : needs(b.unlock)} onPick={() => setProfile({ ...profile, banner: b.id })}><BannerArt id={b.id} uid={`pick-${b.id}`} /></Tile>))}</Picker>
              <Picker title="Pattern" note={count(PATTERNS.map((b) => `pattern:${b.id}`))}>{order('pattern', PATTERNS).map((b) => (
                <Tile key={b.id} name={b.name} on={(profile.pattern ?? 'default') === b.id} lock={has(`pattern:${b.id}`) ? null : trackLevel('pattern', b.id)} onPick={() => setProfile({ ...profile, pattern: b.id })}><BannerArt id={profile.banner} uid={`pp-${b.id}`} pattern={b.id} accent={accentColor ?? '#baff86'} /></Tile>))}</Picker>
              <Picker title="Accent colour" note={count(ACCENTS.map((b) => `accent:${b.id}`))} small>{order('accent', ACCENTS).map((b) => (
                <Tile key={b.id} name={b.name} on={(profile.accent ?? 'default') === b.id} lock={has(`accent:${b.id}`) ? null : trackLevel('accent', b.id)} onPick={() => setProfile({ ...profile, accent: b.id })}><span className="swatch" style={{ background: b.id === 'default' ? 'linear-gradient(135deg, #1a2b20, #090e0b)' : b.color }} /></Tile>))}</Picker>
            </>}
            {tab === 'emblem' && <>
              <Picker title="Emblem" note={count(EMBLEMS.map((b) => `emblem:${b.id}`))}>{order('emblem', EMBLEMS).map((b) => (
                <Tile key={b.id} name={b.name} on={profile.emblem === b.id} lock={has(`emblem:${b.id}`) ? null : needs(b.unlock)} onPick={() => setProfile({ ...profile, emblem: b.id })}><Emblem id={b.id} tier={effectiveBorder(profile)} size={88} /></Tile>))}</Picker>
              <Picker title="Rank border" note="Any rank you have reached">
                <Tile name="Follow my rank" on={profile.border === 'auto'} lock={null} onPick={() => setProfile({ ...profile, border: 'auto' })}><Emblem id="twin-slash" tier={profile.rank.tier} size={72} /></Tile>
                {order('border', tiers).map(({ id: t }) => <Tile key={t} name={t} on={profile.border === t} lock={has(`border:${t}`) ? null : `Reach ${t}`} onPick={() => setProfile({ ...profile, border: t })}><Emblem id="twin-slash" tier={t} size={72} /></Tile>)}
              </Picker>
            </>}
            {tab === 'titles' && <section className="col-pick"><header><h2>Titles</h2><span>{count(TITLES.map((t) => `title:${t.id}`))}</span></header>
              <div className="col-titles">{order('title', TITLES).map((t) => { const ok = has(`title:${t.id}`), on = (profile.title ?? 'trader') === t.id; return (
                <button key={t.id} className={on ? 'on' : ''} disabled={!ok} aria-pressed={on} onClick={() => { if (!on) emitAudio('cosmetic.equip'); setProfile({ ...profile, title: t.id }); }}><b>{t.name}</b><span>{!ok && <Icon name="lock" size={14} />}{on ? 'Wearing it' : t.how}</span></button>); })}</div></section>}
            {tab === 'featured' && <section className="col-pick"><header><h2>Featured achievements</h2><span>{profile.featured.length} of 3 on your banner</span></header>
              {Object.keys(profile.achievements).length === 0 ? <div className="me-empty"><p>Earn achievements in matches, then show off up to three here.</p></div> : <div className="col-titles">{ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).map((a) => { const on = profile.featured.includes(a.id); return (
                <button key={a.id} className={`feat-b ${on ? 'on' : ''}`} aria-pressed={on} disabled={!on && profile.featured.length >= 3} onClick={() => toggleFeatured(a.id)}><AchievementIcon icon={a.icon} size={30} /><b>{a.name}</b><span>{a.description}</span></button>); })}</div>}</section>}
            {tab === 'name' && <section className="col-pick col-name"><header><h2>Name and motto</h2></header>
              <form onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
                <label className="clan-field"><span>Player name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={net.account ? 16 : 24} aria-label="Player name" /></label><button className="btn" type="submit">Save</button></form>
              {net.account && <p>Signed in online: this is your callsign everywhere (3 to 16 letters, numbers or _).</p>}
              {nameMsg && <p className={/Saved/.test(nameMsg) ? '' : 'down'}>{nameMsg}</p>}
              <form onSubmit={(e) => { e.preventDefault(); setProfile({ ...profile, motto: motto.trim().slice(0, 40) }); }}>
                <label className="clan-field"><span>Motto <i>on your profile and card</i></span><input value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={40} placeholder="Buy the dip, respect the stop" aria-label="Motto" /></label><button className="btn" type="submit" disabled={motto.trim() === (profile.motto ?? '')}>Save</button></form>
            </section>}
          </div>
        </div>
      </div>
    </>
  );
}

type CollectionTab = 'avatar' | 'finish' | 'banner' | 'emblem' | 'titles' | 'featured' | 'name';
const trackLevel = (kind: string, id: string) => { const r = SEASON_TRACK.find((x) => x.kind === kind && x.id === id); return r ? `Season track level ${r.level}` : 'Season track'; };

function Picker({ title, note, small, children }: { title: string; note: string; small?: boolean; children: ReactNode }) {
  return <section className={`col-pick ${small ? 'small' : ''}`}><header><h2>{title}</h2><span>{note}</span></header><div className="col-tiles">{children}</div></section>;
}

function Tile({ name, on, lock, onPick, children }: { name: string; on: boolean; lock: string | null; onPick: () => void; children: ReactNode }) {
  return (
    <button className={`col-tile ${on ? 'on' : ''}`} disabled={!!lock} aria-pressed={on} onClick={() => { if (!on) emitAudio('cosmetic.equip'); onPick(); }}>
      <span className="col-art">{children}{lock && <i><Icon name="lock" size={18} /></i>}</span><b>{name}</b><span>{lock ?? (on ? 'Equipped' : 'Unlocked')}</span>
    </button>
  );
}
