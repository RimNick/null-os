import type { ReactNode } from 'react';
import { Fill, FULL, H, Line, X0, X1, clouds, forest, many, r1, ridge, seeded, stars, swell } from './scenery';
import './scenes.css';

/**
 * A place for every tab, so none of them is a page on black (0.3.50). PROVISIONAL ORIGINAL VECTOR ART, drawn like the
 * bosses' arenas. `currentColor` is the page's own light: a clan's colour, a rank's colour, the colour of a result.
 */
export type SceneId = 'study' | 'workshop' | 'climb' | 'hall' | 'gate' | 'gallery' | 'wardrobe' | 'vault' | 'servers' | 'stadium';
type Place = { sky: [string, string, string]; light: string; at: [number, number]; art: () => ReactNode };

const LEFT = X0, C = 800;
/** The same thing on both sides of the middle, mirrored. */
const both = (f: (side: number) => ReactNode) => <>{f(1)}<g transform={`translate(${2 * C} 0) scale(-1 1)`}>{f(-1)}</g></>;
const floor = (y: number, c: string, line: string, n = 26) => <><rect x={LEFT} y={y} width={FULL} height={H - y} fill={c} />{many(n, (i) => <path key={i} d={`M${C + (i - n / 2 + 0.5) * 90} ${y}L${C + (i - n / 2 + 0.5) * 300} ${H}`} stroke={line} strokeWidth="2" />)}{[0.12, 0.3, 0.58].map((k) => <path key={k} d={`M${LEFT} ${r1(y + (H - y) * k)}H${X1}`} stroke={line} strokeWidth="2" />)}</>;
const skyline = (seed: number, base: number, min: number, vary: number, step: number) => { const r = seeded(seed); return many(Math.ceil(FULL / step), (i) => { const h = min + r() * vary; return `M${LEFT + i * step} ${base}v${r1(-h)}h${r1(step * (0.72 + r() * 0.24))}v${r1(h)}z`; }).join(''); };
const windows = (seed: number, n: number, y0: number, y1: number) => { const r = seeded(seed); return many(n, () => `M${r1(LEFT + r() * FULL)} ${r1(y0 + r() * (y1 - y0))}h5v7h-5z`).join(''); };
const cup = (x: number, y: number, k: number, c: string) => <g transform={`translate(${x} ${y}) scale(${k})`} fill={c}><path d="M-34-96h68v30q0 38-26 46v20h18v14h-52v-14h18v-20q-26-8-26-46z" /><path d="M-34-86h-20q0 40 30 42M34-86h20q0 40-30 42" fill="none" stroke={c} strokeWidth="8" /></g>;
const torso = (x: number, y: number, c: string) => <path d={`M${x} ${y}c-10-2-14-14-12-26 2-16 22-16 24 0 2 12-2 24-12 26 40 8 52 20 48 60l-10 60 6 60h-88l6-60-10-60c-4-40 8-52 48-60z`} fill={c} />;

