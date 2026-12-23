import type { AudioEvent } from '../audio/hooks';
import type { TwistId, TwistRarity } from '../../core/match/twists';

/** The sound of the roll landing: the rarer, the bigger. */
export const LANDING: Record<TwistRarity, AudioEvent> = { common: 'moment.lead', uncommon: 'moment.lead', rare: 'moment.streak', epic: 'cosmetic.unlock', legendary: 'moment.rank_up', mythic: 'results.promotion' };

/** Sounds inside each intro: seconds after the landing, in order, timed to what is seen in scenes.ts and party.ts. */
export const CUES: Record<TwistId, Array<[number, AudioEvent]>> = {
  double_trouble: [[0.8, 'ui.panel.open'], [1.68, 'moment.high']],
  rollercoaster: [[1.2, 'ui.panel.open']],
  breaking_news: [[0.55, 'wire.headline'], [1.3, 'wire.headline'], [2.05, 'wire.headline']],
  happy_hour: [[0.85, 'ui.toggle.on'], [1.7, 'trade.exit.emerald']],
  moon_season: [[1.4, 'moment.high']],
  crash_course: [[0.55, 'moment.stop'], [1.45, 'moment.rank_down']],
  fake_news: [[0.35, 'ui.error'], [1.55, 'order.rejected']],
  bull_run: [[0.9, 'moment.streak']],
  boost_party: [[1.6, 'moment.streak']],
  falling_sky: [[0.3, 'moment.stop'], [0.8, 'ui.panel.open'], [1.5, 'moment.stop']],
  whale_wars: [[1.2, 'wire.big']],
  meme_mania: [[1.2, 'moment.high']],
  black_swan: [[1.8, 'wire.big']],
  supernova: [[2.4, 'moment.high']],
  moonshot: [[1.0, 'match.live.start'], [3.0, 'moment.rank_down']],
  last_minute: [[1.25, 'match.final_minute'], [2.1, 'match.countdown'], [2.6, 'match.countdown']],
  popcorn: [[0.6, 'ui.toggle.on'], [0.85, 'ui.toggle.off'], [1.1, 'ui.toggle.on'], [1.35, 'ui.toggle.off'], [1.6, 'ui.toggle.on']],
  disco_fever: [[0.6, 'match.countdown'], [1.2, 'match.countdown'], [1.8, 'match.countdown'], [2.4, 'match.countdown']],
  musical_chairs: [[1.95, 'order.cancelled'], [2.45, 'moment.stop']],
  robin_hood: [[0.72, 'trade.entry'], [1.05, 'trade.exit.gold'], [1.7, 'moment.target']],
  coin_flip: [[0.45, 'trade.entry'], [2.15, 'order.filled']],
  tug_of_war: [[0.4, 'match.countdown'], [2.45, 'moment.high']],
  zombie_coin: [[0.7, 'wire.big'], [2.95, 'moment.streak']],
  rug_pull: [[1.15, 'ui.error'], [1.7, 'moment.rank_down']],
  pinata: [[0.7, 'order.filled'], [1.2, 'order.filled'], [1.65, 'order.filled'], [2.15, 'trade.exit.gold']],
  twin_rockets: [[0, 'match.countdown'], [0.38, 'match.countdown'], [0.77, 'match.countdown'], [1.15, 'match.live.start'], [2.65, 'moment.stop'], [3.7, 'moment.target']],
  one_in_a_million: [[1.95, 'match.countdown'], [2.35, 'ui.panel.open'], [3.2, 'moment.high'], [4.35, 'profile.level_up'], [4.8, 'trade.exit.gold']],
};
