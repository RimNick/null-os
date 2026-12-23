/**
 * PROVISIONAL ORIGINAL VECTOR ART for the Play screen (0.3.42). Everything takes its colour from `currentColor`,
 * so one scene serves every mode. Replace the components here with commissioned artwork; nothing else refers to it.
 */
export type LobbyMode = 'ranked' | 'casual' | 'standing' | 'bots';

/** Candles of the skyline: x, top, width, body share of the height. Fixed shapes, not market data. */
const FAR: Array<[number, number, number]> = [[18, 452, 30], [62, 398, 30], [106, 430, 30], [150, 346, 30], [194, 372, 30], [238, 300, 30], [282, 338, 30], [326, 392, 30], [370, 360, 30], [414, 420, 30], [458, 446, 30], [502, 410, 30], [546, 468, 30]];
const NEAR: Array<[number, number, number]> = [[-30, 330, 74], [64, 240, 74], [158, 404, 74], [252, 470, 74]];
const mirror = (list: Array<[number, number, number]>) => [...list, ...list.map(([x, y, w]) => [1600 - x - w, y, w] as [number, number, number])];
const HORIZON = 640;
const MARK = 'M30 90L55 38H66L41 90Z M57 90L82 38H93L68 90Z';

/** The arena behind the party: a hall of candle towers, the NULL mark as a lit gateway, and a floor running to it. */
export function ArenaScene() {
  return (
    <svg className="arena" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <radialGradient id="ar-sky" cx="50%" cy="50%" r="62%"><stop offset="0" stopColor="currentColor" stopOpacity="0.34" /><stop offset="0.45" stopColor="currentColor" stopOpacity="0.1" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <linearGradient id="ar-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.3" /><stop offset="1" stopColor="currentColor" stopOpacity="0.02" /></linearGradient>
        <linearGradient id="ar-near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2a20" /><stop offset="1" stopColor="#070b08" /></linearGradient>
        <linearGradient id="ar-gate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.05" /><stop offset="0.75" stopColor="currentColor" stopOpacity="0.42" /><stop offset="1" stopColor="currentColor" stopOpacity="0.6" /></linearGradient>
        <linearGradient id="ar-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.17" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
        <linearGradient id="ar-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.26" /><stop offset="0.3" stopColor="currentColor" stopOpacity="0.07" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
        <radialGradient id="ar-pool" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="currentColor" stopOpacity="0.4" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient>
        <filter id="ar-blur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.6" /></filter>
      </defs>
      <rect width="1600" height="900" fill="#070b09" />
      <rect width="1600" height="900" fill="url(#ar-sky)" />
      {mirror(FAR).map(([x, y, w]) => <g key={`f${x}`}><path d={`M${x + w / 2} ${y - 44}V${HORIZON}`} stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" /><rect x={x} y={y} width={w} height={HORIZON - y} fill="url(#ar-far)" /></g>)}
      {/* The gateway: the original logo's two strokes, standing on the horizon. */}
      <g transform={`translate(${800 - 61.5 * 11} ${HORIZON - 90 * 11}) scale(11)`}>
        <path d={MARK} fill="currentColor" fillOpacity="0.3" filter="url(#ar-blur)" />
        <path d={MARK} fill="url(#ar-gate)" />
      </g>
      {[[470, 250, 90], [1130, -250, 90], [210, 160, 120], [1390, -160, 120]].map(([x, dx, w]) => <path key={x} d={`M${x - 14} 0H${x + 14}L${x + dx + w} ${HORIZON + 60}H${x + dx - w}Z`} fill="url(#ar-beam)" />)}
      <rect y={HORIZON} width="1600" height={900 - HORIZON} fill="#060a07" />
      <rect y={HORIZON} width="1600" height={900 - HORIZON} fill="url(#ar-floor)" />
      <g stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.2">
        {Array.from({ length: 25 }, (_, i) => i - 12).map((i) => <path key={i} d={`M${800 + i * 46} ${HORIZON}L${800 + i * 230} 900`} />)}
        {[652, 670, 696, 732, 780, 842].map((y) => <path key={y} d={`M0 ${y}H1600`} />)}
      </g>
      <path d={`M0 ${HORIZON}H1600`} stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
      <ellipse cx="800" cy="724" rx="760" ry="92" fill="url(#ar-pool)" />
      {mirror(NEAR).map(([x, y, w]) => <g key={`n${x}`}><rect x={x + w / 2 - 2} y={y - 70} width="4" height="70" fill="#1b2a20" /><rect x={x} y={y} width={w} height={900 - y} fill="url(#ar-near)" /><path d={x < 800 ? `M${x + w} ${y}V900` : `M${x} ${y}V900`} stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.5" /><path d={`M${x} ${y}H${x + w}`} stroke="currentColor" strokeOpacity="0.35" /></g>)}
    </svg>
  );
}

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
