import type { BestTrade } from '../../core/scoring/bestTrade';
import { rankLabel, RANK_TIERS, type RankTier } from '../../core/scoring/ranks';
import { FORMATS } from '../../core/match/match';
import { QUEUE_LABEL } from '../../core/net/protocol';
import { avatarOf } from '../components/Avatar';
import { usd } from '../format';
import type { RemoteCompetitor } from '../net/RemoteMatch';
import type { MatchView } from '../net/view';
import { simBanner } from '../screens/Loading';
import { BANNERS, levelOf, seasonBank, type BannerId, type Profile } from '../state/profile';

/** When things happen in the face-off, in seconds from its first frame. The intro music is written to the full one. */
export type Beats = { card: number; slash: number; from: number; to: number; versus: number; open: number; out: number };
export const FULL: Beats = { card: 0.45, slash: 1.7, from: 1.9, to: 3.0, versus: 3.3, open: 5.7, out: 0.75 };
/** Bot matches and rematches start at once, and Casual has its scenario to come: the same scene without the wait. */
export const SHORT: Beats = { card: 0.2, slash: 0.45, from: 0.5, to: 0.85, versus: 1, open: 2.1, out: 0.6 };
/** Calm effects or reduced motion: one still picture. */
export const STILL: Beats = { card: 0, slash: 0, from: 0, to: 0, versus: 0, open: 1.6, out: 0 };

/** Matches with someone to face. Bosses have their own entrance, and Personal Trading has nobody else in it. */
export const hasFaceOff = (m: MatchView) => m.competitors.length > 1 && m.mode !== 'boss' && m.mode !== 'personal';

/** Online the server's preparation clock is already running, so it plays only for a player who is there from the start. */
export const freshStart = (m: MatchView) => m.phase === 'prep' && !m.twist && m.prepRemainingMs > Math.max(m.config.prepSeconds * 1000 - 2500, (FULL.open + 3) * 1000);

export type FacePlayer = {
  id: string; name: string; isYou: boolean; banner: BannerId; avatar: string;
  /** What the line under the name says. Bots have no rank, bank or record, and nothing is made up for them. */
  line: string;
  tier?: RankTier; bank?: number; best?: BestTrade;
};
export type FaceTeam = { name: string; players: FacePlayer[] };
/** `pack`: rivals side by side in strips. Otherwise two sides stand opposite each other. */
export type Plan = { mine: FaceTeam; rivals: FaceTeam[]; pack: boolean; title: string; note: string };

const isBanner = (id?: string): id is BannerId => BANNERS.some((b) => b.id === id);
export const tierOf = (rank?: string) => RANK_TIERS.find((t) => t === rank?.split(' ')[0]);

export function planFor(match: MatchView, profile: Profile, clanTag?: string): Plan {
  const fmt = FORMATS[match.setup.format];
  const face = (c: RemoteCompetitor | MatchView['competitors'][number], i: number): FacePlayer => {
    const base = { id: c.id, avatar: avatarOf(c), isYou: c.isPlayer };
    if (c.isPlayer) return { ...base, name: clanTag ? `[${clanTag}] ${c.name}` : c.name, banner: profile.banner, tier: profile.rank.tier, line: `${rankLabel(profile.rank)} · ${profile.rank.lp} LP · Lv ${levelOf(profile).level}`, bank: seasonBank(profile), best: profile.lifetime.bestTrade };
    if (!('human' in c) || !c.human) return { ...base, name: c.name, banner: simBanner(c.name, i), line: 'human' in c ? 'Bot' : 'Simulated player' };
    return { ...base, name: c.name, banner: isBanner(c.banner) ? c.banner : 'obsidian', tier: tierOf(c.rank), line: `${c.rank ?? 'Unranked'}${c.level ? ` · Lv ${c.level}` : ''}`, bank: c.seasonBank, best: c.best };
  };
  const teams = new Map<number, FacePlayer[]>();
  match.competitors.forEach((c, i) => teams.set(c.teamId, [...(teams.get(c.teamId) ?? []), face(c, i)]));
  const named = (t: number): FaceTeam => ({ name: fmt.teamSize > 1 ? match.teamName(t) : '', players: teams.get(t)! });
  const me = match.player.teamId, mine = named(me);
  mine.players.sort((a, b) => Number(b.isYou) - Number(a.isYou));
  const others = [...teams.keys()].filter((t) => t !== me).map(named);
  // Real players first: they are the ones to look at.
  for (const t of others) t.players.sort((a, b) => Number(!!b.tier) - Number(!!a.tier));
  const pack = others.length > 1;
  const mode = match.mode === 'standing' || match.mode === 'winner' ? QUEUE_LABEL[match.mode] : `${{ casual: 'Casual', bots: 'Bots', custom: 'Custom lobby', ranked: 'Ranked', personal: '', boss: '' }[match.mode]} ${fmt.label}`;
  const goal = match.pot ? `First place takes the ${usd(match.pot.size, 0)} pot` : match.mode === 'standing' ? 'Last place is out every minute' : `Everyone starts with ${usd(match.player.account.startingCapital, 0)}`;
  return {
    mine, title: mode, pack,
    // Eight on their own are one line-up, not seven teams.
    rivals: pack && fmt.teamSize === 1 ? [{ name: '', players: others.flatMap((t) => t.players) }] : others,
    note: `${goal} · ${match.market.kind === 'historical' ? 'Real price history' : 'Simulated market'}`,
  };
}
