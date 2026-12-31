import { ACHIEVEMENTS } from './items';
import type { CosmeticItem } from './types';

/**
 * Win and loss animations (0.3.38). Keys: "win:<id>" and "loss:<id>". Each one is free or comes with an achievement;
 * a few come from chests; nothing is sold (AGENTS.md hard rule 1). They play on the player's own avatar when the result is shown.
 * The drawing lives in src/client/finish; this list is shared with the server and the admin panel.
 */
export type FinishKind = 'win' | 'loss';
export type FinishDef = { id: string; kind: FinishKind; name: string; about: string; /** Achievement that unlocks it, or 'chest'; null = free. */ unlock: string | null };

const w = (id: string, name: string, about: string, unlock: string | null = null): FinishDef => ({ id, kind: 'win', name, about, unlock });
const l = (id: string, name: string, about: string, unlock: string | null = null): FinishDef => ({ id, kind: 'loss', name, about, unlock });

export const FINISHES: FinishDef[] = [
  w('spotlight', 'Spotlight', 'The lights find you.'),
  w('candle', 'Green Candle', 'Ride one very good candle.'),
  w('confetti', 'Confetti', 'Two cannons, no restraint.'),
  w('fireworks', 'Fireworks', 'The whole sky joins in.'),
  w('fire', 'On Fire', 'A ring of flame, because you are.', 'streak_3'),
  w('thunder', 'Thunderstrike', 'Lightning picks you, and you like it.', 'blitz_win'),
  w('banners', 'Raise the Banners', 'Your colours drop from the rafters.', 'team_win'),
  w('crown', 'Coronation', 'The crown comes down.', 'top_lobby'),
  w('prism', 'Prism', 'Crystal closes in and splits the light.', 'amethyst_trade'),
  w('supernova', 'Supernova', 'A star collapses. You walk out of it.', 'gold_trade'),
  w('timewarp', 'Turn Back Time', 'The clock runs backwards to your best moment.', 'historical_match'),
  w('phoenix', 'From the Ashes', 'Embers gather, wings open.', 'comeback'),
  w('monument', 'Monument', 'A hundred blocks, one for every trade.', 'hundred_trades'),
  w('vault', 'The Vault', 'The door turns and the light gets out.', 'bank_5k'),
  // 0.3.44: from chests only.
  w('portal', 'Through the Gate', 'The gate opens. You are what comes out.', 'chest'),
  w('meteor', 'Impact', 'You arrive from very high up.', 'chest'),
  // The pixel remodel: more of both kinds.
  w('podium', 'Top Step', 'Three steps. You take the tall one.'),
  w('cash', 'Make It Rain', 'It has to land somewhere.'),
  w('sunrise', 'Golden Hour', 'The day starts when you say so.'),
  w('arcade', 'Next Level', 'Up you go. Mind the gap.', 'first_match'),
  w('slash', 'One Cut', 'Drawn, done, sheathed.', 'duel_win'),
  w('sword', 'The Chosen', 'It would not move for anyone else.', 'victory'),
  w('wave', 'Big Wave', 'You were early. Ride it.', 'chest'),
  w('checkmate', 'Checkmate', 'Two moves ahead the whole time.', 'chest'),
  w('bloom', 'In Bloom', 'Patience pays, all at once.', 'chest'),
  w('bull', 'Bull Run', 'Get on or get out of the way.', 'chest'),
  w('rocket', 'To the Moon', 'Next stop: the Moon.', 'chest'),
  w('dragon', 'Dragonfire', 'It answers to you.', 'chest'),
  l('rain', 'Rainy Day', 'A cloud of your own.'),
  l('drop', 'Long Way Down', 'Red candles, then the floor.'),
  l('lights', 'Lights Out', 'The bulb had one job.'),
  l('dust', 'To Dust', 'You blow away, a pixel at a time.'),
  l('crash', 'System Crash', 'Signal lost.', 'first_match'),
  l('liquidated', 'Liquidated', 'The water keeps rising.', 'first_profit'),
  l('net', 'Safety Net', 'At least you set a stop.', 'protected'),
  l('frozen', 'Frozen Out', 'Ice takes the frame.', 'capital_keeper'),
  l('shatter', 'Shattered', 'One crack is all it takes.', 'duel_win'),
  l('rug', 'Rug Pull', 'It was a nice rug.', 'victory'),
  l('shredder', 'Shredder', 'Filed under losses.', 'hundred_trades'),
  l('anvil', 'Heavy Bags', 'You were holding them. Now they are holding you.', 'chest'),
  l('abducted', 'Abducted', 'Taken for further study.', 'chest'),
  l('hole', 'Event Horizon', 'Nothing gets out, not even profit.', 'gold_trade'),
  l('grave', 'Rest in Profit', 'Gone, but the fees live on.'),
  l('bubble', 'The Bubble', 'It only ever went up.'),
  l('binned', 'Binned', 'Right in. Nice throw.'),
  l('trapdoor', 'Trapdoor', 'The floor was a suggestion.', 'first_match'),
  l('bear', 'Bear Market', 'It has been asleep for a while.', 'bank_5k'),
  l('melt', 'Meltdown', 'Too hot to hold.', 'blitz_win'),
  l('quicksand', 'Sinking Fund', 'Struggling makes it faster.', 'historical_match'),
  l('gameover', 'Game Over', 'Continue? The clock is running.', 'comeback'),
  l('sharks', 'Shark Tank', 'They smelled the leverage.', 'chest'),
  l('train', 'Wrong Side of the Trade', 'That light was not the end of the tunnel.', 'chest'),
  l('tornado', 'Blown Account', 'And there it goes.', 'chest'),
  l('kraken', 'Dragged Under', 'Something down there wanted your position.', 'chest'),
];

