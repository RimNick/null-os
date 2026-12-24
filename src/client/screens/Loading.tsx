import { LOOT_BANNERS } from '../../core/cosmetics/loot-items';
import { useEffect, useState } from 'react';
import { Scene } from '../art/scenes';
import { avatarUrl, avatarOf } from '../components/Avatar';
import type { MatchView } from '../net/view';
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

const SIM_BANNERS: BannerId[] = ['obsidian', 'meridian', 'verdant', 'ember', 'aurora'];
/** 0.3.44: about one simulated trader in four carries a chest banner, always the same one, so there is something to spot. */
export function simBanner(name: string, i: number): BannerId {
  let h = 7; for (const ch of name) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h % 4 === 0 ? LOOT_BANNERS[(h >>> 4) % LOOT_BANNERS.length].id : SIM_BANNERS[i % SIM_BANNERS.length];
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

/** Loading screen for Personal Trading: you, alone with the market. Matches with opponents open with the face-off (faceoff/). */
export function LoadingScreen({ match, profile, clanTag, reducedMotion }: { match: MatchView; profile: Profile; clanTag?: string; reducedMotion: boolean }) {
  const { provenance } = match.market, me = match.player;
  const subtitle = provenance.kind === 'historical'
    ? `Historical session · ${provenance.providerName} · ${match.market.assets.length} coins · date hidden until the end`
    : `Practice market · ${match.market.assets.length} simulated coins · you start with $${me.account.startingCapital.toLocaleString('en-US')}`;
  return (
    <div className={`loading-screen lu one ${reducedMotion ? 'still' : ''}`} style={{ ['--per' as string]: 1 }} data-testid="loading">
      <Scene id="stadium" quiet={false} />
      <header className="lu-head"><h2>Personal Trading</h2><p>{subtitle}</p></header>
      <div className="lu-rows"><div className="lu-row"><section className="lu-group mine"><div className="lu-cards">
        <LoadingCard p={{ id: me.id, name: me.name, isYou: true, simulated: false, banner: profile.banner, rank: rankLabel(profile.rank), lp: profile.rank.lp, seasonBank: seasonBank(profile), clanTag, avatar: avatarOf(me) }} i={0} still={reducedMotion} />
      </div></section></div></div>
    </div>
  );
}