const PLACES: Record<SceneId, Place> = {
  // Personal Trading: your own room at night, high over the city.
  study: { sky: ['#0a1420', '#1b3440', '#4f7d7a'], light: '#9fe8c6', at: [800, 420], art: () => {
    const books = (x: number, y: number, seed: number) => { const r = seeded(seed), c = ['#4b6b55', '#7a5a34', '#55486e', '#8a4d52', '#3d5d6b', '#a08a4e']; let at = x; return many(13, (i) => { const w = 9 + r() * 12, h = 46 + r() * 30, k = at; at += w + 1.5; return <rect key={i} x={r1(k)} y={r1(y - h)} width={r1(w)} height={r1(h)} fill={c[Math.floor(r() * 6)]} opacity="0.75" />; }); };
    return <><Fill d={stars(14, 160, 260)} c="#dff5ff" o={0.6} /><Fill d={clouds(18, 14, 120, 360, 380)} c="#0b1a24" o={0.4} />
      <Fill d={skyline(33, 640, 120, 250, 58)} c="#24464c" /><Fill d={windows(35, 420, 300, 620)} c="#ffe2a0" o={0.55} /><Fill d={skyline(39, 660, 40, 190, 92)} c="#132a30" /><Fill d={windows(41, 420, 460, 650)} c="#ffe2a0" o={0.75} />
      <rect x={LEFT} y="640" width={FULL} height={H - 640} fill="#0c1412" />
      <g fill="#0e1816">{[-150, 316, 782, 1248, 1714].map((x) => <rect key={x} x={x} y="0" width="36" height="650" />)}<rect x={LEFT} y="0" width={FULL} height="44" /><rect x={LEFT} y="624" width={FULL} height="30" /><rect x={LEFT} y="300" width={FULL} height="12" /></g>
      {both((s) => <g key={s}><rect x={LEFT} y="0" width="566" height="700" fill="#121d19" />{[170, 320, 470, 620].map((y, i) => <g key={y}><rect x="-640" y={y} width="430" height="12" fill="#2b3a2f" />{books(-620, y, 50 + i * 7 + s)}{i % 2 ? <g transform={`translate(-300 ${y})`}><path d="M-22 0l-6-38h56l-6 38z" fill="#7a5a34" /><path d="M0-36q-50-14-52-60 44 2 52 50 6-60 40-72 8 54-40 82z" fill="#4c8a56" /></g> : cup(-300, y - 14, 0.62, '#c9a95c')}</g>)}</g>)}
      <path d="M-120 44v70M-168 160l22-46h52l22 46z" stroke="#1b2a22" strokeWidth="6" fill="#d8b56a" /><path d="M-168 160h96l130 480h-356z" fill="#ffe2a0" opacity="0.07" /><path d="M1720 44v70M1672 160l22-46h52l22 46z" stroke="#1b2a22" strokeWidth="6" fill="#d8b56a" /><path d="M1672 160h96l130 480h-356z" fill="#ffe2a0" opacity="0.07" /></>;
  } },
  // Workshop: a machine shop with the lamps on.
  workshop: { sky: ['#15100a', '#2a1f13', '#4a3620'], light: '#ffc879', at: [800, 300], art: () => {
    const gear = (x: number, y: number, r: number, n: number, c: string, slow: string) => <g key={`${x}${y}`} transform={`translate(${x} ${y})`}><g className={`sc-gear ${slow}`}><path fillRule="evenodd" fill={c} d={`${many(n * 4, (i) => { const a = (i / (n * 4)) * Math.PI * 2, k = i % 4 < 2 ? r : r * 0.84; return `${i ? 'L' : 'M'}${r1(Math.cos(a) * k)} ${r1(Math.sin(a) * k)}`; }).join('')}ZM${r1(r * 0.6)} 0A${r1(r * 0.6)} ${r1(r * 0.6)} 0 1 0 ${r1(-r * 0.6)} 0A${r1(r * 0.6)} ${r1(r * 0.6)} 0 1 0 ${r1(r * 0.6)} 0Z`} /><path d={`M${-r * 0.62} 0H${r * 0.62}M0 ${-r * 0.62}V${r * 0.62}`} stroke={c} strokeWidth={r * 0.13} /><circle r={r * 0.2} fill={c} /></g></g>;
    const tools = (x: number, y: number) => <g transform={`translate(${x} ${y})`} fill="#a88a5c"><path d="M0 0h16v96H0zM-14 0h44v-26h-58z" /><path d="M70-26a24 24 0 1 0 28 0v22h-28zM77 18h14v90H77z" /><path d="M138-28h10v66h-10zM132 38h22v66h-22z" fill="#bd737b" /><path d="M200-28l70 22v16l-70 4zM196-28h12v44h-34v-30z" /><path d="M12 150h110v14H12zM30 136h12v14H30z" /><path d="M160 140a26 26 0 1 1 0 46v-14a13 13 0 1 0 0-18z" /></g>;
    const lamp = (x: number) => <g key={x}><path d={`M${x} 0v110`} stroke="#0d0905" strokeWidth="6" /><path d={`M${x - 62} 156q8-46 62-50 54 4 62 50z`} fill="#6a4c26" /><path d={`M${x - 52} 156h104l150 500h-404z`} fill="#ffd694" opacity="0.09" /><ellipse cx={x} cy="158" rx="48" ry="9" fill="#fff0c8" /></g>;
    return <><g fill="#1d150c">{many(16, (i) => <rect key={i} x={LEFT + i * 190} y="0" width="8" height="700" />)}</g>
      {both((s) => <g key={s}><rect x="-640" y="180" width="480" height="300" fill="#4a3520" /><g fill="#33230f">{many(120, (i) => <circle key={i} cx={-620 + (i % 20) * 23} cy={196 + Math.floor(i / 20) * 52} r="3.4" />)}</g>{tools(-580, 240)}<g transform="translate(-300 250)">{tools(0, 0)}</g>
        {gear(20, 130, 130, 14, '#5b4224', '')}{gear(206, 236, 84, 10, '#75562e', 'back')}{gear(-60, 330, 70, 9, '#46331b', 'back')}
        <rect x="-660" y="600" width="560" height="20" fill="#6b4c29" /><g fill="#2c1f10"><rect x="-630" y="620" width="16" height="120" /><rect x="-150" y="620" width="16" height="120" /></g><g fill="#8a6a3d"><rect x="-600" y="530" width="100" height="70" /><rect x="-480" y="556" width="76" height="44" fill="#4f7a52" /></g>
        <g stroke="#c98d3f" strokeWidth="24" fill="none" strokeLinecap="round"><path d="M-240 600v-70l90-90 100 40" /></g><circle cx="-240" cy="530" r="20" fill="#2c1f10" /><circle cx="-150" cy="440" r="18" fill="#2c1f10" /><path d="M-56 462l34 6-6 28M-56 490l20 18" stroke="#d8d2c0" strokeWidth="9" fill="none" /></g>)}
      <g fill="#231809"><rect x="420" y="70" width="760" height="22" /><path d="M520 92v60M1080 92v60" stroke="#231809" strokeWidth="7" /></g>{[-420, 120, 1480, 2020].map(lamp)}
      {floor(700, '#1a120a', '#3a2916')}<rect x={LEFT} y="690" width={FULL} height="14" fill="#5a4022" /></>;
  } },
  // Academy: the climb. Lessons are the camps on the way to the summit.
  climb: { sky: ['#131735', '#4b4a7d', '#e79b86'], light: '#ffd2a8', at: [800, 380], art: () => {
    const [far] = ridge(51, 470, 120, 170), [mid] = ridge(57, 600, 100, 130, (m) => 40 - 60 * Math.abs(m));
    return <><Fill d={stars(19, 190, 280)} c="#fff" o={0.65} /><circle cx="800" cy="500" r="120" fill="#ffe7c4" /><circle cx="800" cy="500" r="420" fill="url(#ar-glow)" /><Fill d={clouds(25, 20, 260, 520, 420)} c="#f3b59c" o={0.28} />
      <Fill d={far} c="#5d568a" /><path d="M250 780L560 420 640 470 800 150 940 400 1010 360 1370 780Z" fill="#3d3a66" /><path d="M800 150L940 400 1010 360 1370 780H880L830 560 870 420z" fill="#2b2950" /><path d="M800 150l-86 172 44-26 30 40 26-46 38 38 32-42 24 24z" fill="#ffeadb" />
      <path d="M800 152v-62" stroke="#1b1a33" strokeWidth="5" /><path className="sc-flag" d="M802 92h58l-14 17 14 17h-58z" fill="#baff86" /><Line d="M800 170q46 60 20 110t-60 90 50 90-90 100 110 100-70 90" c="#ffd2a8" w={5} o={0.45} />
      <Fill d={mid} c="#2a2a52" />{both((s) => <path key={s} d="M-700 900V360L-560 260-470 330-380 230-210 520-60 640 130 760 200 900Z" fill="#1c1d3d" />)}<Fill d={forest(63, 86, 740, 150, 200)} c="#15172f" /><Fill d={swell(762, 26, 330, 1)} c="#101226" /><Fill d={forest(67, 40, 830, 260, 620)} c="#0a0c1c" /><Fill d={swell(836, 22, 260, 3)} c="#0a0c1c" />
      <g transform="translate(-150 720)"><path d="M0 40L60-40 120 40z" fill="#e0914f" /><path d="M60-40L120 40H78z" fill="#a8602d" /><path d="M46 40l14-44 14 44z" fill="#ffe2a0" /><circle cx="60" cy="20" r="90" fill="#ffc879" opacity="0.12" /></g></>;
  } },
  // Clans: the war hall. Your colours hang on the left, the rival's on the right.
  hall: { sky: ['#0a0d0e', '#182022', '#2c383a'], light: 'currentColor', at: [800, 360], art: () => {
    const pillar = (x: number, w: number) => <g key={x}><rect x={x} y="0" width={w} height="710" fill="#202a2b" /><rect x={x + w * 0.66} y="0" width={w * 0.34} height="710" fill="#161d1e" /><path d={`M${x - 14} 0h${w + 28}v40l-14 26h${-w}l-14-26z M${x - 16} 710h${w + 32}v-46h${-w - 32}z`} fill="#2f3c3d" /></g>;
    const flag = (x: number, w: number, y: number, mine: boolean) => <g key={x} color={mine ? undefined : '#bd737b'}><path className="sc-cloth" d={`M${x} 40h${w}v${y}l${-w / 2} 70-${w / 2}-70z`} fill="currentColor" opacity="0.9" /><path d={`M${x + 13} 40h${w - 26}v${y - 8}l${-(w - 26) / 2} 58-${(w - 26) / 2}-58z`} fill="#0d1314" opacity="0.62" /><g transform={`translate(${x + w / 2} ${40 + y * 0.52}) scale(${w / 130})`} fill="currentColor">{mine ? <path d="M-34 34L-6-40H12L-16 34zM6 34L34-40H52L24 34z" transform="translate(-9 0)" /> : <path d="M-54 0Q0-54 54 0 0 54-54 0zM0-20a20 20 0 1 0 .1 0z" fillRule="evenodd" />}</g><rect x={x - 14} y="30" width={w + 28} height="14" fill="#8a7440" /></g>;
    const fire = (x: number, i: number, mine: boolean) => <g key={x} transform={`translate(${x} 640)`} color={mine ? undefined : '#bd737b'}><circle cy="-60" r="210" fill="currentColor" opacity="0.07" /><circle cy="-60" r="110" fill="currentColor" opacity="0.12" /><path d="M-9 90L-4 0H4L9 90zM-46-22H46L30 6H-30z" fill="#3a4647" /><g className="sc-fire" style={{ animationDelay: `${i * -0.4}s` }}><path d="M-34-22Q-44-70-10-104-14-76 6-124 38-86 34-22z" fill="currentColor" /><path d="M-16-22Q-20-52 2-72 22-48 16-22z" fill="#fff" opacity="0.7" /></g></g>;
    return <>{many(5, (i) => <path key={i} d={`M${540 + i * 110} 600V200q0-54 40-80 40 26 40 80V600z`} fill="#55696b" opacity="0.4" />)}<path d="M520 600h560v110H520z" fill="#1a2324" /><path d="M620 560h360l40 60H580zM560 620h480l44 90H516z" fill="#253031" />
      {pillar(LEFT + 60, 90)}{pillar(-330, 96)}{pillar(40, 100)}{pillar(400, 74)}{pillar(1126, 74)}{pillar(1460, 100)}{pillar(1834, 96)}{pillar(2150, 90)}
      {[flag(-550, 190, 430, true), flag(-190, 190, 470, true), flag(196, 150, 380, true), flag(1254, 150, 380, false), flag(1600, 190, 470, false), flag(1960, 190, 430, false)]}
      {floor(710, '#141b1c', '#2a3637')}<path d="M640 710h320l260 190H380z" fill="currentColor" opacity="0.13" />{[fire(-250, 0, true), fire(170, 1, true), fire(1430, 2, false), fire(1850, 3, false)]}</>;
  } },
  // Season: the gate at the end of the track.
  gate: { sky: ['#0b0a12', '#2b1f2c', '#8a5c37'], light: '#ffd98a', at: [800, 330], art: () => <>
    <Fill d={stars(23, 300, 420)} c="#ffe9c4" o={0.7} /><g className="sc-aurora">{[0, 1, 2].map((i) => <path key={i} d={`M${LEFT} ${200 + i * 60}Q${100 + i * 90} ${40 + i * 40} 800 ${190 + i * 40}T${X1} ${120 + i * 60}V${310 + i * 60}Q1500 ${250 + i * 60} 800 ${330 + i * 30}T${LEFT} ${380 + i * 40}Z`} fill={['#edca77', '#bd8aff', '#edca77'][i]} opacity="0.07" />)}</g>
    <circle cx="800" cy="360" r="560" fill="url(#ar-glow)" /><g fill="none"><circle cx="800" cy="360" r="306" stroke="#2a1d10" strokeWidth="78" /><circle cx="800" cy="360" r="306" stroke="#8a6a35" strokeWidth="56" /><circle cx="800" cy="360" r="334" stroke="#edca77" strokeWidth="5" /><circle cx="800" cy="360" r="279" stroke="#ffeeb8" strokeWidth="7" /><g className="sc-ring"><circle cx="800" cy="360" r="306" stroke="#ffe9a8" strokeWidth="18" strokeDasharray="8 56.1" /></g></g><circle cx="800" cy="360" r="276" fill="#ffe2a0" opacity="0.13" /><path d="M690 510L800 210H856L746 510ZM800 510L910 210H966L856 510Z" transform="translate(-28 0)" fill="#ffe9ad" opacity="0.2" />
    <Fill d={ridge(71, 640, 90, 130, (m) => -90 * Math.abs(m))[0]} c="#2b1c1c" /><Fill d={skyline(75, 720, 20, 150, 74)} c="#1b1214" /><Fill d={windows(77, 320, 590, 715)} c="#ffd98a" o={0.6} />
    <path d="M440 712h720l30 30H410zM390 742h820l34 32H356zM336 774h928l40 36H296z" fill="#4a3620" /><path d="M440 712h720M390 742h820M336 774h928" stroke="#edca77" strokeOpacity="0.6" strokeWidth="3" /><rect x={LEFT} y="808" width={FULL} height="100" fill="#120c0b" /><path d="M660 712h280l170 190H490z" fill="#ffd98a" opacity="0.12" />
    {both((s) => <g key={s}>{[-560, -270, 60].map((x, i) => <g key={x}><path d={`M${x} 812V${470 - i * 40}l34-60 34 60v${342 + i * 40}z`} fill="#3a2a1a" /><path d={`M${x + 34} ${410 - i * 40}l34 60v${342 + i * 40}h-34z`} fill="#251a10" /><path d={`M${x + 24} ${520 - i * 40}h20v170h-20z`} fill="#edca77" opacity="0.75" /></g>)}</g>)}</> },
  // Profile: your own wing of the hall of fame.
  gallery: { sky: ['#0b0f0d', '#1b2620', '#33453a'], light: 'currentColor', at: [800, 330], art: () => {
    const niche = (x: number, i: number) => <g key={x}><path d={`M${x} 650V250a90 90 0 0 1 180 0V650z`} fill="#0d1411" /><path d={`M${x + 10} 650V252a80 80 0 0 1 160 0V650z`} fill="currentColor" opacity="0.13" /><path d={`M${x + 60} 170h60l50 480h-160z`} fill="#fff6d8" opacity="0.07" /><path d={`M${x + 36} 650V548h108V650zM${x + 26} 548h128v-16H${x + 26}z`} fill="#4a5a50" /><path d={`M${x + 96} 548h48V650h-48z`} fill="#37453c" />{i % 2 ? cup(x + 90, 520, 1.35, '#d8b660') : <><path d={`M${x + 90} 392l58 22v54q0 40-58 64-58-24-58-64v-54z`} fill="#d8b660" /><path d={`M${x + 90} 408l44 16v44q0 28-44 48z`} fill="#8f7434" /></>}</g>;
    return <><g fill="#22302a">{many(14, (i) => <rect key={i} x={LEFT + 20 + i * 224} y="0" width="22" height="700" />)}</g><rect x={LEFT} y="74" width={FULL} height="16" fill="#8f7434" opacity="0.7" /><rect x={LEFT} y="0" width={FULL} height="74" fill="#141c18" />
      {[-660, -440, -220, 0].map((x, i) => niche(x, i))}{[1420, 1640, 1860, 2080].map((x, i) => niche(x, i + 1))}
      <path d="M430 700V330a370 330 0 0 1 740 0V700z" fill="#0f1713" /><path d="M460 700V334a340 304 0 0 1 680 0V700z" fill="currentColor" opacity="0.14" /><path d="M445 700V332a355 317 0 0 1 710 0V700" fill="none" stroke="#c9a95c" strokeWidth="6" /><path d="M560 60h70l190 640H600zM1040 60h-70L780 700h220z" fill="currentColor" opacity="0.13" />
      {floor(700, '#131b17', '#2b3a32')}<ellipse cx="800" cy="770" rx="560" ry="60" fill="currentColor" opacity="0.16" /><path d={`M${LEFT} 694H${X1}`} stroke="#c9a95c" strokeWidth="5" opacity="0.7" /></>;
  } },
  // Collection: backstage, before you go on.
  wardrobe: { sky: ['#0f0a18', '#241838', '#43305f'], light: '#d7b4ff', at: [800, 330], art: () => {
    const rail = (x: number, seed: number) => { const r = seeded(seed), c = ['#7a5a9e', '#4c8a56', '#a8703c', '#4a6a96', '#9b4f5c', '#c9a95c', '#3c4a44']; return <g key={x}><path d={`M${x} 700V262h330V700`} stroke="#0e0917" strokeWidth="11" fill="none" />{many(10, (i) => { const w = 38, a = x + 16 + i * 30, h = 170 + r() * 110; return <path key={i} d={`M${r1(a + w / 2)} 266v16l${w / 2 + 4} 22-7 ${r1(h)}h${-w}l-6-${r1(h)}z`} fill={c[Math.floor(r() * 7)]} opacity="0.85" stroke="#1a1028" strokeWidth="2" />; })}</g>; };
    const mirror = (x: number) => <g key={x}><rect x={x} y="170" width="230" height="400" rx="8" fill="#130c1f" /><rect x={x + 26} y="196" width="178" height="348" fill="#8f7bb5" opacity="0.4" /><path d={`M${x + 40} 440l120-240h40l-150 300z`} fill="#fff" opacity="0.09" />{many(7, (i) => <g key={i} fill="#ffe6b8">{[x + 13, x + 217].map((q) => <g key={q}><circle cx={q} cy={196 + i * 58} r="26" opacity="0.13" /><circle cx={q} cy={196 + i * 58} r="8.5" /></g>)}</g>)}<rect x={x - 30} y="590" width="290" height="16" fill="#5a4380" /><rect x={x - 20} y="606" width="270" height="94" fill="#2a1c42" /><path d={`M${x + 115} 606v94M${x + 40} 650h30M${x + 160} 650h30`} stroke="#7a5fa8" strokeWidth="5" /></g>;
    return <><g fill="#1a1129">{many(22, (i) => <rect key={i} x={LEFT + i * 140} y="0" width="70" height="700" />)}</g>{both((s) => <g key={s}>{rail(-690, 81 + s)}{mirror(-310)}{torso(20, 480, '#6b5590')}<path d="M20 680v30M-20 712h80" stroke="#0e0917" strokeWidth="9" /></g>)}
      {many(6, (i) => { const x = 330 + i * 188; return <g key={i}><rect x={x - 22} y="40" width="44" height="46" fill="#0a0612" /><path d={`M${x - 20} 86h40L${800 + (x - 800) * 0.34 + 90} 700H${800 + (x - 800) * 0.34 - 90}z`} fill="#e9d6ff" opacity="0.06" /></g>; })}<rect x={LEFT} y="24" width={FULL} height="18" fill="#0a0612" />
      {floor(700, '#1a1129', '#36254f')}<ellipse cx="800" cy="772" rx="520" ry="58" fill="#d7b4ff" opacity="0.13" /></>;
  } },
  // Loot: inside the vault.
  vault: { sky: ['#0d0c07', '#27210f', '#4d4019'], light: '#ffdc85', at: [800, 360], art: () => {
    const bars = (x: number, y: number, n: number) => many(n, (row) => many(n - row, (i) => { const a = x + i * 78 + row * 39, b = y - row * 36; return <g key={`${row}-${i}`}><path d={`M${a} ${b}l10-34h52l10 34z`} fill="#d9ad4c" /><path d={`M${a + 10} ${b - 34}h52l-5-7H${a + 15}z`} fill="#ffe9a8" /><path d={`M${a + 48} ${b}l6-34h8l10 34z`} fill="#94702a" /></g>; }));
    const coins = (x: number, y: number, n: number) => many(n, (i) => <g key={i}><ellipse cx={x} cy={y - i * 10} rx="30" ry="9" fill="#8a6826" /><ellipse cx={x} cy={y - 4 - i * 10} rx="30" ry="9" fill="#e6be5e" /></g>);
    return <><g>{many(38, (i) => many(7, (j) => <g key={`${i}-${j}`}><rect x={LEFT + 6 + i * 79} y={30 + j * 92} width="71" height="84" fill="#3a3116" /><rect x={LEFT + 12 + i * 79} y={36 + j * 92} width="59" height="72" fill={(i * 7 + j * 5) % 11 ? '#2b240f' : '#6a5724'} /><circle cx={LEFT + 41 + i * 79} cy={78 + j * 92} r="7" fill="#8a7030" /></g>))}</g>
      <circle cx="800" cy="350" r="372" fill="#191407" /><circle cx="800" cy="350" r="346" fill="#4e411c" /><circle cx="800" cy="350" r="306" fill="#2a220d" /><circle cx="800" cy="350" r="300" fill="url(#ar-glow)" />{many(24, (i) => { const a = (i / 24) * Math.PI * 2; return <circle key={i} cx={r1(800 + Math.cos(a) * 326)} cy={r1(350 + Math.sin(a) * 326)} r="9" fill="#a98b3d" />; })}
      {floor(690, '#1b1608', '#40351a')}{both((s) => <g key={s}>{bars(-700, 800, 5)}{bars(-250, 780, 4)}{coins(-300, 806, 9)}{coins(110, 790, 6)}{coins(176, 806, 3)}{coins(-350, 830, 4)}</g>)}</>;
  } },
  // Settings: the room behind the game.
  servers: { sky: ['#060b0b', '#0f1e1c', '#1c3a34'], light: '#8fe8c0', at: [800, 400], art: () => {
    const rack = (k: number) => { const x0 = C - 1640 + k * 330, w = 270, sh = k * 26, r = seeded(90 + k); return <g key={k}><path d={`M${x0} ${-20 + sh}h${w}v${800 - sh * 1.7}h${-w}z`} fill="#0b1413" /><path d={`M${x0 + w} ${-20 + sh}l50 ${20}v${760 - sh * 1.7}l-50 20z`} fill="#142321" />{many(11, (j) => { const y = 30 + sh + j * (58 - k * 2); return <g key={j}><rect x={x0 + 16} y={y} width={w - 32} height={44 - k * 2} fill="#152523" />{many(9, (i) => r() > 0.35 && <rect key={i} className={r() > 0.8 ? 'sc-led' : undefined} style={{ animationDelay: `${-((i * 7 + j * 3) % 9) / 3}s` }} x={x0 + 30 + i * 16} y={y + 14} width="8" height="7" fill={r() > 0.86 ? '#edca77' : '#8fe8c0'} />)}<path d={`M${x0 + 186} ${y + 17}h60M${x0 + 186} ${y + 25}h60`} stroke="#2f4d47" strokeWidth="3" /></g>; })}</g>; };
    return <><rect x="640" y="180" width="320" height="480" fill="#8fe8c0" opacity="0.1" /><rect x="700" y="260" width="200" height="400" fill="#8fe8c0" opacity="0.12" />{both((s) => <g key={s}>{[0, 1, 2, 3].map(rack)}</g>)}{[90, 130, 160].map((y, i) => <path key={y} d={`M${LEFT} ${y - 90 + i * 8}Q800 ${y + 40} ${X1} ${y - 90 + i * 8}`} stroke={['#1f3a35', '#8a7440', '#28504a'][i]} strokeWidth="9" fill="none" />)}{floor(720, '#0a1211', '#1d3430')}</>;
  } },
  // Loading and results: the arena everyone walks into.
  stadium: { sky: ['#06090b', '#121b1f', '#25343a'], light: 'currentColor', at: [800, 300], art: () => {
    const crowd = (seed: number, y0: number, h: number, n: number) => { const r = seeded(seed); return many(n, () => { const x = LEFT + r() * FULL, m = (x - C) / 1500; return `M${r1(x)} ${r1(y0 - 130 * m * m + r() * h)}h8v8h-8z`; }).join(''); };
    const tier = (y: number, c: string) => <path d={`M${LEFT} ${y - 130}Q800 ${y + 130} ${X1} ${y - 130}V${H}H${LEFT}Z`} fill={c} />;
    return <><g stroke="#1d2a30" strokeWidth="9" fill="none"><path d={`M${LEFT} 60Q800 200 ${X1} 60M${LEFT} 110Q800 250 ${X1} 110`} />{many(30, (i) => { const x = LEFT + 50 + i * 100, m = (x - C) / 1500; return <path key={i} d={`M${x} ${130 - 70 * m * m}l50 46`} strokeWidth="5" />; })}</g>
      {tier(330, '#0f171a')}<Fill d={crowd(101, 330, 70, 520)} c="#9fb0b5" o={0.3} />{tier(430, '#131d21')}<Fill d={crowd(103, 440, 84, 620)} c="#b9c8cb" o={0.35} /><Fill d={crowd(105, 440, 84, 160)} c="currentColor" o={0.8} />{tier(548, '#0a1012')}
      {[-520, -140, 250, 1350, 1740, 2120].map((x, i) => <g key={x}><g className="sc-beam" style={{ animationDelay: `${i * -1.7}s`, transformOrigin: `${x}px 130px` }}><path d={`M${x - 20} 130h40L${C + (x - C) * 0.4 + 170} 780H${C + (x - C) * 0.4 - 170}z`} fill="currentColor" opacity="0.1" /></g><rect x={x - 46} y="100" width="92" height="34" fill="#0a1012" />{[-30, 0, 30].map((q) => <circle key={q} cx={x + q} cy="118" r="11" fill="#fff" />)}<circle cx={x} cy="118" r="80" fill="currentColor" opacity="0.13" /></g>)}
      <path d={`M${LEFT} 660Q800 600 ${X1} 660V${H}H${LEFT}Z`} fill="#10181a" /><ellipse cx="800" cy="800" rx="1180" ry="150" fill="currentColor" opacity="0.12" /><ellipse cx="800" cy="800" rx="1050" ry="120" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="4" /><ellipse cx="800" cy="800" rx="520" ry="58" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="3" /></>;
  } },
};

/** The still place behind a page. `quiet` darkens the middle column, where the page's own content sits. */
export function Scene({ id, tint, quiet = true }: { id: SceneId; tint?: string; quiet?: boolean }) {
  const p = PLACES[id];
  return (
    <div className={`scene ${quiet ? 'quiet' : ''}`} data-scene={id} style={tint ? { color: tint } : undefined} aria-hidden>
      <svg viewBox={`${X0} 0 ${FULL} ${H}`} preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1">{p.sky.map((c, i) => <stop key={i} offset={[0, 0.4, 0.75][i]} stopColor={c} />)}</linearGradient>
          <radialGradient id="ar-glow"><stop offset="0" stopColor={p.light} stopOpacity="0.42" /><stop offset="0.5" stopColor={p.light} stopOpacity="0.12" /><stop offset="1" stopColor={p.light} stopOpacity="0" /></radialGradient>
        </defs>
        <rect x={X0} width={FULL} height={H} fill="url(#sc-sky)" /><ellipse cx={p.at[0]} cy={p.at[1]} rx="1100" ry="460" fill="url(#ar-glow)" />
        {p.art()}
      </svg>
    </div>
  );
}
