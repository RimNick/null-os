import { BOSSES, type BossId } from '../../core/boss/bosses';
import { ACHIEVEMENTS, type AchievementDef } from '../../core/cosmetics/items';
import type { BossRecords } from '../state/bosses';
import type { Profile } from '../state/profile';
import { badgeTrophy, bossTrophy, type Metal, type Trophy } from './cast';

/** What stands on the trophy stand: everything the player really earned, newest first. */
export type Prize = { key: string; name: string; how: string; at: number; make: () => Trophy };
const METAL: Partial<Record<string, Metal>> = { first_match: 'silver', capital_keeper: 'silver', protected: 'silver', comeback: 'silver', first_profit: 'emerald', streak_3: 'emerald', hundred_trades: 'emerald', amethyst_trade: 'amethyst', historical_match: 'amethyst' };
const badge = (a: AchievementDef, at: number, metal: Metal = METAL[a.id] ?? 'gold'): Prize => ({ key: a.id, name: a.name, how: a.description, at, make: () => badgeTrophy(a.icon, metal) });

export function prizesOf(profile: Pick<Profile, 'achievements'>, bosses: BossRecords): Prize[] {
  const time = (s?: string) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : 0; };
  return [
    ...BOSSES.filter((b) => (bosses[b.id]?.wins ?? 0) > 0).map((b): Prize => ({ key: `boss:${b.id}`, name: b.trophy, how: `You beat ${b.name}.`, at: time(bosses[b.id].firstWinAt), make: () => bossTrophy(b.id as BossId) })),
    ...ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).map((a) => badge(a, time(profile.achievements[a.id]))),
  ].sort((a, b) => b.at - a.at);
}
/** Shown in dark stone while there is nothing yet. */
export const FIRST_PRIZE: Prize = { ...badge(ACHIEVEMENTS.find((a) => a.id === 'first_match')!, 0), make: () => badgeTrophy('trophy', 'stone') };
