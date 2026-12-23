import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeAvatar, DEFAULT_AVATAR, DYES, encodeAvatar, PART_SLOTS, PARTS, renderAvatar, SKINS } from '../src/core/avatar/avatar';
import { avatarCodeFor, randomAvatar, RIVALS } from '../src/core/avatar/looks';
import { unlockText } from '../src/core/avatar/unlocks';
import { AVATAR_ITEMS, AVATAR_UNLOCKS, cleanAvatar, itemsIn, serverOnly, unlockedBy, withoutIcons } from '../src/core/cosmetics/avatar-items';
import { createRng } from '../src/core/rng';
import { matchConfigFor } from '../src/core/config';
import { LocalMatch } from '../src/core/match/match';
import { collectUnlocks, metricsOf, myAvatar, nextGoals, progressOf } from '../src/client/state/avatar';
import { owns, wearOnlyOwned } from '../src/client/state/cosmetics';
import { applyOp, type LocalState } from '../src/client/state/remote';
import { DEFAULT_PROFILE, type Profile } from '../src/client/state/profile';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { PlayerStore } from '../server/store';
import { startServer } from '../server/index';

const fresh = (): Profile => structuredClone(DEFAULT_PROFILE);
const blockedAll = { earned: [], granted: [], blocked: ['avatar.hat:crown'] };

describe('avatar catalogue (0.3.34)', () => {
  it('has unique keys, safe ids, a name and a task for every locked item, and one free fallback per kind', () => {
    const keys = AVATAR_ITEMS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeGreaterThan(400);
    for (const i of AVATAR_ITEMS) {
      expect(i.key).toMatch(/^avatar\.[a-zA-Z]+:[a-z0-9-]+$/);
      expect(i.name.length).toBeGreaterThan(1);
      const u = AVATAR_UNLOCKS.get(i.key);
      if (u) expect(unlockText(u).length).toBeGreaterThan(3); else expect(i.free).toBe(true);
    }
    for (const kind of new Set(AVATAR_ITEMS.map((i) => i.kind))) expect(AVATAR_ITEMS.filter((i) => i.kind === kind && i.fallback && i.free)).toHaveLength(1);
  });

  it('has plenty of free items and starts new players on a look they own', () => {
    expect(AVATAR_ITEMS.filter((i) => i.free).length).toBeGreaterThan(120);
    expect(itemsIn(DEFAULT_AVATAR).every((k) => owns(fresh(), k, null))).toBe(true);
  });

  it('draws every part without a missing colour', () => {
    const ok = (c: string) => c === '' || /^#[0-9a-f]{6}$/i.test(c) || /^rgb/.test(c);
    for (const slot of PART_SLOTS) for (const p of PARTS[slot]) {
      const px = renderAvatar({ ...DEFAULT_AVATAR, [slot]: p.id });
      expect(px).toHaveLength(1600);
      expect(px.every((c) => !c || ok(c)), `${slot}:${p.id}`).toBe(true);
    }
    expect(SKINS.length + DYES.length).toBeGreaterThan(60);
  });

  it('round-trips look codes and refuses broken ones', () => {
    for (const a of Object.values(RIVALS)) expect(decodeAvatar(encodeAvatar(a))).toEqual(a);
    for (const bad of [null, 5, '', 'a1', '<img src=x>', 'a1.'.repeat(400)]) expect(decodeAvatar(bad)).toBeNull();
    expect(decodeAvatar('a1.nope.<script>')).toEqual(DEFAULT_AVATAR); // parts from a newer version fall back
  });

  it('gives every simulated opponent a steady look', () => {
    expect(avatarCodeFor('Vesper')).toBe(avatarCodeFor('Vesper'));
    expect(decodeAvatar(avatarCodeFor('Someone New'))).not.toBeNull();
  });

  it('shuffles only owned items and keeps what is pinned', () => {
    const p = fresh(), rng = createRng('avatar');
    for (let i = 0; i < 200; i++) {
      const a = randomAvatar(() => rng.next(), (k) => owns(p, k, null), { hair: DEFAULT_AVATAR.hair });
      expect(a.hair).toBe(DEFAULT_AVATAR.hair);
      expect(itemsIn(a).filter((k) => !owns(p, k, null))).toEqual([]);
    }
  });
});

