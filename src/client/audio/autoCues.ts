import { emitAudio } from './hooks';

/**
 * 0.3.33 automatic client cues (League-style set). Two cues are wired once here instead of in every screen:
 *  - ui.hover when the pointer moves onto a new enabled button, tab or link;
 *  - ui.toggle.on / ui.toggle.off when a checkbox or switch changes.
 * Neither plays inside a match (the match screen keeps its own Mallet set and stays quiet on hover), nor inside
 * anything marked data-no-cue. Hovers are rate-limited by the engine and never duck other cues.
 */
const HOVER_TARGET = 'button, [role="tab"], [role="button"], a[href], .btn';
const NO_CUE = '[data-testid="match-screen"], [data-no-cue]';
let installed = false;

export function installAutoCues(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (installed || !doc) return;
  installed = true;
  let last: Element | null = null;
  doc.addEventListener('pointerover', (ev) => {
    if ((ev as PointerEvent).pointerType === 'touch') return;
    const el = (ev.target as Element | null)?.closest?.(HOVER_TARGET) ?? null;
    if (el === last) return;
    last = el;
    if (!el || el.closest(NO_CUE) || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    emitAudio('ui.hover');
  }, { passive: true });
  doc.addEventListener('change', (ev) => {
    const el = ev.target as HTMLInputElement | null;
    if (!el || el.type !== 'checkbox' || el.closest(NO_CUE)) return;
    emitAudio(el.checked ? 'ui.toggle.on' : 'ui.toggle.off');
  });
  doc.addEventListener('click', (ev) => {
    const el = (ev.target as Element | null)?.closest?.('[role="switch"]');
    if (!el || el.closest(NO_CUE)) return;
    // aria-checked flips after the click handler runs; read it on the next tick.
    setTimeout(() => emitAudio(el.getAttribute('aria-checked') === 'true' ? 'ui.toggle.on' : 'ui.toggle.off'), 0);
  });
}
