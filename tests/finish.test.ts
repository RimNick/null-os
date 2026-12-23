import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanFinish, DEFAULT_FINISH, FINISH_ITEMS, FINISHES, finishDef, finishesFor, finishForName, finishKey } from '../src/core/cosmetics/finish-items';
import { ACHIEVEMENTS } from '../src/core/cosmetics/items';
import { COSMETICS } from '../src/core/cosmetics/catalog';
import { matchConfigFor } from '../src/core/config';
import { FORMATS, LocalMatch, type MatchFormat } from '../src/core/match/match';
import { beats, moneyAt, tallyOf } from '../src/client/finish/tally';
import { hasScene } from '../src/client/finish/scenes';
import { collectUnlocks } from '../src/client/state/avatar';
import { myFinish, owns, wearOnlyOwned, withFinish } from '../src/client/state/cosmetics';
import { DEFAULT_PROFILE, type Profile } from '../src/client/state/profile';
import { NetClient } from '../src/client/net/connection';
import type { ServerMsg } from '../src/core/net/protocol';
import { startServer } from '../server/index';

const fresh = (): Profile => structuredClone(DEFAULT_PROFILE);
const play = (format: MatchFormat) => {
  const m = new LocalMatch({ seed: `finish-${format}`, format, mode: 'ranked', config: matchConfigFor('quick'), playerName: 'Me', marketSource: { kind: 'synthetic' } });
  m.skipPrep();
  while (m.phase !== 'settled') m.update(1000);
  return m.settle();
};

describe('win and loss animations (0.3.38)', () => {
  it('has a drawing and a real achievement for every item, with free ones and one fallback of each kind', () => {
    expect(new Set(FINISHES.map(finishKey)).size).toBe(FINISHES.length);
    for (const f of FINISHES) {
      expect(hasScene(f.kind, f.id), finishKey(f)).toBe(true);
      if (f.unlock && f.unlock !== 'chest') expect(ACHIEVEMENTS.some((a) => a.id === f.unlock), f.unlock).toBe(true);
    }
    for (const kind of ['win', 'loss'] as const) {
      expect(FINISHES.filter((f) => f.kind === kind && !f.unlock).length).toBeGreaterThanOrEqual(4);
      expect(FINISH_ITEMS.filter((i) => i.kind === kind && i.fallback).map((i) => i.key)).toEqual([`${kind}:${DEFAULT_FINISH[kind]}`]);
    }
    // In the shared list, so the admin panel can give and take them.
    expect(FINISH_ITEMS.every((i) => COSMETICS.some((c) => c.key === i.key))).toBe(true);
  });

  it('unlocks with achievements and keeps the unlock', () => {
    const p = fresh();
    expect(owns(p, 'win:spotlight', null)).toBe(true);
    expect(owns(p, 'win:crown', null)).toBe(false);
    p.achievements = { ...p.achievements, top_lobby: new Date(0).toISOString() };
    expect(finishesFor(p.achievements)).toContain('win:crown');
    const { profile, fresh: got } = collectUnlocks(p);
    expect(got).toContain('win:crown');
    expect(owns({ ...profile, achievements: {} }, 'win:crown', null)).toBe(true);
  });

  it('never plays an animation the player does not own', () => {
    expect(cleanFinish({ win: 'crown', loss: 'nope' }, () => false)).toEqual(DEFAULT_FINISH);
    expect(cleanFinish('junk', () => true)).toEqual(DEFAULT_FINISH);
    const p = withFinish({ ...fresh(), earnedItems: ['win:crown'] }, 'win', 'crown');
    expect(myFinish(p).win).toBe('crown');
    expect(myFinish(wearOnlyOwned(p, { earned: [], granted: [], blocked: ['win:crown'] })).win).toBe('spotlight');
  });

  it('gives simulated opponents a steady choice', () => {
    expect(finishForName('Buylo Ren')).toEqual(finishForName('Buylo Ren'));
    const f = finishForName('Someone New');
    expect(finishDef('win', f.win) && finishDef('loss', f.loss)).toBeTruthy();
  });
});

