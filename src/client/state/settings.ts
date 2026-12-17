import { load, save } from '../storage';
import type { MatchLengthPreset } from '../../core/config';

export type DisplayMode = 'focus' | 'essential' | 'advanced';
export type Theme = 'null' | 'neon' | 'dark' | 'colorblind';
export const THEMES: Array<{ id: Theme; label: string; note: string }> = [
  { id: 'null', label: 'NULL (default)', note: 'Approved palette: signature green on dark green-black.' },
  { id: 'neon', label: 'Neon', note: 'Brighter, higher-contrast accents on near-black.' },
  { id: 'dark', label: 'Dark (OLED)', note: 'Pure black surfaces, softer accents.' },
  { id: 'colorblind', label: 'Colourblind-safe', note: 'Blue for up and buy, orange for down and sell.' },
];
export type Settings = {
  version: 1;
  reducedMotion: 'system' | 'on' | 'off';
  uiScale: number;
  displayMode: DisplayMode;
  matchLength: MatchLengthPreset;
  masterVolume: number;
  wireVolume: number;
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
};

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  reducedMotion: 'system',
  uiScale: 1,
  displayMode: 'essential',
  matchLength: 'standard',
  masterVolume: 0.8,
  wireVolume: 0.5,
  hasLaunchedBefore: false,
  marketSource: 'synthetic',
  historicalPackId: null,
  historicalMaxAssets: 150,
  theme: 'null',
  chartStyle: 'candles',
  favorites: ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE'],
  shortcuts: true,
  sfx: true,
  advancedTrade: false,
  walkthroughDone: false,
};

const KEY = 'null.settings.v1';
export const loadSettings = () => load<Settings>(KEY, DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => save(KEY, s);

export function prefersReducedMotion(s: Settings) {
  if (s.reducedMotion === 'on') return true;
  if (s.reducedMotion === 'off') return false;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
