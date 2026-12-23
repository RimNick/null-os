import { useState } from 'react';
import { online, useOnline } from '../net/online';
import { ACCENTS, BADGES, PATTERNS, TITLES, titleName } from '../state/progression';
import { Avatar } from '../components/Avatar';
import { AVATAR_ITEMS } from '../../core/cosmetics/avatar-items';
import { myAvatar, ownedCount } from '../state/avatar';
import { badgesOf, owns } from '../state/cosmetics';
import { FinishPicker } from '../finish/FinishPicker';
import { Badge } from './Season';
import { ProfileCardModal, ProfileCharts } from './ProfileExtras';
import { ACHIEVEMENTS, BANNERS, CURRENT_SEASON, EMBLEMS, seasonBank, type Profile } from '../state/profile';
import { PageHead, Spark } from '../components/Spark';
import { rankLabel, RANK_TIERS, type RankTier } from '../../core/scoring/ranks';
import { myBanner, PlayerBanner } from '../components/Banner';
import { AchievementIcon, BannerArt, Emblem } from '../components/art';
import { pct, signedPct, signedUsd } from '../format';
import { FORMATS, type MatchFormat } from '../../core/match/match';

export function effectiveBorder(p: Profile): RankTier {
  return p.border === 'auto' ? p.rank.tier : p.border;
}

