/**
 * PROVISIONAL ORIGINAL VECTOR ART for the Play screen (0.3.42). Everything takes its colour from `currentColor`,
 * so one scene serves every mode. Replace the components here with commissioned artwork; nothing else refers to it.
 */
export type LobbyMode = 'ranked' | 'casual' | 'standing' | 'winner' | 'bots';

/** Shapes are seeded, so the picture never changes between renders. */
/** The middle 1600 is what a normal window shows. WING is the extra city each side, so an ultrawide sees more of it, not larger. */
const W = 1600, H = 900, WING = 700, FULL = W + 2 * WING;
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const r1 = (n: number) => Math.round(n * 10) / 10;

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
const wings = (seed: number, ...a: [number, number, (mid: number) => number, number, [number, number], number]) => [...towers(seed, -WING - 20, -20, ...a), ...towers(seed + 6, W + 20, W + WING + 20, ...a)];
const C_FAR = [...wings(43, 26, 50, (m) => 330 + 50 * Math.sin(m * 9), 110, [6, 8], 0.13), ...towers(41, -20, 1620, 26, 50, (m) => 330 - 130 * Math.exp(-((m / 0.42) ** 2)) + 50 * Math.sin(m * 9), 110, [6, 8], 0.13)];
const C_MID = [...wings(103, 48, 84, (m) => 330 + 60 * Math.sin(m * 7), 130, [7, 10], 0.15), ...towers(97, -20, 1620, 48, 84, (m) => 500 - 260 * Math.abs(m) ** 1.6, 130, [7, 10], 0.15)];
const C_NEAR = [...towers(131, -WING - 20, -WING + 170, 84, 118, () => 330, 130, [8, 12], 0.15), ...towers(149, W + WING - 210, W + WING + 20, 84, 118, () => 310, 130, [8, 12], 0.15), ...towers(23, -30, 210, 84, 118, () => 300, 130, [8, 12], 0.15), ...towers(61, 1390, 1640, 84, 118, () => 290, 130, [8, 12], 0.15)];
const all = (l: Tower[]) => l.map(body).join(''), lights = (l: Tower[]) => l.map((t) => t.lit).join('');

/** Warning lights on the tallest near towers. They pulse slowly, and stay lit under reduced motion. */
const BEACONS = C_NEAR.filter((t) => t.cap < 0.55).map((t): [number, number] => [t.x + t.w / 2, t.top - 16]);

const inside = (x: number) => C_NEAR.findIndex((t) => x >= t.x && x < t.x + t.w);
/** Near towers that carry a wall of light: one each side for a normal window, one more each side for an ultrawide. */
const WALLS = [120, 1450, -600, 2200].map(inside).filter((i, k, l) => i >= 0 && l.indexOf(i) === k);
/** Roofs with a searchlight. */
const LAMPS = [185, 1420].map((x): [number, number] => { const t = C_NEAR[inside(x)]; return [t.x + t.w / 2, t.top + 4]; });

/** For the moving layer on top (home/CityLife.tsx): the picture's frame, its nearest towers, and the lit windows no nearer tower hides. */
export const CITY = { near: C_NEAR, walls: WALLS, lamps: LAMPS, left: -WING, width: FULL, height: H, shore: SHORE, beacons: BEACONS, windows: [...C_NEAR, ...C_MID].flatMap((t, i) => [...t.lit.matchAll(/M(\S+) (\S+)h(\S+)v([\d.]+)/g)].map((q) => ({ x: +q[1], y: +q[2], w: +q[3], h: +q[4] })).filter((q) => i < C_NEAR.length || !C_NEAR.some((n) => q.x > n.x - 6 && q.x < n.x + n.w && q.y > n.top - 2))) };

/**
 * Nothing in this picture may move: a moving part splits it into window-sized layers and blurs the reflection again on
 * every frame (0.3.57). Movement belongs in home/CityLife.tsx.
 *
 * The city behind the party: a trading district at night across the water. Windows, haze and ripples take the mode's colour. */