describe('avatar unlocks (0.3.34)', () => {
  it('records finished tasks once and keeps them after a season reset', () => {
    const p = fresh();
    p.lifetime.matches = 500; p.lifetime.wins = 200;
    const { profile, fresh: got } = collectUnlocks(p);
    expect(got.length).toBeGreaterThan(5);
    expect(collectUnlocks(profile).fresh).toEqual([]);
    const later = { ...profile, lifetime: { ...profile.lifetime, matches: 0, wins: 0 } };
    expect(got.every((k) => owns(later, k, null))).toBe(true);
  });

  it('never counts online tasks on the device', () => {
    const online = [...AVATAR_UNLOCKS].filter(([, u]) => u && (u[0] === 'online' || u[0] === 'onlineWins')).map(([k]) => k);
    expect(online.length).toBeGreaterThan(3);
    expect(online.every(serverOnly)).toBe(true);
    expect(collectUnlocks({ ...fresh(), lifetime: { ...fresh().lifetime, matches: 9999, wins: 9999 } }).fresh.filter(serverOnly)).toEqual([]);
    expect(progressOf(AVATAR_UNLOCKS.get(online[0])!, metricsOf(fresh()))).toBeNull();
    expect(unlockedBy({ onlineWins: 1e6, online: 1e6 }).sort()).toEqual(online.sort());
  });

  it('turns old player icons into the backgrounds that replaced them', () => {
    expect(withoutIcons(['emblem:apex', 'emblem:monolith', 'title:duelist'])).toEqual(['avatar.bg:apex', 'title:duelist']);
    expect(withoutIcons(['emblem:*'])).toHaveLength(4);
    for (const k of withoutIcons(['emblem:*'])) expect(AVATAR_UNLOCKS.has(k)).toBe(true);
    const p = { ...fresh(), achievements: { first_profit: 'x', gold_trade: 'x' } };
    expect(collectUnlocks(p).fresh).toEqual(expect.arrayContaining(['avatar.bg:candlecrown', 'avatar.bg:apex']));
    expect(collectUnlocks(p).fresh).not.toContain('avatar.bg:ledger');
    const dir = mkdtempSync(join(tmpdir(), 'null-icons-'));
    const old = { id: 'p1', tokenHash: 'h', name: 'Ada', createdAt: '', lastSeen: '', season: { id: 's0', bank: 0, matches: 0 }, matches: 0, cosmetics: { earned: [], granted: ['emblem:orbit'], blocked: ['emblem:ledger'] }, remote: [{ id: 'q', change: { op: 'equip', key: 'emblem:orbit' } }] };
    writeFileSync(join(dir, 'players.json'), JSON.stringify({ players: [old] }));
    const store = new PlayerStore(dir, 's0');
    expect(store.cosmeticsOf('p1')).toMatchObject({ granted: ['avatar.bg:orbiter'], blocked: ['avatar.bg:ledger'] });
    expect(store.get('p1')!.remote).toEqual([]);
  });

  it('takes off a blocked item and leaves the rest of the look alone', () => {
    const look = { ...DEFAULT_AVATAR, hat: 'crown' };
    const p: Profile = { ...fresh(), avatar: encodeAvatar(look), earnedItems: ['avatar.hat:crown'] };
    expect(owns(p, 'avatar.hat:crown', null)).toBe(true);
    const next = wearOnlyOwned(p, blockedAll);
    expect(decodeAvatar(next.avatar)).toEqual({ ...look, hat: 'none' });
    expect(cleanAvatar('junk', () => true)).toBeNull();
  });

  it('resets the avatar with the whole profile, so the account\'s saved look does not come back', () => {
    const p: Profile = { ...fresh(), avatar: encodeAvatar({ ...DEFAULT_AVATAR, hair: 'none' }), earnedItems: ['avatar.hat:crown'] };
    const s = { profile: p, challenges: {}, academy: {}, bosses: {}, clan: null } as unknown as LocalState;
    expect(applyOp(s, { op: 'reset', what: 'season' }, []).profile.avatar).toBe(p.avatar);
    const after = applyOp(s, { op: 'reset', what: 'everything' }, []).profile;
    expect(after.avatar).toBe(encodeAvatar(DEFAULT_AVATAR));
    expect(after.earnedItems).toBeUndefined();
  });

  it('carries the player\'s avatar into the match result', () => {
    const p: Profile = { ...fresh(), avatar: encodeAvatar({ ...DEFAULT_AVATAR, hair: 'none' }) };
    const m = new LocalMatch({ seed: 'av', format: 'solo', mode: 'ranked', config: matchConfigFor('quick'), playerName: 'Me', playerAvatar: myAvatar(p), marketSource: { kind: 'synthetic' } });
    expect(m.player.avatar).toBe(p.avatar);
  });
});

