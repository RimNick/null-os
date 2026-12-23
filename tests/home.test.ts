import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/core/cosmetics/items';
import { BOSSES } from '../src/core/boss/bosses';
import { DEFAULT_AVATAR, renderAvatar } from '../src/core/avatar/avatar';
import { badgeTrophy, bossTrophy, castTrophy, TALL, WIDE } from '../src/client/home/cast';
import { reactionTo, spotAt } from '../src/client/home/pokes';
import { pulled } from '../src/client/home/pull';
import { prizesOf } from '../src/client/home/trophies';
import { GRID, OUT, PAD, REST, TOP, warp } from '../src/client/home/warp';

const face = Uint32Array.from(renderAvatar(DEFAULT_AVATAR, { background: false }).map((c) => (c ? parseInt(c.slice(1, 7), 16) + 1 : 0)));
const bent = (b = {}) => { const out = new Uint32Array(OUT * (GRID + TOP)); warp(face, out, 1, { ...REST, ...b }); return out; };

describe('the living avatar', () => {
  it('at rest is exactly the still picture', () => {
    const out = bent();
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) expect(out[(y + TOP) * OUT + x + PAD]).toBe(face[y * GRID + x]);
  });
  it('keeps its shoulders still while the head turns', () => {
    const a = bent(), b = bent({ turnX: 2, tilt: 0.1 }), from = (36 + TOP) * OUT;
    expect([...b.slice(from)]).toEqual([...a.slice(from)]);
    expect([...b.slice(0, from)]).not.toEqual([...a.slice(0, from)]);
  });
  it('reacts to where it is poked, and gets dizzy when it never stops', () => {
    expect([spotAt(5), spotAt(20), spotAt(38)]).toEqual(['hair', 'face', 'body']);
    expect(reactionTo('face', 1, 0).face).toBe('shock');
    expect(reactionTo('face', 9, 3).face).toBe('panic');
  });
});

describe('trophies', () => {
  it('shows only what the player earned, newest first', () => {
    expect(prizesOf({ achievements: {} }, { bear: { attempts: 3, wins: 0, bestReturn: null } })).toEqual([]);
    const l = prizesOf({ achievements: { victory: '2026-12-01T00:00:00Z', crown: 'x' } as Record<string, string> }, { hydra: { attempts: 1, wins: 1, firstWinAt: '2026-12-05T00:00:00Z', bestReturn: 0.1 } });
    expect(l.map((p) => p.key)).toEqual(['boss:hydra', 'victory']);
  });
  it('has a solid for every boss and badge, inside the picture from every side', () => {
    const all = [...new Set(ACHIEVEMENTS.map((a) => a.icon))].map((i) => badgeTrophy(i, 'gold')).concat(BOSSES.map((b) => bossTrophy(b.id)));
    for (const t of all) for (const yaw of [0, 1.1, Math.PI / 2, Math.PI]) {
      const px = castTrophy(t, yaw), row = (y: number) => px.slice(y * WIDE, (y + 1) * WIDE).filter(Boolean).length;
      expect(px.filter(Boolean).length).toBeGreaterThan(1200);
      expect(row(TALL - 1)).toBe(0);
    }
  });
});

it('a chest lid only creaks open by hand; the rest happens once it gives way', () => {
  expect(pulled(0)).toEqual({ open: 0, charge: 0 });
  expect(pulled(1).open).toBeLessThan(0.2);
});
