/**
 * PROVISIONAL ORIGINAL VECTOR ART: the scenes behind the party on the Play screen. The night itself is fixed;
 * only the light takes the mode's colour, through `currentColor`. Shapes are seeded, so they never change between renders.
 */
const W = 1600, H = 900;
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const r1 = (n: number) => Math.round(n * 10) / 10;

/* ---------- 1. the city across the water ---------- */
type Tower = { x: number; w: number; top: number; cap: number; lit: string };
const SHORE = 652;
function towers(seed: number, from: number, to: number, wMin: number, wMax: number, top: (mid: number) => number, vary: number, cell: [number, number], chance: number): Tower[] {
  const rnd = seeded(seed), out: Tower[] = [];
  for (let x = from; x < to;) {
    const w = Math.round(wMin + rnd() * (wMax - wMin)), y = Math.round(top((x + w / 2 - W / 2) / (W / 2)) + (rnd() - 0.5) * vary);
    let lit = '';
    // Whole floors tend to be lit together, as they are in a real office tower.
    for (let wy = y + 14; wy < SHORE - 10; wy += cell[1]) { const floor = rnd() < 0.3 ? 2.6 : 0.6; for (let wx = x + 7; wx < x + w - 8; wx += cell[0]) if (rnd() < chance * floor) lit += `M${wx} ${wy}h${cell[0] * 0.5}v${r1(cell[1] * 0.42)}h-${cell[0] * 0.5}z`; }
    out.push({ x, w, top: y, cap: rnd(), lit });
    x += w + Math.round(rnd() * 5);
  }
  return out;
}
const body = (t: Tower) => { const { x, w, top: y } = t, b = SHORE; const s = Math.round(w * 0.22);
  return t.cap < 0.3 ? `M${x} ${b}V${y}H${x + w}V${b}Z` : t.cap < 0.55 ? `M${x} ${b}V${y + 30}H${x + s}V${y}H${x + w - s}V${y + 30}H${x + w}V${b}Z` : t.cap < 0.8 ? `M${x} ${b}V${y + 34}L${x + w} ${y}V${b}Z` : `M${x} ${b}V${y + 22}L${x + w / 2} ${y}L${x + w} ${y + 22}V${b}Z`; };
const C_FAR = towers(41, -20, 1620, 26, 50, (m) => 330 - 130 * Math.exp(-((m / 0.42) ** 2)) + 50 * Math.sin(m * 9), 110, [6, 8], 0.13);
const C_MID = towers(97, -20, 1620, 48, 84, (m) => 500 - 260 * Math.abs(m) ** 1.6, 130, [7, 10], 0.15);
const C_NEAR = [...towers(23, -30, 210, 84, 118, () => 300, 130, [8, 12], 0.15), ...towers(61, 1390, 1640, 84, 118, () => 290, 130, [8, 12], 0.15)];
const all = (l: Tower[]) => l.map(body).join(''), lights = (l: Tower[]) => l.map((t) => t.lit).join('');

