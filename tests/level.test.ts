import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { NetClient } from '../src/client/net/connection';
import { crestPixels } from '../src/client/art/levelCrest';
import { addXp, applyPersonalXp, DEFAULT_PROFILE, levelOf, rolloverSeason, totalXp, type Profile } from '../src/client/state/profile';
import { metricsOf } from '../src/client/state/avatar';
import { earnedHere } from '../src/client/state/cosmetics';
import { applyOp, snapshotOf, type LocalState } from '../src/client/state/remote';
import { DEFAULT_ACADEMY } from '../src/client/state/academy';
import { current } from '../src/client/state/challenges';
import { decodeAvatar, DEFAULT_AVATAR, renderAvatar } from '../src/core/avatar/avatar';
import { LEVEL_BORDERS } from '../src/core/avatar/borders';
import { avatarCodeFor } from '../src/core/avatar/looks';
import { unlockedBy } from '../src/core/cosmetics/avatar-items';
import { cosmetic } from '../src/core/cosmetics/catalog';
import { crestAt, CRESTS, LEVEL_FRAMES, LEVEL_REWARDS, LEVEL_RULES, levelCost, levelStart, playerLevel, rewardsBetween } from '../src/core/cosmetics/level';
import { matchXp, matchXpParts, XP_PER_LEVEL } from '../src/core/cosmetics/progression';
import { AVATAR_UNLOCKS } from '../src/core/cosmetics/avatar-items';
import { checkOp, cleanSnapshot, opNeeds } from '../src/core/remote/remote';

const at = (xp: number): Profile => ({ ...DEFAULT_PROFILE, totalXp: xp });