describe('the final tally (0.3.38)', () => {
  it.each(Object.keys(FORMATS) as MatchFormat[])('%s: every count ends on the settled total, last place first', (format) => {
    const r = play(format), t = tallyOf(r), { settle, end } = beats(t.order);
    const lines = t.groups.flatMap((g) => g.lines);
    expect(lines).toHaveLength(r.competitors.length);
    for (const l of lines) {
      const c = r.competitors.find((x) => x.id === l.id)!;
      expect(l.final).toBe(c.metrics.finalEquity);
      expect(l.start + l.won - l.lost).toBeCloseTo(l.final, 6);
    }
    const places = t.order.map((k) => t.groups.find((g) => g.key === k)!.place);
    expect(places).toEqual([...places].sort((a, b) => b - a));
    expect(places.at(-1)).toBe(1);
    for (const g of t.groups) {
      const at = settle.find((s) => s.key === g.key)!.at;
      if (g.name) expect(g.place).toBe(r.teams.find((x) => x.name === g.name)!.placement);
      for (const [i, l] of g.lines.entries()) { expect(moneyAt(l, 0, i, at)).toBe(l.start); expect(moneyAt(l, end, i, at)).toBe(l.final); }
    }
    expect(end).toBeLessThan(13);
  });
});

describe('animations online (0.3.38)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => { srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-finish-')), QUEUE_WAIT_SECONDS: '0.3', ACCEPT_SECONDS: '3', TIME_SCALE: '8', SEASON_ID: 's0', ACCOUNTS: 'optional' }, () => {}); });
  afterAll(async () => { await srv?.close(); });
  const until = async (cond: () => boolean) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > 8000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)); } };

  it('saves the choice, sends it to the other player with the result, and takes back a blocked one', async () => {
    const results: Record<string, ServerMsg & { t: 'result' }> = {}, seats = new Set<string>();
    const make = (name: string) => { const n = new NetClient(`ws://127.0.0.1:${srv.port}/ws`, { name, rank: 'Silver' }); n.on('matchFound', (m) => n.send({ t: 'accept', matchId: m.matchId })); n.on('matchStart', () => seats.add(name)); n.on('result', (m) => { results[name] = m; }); n.connect(); return n; };
    const a = make('Ada'), b = make('Bea');
    await until(() => a.online && b.online);
    const rec = (name: string) => srv.hub.store.all().find((p) => p.name === name)!;
    const avatar = 'a1.nope.<script>';
    a.send({ t: 'avatar', avatar, earned: ['win:crown'], finish: { win: 'crown', loss: 'lights' } });
    b.send({ t: 'avatar', avatar, earned: [], finish: { win: 'vault', loss: 'dust' } }); // the vault was never earned
    await until(() => !!rec('Ada').finish && !!rec('Bea').finish);
    expect(rec('Ada').finish).toEqual({ win: 'crown', loss: 'lights' });
    expect(rec('Bea').finish).toEqual({ win: 'spotlight', loss: 'dust' });
    for (const n of [a, b]) n.send({ t: 'queue', format: 'solo', preset: 'quick' });
    await until(() => seats.size === 2);
    a.send({ t: 'leave' }); await until(() => !!results.Ada);
    b.send({ t: 'leave' }); await until(() => !!results.Bea);
    expect(results.Bea.result.competitors.find((c) => c.name === 'Ada')!.finish).toEqual({ win: 'crown', loss: 'lights' });
    srv.hub.store.changeItems(rec('Ada').id, 'block', ['win:crown']); srv.hub.cosmeticsChanged(rec('Ada').id);
    expect(rec('Ada').finish!.win).toBe('spotlight');
    a.disconnect(); b.disconnect();
  }, 20_000);
});
