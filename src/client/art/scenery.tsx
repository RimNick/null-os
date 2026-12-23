/**
 * Brushes shared by the boss arenas and the scenes behind the tabs. PROVISIONAL ORIGINAL VECTOR ART: the middle 1600 is
 * what a normal window shows, and WING is the extra scenery each side for an ultrawide. Everything is seeded, so a picture
 * never changes between renders. Gradients named `ar-*` are declared by whichever scene uses them.
 */
export const W = 1600, H = 900, WING = 700, X0 = -WING, X1 = W + WING, FULL = X1 - X0;
export const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const many = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** A mountain line, as a filled shape. */
export function ridge(seed: number, y: number, amp: number, step: number, shape: (m: number) => number = () => 0): [string, Array<[number, number]>] {
  const rnd = seeded(seed), pts: Array<[number, number]> = [];
  for (let x = X0 - 40, up = true; x <= X1 + 40; x += step * (0.6 + rnd() * 0.8), up = !up) pts.push([r1(x), r1(y + shape((x - 800) / 800) + (up ? -1 : 0.25) * amp * (0.4 + rnd() * 0.8))]);
  return [`M${X0 - 40} ${H}L${pts.map((p) => p.join(' ')).join('L')}L${X1 + 40} ${H}Z`, pts];
}
/** Smooth hills, dunes or waves. */
export const swell = (y: number, amp: number, len: number, phase: number, sharp = 1) => { let d = `M${X0} ${H}`; for (let x = X0; x <= X1; x += 20) d += `L${x} ${r1(y - amp * Math.pow((Math.sin(x / len + phase) + 1) / 2, sharp) - amp * 0.35 * Math.sin(x / (len * 0.43) + phase * 2))}`; return `${d}L${X1} ${H}Z`; };
export const pine = (x: number, y: number, h: number) => { const w = h * 0.36; return `M${r1(x)} ${r1(y - h)}L${r1(x + w * 0.42)} ${r1(y - h * 0.6)}H${r1(x + w * 0.22)}L${r1(x + w * 0.72)} ${r1(y - h * 0.3)}H${r1(x + w * 0.34)}L${r1(x + w)} ${r1(y)}H${r1(x - w)}L${r1(x - w * 0.34)} ${r1(y - h * 0.3)}H${r1(x - w * 0.72)}L${r1(x - w * 0.22)} ${r1(y - h * 0.6)}H${r1(x - w * 0.42)}Z`; };
export const forest = (seed: number, n: number, y: number, h: number, gap = 0) => { const rnd = seeded(seed); return many(n, (i) => { const x = X0 + (i + rnd() * 0.8) * (FULL / n), m = Math.abs(x - 800); return m < gap ? '' : pine(x, y + rnd() * 26, h * (0.55 + rnd() * 0.7) * (1 + m / 2600)); }).join(''); };
export const deadTree = (x: number, y: number, k: number) => `M${x} ${y}q${10 * k} ${-90 * k} ${-4 * k} ${-170 * k}M${x + 3 * k} ${y - 80 * k}q${30 * k} ${-30 * k} ${62 * k} ${-74 * k}M${x + 34 * k} ${y - 114 * k}q${24 * k} ${-6 * k} ${40 * k} ${4 * k}M${x + 2 * k} ${y - 112 * k}q${-30 * k} ${-24 * k} ${-62 * k} ${-88 * k}M${x - 36 * k} ${y - 146 * k}q${-22 * k} ${0} ${-38 * k} ${16 * k}M${x - 3 * k} ${y - 168 * k}q${16 * k} ${-26 * k} ${14 * k} ${-58 * k}M${x - 4 * k} ${y - 160 * k}q${-14 * k} ${-26 * k} ${-26 * k} ${-46 * k}`;
export const clouds = (seed: number, n: number, y0: number, y1: number, w: number) => { const rnd = seeded(seed); return many(n, () => { const x = X0 + rnd() * FULL, y = y0 + rnd() * (y1 - y0), l = w * (0.5 + rnd()); return `M${r1(x)} ${r1(y)}h${r1(l)}a${10} ${10} 0 0 1 0 14h${r1(-l * 0.7)}a8 8 0 0 0 0 12h${r1(-l * 0.5)}a13 13 0 0 1 0-26Z`; }).join(''); };
export const stars = (seed: number, n: number, y1: number) => { const rnd = seeded(seed); return many(n, () => `M${r1(X0 + rnd() * FULL)} ${r1(rnd() ** 1.3 * y1)}h2v2h-2z`).join(''); };

export const Fill = ({ d, c, o }: { d: string; c: string; o?: number }) => <path d={d} fill={c} fillOpacity={o} />;
export const Line = ({ d, c, w = 2, o }: { d: string; c: string; w?: number; o?: number }) => <path d={d} fill="none" stroke={c} strokeWidth={w} strokeOpacity={o} strokeLinecap="round" />;
export const Moon = ({ x, y, r, c, dark }: { x: number; y: number; r: number; c: string; dark: string }) => <><circle cx={x} cy={y} r={r * 2.6} fill="url(#ar-glow)" /><circle cx={x} cy={y} r={r} fill={c} />{[[-0.35, -0.3, 0.2], [0.3, 0.1, 0.26], [-0.15, 0.42, 0.15], [0.42, -0.42, 0.11], [-0.55, 0.2, 0.1]].map(([a, b, k], i) => <circle key={i} cx={x + a * r} cy={y + b * r} r={k * r} fill={dark} opacity="0.35" />)}</>;
export const glints = (seed: number, y0: number, spread: number) => { const rnd = seeded(seed); return many(90, () => { const d = rnd() ** 1.3, l = 12 + d * 70 * rnd(); return `M${r1(800 + (rnd() + rnd() - 1) * spread * (0.5 + d) - l / 2)} ${r1(y0 + 8 + d * 150)}h${r1(l)}`; }).join(''); };
