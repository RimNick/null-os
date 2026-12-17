import { useState } from 'react';
import { ACHIEVEMENTS, BANNERS, EMBLEMS, isUnlocked, type Profile } from '../state/profile';
import { rankIndex, rankLabel, RANK_TIERS, type RankTier } from '../../core/scoring/ranks';
import { PlayerBanner } from '../components/Banner';
import { AchievementIcon, BannerArt, Emblem } from '../components/art';
import { pct, signedPct } from '../format';
import { FORMATS, type MatchFormat } from '../../core/match/match';

export function effectiveBorder(p: Profile): RankTier {
  return p.border === 'auto' ? p.rank.tier : p.border;
}

export function ProfileScreen({ profile }: { profile: Profile }) {
  const s = profile.season, l = profile.lifetime;
  return (
    <div className="page profile-page">
      <div className="profile-banner">
        <PlayerBanner uid="profile" name={profile.name} rank={profile.rank} border={effectiveBorder(profile)} emblem={profile.emblem} banner={profile.banner} featured={profile.featured} />
      </div>
      <div className="profile-main">
        <h1>{profile.name}</h1>
        <div className="dim">{rankLabel(profile.rank)} · {profile.rank.lp} LP · Highest: {rankLabel(profile.highestRank)} · Clan: <span className="faint">none (Clans arrive in Phase 7)</span></div>
        <div className="profile-grid">
          <div className="panel pad">
            <div className="caps faint">Season 0 (local)</div>
            <div className="kv"><span>Matches</span><b className="mono">{s.matches}</b></div>
            <div className="kv"><span>Wins</span><b className="mono">{s.wins}</b></div>
            <div className="kv"><span>Net LP</span><b className="mono">{s.lpNet >= 0 ? '+' : ''}{s.lpNet}</b></div>
            <div className="kv"><span>Best return</span><b className="mono">{s.bestReturn === null ? '—' : signedPct(s.bestReturn)}</b></div>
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
            <thead><tr><th>Result</th><th>Format</th><th>Market</th><th>Placement</th><th>Return</th><th>Trades</th><th>LP</th></tr></thead>
            <tbody>
              {profile.history.map((h, i) => (
                <tr key={i}>
                  <td className={h.victory ? 'up' : 'down'}>{h.victory ? 'Victory' : 'Defeat'}</td><td>{FORMATS[h.format as MatchFormat]?.label ?? h.format}</td><td>{h.market === 'historical' ? <span className="tag hist">Historical</span> : <span className="tag sim">Synthetic</span>}</td>
                  <td className="mono">#{h.placement}/{h.competitors}</td><td className={`mono ${h.netReturn > 0 ? 'up' : h.netReturn < 0 ? 'down' : ''}`}>{signedPct(h.netReturn)}</td>
                  <td className="mono">{h.trades}</td><td className={`mono ${h.lp >= 0 ? 'up' : 'down'}`}>{h.lp >= 0 ? '+' : ''}{h.lp}</td>
                </tr>
              ))}
              {profile.history.length === 0 && <tr><td colSpan={7} className="faint">No matches played yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function CollectionScreen({ profile, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  const [name, setName] = useState(profile.name);
  const earnedTiers = RANK_TIERS.filter((t) => RANK_TIERS.indexOf(t) <= RANK_TIERS.indexOf(profile.highestRank.tier) && rankIndex(profile.highestRank) >= 0);
  const toggleFeatured = (id: string) => {
    const f = profile.featured.includes(id) ? profile.featured.filter((x) => x !== id) : profile.featured.length < 3 ? [...profile.featured, id] : profile.featured;
    setProfile({ ...profile, featured: f });
  };
  return (
    <div className="page collection-page">
      <div className="profile-banner">
        <PlayerBanner uid="preview" name={profile.name} rank={profile.rank} border={effectiveBorder(profile)} emblem={profile.emblem} banner={profile.banner} featured={profile.featured} />
        <div className="faint center">Live preview</div>
      </div>
      <div className="profile-main">
        <h1>Collection</h1>
        <p className="dim">All cosmetics are earned through accomplishments. There is nothing to buy.</p>
        <div className="panel pad">
          <div className="caps faint">Player name</div>
          <form className="name-row" onSubmit={(e) => { e.preventDefault(); const n = name.trim().slice(0, 24); if (n) setProfile({ ...profile, name: n }); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} aria-label="Player name" />
            <button className="btn" type="submit">Save</button>
          </form>
        </div>
        <Picker title="Emblem">
          {EMBLEMS.map((e) => {
            const ok = isUnlocked(profile, e.unlock);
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
            const ok = isUnlocked(profile, b.unlock);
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
            const ok = earnedTiers.includes(t);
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
