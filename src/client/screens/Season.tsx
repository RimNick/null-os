import { sparks } from '../components/sparks';
import { useMemo } from 'react';
import { CURRENT_SEASON, seasonBank, seasonLevel, seasonXp, type Profile } from '../state/profile';
import { ACCENTS, BADGES, PATTERNS, SEASON_TRACK, TRACK_LEVELS, XP_PER_LEVEL, xpIntoLevel, type SeasonRecap, type TrackReward } from '../state/progression';
import { PageHead } from '../components/Spark';
import { BannerArt } from '../components/art';
import { rankLabel } from '../../core/scoring/ranks';
import { signedPct, signedUsd, usd } from '../format';
import { resetsAt, view, type ChallengeState, type ChallengeView } from '../state/challenges';
import { loadAcademy } from '../state/academy';
import { badgesOf } from '../state/cosmetics';

/**
 * Season (0.3.6): the free Season Track, season countdown, badges and past-season recaps.
 * Every level is earned by playing ranked matches (Personal Trading adds a little). Nothing is for sale.
 */
export function SeasonScreen({ profile, onRecap, challenges, onClaim }: { profile: Profile; onRecap: (r: SeasonRecap) => void; challenges?: ChallengeState; onClaim?: (id: string) => void }) {
  const xp = seasonXp(profile);
  const badges = badgesOf(profile, Object.keys(BADGES));
  const level = seasonLevel(profile);
  const into = xpIntoLevel(xp);
  const daysLeft = Math.max(0, Math.ceil((Date.parse(CURRENT_SEASON.endsAt) - Date.now()) / 86_400_000));
  const next = SEASON_TRACK.find((r) => r.level > level);
  const now: SeasonRecap = { seasonId: CURRENT_SEASON.id, seasonName: CURRENT_SEASON.name, endedAt: '', matches: profile.season.matches, wins: profile.season.wins, lpNet: profile.season.lpNet, bank: seasonBank(profile), bestReturn: profile.season.bestReturn, level, rankLabel: rankLabel(profile.rank), badge: null };
  return (
    <div className="page season-page" data-testid="season">
      <PageHead eyebrow={`${CURRENT_SEASON.name} · ${daysLeft} days left`} title="Season Track"
        sub="Free for everyone and earned only by playing. Every ranked match adds XP: more for a better finish and a profit. Each level unlocks a banner pattern, accent, title or badge that you keep.">
        <button className="btn" onClick={() => onRecap(now)} data-testid="season-recap-now">Season so far</button>
      </PageHead>
      <section className="panel pad st-head rise">
        <div className="st-level"><span className="caps faint">Level</span><b className="mono">{level}</b><span className="faint">of {TRACK_LEVELS}</span></div>
        <div className="st-xp">
          <div className="st-xp-bar"><i style={{ width: `${(into / XP_PER_LEVEL) * 100}%` }} /></div>
          <div className="st-xp-row"><span className="mono">{level >= TRACK_LEVELS ? 'Track complete' : `${into} / ${XP_PER_LEVEL} XP to level ${level + 1}`}</span><span className="faint">{xp.toLocaleString()} XP this season</span></div>
          {next && <div className="st-next">Next reward at level {next.level}: <b>{next.name}</b></div>}
        </div>
        <div className="st-how faint">
          <div><b className="mono">120</b> per ranked match</div>
          <div><b className="mono">+80</b> for first place (less lower down)</div>
          <div><b className="mono">+60</b> for a win · <b className="mono">+60</b> max for profit</div>
          <div><b className="mono">40</b> per Personal Trading session</div>
        </div>
      </section>
      {challenges && <Challenges state={challenges} onClaim={(id) => onClaim?.(id)} />}
      <div className="st-track">
        {Array.from({ length: TRACK_LEVELS }, (_, i) => i + 1).map((lv) => {
          const reward = SEASON_TRACK.find((r) => r.level === lv);
          const got = lv <= level;
          return (
            <div key={lv} className={`st-cell ${got ? 'got' : ''} ${lv === level + 1 ? 'next' : ''} ${reward ? 'has' : ''}`} title={reward ? reward.name : `Level ${lv}`}>
              <span className="st-lv mono">{lv}</span>
              {reward ? <RewardPreview r={reward} /> : <span className="st-dot" />}
              {reward && <span className="st-name">{reward.name.replace(/^Title: /, '').replace(/ (pattern|accent)$/, '')}</span>}
            </div>
          );
        })}
      </div>
      <div className="season-lower">
        <section className="panel pad">
          <h3 className="caps faint">Your badges</h3>
          <div className="badge-row">
            {badges.length === 0 && <span className="faint">Season badges arrive at levels 10, 20 and 30, and when a season you played in ends.</span>}
            {badges.map((b) => <Badge key={b} id={b} />)}
          </div>
        </section>
        <section className="panel pad">
          <h3 className="caps faint">Past seasons</h3>
          {(profile.pastSeasons ?? []).length === 0 && <span className="faint">Your first season recap appears here when {CURRENT_SEASON.name} ends.</span>}
          {(profile.pastSeasons ?? []).map((r) => (
            <button key={r.seasonId} className="ps-row" onClick={() => onRecap(r)}><b>{r.seasonName}</b><span className="faint">{r.matches} matches · level {r.level} · {r.rankLabel}</span><b className={`mono ${r.bank >= 0 ? 'up' : 'down'}`}>{signedUsd(r.bank)}</b></button>
          ))}
        </section>
      </div>
    </div>
  );
}

