import { LOOT_BANNERS } from '../../core/cosmetics/loot-items';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, avatarOf } from '../components/Avatar';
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
/** 0.3.43: about one simulated trader in four carries a chest banner, always the same one, so there is something to spot. */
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
 * Two rows of player cards: one side across the top, the other underneath. Two-team formats (5v5, and 1v1 when
 * it exists) put one team per row; four-team formats put two teams per row; Solo splits eight players into two
 * rows of four with you first. Fewer cards per row means bigger cards, so small lobbies never look empty.
 */
export function LoadingView({ groups, title, subtitle, reducedMotion }: { groups: LoadingGroup[]; title: string; subtitle: string; reducedMotion: boolean }) {
  const rows = useMemo<LoadingGroup[][]>(() => {
    if (groups.length === 1 && groups[0].players.length > 4) {
      const g = groups[0];
      const half = Math.ceil(g.players.length / 2);
      return [[{ ...g, players: g.players.slice(0, half) }], [{ ...g, name: '', players: g.players.slice(half) }]];
    }
    if (groups.length === 1) return [groups];
    if (groups.length === 2) return [[groups[0]], [groups[1]]];
    if (groups.every((g) => g.players.length === 1)) {
      // Solo: eight one-player groups -> two rows of four.
      const half = Math.ceil(groups.length / 2);
      return [groups.slice(0, half), groups.slice(half)];
    }
    const half = Math.ceil(groups.length / 2);
    return [groups.slice(0, half), groups.slice(half)];
  }, [groups]);
  const perRow = Math.max(...rows.map((r) => r.reduce((n, g) => n + g.players.length, 0)));
  const size = perRow <= 1 ? 'xl' : perRow <= 3 ? 'lg' : perRow <= 5 ? 'md' : 'sm';
  const vs = groups.length === 2;
  let k = 0;
  return (
    <div className={`loading-screen ls2 ${reducedMotion ? 'still' : ''}`} data-testid="loading">
      <div className="ls2-bg" aria-hidden />
      <div className="ls2-head"><div className="caps faint">{subtitle}</div><h2>{title}</h2></div>
      {rows.map((row, ri) => (
        <div key={ri} className="ls2-wrap">
          {ri === 1 && vs && <div className="ls2-vs mono" aria-hidden>VS</div>}
          <div className={`ls2-row size-${size}`}>
            {row.map((g, gi) => (
              <div key={gi} className={`ls2-group ${g.mine ? 'mine' : ''}`}>
                {g.name && <div className="ls2-team caps">{g.name}</div>}
                <div className="ls2-cards">{g.players.map((p) => <LoadingCard key={p.id} p={p} i={k++} still={reducedMotion} />)}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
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
    <div className={`ls2-card ${p.isYou ? 'you' : ''} ${prog >= 1 ? 'ready' : ''}`} style={{ ['--i' as string]: i }} data-testid="loading-card">
      <div className="ls2-art"><BannerArt id={p.banner} uid={`ld-${p.id}`} /></div>
      <div className="ls2-face"><Avatar code={p.avatar} size={80} /></div>
      <div className="ls2-info">
        <div className="ls2-name">{p.clanTag && <span className="mono ls2-clan">[{p.clanTag}]</span>}<span className="ls2-nm">{p.name}</span>{p.isYou && <span className="tag up">You</span>}</div>
        {p.simulated
          ? <div className="ls2-meta"><span className="tag bot">Simulated</span></div>
          : <>
              <div className="ls2-meta"><b>{p.rank ?? 'Unranked'}</b>{p.lp !== undefined && <span className="mono faint"> · {p.lp} LP</span>}</div>
              {bank !== undefined && <div className="ls2-bank" title="Seasonal Bank: net earnings this season beyond the $10,000 each match starts with"><span className="caps faint">Season bank</span> <b className={`mono ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`}>{signedUsd(bank)}</b></div>}
            </>}
        <div className="ls2-load"><i style={{ width: `${Math.round(prog * 100)}%` }} /></div>
        <div className="ls2-pct mono faint">{prog >= 0.995 ? 'Ready' : `${Math.floor(prog * 100)}%`}</div>
      </div>
    </div>
  );
}

/** Loading screen for a local match. */
export function LoadingScreen({ match, profile, clanTag, reducedMotion }: { match: MatchView; profile: Profile; clanTag?: string; reducedMotion: boolean }) {
  const groups = useMemo(() => loadingGroupsFor(match, profile, clanTag), [match]); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = match.market.kind === 'historical';
  const title = match.mode === 'personal' ? 'Personal Trading' : match.mode === 'standing' ? 'Last Trader Standing' : `${match.mode === 'casual' ? 'Casual' : match.mode === 'bots' ? 'Against bots' : match.mode === 'custom' ? 'Custom lobby' : 'Ranked Arena'} · ${FORMATS[match.setup.format].label}`;
  const subtitle = hist
    ? `Historical session · ${match.market.provenance.kind === 'historical' ? match.market.provenance.providerName : ''} · ${match.market.assets.length} coins · date revealed after the match`
    : `Practice market (simulated) · ${match.market.assets.length} coins · seed ${match.setup.seed}`;
  return <LoadingView groups={groups} title={title} subtitle={subtitle} reducedMotion={reducedMotion} />;
}
