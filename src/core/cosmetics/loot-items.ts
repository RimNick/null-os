import type { TwistRarity } from '../match/twists';
import type { CosmeticItem } from './types';

/**
 * Everything that only comes from chests (0.3.44). The rules are in src/core/loot/loot.ts, the banner art in
 * src/client/loot/banners.ts, the avatar parts in src/core/avatar/parts-loot.ts, the animations in src/client/finish.
 */
export type LootRarity = Exclude<TwistRarity, 'mythic'>;
export type LootBannerId =
  | 'slate' | 'firstchart' | 'blueprint' | 'dunes' | 'contour' | 'monolith' | 'skyline' | 'marble' | 'pines' | 'tape' | 'nightrain'
  | 'glass' | 'summit' | 'vaultdoor' | 'tide' | 'forge' | 'fireflies' | 'gilded' | 'crystal' | 'northern' | 'thunder' | 'warp' | 'molten' | 'horizon' | 'nullcore' | 'liquidgold'
  | NewBannerId;
/** The second set, after 0.3.68. */
export type NewBannerId = 'lanterns' | 'reef' | 'arcade' | 'cabin' | 'metro' | 'windmill' | 'koi' | 'library' | 'sakura' | 'lighthouse' | 'clockwork' | 'jellyfish' | 'volcano' | 'neonstreet' | 'dragon' | 'ghostship' | 'galaxy' | 'waterfall' | 'liftoff' | 'bullbear';
export type LootBanner = { id: LootBannerId; name: string; about: string; rarity: LootRarity; animated: boolean };
/** Every banner moves since the pixel art redraw; `animated` stays for the lists that say so. */
const moving = (id: LootBannerId, rarity: LootRarity, name: string, about: string): LootBanner => ({ id, name, about, rarity, animated: true });

export const LOOT_BANNERS: LootBanner[] = [
  moving('slate', 'common', 'Cut Slate', 'Cold stone, clean edges.'),
  moving('firstchart', 'common', 'First Chart', 'Everyone remembers their first one.'),
  moving('blueprint', 'common', 'Blueprint', 'The mark, before it was a mark.'),
  moving('dunes', 'common', 'Night Dunes', 'Quiet sand under a low moon.'),
  moving('contour', 'common', 'Contour', 'High ground, mapped.'),
  moving('monolith', 'uncommon', 'Monolith', 'It was here before the market.'),
  moving('skyline', 'uncommon', 'Night Desk', 'Somebody is still working.'),
  moving('marble', 'uncommon', 'Black Marble', 'Veined with something expensive.'),
  moving('pines', 'uncommon', 'Pine Ridge', 'Fog in the valley, first light above.'),
  moving('tape', 'uncommon', 'Running Tape', 'Candles that never stop climbing past.'),
  moving('nightrain', 'uncommon', 'Night Rain', 'City light through wet glass.'),
  moving('glass', 'rare', 'Stained Glass', 'Four colours, one window.'),
  moving('summit', 'rare', 'Summit', 'The last hundred metres.'),
  moving('vaultdoor', 'rare', 'Vault Door', 'Eight bolts and no handle.'),
  moving('tide', 'rare', 'Moonlit Tide', 'It always comes back in.'),
  moving('forge', 'rare', 'The Forge', 'Embers off the anvil.'),
  moving('fireflies', 'rare', 'Fireflies', 'Small lights in a big forest.'),
  moving('gilded', 'epic', 'Gilded Age', 'Gold leaf, floor to ceiling.'),
  moving('crystal', 'epic', 'Amethyst Cave', 'You found the room behind the room.'),
  moving('northern', 'epic', 'Northern Lights', 'The sky, showing off.'),
  moving('thunder', 'epic', 'Thunderhead', 'Volatility, seen from below.'),
  moving('warp', 'epic', 'Light Speed', 'Everything behind you is a line.'),
  moving('molten', 'epic', 'Molten', 'The crust is thinner than it looks.'),
  moving('horizon', 'legendary', 'Event Horizon', 'Light bends. You do not.'),
  moving('nullcore', 'legendary', 'NULL Core', 'What the whole thing runs on.'),
  moving('liquidgold', 'legendary', 'Liquid Gold', 'Poured, never set.'),
  moving('lanterns', 'common', 'Paper Lanterns', 'Let them go. Some come back.'),
  moving('reef', 'common', 'Coral Reef', 'Plenty more in the sea.'),
  moving('arcade', 'common', 'Insert Coin', 'One more game, then bed.'),
  moving('cabin', 'common', 'Snowed In', 'The market is closed. The stove is not.'),
  moving('metro', 'uncommon', 'Last Train', 'Mind the gap.'),
  moving('windmill', 'uncommon', 'Windmill Hill', 'It turns whether you watch or not.'),
  moving('koi', 'uncommon', 'Koi Pond', 'Slow is also a strategy.'),
  moving('library', 'uncommon', 'Night Library', 'One of the books is awake.'),
  moving('sakura', 'rare', 'Cherry Blossom', 'Best seen for one week a year.'),
  moving('lighthouse', 'rare', 'Lighthouse', 'Somebody has to stay up.'),
  moving('clockwork', 'rare', 'Clockwork', 'Time in the market, timed.'),
  moving('jellyfish', 'rare', 'Deep Bloom', 'No bones, no worries.'),
  moving('volcano', 'rare', 'Eruption', 'Price discovery.'),
  moving('neonstreet', 'epic', 'Neon Street', 'It never rains here. It pours.'),
  moving('dragon', 'epic', 'Jade Dragon', 'It has seen every cycle.'),
  moving('ghostship', 'epic', 'Ghost Ship', 'Still sailing. Still short.'),
  moving('galaxy', 'epic', 'Spiral Galaxy', 'A hundred billion positions.'),
  moving('waterfall', 'epic', 'Hidden Falls', 'Down is a direction too.'),
  moving('liftoff', 'legendary', 'Lift-Off', 'Next stop, the moon.'),
  moving('bullbear', 'legendary', 'Bull and Bear', 'They have been at it for years.'),
];
export const lootBanner = (id: string): LootBanner | undefined => bannerIndex.get(id);
const bannerIndex = new Map<string, LootBanner>(LOOT_BANNERS.map((b) => [b.id, b]));

