import type { ReactNode } from 'react';
import type { BossId } from '../../core/boss/bosses';

/**
 * The bosses' arenas. PROVISIONAL ORIGINAL VECTOR ART, like the city behind the lobby: the middle 1600 is what a normal
 * window shows, and WING is the extra scenery each side for an ultrawide. `front` is drawn over the boss.
 */
const W = 1600, H = 900, WING = 700, X0 = -WING, X1 = W + WING, FULL = X1 - X0;
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const r1 = (n: number) => Math.round(n * 10) / 10;
const many = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** A mountain line, as a filled shape. */
function ridge(seed: number, y: number, amp: number, step: number, shape: (m: number) => number = () => 0): [string, Array<[number, number]>] {
  const rnd = seeded(seed), pts: Array<[number, number]> = [];
  for (let x = X0 - 40, up = true; x <= X1 + 40; x += step * (0.6 + rnd() * 0.8), up = !up) pts.push([r1(x), r1(y + shape((x - 800) / 800) + (up ? -1 : 0.25) * amp * (0.4 + rnd() * 0.8))]);
  return [`M${X0 - 40} ${H}L${pts.map((p) => p.join(' ')).join('L')}L${X1 + 40} ${H}Z`, pts];
}
/** Smooth hills, dunes or waves. */
const swell = (y: number, amp: number, len: number, phase: number, sharp = 1) => { let d = `M${X0} ${H}`; for (let x = X0; x <= X1; x += 20) d += `L${x} ${r1(y - amp * Math.pow((Math.sin(x / len + phase) + 1) / 2, sharp) - amp * 0.35 * Math.sin(x / (len * 0.43) + phase * 2))}`; return `${d}L${X1} ${H}Z`; };
const pine = (x: number, y: number, h: number) => { const w = h * 0.36; return `M${r1(x)} ${r1(y - h)}L${r1(x + w * 0.42)} ${r1(y - h * 0.6)}H${r1(x + w * 0.22)}L${r1(x + w * 0.72)} ${r1(y - h * 0.3)}H${r1(x + w * 0.34)}L${r1(x + w)} ${r1(y)}H${r1(x - w)}L${r1(x - w * 0.34)} ${r1(y - h * 0.3)}H${r1(x - w * 0.72)}L${r1(x - w * 0.22)} ${r1(y - h * 0.6)}H${r1(x - w * 0.42)}Z`; };
const forest = (seed: number, n: number, y: number, h: number, gap = 0) => { const rnd = seeded(seed); return many(n, (i) => { const x = X0 + (i + rnd() * 0.8) * (FULL / n), m = Math.abs(x - 800); return m < gap ? '' : pine(x, y + rnd() * 26, h * (0.55 + rnd() * 0.7) * (1 + m / 2600)); }).join(''); };
const deadTree = (x: number, y: number, k: number) => `M${x} ${y}q${10 * k} ${-90 * k} ${-4 * k} ${-170 * k}M${x + 3 * k} ${y - 80 * k}q${30 * k} ${-30 * k} ${62 * k} ${-74 * k}M${x + 34 * k} ${y - 114 * k}q${24 * k} ${-6 * k} ${40 * k} ${4 * k}M${x + 2 * k} ${y - 112 * k}q${-30 * k} ${-24 * k} ${-62 * k} ${-88 * k}M${x - 36 * k} ${y - 146 * k}q${-22 * k} ${0} ${-38 * k} ${16 * k}M${x - 3 * k} ${y - 168 * k}q${16 * k} ${-26 * k} ${14 * k} ${-58 * k}M${x - 4 * k} ${y - 160 * k}q${-14 * k} ${-26 * k} ${-26 * k} ${-46 * k}`;
const clouds = (seed: number, n: number, y0: number, y1: number, w: number) => { const rnd = seeded(seed); return many(n, () => { const x = X0 + rnd() * FULL, y = y0 + rnd() * (y1 - y0), l = w * (0.5 + rnd()); return `M${r1(x)} ${r1(y)}h${r1(l)}a${10} ${10} 0 0 1 0 14h${r1(-l * 0.7)}a8 8 0 0 0 0 12h${r1(-l * 0.5)}a13 13 0 0 1 0-26Z`; }).join(''); };
const stars = (seed: number, n: number, y1: number) => { const rnd = seeded(seed); return many(n, () => `M${r1(X0 + rnd() * FULL)} ${r1(rnd() ** 1.3 * y1)}h2v2h-2z`).join(''); };