export function CityScene({ uid = 'ct' }: { /** Two cities on one screen need their own, or the second takes the first one's colour. */ uid?: string } = {}) {
  const skyline = <>
    <path d={all(C_FAR)} fill={`url(#${uid}-far)`} /><path d={lights(C_FAR)} fill="currentColor" fillOpacity="0.42" />
    <rect x={-WING} y="300" width={FULL} height={SHORE - 300} fill={`url(#${uid}-haze)`} />
    <path d={all(C_MID)} fill={`url(#${uid}-mid)`} /><path d={lights(C_MID)} fill="currentColor" fillOpacity="0.62" />
    <rect x={-WING} y="430" width={FULL} height={SHORE - 430} fill={`url(#${uid}-haze)`} />
    <path d={all(C_NEAR)} fill={`url(#${uid}-near)`} /><path d={lights(C_NEAR)} fill="currentColor" fillOpacity="0.6" />
    {BEACONS.map(([x, y]) => <g key={x}><path d={`M${x} ${y}v18`} stroke="#0a1213" strokeWidth="3" /><circle cx={x} cy={y} r="3" fill="currentColor" opacity="0.25" /></g>)}
  </>;
  return (
    <svg className="arena" viewBox={`${-WING} 0 ${FULL} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#08121a" /><stop offset="0.4" stopColor="#132a31" /><stop offset="0.75" stopColor="#2a4a48" /></linearGradient>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="currentColor" stopOpacity="0.5" /><stop offset="0.5" stopColor="currentColor" stopOpacity="0.16" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${uid}-haze`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3538" stopOpacity="0" /><stop offset="1" stopColor="#24413f" stopOpacity="0.62" /></linearGradient>
        <linearGradient id={`${uid}-far`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#14262a" /><stop offset="1" stopColor="#23403f" /></linearGradient>
        <linearGradient id={`${uid}-mid`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d181b" /><stop offset="1" stopColor="#12211f" /></linearGradient>
        <linearGradient id={`${uid}-near`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060b0d" /><stop offset="1" stopColor="#0a1213" /></linearGradient>
        <linearGradient id={`${uid}-water`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1517" stopOpacity="0.35" /><stop offset="0.6" stopColor="#070d0e" stopOpacity="0.88" /><stop offset="1" stopColor="#050909" /></linearGradient>
        <filter id={`${uid}-soft`} x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="2.4 5" /></filter>
      </defs>
      <rect x={-WING} width={FULL} height={H} fill={`url(#${uid}-sky)`} />
      <ellipse cx="800" cy="330" rx="1250" ry="470" fill={`url(#${uid}-glow)`} />
      {skyline}
      <rect x={-WING} y={SHORE} width={FULL} height={H - SHORE} fill="#0a1416" />
      <svg x={-WING} y={SHORE} width={FULL} height={H - SHORE} viewBox={`${-WING} ${SHORE} ${FULL} ${H - SHORE}`}><g transform={`translate(0 ${SHORE * 1.62}) scale(1 -0.62)`} opacity="0.8" filter={`url(#${uid}-soft)`}>{skyline}</g></svg>
      <rect x={-WING} y={SHORE} width={FULL} height={H - SHORE} fill={`url(#${uid}-water)`} />
      <ellipse cx="800" cy={SHORE + 30} rx="620" ry="90" fill={`url(#${uid}-glow)`} opacity="0.7" />
      <path d={`M${-WING} ${SHORE}H${W + WING}`} stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
      <g stroke="currentColor" strokeLinecap="round">{RIPPLES.map(([x, y, w, o]) => <path key={`${x}-${y}`} d={`M${x} ${y}h${w}`} strokeOpacity={o} strokeWidth="1.4" />)}</g>
    </svg>
  );
}
const RIPPLES: Array<[number, number, number, number]> = (() => { const rnd = seeded(77); return Array.from({ length: 70 }, () => { const d = rnd() ** 1.4, y = SHORE + 8 + d * 230, x = 800 + (rnd() + rnd() - 1) * (420 + d * 420); return [r1(x), r1(y), r1(14 + d * 60 * rnd()), r1((0.42 - d * 0.3) * 10) / 10 || 0.08] as [number, number, number, number]; }); })();

/** One picture per mode, for its tile. */
export function ModeArt({ mode }: { mode: LobbyMode }) {
  const g = `mode-${mode}`;
  return (
    <svg className="mode-art" viewBox="0 0 200 120" preserveAspectRatio="xMaxYMid meet" aria-hidden>
      <defs>
        <linearGradient id={`${g}-a`} x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor="currentColor" /><stop offset="1" stopColor="currentColor" stopOpacity="0.25" /></linearGradient>
        <radialGradient id={`${g}-b`} cx="66%" cy="50%" r="60%"><stop offset="0" stopColor="currentColor" stopOpacity="0.3" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="200" height="120" fill={`url(#${g}-b)`} />
      {mode === 'ranked' && <>
        {/* A rank crest over climbing steps. */}
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={52 + i * 30} y={100 - i * 15} width="26" height="120" fill="currentColor" fillOpacity={0.08 + i * 0.05} />)}
        <path d="M132 12 168 26V58C168 78 152 92 132 102 112 92 96 78 96 58V26Z" fill="#0a0f0c" stroke={`url(#${g}-a)`} strokeWidth="4" strokeLinejoin="round" />
        <path d="M108 74L123 42H131L116 74Z M125 74L140 42H148L133 74Z" fill={`url(#${g}-a)`} />
      </>}
      {mode === 'casual' && <>
        {/* Three cards being dealt: the scenario you did not expect. */}
        <g transform="rotate(-16 100 66)"><rect x="74" y="26" width="50" height="72" rx="4" fill="#0a0f0c" stroke="currentColor" strokeOpacity="0.45" strokeWidth="2" /></g>
        <g transform="rotate(16 164 66)"><rect x="140" y="26" width="50" height="72" rx="4" fill="#0a0f0c" stroke="currentColor" strokeOpacity="0.45" strokeWidth="2" /></g>
        <rect x="104" y="14" width="58" height="84" rx="5" fill="#0a0f0c" stroke={`url(#${g}-a)`} strokeWidth="3.5" />
        <path d="M137 26 116 60H131L127 86 150 50H135Z" fill={`url(#${g}-a)`} />
      </>}
      {mode === 'standing' && <>
        {/* Seven candles out, one still lit. */}
        {[54, 74, 94, 114, 154, 174, 194].map((x, i) => <g key={x} fill="currentColor" fillOpacity={0.16 + (i % 3) * 0.05}><rect x={x - 6} y={76 - (i % 3) * 5} width="12" height="50" /><rect x={x - 1} y={68 - (i % 3) * 5} width="2" height="10" /></g>)}
        <rect x="123" y="38" width="22" height="90" fill={`url(#${g}-a)`} /><rect x="132" y="26" width="4" height="14" fill="currentColor" />
        <path d="M118 24 115 6 125 13 134 3 143 13 153 6 150 24Z" fill="currentColor" />
      </>}
      {mode === 'winner' && <>
        {/* Seven stakes run into one block, under a crown. */}
        {[20, 36, 52, 68, 84, 100, 116].map((y, i) => <g key={y}><rect x="52" y={y - 4} width="16" height="8" fill="currentColor" fillOpacity={0.3 + (i % 2) * 0.15} /><path d={`M70 ${y}H84L112 ${58 + (y - 68) * 0.42}H122`} fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="2.5" /></g>)}
        <rect x="122" y="34" width="56" height="62" rx="4" fill="#0a0f0c" stroke={`url(#${g}-a)`} strokeWidth="4" />
        {[46, 58, 70, 82].map((y, i) => <rect key={y} x="131" y={y - 3} width="38" height="7" fill="currentColor" fillOpacity={1 - i * 0.18} />)}
        <path d="M130 27 127 6 139 14 150 3 161 14 173 6 170 27Z" fill="currentColor" />
      </>}
      {mode === 'bots' && <>
        {/* A machine opponent. */}
        <path d="M134 10V24" stroke="currentColor" strokeWidth="3" /><circle cx="134" cy="9" r="5" fill="currentColor" />
        <path d="M100 24H168L176 34V78L166 90H102L92 78V34Z" fill="#0a0f0c" stroke={`url(#${g}-a)`} strokeWidth="3.5" strokeLinejoin="round" />
        <rect x="104" y="42" width="60" height="16" rx="2" fill="currentColor" fillOpacity="0.16" /><rect x="112" y="45" width="14" height="10" fill="currentColor" /><rect x="142" y="45" width="14" height="10" fill="currentColor" />
        <path d="M114 74H154M122 68V80M134 68V80M146 68V80" stroke="currentColor" strokeWidth="2.5" />
        <path d="M84 46V68M184 46V68" stroke="currentColor" strokeOpacity="0.6" strokeWidth="5" /><path d="M76 120C80 102 98 98 134 98S188 102 192 120Z" fill="currentColor" fillOpacity="0.22" />
      </>}
    </svg>
  );
}
