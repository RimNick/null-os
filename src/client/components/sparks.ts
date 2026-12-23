/**
 * Small bursts and flying coins for the full effects level (0.3.31). They exist only while the app root carries
 * `fx-full` (Settings > Effects, never with reduced motion), so callers do not have to check anything.
 * Decorative only: nodes sit on the body, ignore the pointer and remove themselves.
 */
const on = () => !!document.querySelector('.fx-full');
const centre = (el: Element | null | undefined) => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : null;
};
const dot = (cls: string, color: string) => {
  const n = document.createElement('i');
  n.className = `fx-dot ${cls}`;
  n.setAttribute('aria-hidden', 'true');
  n.style.setProperty('--c', color);
  document.body.append(n);
  return n;
};

/** Sparks fly out from the edges of an element. */
export function sparks(el: Element | null | undefined, color: string, count = 18, reach = 70) {
  const a = on() && centre(el);
  if (!a) return;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const cx = Math.cos(t), cy = Math.sin(t);
    const x = a.x + (cx * a.w) / 2, y = a.y + (cy * a.h) / 2, d = reach * (0.45 + Math.random() * 0.55);
    const n = dot('spark', color);
    n.animate([
      { transform: `translate(${x}px, ${y}px) scale(1.3)`, opacity: 1 },
      { transform: `translate(${x + cx * d}px, ${y + cy * d + 14}px) scale(0.2)`, opacity: 0 },
    ], { duration: 480 + Math.random() * 280, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' }).onfinish = () => n.remove();
  }
}

/** A stream of coins from one place to another, one after the other. `onLand` runs as each arrives. */
export function coins(from: Element | null, to: Element | null, color: string, count: number, onLand?: () => void) {
  const a = on() && centre(from), b = centre(to);
  if (!a || !b) return;
  for (let i = 0; i < count; i++) {
    const n = dot('coin', color);
    const sx = a.x + (Math.random() - 0.5) * a.w * 0.6, sy = a.y + (Math.random() - 0.5) * a.h * 0.4;
    const mx = (sx + b.x) / 2 + (Math.random() - 0.5) * 160, my = Math.min(sy, b.y) + Math.abs(sy - b.y) * 0.25 - 40;
    const frames = Array.from({ length: 11 }, (_, k) => {
      const t = k / 10, u = 1 - t;
      return { transform: `translate(${u * u * sx + 2 * u * t * mx + t * t * b.x}px, ${u * u * sy + 2 * u * t * my + t * t * b.y}px) rotateY(${t * 720}deg) scale(${1 - t * 0.35})`, opacity: k === 0 ? 0 : 1 };
    });
    const anim = n.animate(frames, { duration: 620, delay: i * 45, easing: 'cubic-bezier(0.5, 0, 0.4, 1)', fill: 'both' });
    anim.onfinish = () => { n.remove(); onLand?.(); };
  }
}

/** One short nudge of a panel, for the largest wins only. */
export function shake(el: Element | null) {
  if (on()) el?.animate([0, -5, 4, -3, 2, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 2 : -1}px)` })).concat({ transform: 'none' }), { duration: 340 });
}
