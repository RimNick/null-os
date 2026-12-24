import { useSyncExternalStore } from 'react';
import { clipsOf, rankClips, type ReplayClip } from '../../core/scoring/replay';
import type { MatchResult } from '../../core/match/match';
import { load, remove, save } from '../storage';

/** The best trades kept on this device, best first. About 20 KB each; see KEEP. */
const KEY = 'null.replays.v1';
const read = (): ReplayClip[] => { const l = load<{ clips: ReplayClip[] }>(KEY, { clips: [] }).clips; return Array.isArray(l) ? l.filter((c) => c?.v === 1 && Array.isArray(c.bars) && c.fills?.length > 0) : []; };
let clips: ReplayClip[] | null = null;
const listeners = new Set<() => void>();
const get = () => (clips ??= read());
function set(next: ReplayClip[]) { clips = next; if (next.length) save(KEY, { clips: next }); else remove(KEY); listeners.forEach((l) => l()); }

export const useReplays = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, get);
/** Adds a finished match's best trades and returns its very best, for the results screen. Never in the way of the results. */
export function keepReplays(m: Parameters<typeof clipsOf>[0], r: MatchResult): ReplayClip | null {
  try {
    const fresh = clipsOf(m, r, new Date().toISOString());
    if (fresh.length) set(rankClips([...get(), ...fresh]));
    return fresh[0] ?? null;
  } catch { return null; }
}
export const removeReplay = (id: string) => set(get().filter((c) => c.id !== id));
export const clearReplays = () => set([]);
