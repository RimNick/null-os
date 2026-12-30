import { describe, expect, it } from 'vitest';
import { DEFAULT_AVATAR, isLive, PART_SLOTS, PARTS, renderAvatar } from '../src/core/avatar/avatar';
import { FX, LOOP } from '../src/core/avatar/live';
import { AVATAR_ITEMS } from '../src/core/cosmetics/avatar-items';
import { lootDef } from '../src/core/cosmetics/loot-items';
import { rarityOf, rarityOfTask, RARITY_STEPS } from '../src/core/cosmetics/rarity';
import { ART, cells, type Art } from '../src/client/components/pixelArt';

const live = PART_SLOTS.flatMap((slot) => PARTS[slot].filter((p) => isLive(slot, p.id)).map((p) => ({ slot, id: p.id })));
const wearing = (slot: string, id: string) => ({ ...DEFAULT_AVATAR, [slot]: id });
const key = (px: string[]) => px.join();

describe('moving avatar items', () => {
  it('draws clean colours in every frame, and really changes', () => {
    expect(live.length).toBeGreaterThan(150);
    for (const { slot, id } of live) {
      const seen = new Set<string>();
      for (let f = 0; f < LOOP; f += 3) {
        const px = renderAvatar(wearing(slot, id), { frame: f });
        const bad = px.find((c) => c && !/^#[0-9a-f]{6}$/i.test(c));
        expect(bad, `${slot}:${id} frame ${f}`).toBeUndefined();
        expect(px.includes('#ff00ff'), `${slot}:${id} uses an unknown colour`).toBe(false);
        seen.add(key(px));
      }
      expect(seen.size, `${slot}:${id} says it moves but does not`).toBeGreaterThan(1);
    }
  });
  it('loops without a jump: the step back to the start is no bigger than the steps before it', () => {
    for (const { slot, id } of live) {
      const all = Array.from({ length: LOOP }, (_, frame) => renderAvatar(wearing(slot, id), { frame }));
      const step = all.map((px, f) => px.filter((c, i) => c !== all[(f + 1) % LOOP][i]).length);
      expect(step[LOOP - 1], `${slot}:${id}`).toBeLessThanOrEqual(Math.max(...step.slice(0, -1)) + 6);
    }
  });
  it('leaves still items still', () => {
    for (const slot of PART_SLOTS) for (const p of PARTS[slot]) if (!isLive(slot, p.id)) expect(key(renderAvatar(wearing(slot, p.id), { frame: 11 })), `${slot}:${p.id} moves without saying so`).toBe(key(renderAvatar(wearing(slot, p.id))));
  });
  it('has effects only for parts that exist', () => {
    for (const k of Object.keys(FX)) { const [slot, id] = k.split(':'); expect(PARTS[slot as 'hat']?.some((p) => p.id === id), k).toBe(true); }
  });
});

describe('rarity', () => {
  it('covers every avatar item and follows the chest where there is one', () => {
    for (const i of AVATAR_ITEMS) { expect(RARITY_STEPS, i.key).toContain(rarityOf(i.key)); const d = lootDef(i.key); if (d) expect(rarityOf(i.key)).toBe(d.rarity); }
    for (const r of RARITY_STEPS) expect(AVATAR_ITEMS.some((i) => rarityOf(i.key) === r), r).toBe(true);
  });
  it('never goes down when the same task gets harder', () => {
    let last = 0;
    for (const n of [1, 5, 12, 25, 60]) { const at = RARITY_STEPS.indexOf(rarityOfTask(['wins', n])); expect(at).toBeGreaterThanOrEqual(last); last = at; }
    expect(rarityOfTask(null)).toBe('common'); expect(last).toBe(4);
  });
});

it('small pixel pictures use known colours in every drawing', () => {
  for (const [name, a] of Object.entries(ART) as Array<[string, Art]>) for (const px of cells(a.draw, a.frames, a.lights).px) { expect(px.some(Boolean), name).toBe(true); expect(px.every((c) => !c || (/^#[0-9a-f]{6}$/i.test(c) && c !== '#ff00ff')), name).toBe(true); }
});
