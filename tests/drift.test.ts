// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { followPointer } from '../src/client/home/drift';

describe('the city leaning away from the pointer', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('moves one element, once per picture however often the mouse reports, and rests when it is there', () => {
    let now = 0; const queue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => queue.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => { queue.length = 0; });
    vi.stubGlobal('performance', { now: () => now });
    const el = document.createElement('div'), stop = followPointer(el);
    const move = (x: number, y: number) => { const e = new Event('pointermove'); Object.assign(e, { clientX: x, clientY: y }); window.dispatchEvent(e); };
    for (let i = 0; i < 50; i++) move(i, 0);
    expect(queue.length).toBe(1);
    move(0, 0); // the top left corner: the picture goes right and down
    let frames = 0;
    while (queue.length && frames < 1000) { now += 1000 / 175; queue.shift()!(now); frames++; }
    expect(el.style.transform).toBe('translate3d(10.00px, 6.00px, 0)');
    expect(frames).toBeLessThan(200);
    stop();
    move(500, 500);
    expect(queue.length).toBe(0);
    expect(el.style.transform).toBe('');
  });
});
