import { useState } from 'react';
import { BADGES, TRACK_LEVELS, XP_PER_LEVEL, titleName, xpIntoLevel } from '../state/progression';
import { badgesOf } from '../state/cosmetics';
import { Badge } from './Season';
import { ProfileCardModal, ProfileCharts } from './ProfileExtras';
import { ACHIEVEMENTS, CURRENT_SEASON, seasonBank, seasonLevel, seasonXp, type MatchSummary, type Profile } from '../state/profile';
import { Spark } from '../components/Spark';
import { Icon } from '../components/Icon';
import { LevelPage, LevelPlate } from './LevelPage';
import { Award, TitlePlate } from '../components/Reward';
import { SubNav } from '../components/SubNav';
import { rankLabel, type RankTier } from '../../core/scoring/ranks';
import { myBanner, nameFit } from '../components/Banner';
import { LivePicture } from '../components/Avatar';
import { BannerArt, RankAura, RankFrame, RankMark } from '../components/art';
import { ordinal, pct, signedPct, signedUsd } from '../format';
import './profile.css';
import { BestTrades } from '../replay/BestTrades';
import { FORMATS, type MatchFormat } from '../../core/match/match';

export function effectiveBorder(p: Profile): RankTier {
  return p.border === 'auto' ? p.rank.tier : p.border;
}

type ProfileTab = 'overview' | 'level' | 'best' | 'matches' | 'stats' | 'achievements';
const formatLabel = (f: string) => FORMATS[f as MatchFormat]?.label ?? f;
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const ago = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};

