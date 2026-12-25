/** How far the picture moves at the edge of the window, in px, and how long it takes to get most of the way there. */
const ACROSS = 10, DOWN = 6, EASE_MS = 130;

/**
 * Lets a picture lean a little away from the pointer. Only this one element gets a new position, once for every picture of the screen.
 * It used to set two CSS variables that every part of the city inherits, and started a new half-second transition on every movement of
 * the mouse. A gaming mouse moves a thousand times a second, so the home screen stuttered whenever it moved.
 */
export function followPointer(el: HTMLElement): () => void {
  let raf = 0, last = 0, x = 0, y = 0, toX = 0, toY = 0;
  const step = (now: number) => {
    const k = 1 - Math.exp(-Math.min(50, now - last) / EASE_MS);
    last = now;
    x += (toX - x) * k; y += (toY - y) * k;
    const there = Math.abs(toX - x) < 0.05 && Math.abs(toY - y) < 0.05;
    if (there) { x = toX; y = toY; }
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    raf = there ? 0 : requestAnimationFrame(step);
  };
  const move = (e: PointerEvent) => {
    toX = (1 - (2 * e.clientX) / window.innerWidth) * ACROSS;
    toY = (1 - (2 * e.clientY) / window.innerHeight) * DOWN;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
  };
  window.addEventListener('pointermove', move, { passive: true });
  return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); el.style.transform = ''; };
}