describe('closest unlocks (0.3.41)', () => {
  it('lists each open task once, closest first, and never one that is already met', () => {
    const p = { ...DEFAULT_PROFILE, lifetime: { ...DEFAULT_PROFILE.lifetime, matches: 49, wins: 1 } };
    const goals = nextGoals(collectUnlocks(p).profile);
    expect(goals[0].u).toEqual(['matches', 50]);
    expect(new Set(goals.map((g) => g.u.join(':'))).size).toBe(goals.length);
    expect(goals.every((g, i) => i === 0 || goals[i - 1].share >= g.share)).toBe(true);
    expect(goals.every((g) => !g.at || g.at.have < g.at.need)).toBe(true);
  });
});

describe('avatars online (0.3.34)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-avatar-')), QUEUE_WAIT_SECONDS: '0.3', ACCEPT_SECONDS: '3', TIME_SCALE: '8', SEASON_ID: 's0', ACCOUNTS: 'optional' }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  const until = async (cond: () => boolean) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > 8000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)); } };

  it('shows each player\'s saved avatar to the others, and never one they do not own', async () => {
    const looks: Record<string, ServerMsg & { t: 'matchStart' }> = {};
    const make = (name: string) => { const n = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name, rank: 'Silver' }); n.on('matchFound', (m) => n.send({ t: 'accept', matchId: m.matchId })); n.on('matchStart', (m) => { looks[name] = m; }); n.connect(); return n; };
    const a = make('Ada'), b = make('Bea');
    await until(() => a.online && b.online);
    const id = (name: string) => srv.hub.store.all().find((p) => p.name === name)!.id;
    const online = [...AVATAR_UNLOCKS].filter(([, u]) => u?.[0] === 'onlineWins').map(([k]) => k);
    const free = encodeAvatar({ ...DEFAULT_AVATAR, hair: 'none' });
    a.send({ t: 'avatar', avatar: free, earned: [] });
    b.send({ t: 'avatar', avatar: encodeAvatar({ ...DEFAULT_AVATAR, hat: 'crown' }), earned: online });
    a.send({ t: 'avatar', avatar: 'garbage', earned: 'garbage' as never });
    await until(() => !!srv.hub.store.get(id('Ada'))?.avatar && !!srv.hub.store.get(id('Bea'))?.avatar);
    expect(srv.hub.store.cosmeticsOf(id('Bea')).earned.filter((k) => online.includes(k))).toEqual([]);
    for (const n of [a, b]) n.send({ t: 'queue', format: 'solo', preset: 'quick' });
    await until(() => !!looks.Ada && !!looks.Bea);
    const seat = (name: string) => looks.Bea.seats.find((s) => s.name === name)!;
    expect(seat('Ada').avatar).toBe(free);
    expect(decodeAvatar(seat('Bea').avatar)!.hat).toBe('none');
    // The admin panel's grant makes the item wearable; blocking takes it off again.
    srv.hub.store.changeItems(id('Bea'), 'grant', ['avatar.hat:crown']); srv.hub.cosmeticsChanged(id('Bea'));
    b.send({ t: 'avatar', avatar: encodeAvatar({ ...DEFAULT_AVATAR, hat: 'crown' }) });
    await until(() => decodeAvatar(srv.hub.store.get(id('Bea'))!.avatar)!.hat === 'crown');
    srv.hub.store.changeItems(id('Bea'), 'block', ['avatar.hat:crown']); srv.hub.cosmeticsChanged(id('Bea'));
    expect(decodeAvatar(srv.hub.store.get(id('Bea'))!.avatar)!.hat).toBe('none');
    a.disconnect(); b.disconnect();
  }, 20_000);
});