export function ProfileScreen({ profile, clanName, clanTag, onGo }: { profile: Profile; clanName?: string; clanTag?: string; onGo?: (where: 'play' | 'academy' | 'season' | 'avatar') => void }) {
  const [card, setCard] = useState(false);
  const s = profile.season, l = profile.lifetime;
  const badges = badgesOf(profile, Object.keys(BADGES));
  const bank = seasonBank(profile);
  // Seasonal Bank over the season's recorded matches (oldest first). History keeps the last 25 matches.
  const seasonHist = [...profile.history].reverse().filter((h) => h.profit !== undefined && h.season === CURRENT_SEASON.id);
  const bankLine = seasonHist.reduce<number[]>((acc, h) => [...acc, (acc[acc.length - 1] ?? 0) + (h.profit ?? 0)], [0]);
  const bankStart = bank - (bankLine[bankLine.length - 1] ?? 0);
  const earned = Object.keys(profile.achievements).length;
  return (
    <div className="page profile-page">
      <div className="profile-banner rise" style={{ ['--i' as string]: 0 }}>
        <PlayerBanner uid="profile" seasonBank={bank} clanTag={clanTag} {...myBanner(profile)} border={effectiveBorder(profile)} />
      </div>
      <div className="profile-main">
        <div className="pf-title-row rise" style={{ ['--i' as string]: 1 }}>
          <button className="pf-me" onClick={() => onGo?.('avatar')} title="Edit avatar" data-testid="profile-avatar"><Avatar code={myAvatar(profile)} size={80} label="Your avatar. Edit it" /></button>
          <h1>{profile.name}</h1>
          {titleName(profile.title) && <span className="pf-title">{titleName(profile.title)}</span>}
          <span className="pf-fill" />
          <button className="btn" onClick={() => onGo?.('avatar')} data-testid="edit-avatar">Edit avatar</button>
          <button className="btn" onClick={() => setCard(true)} data-testid="open-card">Profile card</button>
        </div>
        {profile.motto && <div className="pf-motto faint">“{profile.motto}”</div>}
        {badges.length > 0 && <div className="badge-row">{badges.map((b) => <Badge key={b} id={b} />)}</div>}
        <div className="dim rise" style={{ ['--i' as string]: 1 }}>{rankLabel(profile.rank)} · {profile.rank.lp} LP · Highest: {rankLabel(profile.highestRank)} · Clan: {clanName ? <b>{clanName} [{clanTag}]</b> : <span className="faint">none yet</span>}</div>
        <div className="pf-hero rise" style={{ ['--i' as string]: 2 }}>
          <div className="pf-bank panel">
            <div className="caps faint">{CURRENT_SEASON.name} · Seasonal Bank</div>
            <b className={`mono pf-bank-v ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`} data-testid="profile-bank">{signedUsd(bank)}</b>
            <span className="faint">Net earnings this season beyond the $10,000 every match starts with. Goes up and down with your results; resets each season.</span>
            {bankLine.length > 1 && <Spark series={[{ values: bankLine.map((v) => v + bankStart), cls: bank >= 0 ? 'up' : 'down' }]} baseline={0} height={70} className="pf-spark" />}
          </div>
          <div className="pf-rank panel">
            <div className="caps faint">Rank</div>
            <b className="pf-rank-v">{rankLabel(profile.rank)}</b>
            {profile.rank.division !== null ? <><div className="ss-bar big"><i style={{ width: `${Math.min(100, profile.rank.lp)}%` }} /></div><span className="mono faint">{profile.rank.lp} / 100 LP to the next division</span></> : <span className="mono faint">{profile.rank.lp} LP</span>}
          </div>
          <div className="pf-ach panel">
            <div className="caps faint">Achievements</div>
            <b className="pf-rank-v mono">{earned} / {ACHIEVEMENTS.length}</b>
            <div className="ss-bar big"><i style={{ width: `${(earned / ACHIEVEMENTS.length) * 100}%` }} /></div>
          </div>
        </div>
        <ProfileCharts profile={profile} onGo={onGo} />
        <div className="profile-grid">
          <div className="panel pad">
            <div className="caps faint">{CURRENT_SEASON.name} (local)</div>
            <div className="kv"><span>Matches</span><b className="mono">{s.matches}</b></div>
            <div className="kv"><span>Wins</span><b className="mono">{s.wins}</b></div>
            <div className="kv"><span>Net LP</span><b className="mono">{s.lpNet >= 0 ? '+' : ''}{s.lpNet}</b></div>
            <div className="kv"><span>Best return</span><b className="mono">{s.bestReturn === null ? '—' : signedPct(s.bestReturn)}</b></div>
            <div className="kv"><span>Seasonal Bank</span><b className={`mono ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`}>{signedUsd(bank)}</b></div>
          </div>
          <div className="panel pad">
            <div className="caps faint">Lifetime (local)</div>
            <div className="kv"><span>Matches</span><b className="mono">{l.matches}</b></div>
            <div className="kv"><span>Win rate</span><b className="mono">{l.matches ? pct(l.wins / l.matches, 0) : '—'}</b></div>
            <div className="kv"><span>Trades</span><b className="mono">{l.trades}</b></div>
            <div className="kv"><span>Profitable trades</span><b className="mono">{l.trades ? pct(l.profitableTrades / l.trades, 0) : '—'}</b></div>
            <div className="kv"><span>Best / worst return</span><b className="mono">{l.bestReturn === null ? '—' : `${signedPct(l.bestReturn)} / ${signedPct(l.worstReturn!)}`}</b></div>
          </div>
          <div className="panel pad">
            <div className="caps faint">Trade tiers (lifetime)</div>
            {(['gold', 'amethyst', 'emerald', 'silver', 'crimson'] as const).map((t) => (
              <div className="kv" key={t}><span><span className={`tier-dot tier-${t}`} /> {t}</span><b className="mono">{l.tierCounts[t] ?? 0}</b></div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Achievements</h3><span className="faint">{Object.keys(profile.achievements).length}/{ACHIEVEMENTS.length}</span></div>
          <div className="ach-grid">
            {ACHIEVEMENTS.map((a) => (
              <div key={a.id} className={`ach ${profile.achievements[a.id] ? 'earned' : ''}`}>
                <AchievementIcon icon={a.icon} size={22} />
                <div><b>{a.name}</b><div className="faint">{a.description}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>Recent matches</h3><span className="tag">Local practice records</span></div>
          <table className="grid">
            <thead><tr><th>Result</th><th>Format</th><th>Market</th><th>Placement</th><th>Return</th><th>Profit</th><th>Trades</th><th>LP</th></tr></thead>
            <tbody>
              {profile.history.map((h, i) => (
                <tr key={i}>
                  <td className={h.victory ? 'up' : 'down'}>{h.victory ? 'Victory' : 'Defeat'}</td><td>{FORMATS[h.format as MatchFormat]?.label ?? h.format}</td><td>{h.market === 'historical' ? <span className="tag hist">Historical</span> : <span className="tag sim">Synthetic</span>}</td>
                  <td className="mono">#{h.placement}/{h.competitors}</td><td className={`mono ${h.netReturn > 0 ? 'up' : h.netReturn < 0 ? 'down' : ''}`}>{signedPct(h.netReturn)}</td><td className={`mono ${(h.profit ?? 0) > 0 ? 'up' : (h.profit ?? 0) < 0 ? 'down' : ''}`}>{h.profit === undefined ? '—' : signedUsd(h.profit)}</td>
                  <td className="mono">{h.trades}</td><td className={`mono ${h.lp >= 0 ? 'up' : 'down'}`}>{h.lp >= 0 ? '+' : ''}{h.lp}</td>
                </tr>
              ))}
              {profile.history.length === 0 && <tr><td colSpan={8} className="faint">No matches played yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {card && <ProfileCardModal profile={profile} clanTag={clanTag} onClose={() => setCard(false)} />}
    </div>
  );
}

export function CollectionScreen({ profile, setProfile, onAvatar, still }: { profile: Profile; setProfile: (p: Profile) => void; onAvatar: () => void; /** Reduced motion. */ still?: boolean }) {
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
  return (
    <div className="page collection-page">
      <div className="profile-banner">
        <PlayerBanner uid="preview" seasonBank={seasonBank(profile)} {...myBanner(profile)} border={effectiveBorder(profile)} />
        <div className="faint center">Live preview</div>
      </div>
      <div className="profile-main">
        <PageHead eyebrow="Your look" title="Collection" sub="Titles, patterns, accents, emblems, banners and borders: every one is earned by playing, on the Season Track or through achievements. There is nothing to buy. The preview on the left updates as you choose." />
        <div className="panel pad av-entry">
          <Avatar code={myAvatar(profile)} size={96} />
          <div><div className="caps faint">Avatar</div><p className="dim">{ownedCount(profile)} of {AVATAR_ITEMS.length} parts and colours unlocked. Shown on your profile and every leaderboard.</p><button className="btn primary" onClick={onAvatar} data-testid="open-avatar">Open avatar maker</button></div>
        </div>
        <FinishPicker profile={profile} setProfile={setProfile} still={still} />
        <div className="panel pad">
          <div className="caps faint">Player name</div>
          <form className="name-row" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={net.account ? 16 : 24} aria-label="Player name" />
            <button className="btn" type="submit">Save</button>
          </form>
          {net.account && <p className="faint">Signed in online: this is your callsign everywhere (3 to 16 letters, numbers or _).</p>}
          {nameMsg && <p className={/Saved/.test(nameMsg) ? 'faint' : 'down'}>{nameMsg}</p>}
        </div>
        <Picker title="Title">
          {TITLES.map((t) => {
            const ok = owns(profile, `title:${t.id}`);
            return (
              <button key={t.id} className={`pick title-pick ${(profile.title ?? 'trader') === t.id ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, title: t.id })} title={t.how}>
                <span className="title-name">{t.name}</span>
                {!ok && <span className="faint lock">{t.how}</span>}
              </button>
            );
          })}
        </Picker>
        <Picker title="Banner pattern">
          {PATTERNS.map((pt) => {
            const ok = owns(profile, `pattern:${pt.id}`);
            return (
              <button key={pt.id} className={`pick banner-pick ${(profile.pattern ?? 'default') === pt.id ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, pattern: pt.id })} title={ok ? pt.name : 'Unlock on the Season Track'}>
                <div className="mini-banner"><BannerArt id={profile.banner} uid={`pp-${pt.id}`} pattern={pt.id} accent={accentColor} /></div>
                <span>{pt.name}</span>
                {!ok && <span className="faint lock">Season Track</span>}
              </button>
            );
          })}
        </Picker>
        <Picker title="Accent colour">
          {ACCENTS.map((a) => {
            const ok = owns(profile, `accent:${a.id}`);
            return (
              <button key={a.id} className={`pick accent-pick ${(profile.accent ?? 'default') === a.id ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, accent: a.id })} title={ok ? a.name : 'Unlock on the Season Track'}>
                <span className="swatch" style={{ background: a.id === 'default' ? 'linear-gradient(135deg, #1a2b20, #090e0b)' : a.color }} />
                <span>{a.name}</span>
                {!ok && <span className="faint lock">Season Track</span>}
              </button>
            );
          })}
        </Picker>
        <div className="panel pad">
          <div className="caps faint">Motto (shown on your profile card)</div>
          <form className="name-row" onSubmit={(e) => { e.preventDefault(); setProfile({ ...profile, motto: motto.trim().slice(0, 40) }); }}>
            <input value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={40} placeholder="Buy the dip, respect the stop" aria-label="Motto" />
            <button className="btn" type="submit">Save</button>
          </form>
        </div>
        <Picker title="Emblem">
          {EMBLEMS.map((e) => {
            const ok = owns(profile, `emblem:${e.id}`);
            return (
              <button key={e.id} className={`pick ${profile.emblem === e.id ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, emblem: e.id })} title={ok ? e.name : `Locked: ${ACHIEVEMENTS.find((a) => a.id === e.unlock)?.name}`}>
                <Emblem id={e.id} tier={effectiveBorder(profile)} size={44} />
                <span>{e.name}</span>
                {!ok && <span className="faint lock">Earn: {ACHIEVEMENTS.find((a) => a.id === e.unlock)?.name}</span>}
              </button>
            );
          })}
        </Picker>
        <Picker title="Banner">
          {BANNERS.map((b) => {
            const ok = owns(profile, `banner:${b.id}`);
            return (
              <button key={b.id} className={`pick banner-pick ${profile.banner === b.id ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, banner: b.id })}>
                <div className="mini-banner"><BannerArt id={b.id} uid={`pick-${b.id}`} /></div>
                <span>{b.name}</span>
                {!ok && <span className="faint lock">Earn: {ACHIEVEMENTS.find((a) => a.id === b.unlock)?.name}</span>}
              </button>
            );
          })}
        </Picker>
        <Picker title="Rank border">
          <button className={`pick ${profile.border === 'auto' ? 'on' : ''}`} onClick={() => setProfile({ ...profile, border: 'auto' })}><span>Current rank</span></button>
          {RANK_TIERS.map((t) => {
            const ok = owns(profile, `border:${t}`);
            return (
              <button key={t} className={`pick ${profile.border === t ? 'on' : ''}`} disabled={!ok} onClick={() => setProfile({ ...profile, border: t })} title={ok ? t : 'Reach this rank to unlock'}>
                <Emblem id="twin-slash" tier={t} size={30} /><span>{t}</span>
              </button>
            );
          })}
        </Picker>
        <Picker title={`Featured achievements (${profile.featured.length}/3)`}>
          {ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).map((a) => (
            <button key={a.id} className={`pick ${profile.featured.includes(a.id) ? 'on' : ''}`} onClick={() => toggleFeatured(a.id)}>
              <AchievementIcon icon={a.icon} size={22} /><span>{a.name}</span>
            </button>
          ))}
          {Object.keys(profile.achievements).length === 0 && <div className="faint">Earn achievements in matches to feature them on your banner.</div>}
        </Picker>
      </div>
    </div>
  );
}

function Picker({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel">
      <div className="panel-h"><h3>{title}</h3></div>
      <div className="pick-row">{children}</div>
    </div>
  );
}
