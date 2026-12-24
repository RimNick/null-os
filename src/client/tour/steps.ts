import { BOSSES } from '../../core/boss/bosses';
import { COURSE } from '../academy/course';
import { TRACK_LEVELS } from '../state/progression';
import type { MobileTab } from '../mobile/Mobile';
import type { NavTarget } from '../screens/TopNav';

/**
 * The guided tour's stops, in menu order. `at` lists what to light up on the page: the first selector that is on screen
 * wins, so a page with two states (with or without a clan) gets one entry for each. `tint` is the colour of that tab's own scene.
 */
export type TourStep<T extends string = string> = { id: string; /** None for the welcome card. */ tab?: T; label: string; title: string; body: string; at: string[]; tint: string };

const GREEN = 'var(--null-green)', GOLD = 'var(--gold)', VIOLET = 'var(--amethyst)', AMBER = 'var(--ember)', ICE = 'var(--historical)', RED = '#e5727f';

const WELCOME = { id: 'welcome', label: '', title: 'Welcome to NULL', body: 'Trade against others with paper money and climb the ranks. Take a quick look around first and see what every tab is for.', at: [], tint: GREEN };
const READY = { id: 'ready', label: 'Play', title: 'Ready for your first match?', body: 'Bots is the place to start. It begins at once and nothing is at stake, so try anything you like.', tint: ICE };

export const PC_TOUR: TourStep<NavTarget>[] = [
  WELCOME,
  { id: 'modes', tab: 'play', label: 'Play', title: 'Pick a match', body: 'Each tile is a different way to play. Ranked moves your rank, Casual has a surprise in every match, and in Winner Takes All first place takes the pot.', at: ['.play-modes'], tint: GREEN },
  { id: 'party', tab: 'play', label: 'Play', title: 'You and your party', body: 'You stand in the middle. The empty places are for friends. Press Invite, and the format grows to fit your team.', at: ['.play-cards'], tint: GREEN },
  { id: 'season', tab: 'season', label: 'Season', title: 'Play to unlock', body: `Matches and challenges give XP. The track has ${TRACK_LEVELS} levels of banners, titles and badges, and all of it is free.`, at: ['.season-rail-wrap'], tint: GOLD },
  { id: 'clans', tab: 'clans', label: 'Clans', title: 'Raise a banner', body: 'Found a clan, design its crest and level it up with every ranked match. Clan War is a week-long fight for the bigger profit.', at: ['.wr-stage', '.clan-banner'], tint: GREEN },
  { id: 'bosses', tab: 'bosses', label: 'Boss Battles', title: `${BOSSES.length} bosses to beat`, body: 'Every boss bends the market its own way and has its own rules to win. Beat one and its trophy is yours.', at: ['.bs-dock-in'], tint: RED },
  { id: 'personal', tab: 'personal', label: 'Personal Trading', title: 'Trade alone', body: 'Your own desk, with no opponents and nothing at stake. Pause whenever you like. Every session is saved in your journal.', at: ['.dk-main'], tint: ICE },
  { id: 'workshop', tab: 'workshop', label: 'Workshop', title: 'Build a trading bot', body: 'Choose what it buys and how greedy it is, then test it here. Your bot can trade for you in Casual and bot matches, never in Ranked.', at: ['.bot-kinds.big', '.ws-side'], tint: AMBER },
  { id: 'academy', tab: 'academy', label: 'Academy', title: 'Learn on the way up', body: `${COURSE.length} short lessons, from reading a candle to your own trading plan. You unlock new looks for your avatar as you climb.`, at: ['.cl-map', '.ac-body'], tint: VIOLET },
  { id: 'profile', tab: 'profile', label: 'Profile', title: 'This is you', body: 'Your rank, your Seasonal Bank and your best moments, with every match you have played.', at: ['.hf-you'], tint: GOLD },
  { id: 'collection', tab: 'collection', label: 'Collection', title: 'Make it yours', body: 'Change your avatar, your banner, and the scene that plays when you win or lose. Everything here is earned by playing.', at: ['.lo .stage', '.av-stage'], tint: VIOLET },
  { id: 'loot', tab: 'loot', label: 'Loot', title: 'A chest every day', body: 'Come back each day for a free chest, and spin the wheel after a match for another. Chests hold looks only, never an advantage.', at: ['.loot-card.daily', '.loot-side'], tint: GOLD },
  { id: 'settings', tab: 'settings', label: 'Settings', title: 'Set it up your way', body: 'Sound, colours, effects and your account. You can start this tour again from here too.', at: ['.set-nav'], tint: GREEN },
  { ...READY, tab: 'play', at: ['[data-testid="queue-bots"]'] },
];

export const PHONE_TOUR: TourStep<MobileTab>[] = [
  WELCOME,
  { id: 'modes', tab: 'play', label: 'Play', title: 'Pick a match', body: 'Each tile is a different way to play. Ranked moves your rank. Casual has a surprise in every match.', at: ['.mp-modes'], tint: GREEN },
  { id: 'academy', tab: 'learn', label: 'Learn', title: 'Learn the basics', body: `${COURSE.length} short lessons, from reading a candle to your own trading plan.`, at: ['.ml-list'], tint: VIOLET },
  { id: 'season', tab: 'season', label: 'Season', title: 'Play to unlock', body: `Matches and challenges give XP for ${TRACK_LEVELS} levels of free rewards.`, at: ['.ms-hero'], tint: GOLD },
  { id: 'loot', tab: 'loot', label: 'Loot', title: 'A chest every day', body: 'Come back each day for a free chest, and spin the wheel after a match for another.', at: ['.loot-card.daily'], tint: GOLD },
  { id: 'profile', tab: 'profile', label: 'Profile', title: 'This is you', body: 'Your rank and your results. Change your avatar and your win and loss animations here.', at: ['.ph'], tint: GOLD },
  { id: 'settings', tab: 'more', label: 'More', title: 'Set it up your way', body: 'Your name, sound and account. You can start this tour again from here too.', at: ['.mo-name'], tint: GREEN },
  { ...READY, tab: 'play', at: ['[data-testid="m-bots"]'] },
];

/** Leaves out the tabs the NULL team has switched off. The phone calls the Academy tab "learn". */
export const openSteps = <T extends string>(steps: TourStep<T>[], off: string[]): TourStep<T>[] =>
  steps.filter((s) => !s.tab || !off.includes(s.tab === 'learn' ? 'academy' : s.tab));
