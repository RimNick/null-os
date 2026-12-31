import { describe, expect, it } from 'vitest';
import { FINISHES } from '../src/core/cosmetics/finish-items';
import { BANNERS } from '../src/core/cosmetics/items';
import { PATTERNS } from '../src/core/cosmetics/progression';
import { isLootKey, LOOT_BANNERS } from '../src/core/cosmetics/loot-items';
import { SEASON_BANNERS } from '../src/core/season/items';
import { Px } from '../src/client/art/px';
import { gridFor, sceneOf, stageFor } from '../src/client/finish/scenes';
import { BANNER_ART, LOOT_LIGHT } from '../src/client/loot/banners';
import { baseBanner } from '../src/client/loot/banners-base';
import { drawBanner, H, Layers, STILL_AT, W, type Art } from '../src/client/loot/sheet';
import { SEASON_BANNER_ART } from '../src/client/season/banners';

const changed = (a: Uint32Array, b: Uint32Array) => a.reduce((n, v, i) => n + Number(v !== b[i]), 0);
const colours = (d: Uint32Array) => new Set(d).size;

describe('banners in pixels', () => {
  const all: Array<[string, Art]> = [
    ...LOOT_BANNERS.map((b): [string, Art] => [b.id, BANNER_ART[b.id]]),
    ...SEASON_BANNERS.map((b): [string, Art] => [b.id, SEASON_BANNER_ART[b.id]]),
    ...BANNERS.map((b): [string, Art] => [b.id, baseBanner(b.id)]),
  ];
  it.each(all)('%s is a full picture that moves, and draws the same for the same moment', (_id, art) => {
    const at = (t: number, layers = new Layers()) => { const p = new Px(W, H); drawBanner(art, p, layers, t, false); return p.d; };
    const still = at(STILL_AT), layers = new Layers();
    expect(still.every((v) => v >>> 24 === 255)).toBe(true);
    expect(colours(still)).toBeGreaterThan(24);
    expect(changed(still, at(STILL_AT))).toBe(0);
    for (const t of [0, 0.7, 3.1, 9.9, 3600.5]) at(t, layers);
    expect(Math.max(...[2.1, 3.4, 6].map((t) => changed(still, at(t))))).toBeGreaterThan(20);
  });
  it('shows every Season Track pattern on a starting banner', () => {
    const draw = (pattern?: string) => { const p = new Px(W, H); drawBanner(baseBanner('obsidian', pattern, '#baff86'), p, new Layers(), STILL_AT, false); return p.d; };
    const seen = new Set(PATTERNS.map((x) => [...draw(x.id)].join()));
    // 'Banner default' and 'Plain' are both the banner's own picture with nothing over it.
    expect(seen.size).toBe(PATTERNS.length - 1);
  });
  it('has a light for every chest banner', () => { for (const b of LOOT_BANNERS) expect(LOOT_LIGHT[b.id]).toMatch(/^#[0-9a-f]{6}$/); });
});

describe('win and loss animations in pixels', () => {
  it.each(FINISHES.map((f) => [`${f.kind}:${f.id}`, f] as const))('%s plays from start to end on both sizes', (_k, f) => {
    const scene = sceneOf(f.kind, f.id), s = stageFor(f.kind, f.id, '', 160, 100, 'preview');
    expect(scene.hit).toBeGreaterThan(0.3); expect(scene.hit).toBeLessThan(2.5);
    const frames = [0, scene.hit * 0.5, scene.hit, scene.still, scene.hit + 4.5, 20].map((t) => { s.paint(t); expect(s.p.d.every((v) => v >>> 24 === 255)).toBe(true); return s.p.d.slice(); });
    expect(colours(frames[3])).toBeGreaterThan(20);
    expect(Math.max(...frames.map((f) => changed(f, frames[3])))).toBeGreaterThan(1000);
    const big = stageFor(f.kind, f.id, '', 480, 270, 'screen'); big.paint(scene.still); expect(colours(big.p.d)).toBeGreaterThan(20);
  });
  it('fills the screen with whole pixels, whatever the window', () => {
    for (const [w, h, d] of [[1920, 1080, 1], [1366, 768, 1], [2560, 1440, 1.5], [390, 844, 3], [1, 1, 1]] as const) {
      const g = gridFor(w, h, d, 'screen');
      expect(Number.isInteger(g.cell)).toBe(true);
      expect(g.width).toBeGreaterThanOrEqual(w); expect(g.height).toBeGreaterThanOrEqual(h);
      expect(g.w * g.h).toBeLessThan(400_000);
    }
  });
  it('gives a chest animation only through chests', () => {
    for (const f of FINISHES) expect(isLootKey(`${f.kind}:${f.id}`), f.id).toBe(f.unlock === 'chest');
  });
});