/** What everyone starts with, and what a player falls back to when an item is taken away. */
export const DEFAULT_FINISH = { win: 'spotlight', loss: 'rain' } as const;
/** The pair a player has chosen (ids, without the kind). */
export type FinishPair = { win: string; loss: string };

const byKey = new Map(FINISHES.map((f) => [`${f.kind}:${f.id}`, f]));
export const finishDef = (kind: FinishKind, id: string | undefined): FinishDef | undefined => byKey.get(`${kind}:${id}`);
export const finishKey = (f: FinishDef) => `${f.kind}:${f.id}`;
export const isFinishKey = (key: string) => byKey.has(key);

const how = (id: string | null) => { if (id === 'chest') return 'Found in chests.'; const a = ACHIEVEMENTS.find((x) => x.id === id); return a ? `${a.name}: ${a.description}` : 'Everyone has it.'; };
export const finishHow = (f: FinishDef) => how(f.unlock);
export const FINISH_ITEMS: CosmeticItem[] = FINISHES.map((f) => ({ key: finishKey(f), kind: f.kind, name: f.name, how: how(f.unlock), ...(f.unlock ? {} : { free: true }), ...(DEFAULT_FINISH[f.kind] === f.id ? { fallback: true } : {}) }));

/** Items that come with these achievements. */
export const finishesFor = (achievements: Record<string, unknown>) => FINISHES.filter((f) => f.unlock && achievements[f.unlock]).map(finishKey);

/** A pair from a client or an old save: known ids only, owned ones only, the starting ones otherwise. */
export function cleanFinish(raw: unknown, owns: (key: string) => boolean): FinishPair {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = (kind: FinishKind) => { const id = r[kind]; return typeof id === 'string' && isFinishKey(`${kind}:${id}`) && owns(`${kind}:${id}`) ? id : DEFAULT_FINISH[kind]; };
  return { win: pick('win'), loss: pick('loss') };
}

/** A steady choice for a simulated opponent, from its name. */
export function finishForName(name: string): FinishPair {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
  const of = (kind: FinishKind, n: number) => { const all = FINISHES.filter((f) => f.kind === kind); return all[n % all.length].id; };
  return { win: of('win', h), loss: of('loss', h >>> 5) };
}