export function Badge({ id }: { id: string }) {
  const key = id.replace(/^s\d+_/, 's0_');
  const b = BADGES[key];
  const season = id.match(/^s(\d+)_/)?.[1] ?? '0';
  return <span className={`badge tone-${b?.tone ?? 'silver'}`} title={b?.name.replace('Season 0', `Season ${season}`) ?? id}><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 2L20 6V12C20 17 16 20.5 12 22C8 20.5 4 17 4 12V6Z" fill="currentColor" /></svg>{b?.name.replace('Season 0', `Season ${season}`) ?? id}</span>;
}

function RewardPreview({ r }: { r: TrackReward }) {
  if (r.kind === 'pattern') return <div className="st-prev"><BannerArt id="obsidian" uid={`st-${r.id}`} pattern={r.id} accent="#baff86" /></div>;
  if (r.kind === 'accent') return <div className="st-prev"><BannerArt id="obsidian" uid={`st-${r.id}`} accent={ACCENTS.find((a) => a.id === r.id)?.color} /></div>;
  if (r.kind === 'badge') return <span className="st-glyph badge-glyph">◆</span>;
  return <span className="st-glyph">❝</span>;
}

/** End-of-season (or season-so-far) recap. */
export function RecapModal({ recap, onClose, live }: { recap: SeasonRecap; onClose: () => void; live?: boolean }) {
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
        <div className="caps faint">{live ? 'Season so far' : 'Season complete'}</div>
        <h2>{recap.seasonName}</h2>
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
  const col = (period: 'daily' | 'weekly', title: string, reset: Date) => (
    <div className="ch-col">
      <div className="ch-col-h"><b>{title}</b><span className="faint">Resets in {left(reset)}</span></div>
      {rows.filter((x) => x.period === period).map((x) => <ChallengeRow key={x.id} c={x} onClaim={() => onClaim(x.id)} />)}
    </div>
  );
  return (
    <section className="panel pad ch-panel rise" style={{ ['--i' as string]: 1 }} data-testid="challenges">
      <div className="ch-head"><h3 className="caps faint">Challenges</h3><span className="faint">Free goals for extra Season Track XP. Everyone gets the same ones each day.</span></div>
      <div className="ch-cols">{col('daily', 'Daily', r.day)}{col('weekly', 'Weekly', r.week)}</div>
    </section>
  );
}
function ChallengeRow({ c, onClaim }: { c: ChallengeView; onClaim: () => void }) {
  const have = Math.max(0, Math.min(c.have, c.need));
  const fmt = (n: number) => (c.money ? usd(n, 0) : String(Math.floor(n)));
  return (
    <div className={`ch-row ${c.done ? 'done' : ''} ${c.claimed ? 'claimed' : ''}`} data-testid={`challenge-${c.id}`}>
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