export const LOOT_TITLES: Array<{ id: string; name: string; rarity: LootRarity }> = [
  { id: 'l_dipbuyer', name: 'Dip Buyer', rarity: 'common' }, { id: 'l_nightshift', name: 'Night Shift', rarity: 'common' }, { id: 'l_paperhands', name: 'Paper Hands', rarity: 'common' },
  { id: 'l_goblin', name: 'Market Goblin', rarity: 'uncommon' }, { id: 'l_lockpick', name: 'Safecracker', rarity: 'uncommon' },
  { id: 'l_chaos', name: 'Agent of Chaos', rarity: 'rare' }, { id: 'l_kingmaker', name: 'Kingmaker', rarity: 'epic' }, { id: 'l_exception', name: 'The Exception', rarity: 'legendary' },
];

/** Avatar items by rarity: "slot:id" with its name as drawn in parts-loot.ts. */
const AVATAR: Array<[string, string, LootRarity, 'live'?]> = [
  ['bg:warehouse', 'Supply room', 'common'], ['neck:vaultkey', 'Vault key', 'common'], ['hat:crate', 'Cardboard box', 'common'],
  ['glasses:ledlens', 'LED lenses', 'uncommon'], ['frame:rivets', 'Riveted steel', 'uncommon'], ['bg:neonalley', 'Neon alley', 'uncommon'],
  ['mask:circuitveil', 'Circuit veil', 'rare'], ['aura:comets', 'Comets', 'rare'], ['hat:koi', 'Koi hood', 'rare'],
  ['outfit:stormplate', 'Storm plate', 'epic'], ['frame:serpent', 'Serpent', 'epic'], ['hat:crystalcrown', 'Crystal crown', 'epic'],
  ['aura:blackhole', 'Singularity', 'legendary'], ['hat:dragonhelm', 'Dragon helm', 'legendary'],
  // Made to move (parts-live.ts).
  ['glasses:marquee', 'Sign glasses', 'rare', 'live'], ['hat:saucer', 'Saucer', 'rare', 'live'], ['neck:reactor', 'Reactor', 'rare', 'live'], ['bg:synthwave', 'Night drive', 'rare', 'live'], ['mask:voicebox', 'Voice mask', 'rare', 'live'],
  ['hair:plasma', 'Plasma', 'epic', 'live'], ['eyes:embers', 'Burning eyes', 'epic', 'live'], ['outfit:starcoat', 'Star coat', 'epic', 'live'], ['aura:thunderhead', 'Thunderhead', 'epic', 'live'], ['aura:hologrid', 'Hologram', 'epic', 'live'], ['bg:hyperspace', 'Hyperspace', 'epic', 'live'], ['frame:livewire', 'Live wire', 'epic', 'live'], ['hat:discoball', 'Mirror ball', 'epic', 'live'],
  ['hat:burningcrown', 'Burning crown', 'legendary', 'live'], ['outfit:moltenplate', 'Molten plate', 'legendary', 'live'], ['aura:phoenix', 'Phoenix wings', 'legendary', 'live'], ['frame:moltengold', 'Molten gold', 'legendary', 'live'],
  // The second set (parts-more.ts).
  ['hat:icecream', 'Dropped cone', 'uncommon'], ['neck:bowlight', 'Bow of lights', 'uncommon', 'live'], ['hair:neonstrip', 'Light strip', 'rare', 'live'], ['glasses:kaleido', 'Kaleidoscope', 'rare', 'live'], ['frame:orbitals', 'Runners', 'rare', 'live'],
  ['hat:lighthouse', 'Lighthouse', 'epic', 'live'], ['aura:shards', 'Floating shards', 'epic', 'live'], ['bg:stainedglass', 'Coloured window', 'epic', 'live'],
  ['hat:fishbowl', 'Fishbowl', 'legendary', 'live'], ['mask:mirrorface', 'Quicksilver', 'legendary', 'live'], ['outfit:embercloak', 'Ember cloak', 'legendary', 'live'],
];
const FINISH: Array<[string, string, LootRarity]> = [
  ['loss:anvil', 'Heavy Bags', 'rare'], ['loss:abducted', 'Abducted', 'epic'], ['win:portal', 'Through the Gate', 'epic'], ['win:meteor', 'Impact', 'legendary'],
  ['win:bloom', 'In Bloom', 'uncommon'], ['win:wave', 'Big Wave', 'rare'], ['win:checkmate', 'Checkmate', 'rare'], ['win:bull', 'Bull Run', 'epic'], ['win:rocket', 'To the Moon', 'legendary'], ['win:dragon', 'Dragonfire', 'legendary'],
  ['loss:sharks', 'Shark Tank', 'rare'], ['loss:train', 'Wrong Side of the Trade', 'rare'], ['loss:tornado', 'Blown Account', 'epic'], ['loss:kraken', 'Dragged Under', 'epic'],
];