type Scene = { sky: [string, string, string, string]; light: string; at: [number, number]; back: ReactNode; front: ReactNode };
const Fill = ({ d, c, o }: { d: string; c: string; o?: number }) => <path d={d} fill={c} fillOpacity={o} />;
const Line = ({ d, c, w = 2, o }: { d: string; c: string; w?: number; o?: number }) => <path d={d} fill="none" stroke={c} strokeWidth={w} strokeOpacity={o} strokeLinecap="round" />;
const Moon = ({ x, y, r, c, dark }: { x: number; y: number; r: number; c: string; dark: string }) => <><circle cx={x} cy={y} r={r * 2.6} fill="url(#ar-glow)" /><circle cx={x} cy={y} r={r} fill={c} />{[[-0.35, -0.3, 0.2], [0.3, 0.1, 0.26], [-0.15, 0.42, 0.15], [0.42, -0.42, 0.11], [-0.55, 0.2, 0.1]].map(([a, b, k], i) => <circle key={i} cx={x + a * r} cy={y + b * r} r={k * r} fill={dark} opacity="0.35" />)}</>;
const glints = (seed: number, y0: number, spread: number) => { const rnd = seeded(seed); return many(90, () => { const d = rnd() ** 1.3, l = 12 + d * 70 * rnd(); return `M${r1(800 + (rnd() + rnd() - 1) * spread * (0.5 + d) - l / 2)} ${r1(y0 + 8 + d * 150)}h${r1(l)}`; }).join(''); };

