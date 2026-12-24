import { flushSync } from 'react-dom';

/**
 * Changing tab or section as one movement: the old content slides off while the new one slides in from the side the
 * pressed button is on. Built on the browser's own view transitions, so the pages know nothing about it. Which parts
 * move is decided in glide.css from `data-glide` on <html>, which is only there while something moves.
 *
 * Without browser support, with reduced motion, or while the guided tour is up (it follows elements on the page live),
 * the change happens at once, inside the call.
 */
export type GlideScope = 'tab' | 'section' | 'settings';
type Transition = { ready: Promise<void>; finished: Promise<void>; skipTransition(): void };
type GlideDocument = Document & { startViewTransition?: (update: () => void) => Transition };

let still = false;
let moving: Transition | null = null;
let run = 0;

/** Reduced motion: from the system, or from the game's own setting. */
export function configureGlide(reduced: boolean) {
  still = reduced;
  document.documentElement.classList.toggle('still', reduced);
}

/** Which way to move between two entries of a list, by their order on screen. Null: nothing moves. */
export function glideWay<T>(order: readonly T[], from: T, to: T): 'next' | 'prev' | null {
  if (from === to) return null;
  return order.indexOf(to) >= order.indexOf(from) ? 'next' : 'prev';
}

export function glide(update: () => void, scope: GlideScope, way: 'next' | 'prev' | null, axis: 'x' | 'y' = 'x') {
  const doc = document as GlideDocument, html = document.documentElement;
  if (!way || still || doc.hidden || !doc.startViewTransition || doc.querySelector('[data-testid="guided-tour"]')) { update(); return; }
  const id = ++run;
  html.dataset.glide = `${scope} ${way} ${axis}`;
  html.classList.add('glides');
  // The browser runs the update on its next frame. A glide that is interrupted by another one still runs its update.
  const t = doc.startViewTransition(() => flushSync(update));
  moving = t;
  catchClicks();
  const done = () => { if (id === run) { delete html.dataset.glide; moving = null; } };
  t.ready.catch(() => undefined); // skipped: the change itself has been made
  t.finished.then(done, done);
}

/**
 * While something moves, the browser gives a press on a moving part to whatever lies behind it instead of to the button,
 * so a quick second click would be lost. The movement ends at once instead, and the click goes to the button.
 */
let catching = false;
function catchClicks() {
  if (catching) return;
  catching = true;
  const PRESSABLE = 'button, a, label, input, select, [role="button"]';
  const pressable = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(PRESSABLE) : null);
  let missed = false;
  document.addEventListener('pointerdown', (e) => {
    missed = e.button === 0 && !!moving && !pressable(e.target);
    if (missed) moving?.skipTransition();
  }, true);
  document.addEventListener('click', (e) => {
    if (!missed) return;
    missed = false;
    if (pressable(e.target)) return;
    const { clientX: x, clientY: y } = e;
    requestAnimationFrame(() => pressable(document.elementFromPoint(x, y))?.click());
  }, true);
}

/** The menus were left: when they come back, they appear with their usual entrance. */
export function resetGlide() { document.documentElement.classList.remove('glides'); }
