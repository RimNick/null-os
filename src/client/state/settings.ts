import { load, save } from '../storage';
import type { MatchLengthPreset } from '../../core/config';

export type DisplayMode = 'focus' | 'essential' | 'advanced';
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
};

const KEY = 'null.settings.v1';
export const loadSettings = () => load<Settings>(KEY, DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => save(KEY, s);

export function prefersReducedMotion(s: Settings) {
  if (s.reducedMotion === 'on') return true;
  if (s.reducedMotion === 'off') return false;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
