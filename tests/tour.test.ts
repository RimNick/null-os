import { describe, expect, it } from 'vitest';
import { cutOut, gap, glide, placeCard, still, type Box } from '../src/client/tour/glide';
import { openSteps, PC_TOUR, PHONE_TOUR } from '../src/client/tour/steps';

const box = (l: number, t: number, w: number, h: number): Box => ({ l, t, r: l + w, b: t + h });

describe('guided tour', () => {
  it('explains every tab, starts with a welcome and ends on Play', () => {
    expect(new Set(PC_TOUR.map((s) => s.tab).filter(Boolean))).toEqual(new Set(['play', 'season', 'clans', 'bosses', 'personal', 'workshop', 'academy', 'profile', 'collection', 'loot', 'settings']));
    expect(new Set(PHONE_TOUR.map((s) => s.tab).filter(Boolean))).toEqual(new Set(['play', 'learn', 'season', 'loot', 'profile', 'more']));
    for (const tour of [PC_TOUR, PHONE_TOUR]) {
      expect(tour[0].tab).toBeUndefined();
      expect(tour.at(-1)!.tab).toBe('play');
      expect(new Set(tour.map((s) => s.id)).size).toBe(tour.length);
      for (const s of tour.slice(1)) expect(s.at.length).toBeGreaterThan(0);
    }
  });
  it('skips tabs that are switched off', () => {
    expect(openSteps(PC_TOUR, ['clans', 'loot']).some((s) => s.tab === 'clans' || s.tab === 'loot')).toBe(false);
    expect(openSteps(PHONE_TOUR, ['academy']).some((s) => s.tab === 'learn')).toBe(false);
    expect(openSteps(PC_TOUR, [])).toHaveLength(PC_TOUR.length);
  });
  it('glides there in under a second without overshooting, front edge first', () => {
    const to = box(2900, 10, 80, 60);
    let g = still(box(200, 10, 80, 60)), widest = 0;
    for (let f = 0; f < 60; f++) { g = glide(g, to, 1 / 60); widest = Math.max(widest, g.at.r - g.at.l); expect(g.at.r).toBeLessThanOrEqual(to.r + 0.5); }
    expect(widest).toBeGreaterThan(300);
    expect(gap(g.at, to)).toBeLessThan(2);
  });
  it('keeps the card on screen and off the lit part when there is room', () => {
    const room = box(24, 96, 1872, 960);
    for (const lit of [box(90, 124, 1500, 80), box(300, 370, 1000, 400), box(90, 800, 1740, 250), box(1550, 120, 330, 200)]) {
      const p = placeCard(room, lit, 400, 260);
      expect(p.side).not.toBe('over');
      expect(p.x).toBeGreaterThanOrEqual(room.l); expect(p.x + 400).toBeLessThanOrEqual(room.r);
      expect(p.y).toBeGreaterThanOrEqual(room.t); expect(p.y + 260).toBeLessThanOrEqual(room.b);
      expect(p.x + 400 <= lit.l || p.x >= lit.r || p.y + 260 <= lit.t || p.y >= lit.b).toBe(true);
    }
    expect(placeCard(room, room, 400, 260).side).toBe('over');
  });
  it('cuts one hole for each lit box', () => {
    expect(cutOut(100, 100, []).match(/Z/g)).toHaveLength(1);
    expect(cutOut(100, 100, [box(10, 10, 20, 20), box(50, 50, 20, 20), box(0, 0, 0, 0)]).match(/Z/g)).toHaveLength(3);
  });
});
