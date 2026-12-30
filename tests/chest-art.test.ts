import { describe, expect, it } from 'vitest';
import { render, type Pose, type Sprite } from '../src/client/loot/chest3d';
import { chestModel } from '../src/client/loot/chestModels';
import { RARITY_ORDER } from '../src/core/loot/loot';

const shut: Pose = { yaw: -0.36, open: 0, beat: 0.85, light: [255, 255, 255], glow: [255, 212, 92] };
const solid = (s: Sprite) => { const out: number[] = []; for (let i = 0; i < s.w * s.h; i++) if (s.data[i * 4 + 3]) out.push(i); return out; };
describe('chest pictures (0.3.65)', () => {
  it('fit their picture at every turn, shut and open', () => {
    for (const r of RARITY_ORDER) for (const yaw of [-0.6, 0, 0.3]) for (const open of [0, 0.5, 1]) {
      const s = render(chestModel(r), 60, { ...shut, yaw, open }), px = solid(s);
      expect(px.length, r).toBeGreaterThan(1200);
      for (const i of px) { const x = i % s.w, y = Math.floor(i / s.w); expect(x > 0 && y > 0 && x < s.w - 1 && y < s.h - 1, `${r} ${yaw} ${open}`).toBe(true); }
    }
  });
  it('are the same for the same pose, and each has its own outline', () => {
    const shapes = RARITY_ORDER.map((r) => { const a = render(chestModel(r), 80, shut); expect(render(chestModel(r), 80, shut).data).toEqual(a.data); return solid(a).join(); });
    expect(new Set(shapes).size).toBe(RARITY_ORDER.length);
  });
  it('show the light of the prize once open', () => {
    const blue = render(chestModel('common'), 60, { ...shut, yaw: 0, open: 1, light: [40, 90, 255] }), red = render(chestModel('common'), 60, { ...shut, yaw: 0, open: 1, light: [255, 60, 40] });
    expect(blue.data).not.toEqual(red.data);
    expect(render(chestModel('common'), 60, { ...shut, light: [40, 90, 255] }).data).toEqual(render(chestModel('common'), 60, shut).data);
  });
});