export function CityScene() {
  const skyline = <>
    <path d={all(C_FAR)} fill="url(#ct-far)" /><path d={lights(C_FAR)} fill="currentColor" fillOpacity="0.42" />
    <rect y="300" width={W} height={SHORE - 300} fill="url(#ct-haze)" />
    <path d={all(C_MID)} fill="url(#ct-mid)" /><path d={lights(C_MID)} fill="currentColor" fillOpacity="0.62" />
    <rect y="430" width={W} height={SHORE - 430} fill="url(#ct-haze)" />
    <path d={all(C_NEAR)} fill="url(#ct-near)" /><path d={lights(C_NEAR)} fill="currentColor" fillOpacity="0.6" />
  </>;
  return (
    <svg className="arena" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="ct-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#08121a" /><stop offset="0.4" stopColor="#132a31" /><stop offset="0.75" stopColor="#2a4a48" /></linearGradient>
        <radialGradient id="ct-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="currentColor" stopOpacity="0.5" /><stop offset="0.5" stopColor="currentColor" stopOpacity="0.16" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id="ct-haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3538" stopOpacity="0" /><stop offset="1" stopColor="#24413f" stopOpacity="0.62" /></linearGradient>
        <linearGradient id="ct-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#14262a" /><stop offset="1" stopColor="#23403f" /></linearGradient>
        <linearGradient id="ct-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d181b" /><stop offset="1" stopColor="#12211f" /></linearGradient>
        <linearGradient id="ct-near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060b0d" /><stop offset="1" stopColor="#0a1213" /></linearGradient>
        <linearGradient id="ct-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1517" stopOpacity="0.35" /><stop offset="0.6" stopColor="#070d0e" stopOpacity="0.88" /><stop offset="1" stopColor="#050909" /></linearGradient>
        <filter id="ct-soft" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="2.4 5" /></filter>
      </defs>
      <rect width={W} height={H} fill="url(#ct-sky)" />
      <ellipse cx="800" cy="330" rx="900" ry="470" fill="url(#ct-glow)" />
      {skyline}
      <rect y={SHORE} width={W} height={H - SHORE} fill="#0a1416" />
      <svg y={SHORE} width={W} height={H - SHORE} viewBox={`0 ${SHORE} ${W} ${H - SHORE}`}><g transform={`translate(0 ${SHORE * 1.62}) scale(1 -0.62)`} opacity="0.8" filter="url(#ct-soft)">{skyline}</g></svg>
      <rect y={SHORE} width={W} height={H - SHORE} fill="url(#ct-water)" />
      <ellipse cx="800" cy={SHORE + 30} rx="620" ry="90" fill="url(#ct-glow)" opacity="0.7" />
      <path d={`M0 ${SHORE}H${W}`} stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
      <g stroke="currentColor" strokeLinecap="round">{RIPPLES.map(([x, y, w, o]) => <path key={`${x}-${y}`} d={`M${x} ${y}h${w}`} strokeOpacity={o} strokeWidth="1.4" />)}</g>
    </svg>
  );
}
const RIPPLES: Array<[number, number, number, number]> = (() => { const rnd = seeded(77); return Array.from({ length: 70 }, () => { const d = rnd() ** 1.4, y = SHORE + 8 + d * 230, x = 800 + (rnd() + rnd() - 1) * (420 + d * 420); return [r1(x), r1(y), r1(14 + d * 60 * rnd()), r1((0.42 - d * 0.3) * 10) / 10 || 0.08] as [number, number, number, number]; }); })();

