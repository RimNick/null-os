import { QUEUE_LABEL } from '../../core/net/protocol';
import { LOOT_BANNERS } from '../../core/cosmetics/loot-items';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Backdrop } from '../components/Backdrop';
import { avatarUrl, avatarOf } from '../components/Avatar';
import type { MatchView } from '../net/view';
import { FORMATS } from '../../core/match/match';
import { rankLabel } from '../../core/scoring/ranks';
import { BannerArt } from '../components/art';
import { signedUsd } from '../format';
import { seasonBank, type BannerId, type Profile } from '../state/profile';

/**
 * One player card on the loading screen. Fed by plain data so the online layer can pass real players.
 * Simulated opponents have no rank, LP or Seasonal Bank, so those fields stay empty and the card says "Simulated".
 */
export type LoadingPlayer = {
  id: string; name: string; isYou: boolean; simulated: boolean;
  banner: BannerId;
  rank?: string; lp?: number; seasonBank?: number; clanTag?: string; avatar: string;
  /** 0..1 when the online layer reports real loading progress; omitted = local cosmetic progress. */
  progress?: number;
};
export type LoadingGroup = { name: string; players: LoadingPlayer[]; mine: boolean };

const SIM_BANNERS: BannerId[] = ['obsidian', 'meridian', 'verdant', 'ember', 'aurora'];
/** 0.3.44: about one simulated trader in four carries a chest banner, always the same one, so there is something to spot. */
function simBanner(name: string, i: number): BannerId {
  let h = 7; for (const ch of name) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h % 4 === 0 ? LOOT_BANNERS[(h >>> 4) % LOOT_BANNERS.length].id : SIM_BANNERS[i % SIM_BANNERS.length];
}

/** Build loading-screen groups for a local match. */
export function loadingGroupsFor(match: MatchView, profile: Profile, clanTag?: string): LoadingGroup[] {
  const fmt = FORMATS[match.setup.format];
  const nTeams = match.mode === 'personal' ? 1 : fmt.teams;
  return Array.from({ length: nTeams }, (_, t) => ({
    name: match.mode === 'personal' ? 'Personal Trading' : fmt.teamSize === 1 ? '' : match.teamName(t),
    mine: t === 0,
    players: match.competitors.filter((c) => c.teamId === t).map((c, i): LoadingPlayer => c.isPlayer
      ? { id: c.id, name: c.name, isYou: true, simulated: false, banner: profile.banner, rank: rankLabel(profile.rank), lp: profile.rank.lp, seasonBank: seasonBank(profile), clanTag, avatar: avatarOf(c) }
      : { id: c.id, name: c.name, isYou: false, simulated: true, banner: simBanner(c.name, t * 3 + i), avatar: avatarOf(c) }),
  }));
}

/**
 * The players, standing side by side across the whole window. Solo is one line-up of eight; two teams face each other
 * above and below a "VS"; four teams stand two and two. Cards share the width, so a small lobby gets bigger cards.
 */