const SCENES: Record<BossId, () => Scene> = {
  bear: () => {
    const [far, fp] = ridge(11, 470, 190, 150, (m) => 60 - 90 * Math.min(1, Math.abs(m) * 0.7)), [mid] = ridge(29, 610, 90, 120);
    const caps = fp.map(([x, y], i) => (i % 2 ? '' : `M${x} ${y}l34 52-16-8-12 20-10-16-14 14-8-20-14 10z`)).join('');
    return { sky: ['#12090f', '#3a151e', '#7c3036', '#c56a58'], light: '#ff9d86', at: [800, 330],
      back: <><Fill d={stars(5, 120, 300)} c="#ffd9cc" o={0.5} /><Moon x={800} y={270} r={170} c="#e8705e" dark="#8c2f30" /><Fill d={clouds(8, 16, 330, 470, 260)} c="#2a1018" o={0.45} />
        <Fill d={far} c="#3b1a24" /><Fill d={caps} c="#e7b3a8" o={0.75} /><Fill d={mid} c="#28131b" /><Fill d={forest(17, 90, 690, 130)} c="#1d0e15" /><Fill d={swell(712, 22, 340, 1)} c="#6d4148" /><Fill d={forest(37, 44, 748, 260, 420)} c="#12090e" /></>,
      front: <><Fill d={swell(790, 30, 300, 2.4)} c="#a06c6c" /><Fill d={swell(812, 26, 240, 4.1)} c="#5c363d" /><Fill d={swell(850, 24, 330, 0.6)} c="#1b0d12" /></> };
  },
  bull: () => {
    const tier = (y: number, h: number, n: number, bend: number, c: string, hole: string) => { const w = FULL / n; return <g key={y}><path d={`M${X0} ${y + bend}Q800 ${y - bend} ${X1} ${y + bend}V${y + h + bend + 60}H${X0}Z`} fill={c} />{many(n, (i) => { const x = X0 + i * w + w * 0.2, m = (x + w * 0.3 - 800) / 1500, yy = y + bend * (2 * m * m - 0) * 1 + h * 0.24, aw = w * 0.6; return <path key={i} d={`M${r1(x)} ${r1(yy + h * 0.72)}V${r1(yy + aw / 2)}a${r1(aw / 2)} ${r1(aw / 2)} 0 0 1 ${r1(aw)} 0V${r1(yy + h * 0.72)}Z`} fill={hole} />; })}</g>; };
    const crowd = (() => { const rnd = seeded(71); return many(620, () => { const x = X0 + rnd() * FULL, m = (x - 800) / 1500; return `M${r1(x)} ${r1(600 + 60 * m * m + rnd() * 66)}h7v9h-7z`; }).join(''); })();
    return { sky: ['#1c1206', '#5a3512', '#b8722a', '#ffd27a'], light: '#ffdf95', at: [800, 360],
      back: <><circle cx="800" cy="330" r="150" fill="#ffe9ad" /><circle cx="800" cy="330" r="420" fill="url(#ar-glow)" /><Fill d={clouds(3, 14, 90, 300, 320)} c="#7a4818" o={0.35} />
        {tier(330, 120, 40, 70, '#7a4a1c', '#2b1807')}{tier(455, 120, 34, 62, '#8f5a24', '#35200a')}
        <path d={`M${X0} 650Q800 540 ${X1} 650V${H}H${X0}Z`} fill="#4a2c0f" /><Fill d={crowd} c="#c98a3c" o={0.55} />
        {[-520, -200, 130, 1470, 1800, 2120].map((x, i) => { const m = (x - 800) / 1500, y = 300 + 70 * m * m * 1.2; return <g key={x}><path d={`M${x} ${y + 60}V${y - 150}`} stroke="#2b1807" strokeWidth="7" /><path className="ar-flag" style={{ animationDelay: `${i * -0.7}s` }} d={`M${x + 3} ${y - 146}h92l-22 30 22 30h-92z`} fill="#edca77" /><path d={`M${x + 18} ${y - 130}q18 18 36 0M${x + 26} ${y - 118}h20l-4 20h-12z`} stroke="#4a2c0f" strokeWidth="4" fill="#4a2c0f" fillOpacity="1" /></g>; })}
        <path d={`M${X0} 700Q800 640 ${X1} 700V728Q800 668 ${X0} 728Z`} fill="#a96c2c" /><path d={`M${X0} 728Q800 668 ${X1} 728V${H}H${X0}Z`} fill="#d59a4e" /><path d={`M${X0} 728Q800 668 ${X1} 728V${H}H${X0}Z`} fill="url(#ar-floor)" /></>,
      front: <><Fill d={swell(784, 16, 300, 0.4)} c="#d9a154" /><Line d={glints(13, 784, 900)} c="#fff0bd" o={0.35} w={2.5} /><Fill d={swell(832, 18, 260, 1.2)} c="#a8702e" /><Fill d={swell(862, 20, 330, 3)} c="#3a2209" /></> };
  },
  whale: () => ({ sky: ['#050b14', '#0e2136', '#1f4460', '#4a7d92'], light: '#cfe9ff', at: [1010, 210],
    back: <><Fill d={stars(9, 200, 330)} c="#e0f2ff" o={0.7} /><Moon x={1010} y={190} r={105} c="#e6f4fb" dark="#8fb0c2" /><Fill d={clouds(21, 26, 60, 420, 380)} c="#0b1a29" o={0.6} /><Fill d={clouds(44, 14, 300, 470, 420)} c="#5f8ba0" o={0.18} />
      <g transform="translate(225 0)"><path d="M170 560l26-210h34l26 210z" fill="#0a1520" /><path d="M188 350h50v-34l-25-22-25 22z" fill="#0a1520" /><path className="ar-beam" d="M213 330L-760 170V-10z" fill="#ffe9ad" opacity="0.16" /><rect x="199" y="318" width="28" height="24" fill="#ffe9ad" /><Fill d="M20 600q60-70 190-66t210 66z" c="#071019" /></g>
      <Fill d={swell(590, 26, 120, 0.4, 1.6)} c="#1c4056" /><Fill d={swell(630, 34, 150, 2.2, 1.8)} c="#163448" /><Line d={swell(630, 34, 150, 2.2, 1.8)} c="#9cc7d6" o={0.25} /><Fill d={swell(690, 44, 190, 4, 2)} c="#102a3c" /><Line d={swell(690, 44, 190, 4, 2)} c="#bfe0ea" o={0.35} w={3} /></>,
    front: <><path d="M430 760q40-90 90-50 20-80 80-40 30-60 90-20 60-70 130-10 50-50 100 10 60-40 90 30 60-20 70 40 40 0 60 50z" fill="#d6ecf2" opacity="0.5" /><path d="M500 780q40-60 90-30 40-60 100-10 70-50 130 0 60-40 110 10 60-20 80 40z" fill="#ffffff" opacity="0.55" /><Fill d={swell(760, 46, 210, 1.1, 2)} c="#0c2233" /><Line d={swell(760, 46, 210, 1.1, 2)} c="#d6ecf2" o={0.45} w={4} /><Fill d={swell(830, 40, 260, 3.3, 2)} c="#071623" /><Line d={swell(830, 40, 260, 3.3, 2)} c="#bfe0ea" o={0.25} w={3} /></> }),
  phantom: () => {
    const arch = (x: number, w: number, y: number, h: number) => `M${x} ${y + h}V${y + w * 0.7}Q${x} ${y} ${x + w / 2} ${y - w * 0.3}Q${x + w} ${y} ${x + w} ${y + w * 0.7}V${y + h}Z`;
    const bays = many(11, (i) => X0 + 20 + i * 272), fold = (x: number, s: number) => many(7, (i) => `M${x + s * i * 34} -10q${s * 26} 300 ${s * (6 - i * 3)} 780h${s * 17}q${s * 14} -480 ${s * (10 + i)} -780z`).join('');
    const candle = (x: number, y: number, h: number, i: number) => <g key={`${x}`}><rect x={x - 6} y={y - h} width="12" height={h} fill="#cfc4e6" /><ellipse className="ar-flame" style={{ animationDelay: `${i * -0.37}s` }} cx={x} cy={y - h - 13} rx="5" ry="13" fill="#ffe3a6" /><circle cx={x} cy={y - h - 12} r="38" fill="#ffcf7a" opacity="0.13" /></g>;
    return { sky: ['#0a0614', '#1a1030', '#2c1a4e', '#3d2668'], light: '#cda6ff', at: [800, 330],
      back: <>{bays.map((x, i) => <g key={x}><Fill d={arch(x, 190, 130, 500)} c={Math.abs(i - 5) < 2 ? '#8f68d6' : '#5b3f97'} /><path d={`M${x + 95} 70V630M${x} 330H${x + 190}M${x} 480H${x + 190}M${x + 47} 170V630M${x + 142} 170V630`} stroke="#140c26" strokeWidth="7" /><path d={`M${x} 630L${x - 60} ${H}H${x + 250}L${x + 190} 630Z`} fill="#9f78ea" opacity="0.1" /></g>)}
        <circle cx="800" cy="250" r="120" fill="#efe4ff" opacity="0.5" />{bays.map((x) => <g key={`p${x}`} fill="#120b22"><rect x={x + 212} y="0" width="38" height="660" /><rect x={x + 202} y="636" width="58" height="34" /><rect x={x + 204} y="96" width="54" height="22" /></g>)}
        <rect x={X0} y="660" width={FULL} height={H - 660} fill="#171029" />{many(24, (i) => <path key={i} d={`M${800 + (i - 12) * 70} 660L${800 + (i - 12) * 210} ${H}`} stroke="#3a2866" strokeOpacity="0.6" strokeWidth="2" />)}{[690, 735, 800, 880].map((y) => <path key={y} d={`M${X0} ${y}H${X1}`} stroke="#3a2866" strokeOpacity="0.6" strokeWidth="2" />)}
        {([[-420, 730, 110], [-370, 742, 74], [240, 716, 96], [290, 728, 60], [1310, 716, 96], [1362, 730, 62], [1980, 730, 110], [2036, 744, 70]] as const).map(([x, y, h], i) => candle(x, y, h, i))}</>,
      front: <><Fill d={fold(X0, 1)} c="#2b0d3e" /><Fill d={fold(X1, -1)} c="#2b0d3e" /><path d={`M${X0} -10H${X1}V60${many(15, (i) => `Q${X1 - i * 200 - 100} 130 ${X1 - (i + 1) * 200} 60`).join('')}Z`} fill="#3c1457" /><path d={`M${X1} 60${many(15, (i) => `Q${X1 - i * 200 - 100} 130 ${X1 - (i + 1) * 200} 60`).join('')}`} fill="none" stroke="#edca77" strokeWidth="6" /><g className="ar-mist"><ellipse cx="500" cy="850" rx="900" ry="70" fill="url(#ar-mist)" /><ellipse cx="1300" cy="870" rx="1000" ry="80" fill="url(#ar-mist)" /></g></> };
  },
  mirage: () => {
    const rnd = seeded(51), town = many(34, (i) => { const x = 380 + i * 25, h = 26 + rnd() * 120 * (1 - Math.abs(i - 17) / 20); return `M${r1(x)} 470v${r1(-h)}h${r1(10 + rnd() * 14)}v${r1(h)}z`; }).join('');
    const palm = (x: number, y: number, k: number) => <g key={x} stroke="#0b2a28" fill="none" strokeLinecap="round"><path d={`M${x} ${y}q${14 * k} ${-80 * k} ${-6 * k} ${-170 * k}`} strokeWidth={9 * k} />{[[-80, -10], [-64, -50], [-20, -64], [30, -58], [70, -34], [82, 6]].map(([a, b], i) => <path key={i} d={`M${x - 6 * k} ${y - 170 * k}q${a * 0.5 * k} ${(b - 26) * k} ${a * k} ${(b + 22) * k}`} strokeWidth={8 * k} />)}</g>;
    return { sky: ['#0b2b33', '#2a6b6c', '#8cb9a0', '#ffe0a3'], light: '#fff0c4', at: [800, 330],
      back: <><circle cx="560" cy="250" r="78" fill="#fff6d8" /><circle cx="560" cy="250" r="260" fill="url(#ar-glow)" /><circle cx="1060" cy="310" r="50" fill="#ffd9a0" opacity="0.85" /><circle cx="1060" cy="310" r="170" fill="url(#ar-glow)" />
        <g className="ar-haze"><Fill d={town} c="#2f7f7a" o={0.5} /><g transform="translate(0 950) scale(1 -1)"><Fill d={town} c="#2f7f7a" o={0.24} /></g><path d="M300 474h1000M380 486h820M460 498h640" stroke="#fff6d8" strokeOpacity="0.5" strokeWidth="3" /></g>
        <Fill d={swell(600, 60, 420, 0.8)} c="#d8a969" /><Fill d={swell(650, 56, 330, 2.6)} c="#bf8648" /><Fill d={swell(716, 40, 420, 4.4)} c="#a06a36" />{palm(150, 724, 1.15)}{palm(260, 734, 0.8)}{palm(1420, 724, 1.05)}{palm(-330, 730, 1)}{palm(1950, 730, 1.2)}</>,
      front: <><Fill d={swell(792, 30, 300, 0.2)} c="#e0ae6c" /><Fill d={swell(822, 28, 260, 2)} c="#8a5526" /><Fill d={swell(858, 22, 340, 4)} c="#2e1c0c" /></> };
  },
  hydra: () => {
    const col = (x: number, y: number, h: number, w: number) => `M${x} ${y}v${-h}l${w * 0.3} ${-14}l${w * 0.24} 10l${w * 0.46} ${-22}V${y}z`;
    return { sky: ['#030d0a', '#0a2a20', '#1c5a42', '#5a9a62'], light: '#d9ffb0', at: [800, 300],
      back: <><Fill d={stars(31, 120, 260)} c="#d8ffd8" o={0.4} /><Moon x={800} y={250} r={130} c="#cdeba0" dark="#6fa05c" /><Fill d={clouds(12, 18, 200, 470, 340)} c="#06201a" o={0.45} /><Fill d={ridge(77, 560, 70, 110)[0]} c="#0e3a2c" /><Fill d={forest(91, 110, 660, 150)} c="#0a2a20" />
        <g fill="#1b4a3a">{[[-480, 170, 54], [-330, 90, 54], [60, 250, 60], [230, 130, 60], [1290, 150, 60], [1460, 270, 60], [1830, 120, 54], [2010, 220, 54]].map(([x, h, w]) => <path key={x} d={col(x, 700, h, w)} />)}</g><g stroke="#0c2a20" strokeWidth="3">{[[-480, 170], [60, 250], [230, 130], [1290, 150], [1460, 270], [2010, 220]].map(([x, h]) => <path key={x} d={`M${x + 16} 700v${-h + 10}M${x + 32} 700v${-h + 10}M${x + 46} 700v${-h + 10}`} />)}</g>
        <rect x={X0} y="696" width={FULL} height={H - 696} fill="#0a2a22" /><rect x={X0} y="696" width={FULL} height={H - 696} fill="url(#ar-floor)" /><Line d={glints(23, 700, 800)} c="#d9ffb0" o={0.35} /><g stroke="#04120d" strokeWidth="13" fill="none" strokeLinecap="round"><path d={deadTree(-120, 740, 2.1)} /><path d={deadTree(1690, 740, 2.3)} /><path d={deadTree(-600, 740, 1.7)} /><path d={deadTree(2200, 740, 1.8)} /></g></>,
      front: <><path d="M480 750h640v110h-640z" fill="url(#ar-water)" /><Line d="M360 776h200M1000 790h260M560 806h300M300 826h220" c="#d9ffb0" o={0.4} w={3} /><g className="ar-mist"><ellipse cx="400" cy="800" rx="800" ry="46" fill="url(#ar-mist)" /><ellipse cx="1400" cy="830" rx="900" ry="54" fill="url(#ar-mist)" /></g><Fill d={swell(868, 16, 220, 2)} c="#04120d" /></> };
  },
  swan: () => ({ sky: ['#050709', '#10171c', '#28343b', '#6d7f86'], light: '#ffffff', at: [800, 320],
    back: <><Fill d={stars(61, 260, 420)} c="#ffffff" o={0.7} /><Moon x={800} y={300} r={250} c="#dfe8ea" dark="#93a3a9" /><Fill d={clouds(65, 12, 380, 560, 420)} c="#0d1317" o={0.5} /><Fill d={ridge(83, 610, 110, 130, (m) => 70 - 110 * Math.min(1.2, Math.abs(m)))[0]} c="#151d22" /><Fill d={forest(87, 120, 690, 90)} c="#0b1013" />
      <rect x={X0} y="690" width={FULL} height={H - 690} fill="#0a0f12" /><ellipse cx="800" cy="720" rx="640" ry="150" fill="url(#ar-glow)" /><Line d={glints(29, 694, 620)} c="#ffffff" o={0.5} /></>,
    front: <><Line d="M440 770q360 40 720 0M380 796q420 56 840 0M320 826q480 66 960 0" c="#dfe8ea" o={0.4} w={2.5} /><rect x={X0} y="772" width={FULL} height="130" fill="url(#ar-floor)" />{[-640, -430, -160, 20, 140, 1420, 1560, 1760, 2010, 2210].map((x, i) => <g key={x} stroke="#030506" strokeWidth="5" fill="none" strokeLinecap="round">{many(9, (j) => <path key={j} d={`M${x + j * 13} ${H}q${(j - 4) * 5} -100 ${(j - 4) * 13} ${-150 - ((i * 7 + j * 37) % 90)}`} />)}</g>)}</> }),
  kevin: () => {
    const rnd = seeded(97), towers = many(70, (i) => { const x = X0 + i * 43, h = 90 + rnd() * 250; return `M${x} 560v${r1(-h)}h${r1(30 + rnd() * 10)}v${r1(h)}z`; }).join(''), lit = many(520, () => `M${r1(X0 + rnd() * FULL)} ${r1(330 + rnd() * 220)}h5v6h-5z`).join('');
    const chart = (x: number, y: number, w: number, h: number, seed: number) => { const r = seeded(seed); let v = 0.8; return <g key={x}><rect x={x - 10} y={y - 10} width={w + 20} height={h + 20} rx="5" fill="#101513" /><rect x={x} y={y} width={w} height={h} fill="#0c1a12" /><path d={`M${x + w / 2 - 14} ${y + h + 10}h28l8 50h-44z`} fill="#101513" />{many(Math.floor(w / 13), (i) => { const o = v; v = Math.max(0.1, Math.min(0.9, v - 0.035 + (r() - 0.45) * 0.16)); const t = Math.min(o, v), up = v < o; return <rect key={i} x={x + 6 + i * 13} y={y + t * h} width="8" height={Math.max(3, Math.abs(v - o) * h)} fill={up ? '#baff86' : '#bd737b'} />; })}</g>; };
    return { sky: ['#1b2b33', '#3c5a62', '#87a09a', '#d9d3b4'], light: '#e8f5d8', at: [800, 260],
      back: <><Fill d={towers} c="#3d565b" /><Fill d={lit} c="#ffe9ad" o={0.5} /><rect x={X0} y="560" width={FULL} height={H - 560} fill="#2a352f" /><rect x={X0} y="0" width={FULL} height="70" fill="#1d2622" />{many(12, (i) => <rect key={i} x={X0 + i * 262} y="0" width="16" height="560" fill="#18201c" />)}<rect x={X0} y="546" width={FULL} height="22" fill="#18201c" />{many(9, (i) => <g key={i}><rect x={X0 + 90 + i * 340} y="58" width="170" height="14" fill="#f4ffe6" /><path d={`M${X0 + 90 + i * 340} 72h170l90 500h-350z`} fill="#f4ffe6" opacity="0.045" /></g>)}
        <g><rect x="150" y="200" width="210" height="150" fill="#101513" /><rect x="160" y="210" width="190" height="130" fill="#e9eedd" /><text x="255" y="268" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="700" fontSize="40" fill="#24402a">HOLD</text><text x="255" y="306" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="600" fontSize="19" fill="#24402a">since day one</text></g>
        <rect x={X0} y="690" width={FULL} height={H - 690} fill="#1b231f" />{chart(-560, 470, 300, 170, 5)}{chart(20, 440, 330, 190, 8)}{chart(1250, 440, 330, 190, 12)}{chart(1880, 470, 300, 170, 19)}
        <path d="M1690 700l12-90h70l12 90z" fill="#7a5a34" />{[[-70, -90], [-40, -150], [6, -180], [46, -140], [80, -80]].map(([a, b], i) => <path key={i} d={`M1737 612q${a * 0.2} ${b * 0.7} ${a} ${b}q${-a * 0.2 + 18} ${-b * 0.3} ${-a} ${-b}`} fill="#3f7a3a" />)}</>,
      front: <><rect x={X0} y="786" width={FULL} height="22" fill="#a5845a" /><rect x={X0} y="808" width={FULL} height={H - 808} fill="#4a3823" /><path d="M420 786l20-34h150l16 34z" fill="#e9eedd" /><path d="M452 762h110M448 772h120" stroke="#8a948c" strokeWidth="3" /><rect x="1120" y="748" width="150" height="38" fill="#24302a" /><rect x="1128" y="756" width="134" height="6" fill="#baff86" opacity="0.7" /></> };
  },
};