/** Profile (hub layout, 0.3.35): who you are on the left, then overview, match history, stats and achievements. */
export function ProfileScreen({ profile, still, clanName, clanTag, onGo, initial, setProfile }: { setProfile: (p: Profile) => void; /** Section to open first. */ initial?: ProfileTab; profile: Profile; still?: boolean; clanName?: string; clanTag?: string; onGo?: (where: 'play' | 'academy' | 'season' | 'avatar') => void }) {
  const [card, setCard] = useState(false);
  const [tab, setTab] = useState<ProfileTab>(initial ?? 'overview');
  return (
    <>
      <SubNav label="Profile" active={tab} onPick={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'level', label: 'Level' }, { id: 'best', label: 'Best trades' }, { id: 'matches', label: 'Match history' }, { id: 'stats', label: 'Stats' }, { id: 'achievements', label: 'Achievements' }]}>
        <button onClick={() => onGo?.('avatar')} data-testid="edit-avatar">Edit avatar</button>
        <button onClick={() => setCard(true)} data-testid="open-card">Profile card</button>
      </SubNav>
      <div className="page me-page" key={tab}>
        {tab === 'overview' && <ProfileOverview profile={profile} clanName={clanName} clanTag={clanTag} onGo={onGo} go={setTab} />}
        {tab === 'level' && <LevelPage profile={profile} onWear={(avatar) => setProfile({ ...profile, avatar })} />}
        {tab === 'best' && <><header className="section-head"><div><h1>Best trades</h1><p>Your 12 best on this device, ranked by how much of your starting money each one made. Paper money only.</p></div></header><BestTrades profile={profile} still={still} onPlay={() => onGo?.('play')} /></>}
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
  const look = myBanner(profile);
  const top = [...profile.history].sort((x, y) => (y.profit ?? 0) - (x.profit ?? 0)).find((h) => (h.profit ?? 0) > 0);
  const streak = profile.stats?.bestStreak ?? 0, ret = profile.lifetime.bestReturn;
  const latest = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).sort((x, y) => profile.achievements[y.id].localeCompare(profile.achievements[x.id]))[0];
  return (
    <div className="hf" style={{ ['--metal' as string]: `var(--rank-${effectiveBorder(profile).toLowerCase()})`, ['--rank' as string]: `var(--rank-${profile.rank.tier.toLowerCase()})` }}>
      <div className="hf-stage">
        <div className="hf-col">
          <section className="hf-plate rank">
            <RankMark tier={profile.rank.tier} division={profile.rank.division} size={168} live />
            <div><span>Rank</span><h2>{rankLabel(profile.rank)}</h2>
              <div className="ss-bar"><i style={{ width: `${profile.rank.division === null ? 100 : Math.min(100, profile.rank.lp)}%` }} /></div>
              <p>{profile.rank.division !== null ? `${profile.rank.lp} of 100 LP` : `${profile.rank.lp} LP`}, best {rankLabel(profile.highestRank)}</p></div>
          </section>
          <section className="hf-plate bank" style={{ ['--chars' as string]: signedUsd(bank).length }} title="Net earnings this season beyond the $10,000 every match starts with. Goes up and down with your results; resets each season.">
            <span>Seasonal Bank</span><h2 className={`mono ${tone(bank)}`} data-testid="profile-bank">{signedUsd(bank)}</h2>
            {bankLine.length > 1 && <Spark series={[{ values: bankLine.map((v) => v + bankStart), cls: bank >= 0 ? 'up' : 'down' }]} baseline={0} height={96} />}
            <p>{s.matches ? `${s.wins} wins in ${s.matches} matches` : 'Play a ranked match to start it'}</p>
          </section>
          <LevelPlate profile={profile} onOpen={() => go('level')} />
        </div>

        <div className="hf-you">
          <div className="hf-pic">
            <div className="hf-arch"><BannerArt id={look.banner} uid="hall" pattern={look.pattern} accent={look.accent} /></div>
            <div className="hf-frame"><RankFrame tier={effectiveBorder(profile)} /></div>
            <RankAura tier={effectiveBorder(profile)} />
            <LivePicture code={look.avatar} cut alt="" draggable={false} />
          </div>
          <div className="hf-base">
            <h1 style={nameFit(profile.name, clanTag)}>{clanTag && <span className="mono">[{clanTag}]</span>}{profile.name}</h1>
            {titleName(profile.title) && <TitlePlate name={titleName(profile.title)!} />}
            {profile.motto && <p>{profile.motto}</p>}
            {!clanName && !profile.motto && <p>No clan yet</p>}
            {badges.length > 0 && <div className="badge-row">{badges.map((b) => <Badge key={b} id={b} />)}</div>}
          </div>
        </div>

        <div className="hf-col">
          <section className="hf-plate moments">
            <h3>Best moments</h3>
            <dl>
              <div><dt>Biggest win</dt><dd>{top ? <><b className="mono up">{signedUsd(top.profit!)}</b><span>{formatLabel(top.format)}, {ago(top.at)}</span></> : <span>Still to come</span>}</dd></div>
              <div><dt>Best return</dt><dd>{ret !== null && ret > 0 ? <b className="mono up">{signedPct(ret)}</b> : <span>Still to come</span>}</dd></div>
              <div><dt>Longest run</dt><dd>{streak > 0 ? <b>{streak} {streak === 1 ? 'win' : 'wins'} in a row</b> : <span>Still to come</span>}</dd></div>
            </dl>
          </section>
          <div className="hf-pair">
            <button className="hf-plate" onClick={() => onGo?.('season')}><span className="clan-diamond"><b>{level}</b></span><h3>{CURRENT_SEASON.name} track</h3><p>{level >= TRACK_LEVELS ? 'Track complete' : `${into} of ${XP_PER_LEVEL} XP`}</p></button>
            <button className="hf-plate" onClick={() => go('achievements')}><span className="hf-medal"><Award id={latest?.id ?? 'victory'} off={!latest} /></span><h3>{earned} of {ACHIEVEMENTS.length}</h3><p>achievements{latest ? `, latest ${latest.name}` : ''}</p></button>
          </div>
        </div>
      </div>
      <section className="me-recent hf-recent">
        <header><h2>Recent matches</h2>{profile.history.length > 0 && <button className="clan-more" onClick={() => go('matches')}>View match history</button>}</header>
        {profile.history.length === 0
          ? <div className="me-empty"><p>Your results, climb and earnings show up here after your first ranked match.</p><button className="btn primary" onClick={() => onGo?.('play')}>Play a match</button></div>
          : <div className="hf-cards">{profile.history.slice(0, 5).map((h) => <article key={h.at + h.seed} className={h.victory ? 'won' : ''}><b>{h.victory ? 'Victory' : `${ordinal(h.placement)} of ${h.competitors}`}</b><span>{formatLabel(h.format)}, {ago(h.at)}</span><div><span className={`mono ${tone(h.profit ?? 0)}`}>{h.profit === undefined ? 'Not recorded' : signedUsd(h.profit)}</span><span className={`mono ${tone(h.lp)}`}>{h.lp >= 0 ? '+' : ''}{h.lp} LP</span></div></article>)}</div>}
      </section>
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
        <article key={a.id} className={got(a.id) ? 'got' : ''}><Award id={a.id} off={!got(a.id)} /><div><b>{a.name}</b><p>{a.description}</p><small>{got(a.id) ? `Earned ${new Date(got(a.id)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Not earned yet'}</small></div></article>
      ))}</div>
    </>
  );
}
