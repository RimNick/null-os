import { useEffect, useSyncExternalStore } from 'react';
import type { ClanList, ClanSort, ClanView } from '../../core/clans/online';
import { loadSession, online } from './online';

/**
 * Online clans for the screens: your clan as the server last told it, and the calls to change it.
 * `mine` is undefined until the server has answered, and null when it says you are in no clan.
 */
export type ClanNet = { account: string | null; mine: ClanView | null | undefined; error: string | null };
let snap: ClanNet = { account: null, mine: undefined, error: null };
const listeners = new Set<() => void>();
const set = (p: Partial<ClanNet>) => { snap = { ...snap, ...p }; for (const l of listeners) l(); };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const base = online.base();
  if (!base) throw new Error('Set a server address in Settings, Online.');
  const token = loadSession(base)?.token;
  let r: Response;
  try { r = await fetch(`${base}/api/clans${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Could not reach the NULL server. Check your connection.'); }
  const j = await r.json().catch(() => null) as (T & { error?: string }) | null;
  if (r.ok && j) return j;
  throw new Error(j?.error && j.error !== 'Not found.' ? j.error : 'This server is an older version without online clans.');
}
let turn = 0, busy = 0;
/** Keeps an answer only if the same account is still signed in when it arrives, and nothing was asked after it: an old look must not undo a leave. */
async function mineFrom(path: string, body?: unknown) {
  const who = online.getSnapshot().account?.token ?? null, mine = ++turn;
  const j = await call<{ clan: ClanView | null }>(path, body);
  if (mine === turn && who === (online.getSnapshot().account?.token ?? null)) set({ account: who, mine: j.clan, error: null });
  return j.clan;
}
export const clanNet = {
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  get: () => snap,
  /** Ask again. The last answer stays when the server can't be reached. */
  async refresh() {
    const who = online.getSnapshot().account?.token ?? null;
    if (who !== snap.account) set({ account: who, mine: undefined, error: null });
    if (!who || busy) return;
    try { await mineFrom('/mine'); } catch (e) { set({ error: (e as Error).message }); }
  },
  async act(what: 'create' | 'join' | 'leave' | 'edit' | 'kick' | 'role', body: Record<string, unknown> = {}) { busy++; try { return await mineFrom(`/${what}`, body); } finally { busy--; } },
  list: (sort: ClanSort, q: string) => call<ClanList>(`?sort=${sort}&q=${encodeURIComponent(q)}`),
  view: async (id: string) => (await call<{ clan: ClanView }>(`/view?id=${encodeURIComponent(id)}`)).clan,
};
/** Your online clan. `every`: ask again this often while the screen is open. */
export function useClanNet(every?: number): ClanNet {
  useEffect(() => {
    if (!every) return;
    void clanNet.refresh();
    const t = setInterval(() => { if (!document.hidden) void clanNet.refresh(); }, every);
    return () => clearInterval(t);
  }, [every]);
  return useSyncExternalStore(clanNet.subscribe, clanNet.get);
}