export function LoadingView({ groups, title, subtitle, reducedMotion }: { groups: LoadingGroup[]; title: string; subtitle: string; reducedMotion: boolean }) {
  const rows = useMemo<LoadingGroup[][]>(() => {
    const solo = groups.every((g) => g.players.length === 1);
    if (groups.length === 1 && groups[0].players.length > 8) {
      const g = groups[0], half = Math.ceil(g.players.length / 2);
      return [[{ ...g, players: g.players.slice(0, half) }], [{ ...g, name: '', players: g.players.slice(half) }]];
    }
    if (groups.length === 1 || (solo && groups.length <= 8)) return [groups];
    if (groups.length === 2) return [[groups[0]], [groups[1]]];
    const half = Math.ceil(groups.length / 2);
    return [groups.slice(0, half), groups.slice(half)];
  }, [groups]);
  const perRow = Math.max(...rows.map((r) => r.reduce((n, g) => n + g.players.length, 0)));
  const vs = groups.length === 2;
  let k = 0;
  return (
    <div className={`loading-screen lu ${rows.length > 1 ? 'two' : 'one'} ${reducedMotion ? 'still' : ''}`} style={{ ['--per' as string]: perRow }} data-testid="loading">
      <Backdrop target="play" />
      <header className="lu-head"><h2>{title}</h2><p>{subtitle}</p></header>
      <div className="lu-rows">
        {rows.map((row, ri) => (
          <Fragment key={ri}>
            {ri === 1 && vs && <div className="lu-vs" aria-hidden><span>VS</span></div>}
            <div className="lu-row">
              {row.map((g, gi) => (
                <section key={gi} className={`lu-group ${g.mine ? 'mine' : ''}`} style={{ flexGrow: g.players.length }}>
                  {g.name && <h3>{g.name}</h3>}
                  <div className="lu-cards">{g.players.map((p) => <LoadingCard key={p.id} p={p} i={k++} still={reducedMotion} />)}</div>
                </section>
              ))}
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function LoadingCard({ p, i, still }: { p: LoadingPlayer; i: number; still: boolean }) {
  // Local matches load instantly; the bar is a short cosmetic fill with a per-card pace (client-only randomness).
  const [local, setLocal] = useState(still ? 1 : 0);
  const [pace] = useState(() => 0.6 + Math.random() * 0.4);
  useEffect(() => {
    if (still || p.progress !== undefined) return;
    let raf = 0;
    const t0 = performance.now() + i * 90;
    const tick = (now: number) => {
      const k = Math.max(0, Math.min(1, ((now - t0) / 1500) * pace));
      setLocal(1 - Math.pow(1 - k, 2));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still, p.progress, i, pace]);
  const prog = p.progress ?? local;
  const bank = p.seasonBank;
  return (
    <div className={`lu-card ${p.isYou ? 'you' : ''} ${prog >= 0.995 ? 'ready' : ''}`} style={{ ['--i' as string]: i }} data-testid="loading-card">
      <div className="lu-art"><BannerArt id={p.banner} uid={`ld-${p.id}`} /></div>
      <div className="lu-face"><img src={avatarUrl(p.avatar, true)} alt="" draggable={false} /></div>
      {p.isYou && <span className="lu-you">You</span>}
      <div className="lu-info">
        <b className="lu-name">{p.clanTag && <span>[{p.clanTag}] </span>}{p.name}</b>
        {p.simulated
          ? <span className="lu-meta">Simulated player</span>
          : <span className="lu-meta">{p.rank ?? 'Unranked'}{p.lp !== undefined && ` · ${p.lp} LP`}</span>}
        {bank !== undefined && <span className="lu-bank" title="Seasonal Bank: net earnings this season beyond the $10,000 each match starts with">Season bank <b className={`mono ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`}>{signedUsd(bank)}</b></span>}
      </div>
      <div className="lu-load"><i style={{ transform: `scaleX(${prog})` }} /><span className="mono">{prog >= 0.995 ? 'Ready' : `${Math.floor(prog * 100)}%`}</span></div>
    </div>
  );
}

/** Loading screen for a local match. */
export function LoadingScreen({ match, profile, clanTag, reducedMotion }: { match: MatchView; profile: Profile; clanTag?: string; reducedMotion: boolean }) {
  const groups = useMemo(() => loadingGroupsFor(match, profile, clanTag), [match]); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = match.market.kind === 'historical';
  const title = match.mode === 'personal' ? 'Personal Trading' : match.mode === 'standing' || match.mode === 'winner' ? QUEUE_LABEL[match.mode] : `${match.mode === 'casual' ? 'Casual' : match.mode === 'bots' ? 'Against bots' : match.mode === 'custom' ? 'Custom lobby' : 'Ranked Arena'} · ${FORMATS[match.setup.format].label}`;
  const subtitle = hist
    ? `Historical session · ${match.market.provenance.kind === 'historical' ? match.market.provenance.providerName : ''} · ${match.market.assets.length} coins · date hidden until the end`
    : `Practice market · ${match.market.assets.length} simulated coins · everyone starts with $${match.player.account.startingCapital.toLocaleString('en-US')}${match.pot ? ` · pot $${match.pot.size.toLocaleString('en-US')}, first place takes it all` : ''}`;
  return <LoadingView groups={groups} title={title} subtitle={subtitle} reducedMotion={reducedMotion} />;
}