/* ---------- 2. the range: ridgelines drawn like price charts ---------- */
const LAKE = 668;
/** Peaks given as [x, y]; the slopes between them wander the way a price does. */
function ridge(seed: number, peaks: Array<[number, number]>, rough: number): string {
  const rnd = seeded(seed); let p = peaks;
  for (let k = 0; k < 5; k++) p = p.flatMap((a, i) => { const b = p[i + 1]; if (!b) return [a]; const len = Math.abs(b[0] - a[0]); return [a, [(a[0] + b[0]) / 2 + (rnd() - 0.5) * len * 0.3, (a[1] + b[1]) / 2 + (rnd() - 0.5) * len * rough] as [number, number]]; });
  return p.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(Math.min(y, LAKE - 4))}`).join('');
}
const RIDGES = [
  ridge(11, [[0, 360], [120, 270], [260, 390], [430, 285], [590, 430], [760, 400], [960, 455], [1120, 300], [1290, 400], [1440, 250], [1600, 350]], 0.32),
  ridge(29, [[0, 330], [90, 400], [230, 350], [400, 500], [560, 470], [740, 560], [900, 545], [1080, 455], [1230, 500], [1390, 380], [1510, 430], [1600, 360]], 0.3),
  ridge(53, [[0, 440], [130, 500], [270, 480], [450, 590], [640, 625], [820, 640], [1010, 612], [1180, 575], [1340, 500], [1480, 520], [1600, 430]], 0.24),
];
const STARS = (() => { const rnd = seeded(5); return Array.from({ length: 110 }, () => [r1(rnd() * W), r1(rnd() ** 1.3 * 420), r1(0.5 + rnd() * 0.9), r1(0.2 + rnd() * 0.6)]); })();
const GLINTS: Array<[number, number, number, number]> = (() => { const rnd = seeded(31); return Array.from({ length: 64 }, () => { const d = rnd() ** 1.2, w = 26 + rnd() * (70 + d * 130); return [r1(800 + (rnd() + rnd() - 1) * (130 + d * 170) - w / 2), r1(LAKE + 6 + d * 215), r1(w), Math.round((0.62 - d * 0.42) * 100) / 100] as [number, number, number, number]; }); })();
export function RangeScene() {
  const FILL = ['url(#rg-r0)', 'url(#rg-r1)', 'url(#rg-r2)'], EDGE = [0.6, 0.45, 0.32];
  const range = <>
    <circle cx="800" cy="345" r="236" fill="#0d1a1f" /><circle cx="800" cy="345" r="236" fill="url(#rg-disc)" />
    {RIDGES.map((d, i) => <g key={i}>
      <path d={`${d}V${LAKE}H0Z`} fill={FILL[i]} /><path d={d} fill="none" stroke="currentColor" strokeOpacity={EDGE[i]} strokeWidth="1.6" strokeLinejoin="round" />
      <rect y={LAKE - 190 + i * 50} width={W} height={190 - i * 50} fill="url(#rg-mist)" />
    </g>)}
  </>;
  return (
    <svg className="arena" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="rg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060c12" /><stop offset="0.45" stopColor="#10232a" /><stop offset="0.75" stopColor="#274646" /></linearGradient>
        <radialGradient id="rg-halo" cx="50%" cy="50%" r="50%"><stop offset="0.35" stopColor="currentColor" stopOpacity="0.4" /><stop offset="0.6" stopColor="currentColor" stopOpacity="0.12" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id="rg-disc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.9" /><stop offset="1" stopColor="currentColor" stopOpacity="0.45" /></linearGradient>
        {[['#2b494b', '#3a5f5d'], ['#182c2e', '#25423f'], ['#0b1517', '#122220']].map(([a, b], i) => <linearGradient key={a} id={`rg-r${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>)}
        <linearGradient id="rg-mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d9a92" stopOpacity="0" /><stop offset="1" stopColor="#6d9a92" stopOpacity="0.26" /></linearGradient>
        <linearGradient id="rg-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0c1a1c" stopOpacity="0.45" /><stop offset="0.6" stopColor="#070e10" stopOpacity="0.85" /><stop offset="1" stopColor="#050a0b" /></linearGradient>
        <filter id="rg-soft" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="3 5" /></filter>
      </defs>
      <rect width={W} height={H} fill="url(#rg-sky)" />
      <g fill="#e6ece8">{STARS.map(([x, y, r, o], i) => <circle key={i} cx={x} cy={y} r={r} fillOpacity={o} />)}</g>
      <circle cx="800" cy="345" r="640" fill="url(#rg-halo)" />
      {range}
      <rect y={LAKE} width={W} height={H - LAKE} fill="#14282a" />
      <svg y={LAKE} width={W} height={H - LAKE} viewBox={`0 ${LAKE} ${W} ${H - LAKE}`}><g transform={`translate(0 ${LAKE * 1.6}) scale(1 -0.6)`} opacity="0.8" filter="url(#rg-soft)">{range}</g></svg>
      <rect y={LAKE} width={W} height={H - LAKE} fill="url(#rg-lake)" />
      <path d={`M0 ${LAKE}H${W}`} stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.4" />
      <g stroke="currentColor" strokeLinecap="round" strokeWidth="2">{GLINTS.map(([x, y, w, o]) => <path key={`${x}-${y}`} d={`M${x} ${y}h${w}`} strokeOpacity={o} />)}</g>
    </svg>
  );
}