const made = new Map<BossId, Scene>();
const sceneOf = (id: BossId) => { let s = made.get(id); if (!s) made.set(id, (s = SCENES[id]())); return s; };
export const arenaLight = (id: BossId) => sceneOf(id).light;

/** One half of an arena: what stands behind the boss, or the ground in front of the boss's feet. */
export function Arena({ id, layer }: { id: BossId; layer: 'back' | 'front' }) {
  const s = sceneOf(id);
  return (
    <svg className={`ar ar-${layer}`} viewBox={`${X0} 0 ${FULL} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        {layer === 'front' && <><radialGradient id="ar-mist"><stop offset="0" stopColor={s.light} stopOpacity="0.28" /><stop offset="1" stopColor={s.light} stopOpacity="0" /></radialGradient><radialGradient id="ar-water"><stop offset="0.3" stopColor="#0a2a22" stopOpacity="0.96" /><stop offset="1" stopColor="#0a2a22" stopOpacity="0" /></radialGradient></>}
        {layer === 'back' && <><linearGradient id="ar-sky" x1="0" y1="0" x2="0" y2="1">{s.sky.map((c, i) => <stop key={i} offset={[0, 0.34, 0.6, 0.82][i]} stopColor={c} />)}</linearGradient><radialGradient id="ar-glow"><stop offset="0" stopColor={s.light} stopOpacity="0.42" /><stop offset="0.5" stopColor={s.light} stopOpacity="0.12" /><stop offset="1" stopColor={s.light} stopOpacity="0" /></radialGradient></>}
        <linearGradient id="ar-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.8" /></linearGradient>
      </defs>
      {layer === 'back' ? <><rect x={X0} width={FULL} height={H} fill="url(#ar-sky)" /><ellipse cx={s.at[0]} cy={s.at[1]} rx="1100" ry="460" fill="url(#ar-glow)" />{s.back}</> : s.front}
    </svg>
  );
}
