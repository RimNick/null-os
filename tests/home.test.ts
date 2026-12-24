import { describe, expect, it } from 'vitest';
import { avatarLayers, DEFAULT_AVATAR, PART_SLOTS, PARTS, renderAvatar } from '../src/core/avatar/avatar';
import { dress, FINE, lookFrom, pack } from '../src/client/home/cloth';
import { reactionTo, spotAt } from '../src/client/home/pokes';
import { pulled } from '../src/client/home/pull';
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
  it('its clothes and effects, held still, are exactly the still picture for every part there is', () => {
    const side = GRID * FINE, out = new Uint32Array(side * side);
    for (const slot of PART_SLOTS) for (const { id } of PARTS[slot]) {
      const a = { ...DEFAULT_AVATAR, frame: 'none', [slot]: id }, still = renderAvatar(a, { background: false });
      dress(lookFrom(avatarLayers(a, { background: false }), a), out, 0, 0, false);
      const wrong = out.findIndex((c, i) => c !== (still[Math.floor(i / side / FINE) * GRID + Math.floor((i % side) / FINE)] ? pack(still[Math.floor(i / side / FINE) * GRID + Math.floor((i % side) / FINE)]) : 0));
      expect(wrong, `${slot} ${id}`).toBe(-1);
    }
  });
  it('moves clothes while the face stays where it is', () => {
    const a = { ...DEFAULT_AVATAR, frame: 'none', outfit: 'cape', hair: 'long' }, look = lookFrom(avatarLayers(a, { background: false }), a), side = GRID * FINE;
    const at = (t: number) => { const out = new Uint32Array(side * side); dress(look, out, t); return out; };
    const p = at(3), q = at(4), face = (o: Uint32Array) => [17, 20, 24].map((y) => [...o.slice((y * side + 14) * FINE, (y * side + 26) * FINE)]);
    expect([...p]).not.toEqual([...q]);
    expect(face(p)).toEqual(face(q));
  });
  it('reacts to where it is poked, and gets dizzy when it never stops', () => {
    expect([spotAt(5), spotAt(20), spotAt(38)]).toEqual(['hair', 'face', 'body']);
    expect(reactionTo('face', 1, 0).face).toBe('shock');
    expect(reactionTo('face', 9, 3).face).toBe('panic');
  });
});

it('a chest lid only creaks open by hand; the rest happens once it gives way', () => {
  expect(pulled(0)).toEqual({ open: 0, charge: 0 });
  expect(pulled(1).open).toBeLessThan(0.2);
});