/* ---------- 3. the vault ---------- */
const polar = (r: number, a: number): [number, number] => [r1(800 + r * Math.cos(a)), r1(430 + r * Math.sin(a))];
const ring = (n: number, r0: number, r1_: number, off = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + off; return `M${polar(r0, a)}L${polar(r1_, a)}`; }).join('');
export function VaultScene() {
  return (
    <svg className="arena" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="vt-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a1012" /><stop offset="0.7" stopColor="#141e20" /><stop offset="1" stopColor="#0c1314" /></linearGradient>
        <radialGradient id="vt-glow" cx="50%" cy="50%" r="50%"><stop offset="0.45" stopColor="currentColor" stopOpacity="0.4" /><stop offset="0.62" stopColor="currentColor" stopOpacity="0.16" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id="vt-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34464a" /><stop offset="0.35" stopColor="#182427" /><stop offset="0.7" stopColor="#223134" /><stop offset="1" stopColor="#0e1618" /></linearGradient>
        <linearGradient id="vt-steel2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a3a3d" /><stop offset="0.5" stopColor="#111a1c" /><stop offset="1" stopColor="#1e2b2e" /></linearGradient>
        <radialGradient id="vt-core" cx="50%" cy="45%" r="60%"><stop offset="0" stopColor="#223235" /><stop offset="1" stopColor="#0b1214" /></radialGradient>
        <linearGradient id="vt-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c292b" /><stop offset="0.35" stopColor="#0c1314" /><stop offset="1" stopColor="#060a0a" /></linearGradient>
        <radialGradient id="vt-pool" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="currentColor" stopOpacity="0.42" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id="vt-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#05090a" /><stop offset="0.8" stopColor="#121b1d" /><stop offset="1" stopColor="#263538" /></linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#vt-wall)" />
      <g stroke="#05090a" strokeWidth="3">{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${70 + i * 150}H${W}`} />)}{[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <path key={i} d={`M${i * 200} 0V${H}`} />)}</g>
      <g stroke="#2c3c3f" strokeOpacity="0.55" strokeWidth="1">{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${72.5 + i * 150}H${W}`} />)}{[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <path key={i} d={`M${i * 200 + 2.5} 0V${H}`} />)}</g>
      <g fill="#3a4d50">{[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [0, 1, 2, 3, 4].flatMap((j) => [[18, 18], [182, 18], [18, 132], [182, 132]].map(([a, b]) => <circle key={`${i}${j}${a}${b}`} cx={i * 200 + a} cy={j * 150 - 80 + b} r="3" />)))}</g>
      <circle cx="800" cy="430" r="800" fill="url(#vt-glow)" />
      <circle cx="800" cy="430" r="430" fill="url(#vt-steel2)" stroke="#070c0d" strokeWidth="4" />
      <path d={ring(48, 398, 420)} stroke="#070c0d" strokeWidth="9" />
      <circle cx="800" cy="430" r="386" fill="#050909" />
      <circle cx="800" cy="430" r="380" fill="none" stroke="currentColor" strokeOpacity="0.95" strokeWidth="3" />
      <circle cx="800" cy="430" r="380" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="14" />
      <circle cx="800" cy="430" r="364" fill="url(#vt-steel)" stroke="#3b4e51" strokeWidth="1.5" />
      <path d={ring(16, 372, 452, Math.PI / 16)} stroke="#0a1112" strokeWidth="34" /><path d={ring(16, 374, 450, Math.PI / 16)} stroke="#2e3f42" strokeWidth="26" /><path d={ring(16, 440, 450, Math.PI / 16)} stroke="currentColor" strokeOpacity="0.55" strokeWidth="26" />
      <circle cx="800" cy="430" r="300" fill="none" stroke="#070c0d" strokeWidth="5" /><circle cx="800" cy="430" r="296" fill="none" stroke="#405457" strokeOpacity="0.7" strokeWidth="1.2" />
      <path d={ring(24, 318, 346)} stroke="#46595c" strokeWidth="3" />
      <circle cx="800" cy="430" r="250" fill="url(#vt-core)" stroke="currentColor" strokeOpacity="0.5" strokeWidth="2" />
      <path d={`M0 ${SHORE + 40}H${W}V${H}H0Z`} fill="url(#vt-floor)" />
      <path d={`M0 ${SHORE + 40}H${W}`} stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
      <g stroke="#05090a" strokeWidth="2">{Array.from({ length: 13 }, (_, i) => i - 6).map((i) => <path key={i} d={`M${800 + i * 110} ${SHORE + 40}L${800 + i * 330} ${H}`} />)}{[726, 778].map((y) => <path key={y} d={`M0 ${y}H${W}`} />)}</g>
      <ellipse cx="800" cy={SHORE + 70} rx="640" ry="80" fill="url(#vt-pool)" />
      {[1, -1].map((s) => <g key={s} transform={s < 0 ? `translate(${W} 0) scale(-1 1)` : undefined}><rect width="128" height={H} fill="url(#vt-side)" /><path d={`M128 0V${H}`} stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" />{[150, 330, 510].map((y) => <g key={y}><rect x="42" y={y} width="44" height="104" fill="#060a0b" stroke="#2c3c3f" /><rect x="60" y={y + 12} width="8" height="80" fill="currentColor" fillOpacity="0.75" /></g>)}</g>)}
    </svg>
  );
}
