import type { NavTarget } from '../screens/TopNav';
import { Scene, type SceneId } from '../art/scenes';

/** The place each tab happens in. Play has the city and Boss Battles its arenas. */
const PLACE: Partial<Record<NavTarget, [SceneId, string?]>> = {
  personal: ['study'], workshop: ['workshop'], academy: ['climb'], clans: ['hall'], season: ['gate'], profile: ['gallery', 'var(--gold)'], collection: ['wardrobe'], avatar: ['wardrobe'], loot: ['vault'], settings: ['servers'],
};

/** The still scene behind every tab. Purely decorative. */
export function Backdrop({ target, tint }: { target: NavTarget; tint?: string }) {
  const [id, own] = PLACE[target] ?? ['servers'];
  return <Scene key={id} id={id} tint={tint ?? own} />;
}
