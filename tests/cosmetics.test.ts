import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COSMETICS, cosmetic } from '../src/core/cosmetics/catalog';
import { changeItems, ownsItem } from '../src/core/cosmetics/ownership';
import { PlayerStore } from '../server/store';
import { DEFAULT_PROFILE } from '../src/client/state/profile';
import { badgesOf, owns, wearOnlyOwned } from '../src/client/state/cosmetics';

describe('cosmetics (0.3.32)', () => {
  it('the catalog has unique keys that match their kind, and one fallback for each worn kind', () => {
    expect(new Set(COSMETICS.map((c) => c.key)).size).toBe(COSMETICS.length);
    for (const c of COSMETICS) expect(c.key.startsWith(`${c.kind}:`)).toBe(true);
    for (const k of ['emblem', 'banner', 'pattern', 'accent', 'title', 'border']) expect(COSMETICS.filter((c) => c.kind === k && c.fallback)).toHaveLength(1);
    for (const c of COSMETICS) if (c.fallback) expect(c.free).toBe(true);
  });

  it('grants one item, a whole kind or everything', () => {
    const one = changeItems(null, 'grant', ['emblem:apex']);
    expect(ownsItem('emblem:apex', one)).toBe(true);
    expect(ownsItem('emblem:orbit', one)).toBe(false);
    const kind = changeItems(one, 'grant', ['title:*']);
    expect(ownsItem('title:duelist', kind)).toBe(true);
    expect(ownsItem('banner:ember', kind)).toBe(false);
    const all = changeItems(kind, 'grant', 'all');
    for (const c of COSMETICS) expect(ownsItem(c.key, all)).toBe(true);
  });

  it('a block is final, even when the item is earned, but never touches a fallback item', () => {
    const b = changeItems(changeItems(null, 'grant', 'all'), 'block', ['title:duelist']);
    expect(ownsItem('title:duelist', b, true)).toBe(false);
    expect(ownsItem('title:unbeaten', b)).toBe(true);
    const none = changeItems(null, 'block', 'all');
    expect(COSMETICS.filter((c) => ownsItem(c.key, none, true)).every((c) => c.fallback)).toBe(true);
  });

  it('reset goes back to what was earned, and keeps the rest of a wider grant', () => {
    const all = changeItems({ earned: ['title:duelist'], granted: [], blocked: [] }, 'grant', 'all');
    const r = changeItems(all, 'reset', ['emblem:apex']);
    expect(ownsItem('emblem:apex', r)).toBe(false);
    expect(ownsItem('emblem:orbit', r)).toBe(true);
    expect(ownsItem('banner:ember', r)).toBe(true);
    const clean = changeItems(all, 'reset', 'all');
    expect(ownsItem('title:duelist', clean)).toBe(true);
    expect(ownsItem('banner:ember', clean)).toBe(false);
    expect(() => changeItems(null, 'grant', ['emblem:nope'])).toThrow(/Unknown item/);
    expect(() => changeItems(null, 'grant', ['nope:*'])).toThrow(/Unknown item/);
  });

  it('the server store records earned items once and ignores unknown ones', () => {
    const s = new PlayerStore(mkdtempSync(join(tmpdir(), 'null-cos-')), 's0');
    const id = s.createForAccount('Tester').id;
    expect(s.markEarned(id, ['title:duelist', 'nope:x'])).toBe(true);
    expect(s.markEarned(id, ['title:duelist'])).toBe(false);
    expect(s.cosmeticsOf(id).earned).toEqual(['title:duelist']);
    s.changeItems(id, 'block', ['title:duelist']);
    expect(ownsItem('title:duelist', s.cosmeticsOf(id))).toBe(false);
    s.flush();
  });

  it('the profile takes off what it no longer owns and shows badges the team gave', () => {
    const p = { ...DEFAULT_PROFILE, emblem: 'apex' as const, achievements: { gold_trade: 'x' }, accent: 'sunset' as const, border: 'Gold' as const };
    const c = changeItems(changeItems(null, 'block', ['emblem:apex']), 'grant', ['border:Gold', 'badge:s0_lvl30']);
    const w = wearOnlyOwned(p, c);
    expect(w).toMatchObject({ emblem: 'twin-slash', accent: 'default', border: 'Gold' });
    expect(wearOnlyOwned(w, c)).toBe(w);
    expect(owns(p, 'emblem:apex', null)).toBe(true);
    expect(badgesOf(p, ['s0_lvl10', 's0_lvl30'], c)).toEqual(['s0_lvl30']);
    expect(cosmetic('emblem:apex')!.how).toContain('Golden Execution');
  });
});