export type LootDef = { key: string; name: string; rarity: LootRarity; animated?: boolean; about?: string };
export const LOOT: LootDef[] = [
  ...LOOT_BANNERS.map((b): LootDef => ({ key: `banner:${b.id}`, name: b.name, rarity: b.rarity, animated: b.animated, about: b.about })),
  ...LOOT_TITLES.map((t): LootDef => ({ key: `title:${t.id}`, name: t.name, rarity: t.rarity })),
  ...AVATAR.map(([id, name, rarity, live]): LootDef => ({ key: `avatar.${id}`, name, rarity, ...(live ? { animated: true } : {}) })),
  ...FINISH.map(([key, name, rarity]): LootDef => ({ key, name, rarity, animated: true })),
];
const index = new Map(LOOT.map((x) => [x.key, x]));
export const lootDef = (key: string): LootDef | undefined => index.get(key);
/** Only a chest (or the admin panel) gives these: a game's own claim to have earned one is never believed. */
export const isLootKey = (key: string) => index.has(key);
export const LOOT_HOW = 'Found in chests.';
/** Catalogue entries for the kinds that live here. Avatar items and animations are listed with their own kind. */
export const LOOT_ITEMS: CosmeticItem[] = LOOT.filter((x) => x.key.startsWith('banner:') || x.key.startsWith('title:')).map((x) => ({ key: x.key, kind: x.key.split(':')[0], name: x.name, how: LOOT_HOW }));

/** What kind of thing it is, in plain words. */
const KIND: Record<string, string> = { banner: 'Banner', title: 'Title', win: 'Win animation', loss: 'Loss animation', 'avatar.bg': 'Avatar background', 'avatar.hair': 'Avatar hair', 'avatar.eyes': 'Avatar eyes', 'avatar.neck': 'Avatar neckwear', 'avatar.hat': 'Avatar headwear', 'avatar.glasses': 'Avatar eyewear', 'avatar.frame': 'Avatar frame', 'avatar.mask': 'Avatar mask', 'avatar.aura': 'Avatar aura', 'avatar.outfit': 'Avatar outfit' };
export const lootKind = (x: LootDef) => { const k = KIND[x.key.split(':')[0]] ?? 'Item'; return x.animated && (x.key.startsWith('banner:') || x.key.startsWith('avatar.')) ? `Animated ${k.toLowerCase()}` : k; };