describe('player level', () => {
  it('starts at 1, costs more each level up to a cap, and never ends', () => {
    expect(playerLevel(0)).toEqual({ level: 1, into: 0, need: 250 });
    expect(playerLevel(NaN).level).toBe(1); expect(playerLevel(-5).level).toBe(1);
    let sum = 0;
    for (let l = 1; l < 300; l++) {
      expect(levelStart(l)).toBe(sum);
      expect(playerLevel(sum)).toEqual({ level: l, into: 0, need: levelCost(l) });
      expect(playerLevel(sum + levelCost(l) - 1)).toEqual({ level: l, into: levelCost(l) - 1, need: levelCost(l) });
      expect(levelCost(l + 1)).toBeGreaterThanOrEqual(levelCost(l));
      sum += levelCost(l);
    }
    expect(levelCost(500)).toBe(LEVEL_RULES.most);
  });
  it('says what a match gave, and the parts add up', () => {
    const win = { personal: false, placement: 1, competitors: 8, victory: true, netReturn: 0.03 };
    expect(matchXpParts(win)).toEqual([{ label: 'Match', xp: 120 }, { label: 'Place', xp: 80 }, { label: 'Win', xp: 60 }, { label: 'Profit', xp: 36 }]);
    expect(matchXp(win)).toBe(296);
    expect(matchXpParts({ ...win, placement: 8, victory: false, netReturn: -0.2 })).toEqual([{ label: 'Match', xp: 120 }]);
  });
  it('gives season and player XP together, and only the season starts again', () => {
    let p = applyPersonalXp(addXp(DEFAULT_PROFILE, 5000));
    expect([p.season.xp, totalXp(p)]).toEqual([5040, 5040]);
    const level = levelOf(p).level;
    p = rolloverSeason(p, '2027-04-01T00:00:00.000Z');
    expect(p.season.xp ?? 0).toBe(0); expect(levelOf(p).level).toBe(level);
  });
  it('starts older profiles from what they had earned', () => {
    const past = { seasonId: 's0', seasonName: 'Season 0', endedAt: '', matches: 5, wins: 1, lpNet: 0, bank: 0, bestReturn: null, level: 4, rankLabel: '', badge: null };
    expect(totalXp({ ...DEFAULT_PROFILE, season: { ...DEFAULT_PROFILE.season, xp: 700 }, pastSeasons: [past] })).toBe(700 + 4 * XP_PER_LEVEL);
  });
  it('every reward exists and unlocks at its level, not before', () => {
    for (const r of LEVEL_REWARDS) {
      expect(cosmetic(r.key)?.name, r.key).toBe(r.name);
      for (const [xp, want] of [[levelStart(r.level) - 1, false], [levelStart(r.level), true]] as const) {
        const p = at(xp);
        expect(r.key.startsWith('title:') ? earnedHere(p, r.key) : unlockedBy(metricsOf(p)).includes(r.key), `${r.key} at ${xp}`).toBe(want);
      }
    }
    for (const f of LEVEL_FRAMES) expect(AVATAR_UNLOCKS.get(`avatar.frame:${f.id}`)).toEqual(['playerLevel', f.level]);
    expect(rewardsBetween(4, 10).map((r) => r.level)).toEqual([5, 10]); expect(rewardsBetween(5, 5)).toEqual([]);
  });
  it('has a border of its own every 25 levels up to 1000', () => {
    expect(LEVEL_BORDERS.map((b) => b.level)).toEqual(Array.from({ length: 40 }, (_, i) => (i + 1) * 25));
    expect(new Set(LEVEL_BORDERS.map((b) => b.name)).size).toBe(40);
    expect([1, 24, 25, 49, 50, 999, 1000, 4000].map((l) => crestAt(l).name)).toEqual(['Stone', 'Stone', 'Iron', 'Iron', 'Bronze', 'Paragon', 'Null', 'Null']);
    expect(new Set(CRESTS.map((_c, i) => String(crestPixels(i - 1)))).size).toBe(41);
    expect(new Set(LEVEL_BORDERS.map((b) => renderAvatar({ ...DEFAULT_AVATAR, frame: b.id }).join())).size).toBe(40);
  });
  it('never puts a level border on a made-up opponent', () => {
    for (let i = 0; i < 1500; i++) expect(decodeAvatar(avatarCodeFor(`Bot${i}x`))?.frame).not.toMatch(/^lv\d/);
  });
  it('can be set from the panel, and reaches the server within limits', () => {
    const s: LocalState = { profile: at(0), challenges: current(null, new Date()), academy: DEFAULT_ACADEMY, bosses: {}, clan: null };
    const op = checkOp({ op: 'playerLevel', level: 42 });
    expect(opNeeds(op)).toBe('0.3.69');
    const next = applyOp(s, op, []);
    expect(levelOf(next.profile)).toMatchObject({ level: 42, into: 0 });
    // The season's XP is set on its own.
    expect(levelOf(applyOp(next, { op: 'xp', xp: 9000 }, []).profile).level).toBe(42);
    expect(levelOf(applyOp(next, { op: 'reset', what: 'season' }, []).profile).level).toBe(42);
    const snap = snapshotOf(next, { version: '0.3.69', strategies: 0, personalSessions: 0 });
    expect(cleanSnapshot(snap).level).toBe(42);
    expect(cleanSnapshot({ ...snap, level: 1e9 }).level).toBe(9999);
    for (const level of ['x', 0, undefined]) expect(cleanSnapshot({ ...snap, level })).not.toHaveProperty('level');
    for (const level of [0, 1.5, 10000]) expect(() => checkOp({ op: 'playerLevel', level })).toThrow();
  });
});

describe('player level online', () => {
  it('reaches the other players in the lobby, and is left out for an older game', async () => {
    const srv = await startServer({ PORT: '0', HOST: '127.0.0.1', ACCOUNTS: 'optional', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-level-')) }, () => {});
    const a = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: 'Ana' }), b = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name: 'Ben' });
    try {
      let seen: Array<{ name: string; level?: number }> = [];
      b.on('lobby', (m) => { seen = m.players; });
      a.connect(); b.connect();
      const s: LocalState = { profile: at(levelStart(23)), challenges: current(null, new Date()), academy: DEFAULT_ACADEMY, bosses: {}, clan: null };
      await vi.waitFor(() => expect(a.online && b.online).toBe(true), 2000);
      a.send({ t: 'profile', profile: snapshotOf(s, { version: '0.3.69', strategies: 0, personalSessions: 0 }) });
      await vi.waitFor(() => expect(seen.find((p) => p.name === 'Ana')?.level).toBe(23), 2500);
      expect(seen.find((p) => p.name === 'Ben')).not.toHaveProperty('level');
    } finally { a.disconnect(); b.disconnect(); await srv.close(); }
  });
});
