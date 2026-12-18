import { historicalAvailable } from './historical';

/**
 * REAL-HISTORY ROTATION (0.3.13). Ranked matches play real history by default. On the desktop app this keeps a small
 * stock of prepared packs (each a random window of genuine Binance prices, date hidden), fetches a new one in the
 * background when the stock runs low or every pack has been played enough, and deletes the oldest beyond the cap.
 * Browsers and the phone app have no pack store, so their local matches use the labelled practice market.
 * PROPOSED values (AGENTS.md rule 9).
 */
export const HISTORY_ROTATION = {
  /** Packs to keep on disk (each is a few hundred MB of raw data cached once, plus a small tape). */
  maxPacks: 4,
  /** A pack is "used up" after this many ranked matches; then another is fetched so windows keep changing. */
  usesPerPack: 3,
  /** Assets per background pack: enough variety, quick to download. */
  maxAssets: 80 as number | null,
  /** Shortest pack that fits every ranked preset (Blitz replays 4 market hours). */
  minSessionMinutes: 240,
};

type Uses = Record<string, { n: number; first: number }>;
const KEY = 'null.history.uses.v1';
const loadUses = (): Uses => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const saveUses = (u: Uses) => { try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* storage unavailable */ } };

let fetching: Promise<void> | null = null;
type Listener = (s: RotationState) => void;
export type RotationState = { ready: number; fetching: boolean; error: string | null };
let state: RotationState = { ready: 0, fetching: false, error: null };
const listeners = new Set<Listener>();
const set = (p: Partial<RotationState>) => { state = { ...state, ...p }; listeners.forEach((l) => l(state)); };
export const rotationState = () => state;
export const onRotation = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };

async function usablePacks(): Promise<NullPackSummary[]> {
  if (!window.nullData) return [];
  const st = await window.nullData.status();
  return st.packs.filter((p) => p.sessionMinutes >= HISTORY_ROTATION.minSessionMinutes);
}

/** 0.3.19: count the usable packs on disk without fetching anything (Personal Trading and custom lobbies use them too). */
export async function refreshHistoryReady(): Promise<number> {
  const n = (await usablePacks().catch(() => [])).length;
  if (!fetching) set({ ready: n });
  return n;
}

/** Make sure a fresh pack is on its way when the stock is low or worn out. Never throws; safe to call often. */
export function topUpHistory(): Promise<void> {
  if (!historicalAvailable() || fetching) return fetching ?? Promise.resolve();
  fetching = (async () => {
    try {
      const st = await window.nullData!.status();
      const packs = st.packs.filter((p) => p.sessionMinutes >= HISTORY_ROTATION.minSessionMinutes);
      const uses = loadUses();
      const now = Date.now();
      for (const p of packs) uses[p.id] ??= { n: 0, first: now };
      saveUses(uses);
      set({ ready: packs.length });
      const fresh = packs.filter((p) => uses[p.id].n < HISTORY_ROTATION.usesPerPack).length;
      if (st.busy || fresh >= 2 || (packs.length >= HISTORY_ROTATION.maxPacks && fresh >= 1)) return;
      set({ fetching: true, error: null });
      const r = await window.nullData!.prepare({ maxAssets: HISTORY_ROTATION.maxAssets });
      uses[r.summary.id] = { n: 0, first: Date.now() };
      // Prune: drop the most-used, oldest packs beyond the cap.
      const all = [...packs.filter((p) => p.id !== r.summary.id), r.summary];
      const extra = all.length - HISTORY_ROTATION.maxPacks;
      if (extra > 0) {
        const victims = all.filter((p) => p.id !== r.summary.id).sort((a, b) => (uses[b.id]?.n ?? 0) - (uses[a.id]?.n ?? 0) || (uses[a.id]?.first ?? 0) - (uses[b.id]?.first ?? 0)).slice(0, extra);
        for (const v of victims) { await window.nullData!.remove(v.id).catch(() => false); delete uses[v.id]; }
      }
      saveUses(uses);
      set({ ready: Math.min(all.length, HISTORY_ROTATION.maxPacks) });
    } catch (e) {
      set({ error: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+':\s*/, '') : String(e) });
    } finally {
      fetching = null;
      set({ fetching: false });
    }
  })();
  return fetching;
}

/** Pick the least-played usable pack (ties broken by the caller's random number). Null when none is ready yet. */
export async function pickHistoryPack(rand: number, minSessionMinutes = 0): Promise<string | null> {
  if (!historicalAvailable()) return null;
  const packs = (await usablePacks().catch(() => [])).filter((p) => p.sessionMinutes >= minSessionMinutes);
  if (packs.length === 0) return null;
  const uses = loadUses();
  const least = Math.min(...packs.map((p) => uses[p.id]?.n ?? 0));
  const pool = packs.filter((p) => (uses[p.id]?.n ?? 0) === least);
  return pool[Math.floor(rand * pool.length) % pool.length].id;
}

/** Count a ranked match on a pack and top the stock up if needed. */
export function markHistoryPlayed(packId: string) {
  const uses = loadUses();
  uses[packId] = { n: (uses[packId]?.n ?? 0) + 1, first: uses[packId]?.first ?? Date.now() };
  saveUses(uses);
  void topUpHistory();
}
