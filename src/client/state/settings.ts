import { load, save } from '../storage';
import { DEFAULT_CUSTOM_RULES, type CustomRules, type MatchLengthPreset } from '../../core/config';
import type { CoinSet } from '../../core/market/assets';

export type DisplayMode = 'focus' | 'essential' | 'advanced';
export type Theme = 'null' | 'neon' | 'dark' | 'colorblind';
export const THEMES: Array<{ id: Theme; label: string; note: string }> = [
  { id: 'null', label: 'NULL (default)', note: 'Signature green on dark green-black.' },
  { id: 'neon', label: 'Neon', note: 'Brighter, higher-contrast accents on near-black.' },
  { id: 'dark', label: 'Dark (OLED)', note: 'Pure black surfaces, softer accents.' },
  { id: 'colorblind', label: 'Colourblind-safe', note: 'Blue for up and buy, orange for down and sell.' },
];
export type Settings = {
  version: 1;
  reducedMotion: 'system' | 'on' | 'off';
  /** 0.3.31: how loud the celebrations are. 'calm' keeps the colours and banners but drops takeovers, coins, confetti and pulsing. Absent = full. */
  effects?: 'full' | 'calm';
  /** Mute every other player's emotes. Absent = show them. */
  muteEmotes?: boolean;
  /** PC: show "Playing NULL" on the player's Discord profile. Absent = on. */
  discordStatus?: boolean;
  /** PC: send a report when NULL crashes. Absent = off: the player decides. */
  crashReports?: boolean;
  uiScale: number;
  displayMode: DisplayMode;
  matchLength: MatchLengthPreset;
  /** Winner Takes All: the stake last picked. */
  stake?: number;
  masterVolume: number;
  wireVolume: number;
  /** Everything heard in the menus, and everything heard in a match (line-up to results). Both scale with master. Absent = 1. */
  menuVolume?: number;
  matchVolume?: number;
  hasLaunchedBefore: boolean;
  /** Market source for local matches: generated practice market or a prepared historical pack. */
  marketSource: 'synthetic' | 'historical';
  /** Prepared historical pack to play (desktop app only). */
  historicalPackId: string | null;
  /** Asset cap used when preparing a new pack (null = every eligible asset). */
  historicalMaxAssets: number | null;
  /** Visual theme (presentation only). */
  theme: Theme;
  chartStyle: 'candles' | 'line';
  /** Favourite assets (kept between matches). */
  favorites: string[];
  /** Trading keyboard shortcuts (B, S, Enter, X, /, F, 1-3, ?). */
  shortcuts: boolean;
  /** Provisional UI sound effects until commissioned audio exists. */
  sfx: boolean;
  /** Show advanced order options (limit, stop, target, attached exits) in the trade panel. */
  advancedTrade: boolean;
  /** The first-match walkthrough has been seen (or skipped). */
  walkthroughDone: boolean;
  /** The guided tour of the tabs has been taken or turned down. */
  guideDone?: boolean;
  /** 0.3.6: practice markets include stocks, forex and metals alongside crypto (synthetic local matches only). */
  multiAsset?: boolean;
  /** 0.3.6: background music on/off and its volume (scaled by master). */
  music?: boolean;
  musicVolume?: number;
  /** 0.3.6: last custom-lobby rules. */
  /** 0.3.19: `market` picks real history (default when a pack is ready) or the practice market. */
  customRules?: CustomRules & { coinSet: CoinSet; market?: 'historical' | 'practice' };
  /** 0.3.13: set once when ranked switched to real history by default (moves earlier saved 'synthetic' defaults over). */
  historyDefault?: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  reducedMotion: 'system',
  effects: 'full',
  uiScale: 1,
  displayMode: 'essential',
  matchLength: 'standard',
  masterVolume: 0.8,
  wireVolume: 0.5,
  menuVolume: 1,
  matchVolume: 1,
  hasLaunchedBefore: false,
  marketSource: 'historical',
  historicalPackId: null,
  historicalMaxAssets: 150,
  theme: 'null',
  chartStyle: 'candles',
  favorites: ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE'],
  shortcuts: true,
  sfx: true,
  advancedTrade: false,
  walkthroughDone: false,
  multiAsset: false,
  customRules: { ...DEFAULT_CUSTOM_RULES, coinSet: 'all' },
  historyDefault: true,
};

const KEY = 'null.settings.v1';
export const loadSettings = () => {
  const s = load<Settings>(KEY, DEFAULT_SETTINGS);
  // 0.3.13: ranked plays real history by default; earlier saves carried the old 'synthetic' default, so move them once.
  if (!s.historyDefault) return { ...s, marketSource: 'historical' as const, historyDefault: true };
  return s;
};
export const saveSettings = (s: Settings) => save(KEY, s);

export function prefersReducedMotion(s: Settings) {
  if (s.reducedMotion === 'on') return true;
  if (s.reducedMotion === 'off') return false;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
