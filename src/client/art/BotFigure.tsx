import { useId } from 'react';
import type { EntryRule } from '../../core/workshop/strategy';

/**
 * A player's bot as a built machine. What it buys sets its legs, its colour and the shape on its chest screen; how greedy
 * it is sets how many lamps are lit and how much it carries on its back. Drawn from the bot's rules, never from results.
 */
export const BOT_LOOK: Record<EntryRule['kind'], { color: string; shape: string }> = {
  momentum: { color: '#b6ff7a', shape: 'M0 26 12 20 20 23 32 14 40 16 52 7 60 9 74 2' },
  dip: { color: '#7fc4f0', shape: 'M0 7 12 5 24 7 32 22 39 27 48 18 58 19 74 10' },
  breakout: { color: '#bf8cf0', shape: 'M0 20 12 15 22 19 32 14 42 18 50 14 56 6 64 7 74 2' },
  trend: { color: '#f0c465', shape: 'M0 24 16 21 28 22 42 14 56 12 74 3' },
  rocket: { color: '#5fe0a0', shape: 'M0 26 18 25 32 26 44 22 54 14 60 16 74 0' },
};
const STEEL = '#59645f', DARK = '#262d2a', LIGHT = '#8b9892', DEEP = '#141917';

export function BotFigure({ kind, greed = 3, busy = false, className = '' }: { kind: EntryRule['kind']; greed?: number; busy?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '');
  const { color, shape } = BOT_LOOK[kind];
  const hot = greed >= 5 ? '#ff9a3d' : greed === 4 ? '#f0c465' : color;
  const arm = (side: 1 | -1) => (
    <g transform={side === 1 ? undefined : 'matrix(-1 0 0 1 240 0)'}>
      <path d="M176 122 204 150 196 194" fill="none" stroke={DEEP} strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M176 122 204 150 196 194" fill="none" stroke={side === 1 ? STEEL : LIGHT} strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="204" cy="150" r="10" fill={DARK} /><circle cx="204" cy="150" r="4.5" fill={LIGHT} />
      <path d="M186 196h20l8 20-7 13-5-3 3-10-9-9-9 9 3 10-5 3-7-13z" fill={side === 1 ? LIGHT : '#b3beb8'} />
      <path d="M160 98h16q18 2 18 22v12q-18 6-34 0z" fill={color} /><path d="M178 99q16 4 16 21v12q-8 3-16 3z" fill="#000" opacity="0.28" />
    </g>
  );
  return (
    <svg className={`bot-fig k-${kind} ${busy ? 'busy' : ''} ${className}`} viewBox="0 0 240 310" aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="0" x2="1"><stop stopColor={LIGHT} /><stop offset="0.45" stopColor={STEEL} /><stop offset="1" stopColor={DARK} /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" x2="1"><stop stopColor="#fff" stopOpacity="0.32" /><stop offset="0.4" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.42" /></linearGradient>
        <radialGradient id={`${id}g`}><stop stopColor={color} stopOpacity="0.5" /><stop offset="1" stopColor={color} stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="120" cy="299" rx="88" ry="9" fill="#000" opacity="0.5" />
      <Legs kind={kind} color={color} steel={`url(#${id}s)`} />
      <g className="bot-top">
        {/* what it carries: one tank from Greedy, two and a stack of coins when it goes all in */}
        {greed >= 4 && [62, 178].map((x) => <g key={x}><rect x={x - 13} y="62" width="26" height="70" rx="12" fill={hot} /><rect x={x - 13} y="62" width="26" height="70" rx="12" fill={`url(#${id}c)`} /><rect x={x - 5} y="54" width="10" height="10" rx="2" fill={LIGHT} /></g>)}
        {greed >= 5 && [0, 1, 2].map((i) => <g key={i}><ellipse cx="120" cy={34 - i * 9} rx="26" ry="8" fill="#9c6d22" /><ellipse cx="120" cy={30 - i * 9} rx="26" ry="8" fill="#ffd467" /><ellipse cx="120" cy={30 - i * 9} rx="16" ry="4.5" fill="#d79a35" /></g>)}
        {arm(-1)}{arm(1)}
        <path d="M66 104q0-12 12-12h84q12 0 12 12l-7 92q-1 12-13 12H86q-12 0-13-12z" fill={`url(#${id}s)`} />
        <path d="M66 104q0-12 12-12h84q12 0 12 12l-1 12H67z" fill={color} /><path d="M66 104q0-12 12-12h84q12 0 12 12l-1 12H67z" fill={`url(#${id}c)`} />
        <rect x="77" y="124" width="86" height="46" rx="5" fill={DEEP} /><rect x="77" y="124" width="86" height="46" rx="5" fill={`url(#${id}g)`} opacity="0.5" />
        <path className="bot-line" d={shape} transform="translate(83 133)" pathLength="1" fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={88 + i * 16} cy="188" r="4.6" fill={i < greed ? hot : '#0d110f'} stroke="#0d110f" strokeWidth="1.5" />)}
        <rect x="104" y="80" width="32" height="14" fill={DARK} /><path d="M104 85h32M104 90h32" stroke={STEEL} strokeWidth="2" />
        <g className="bot-head">
          <path d="M72 58q0-24 26-24h44q26 0 26 24v10q0 14-14 14H86q-14 0-14-14z" fill={`url(#${id}s)`} />
          <path d="M80 36q14-6 40-6t40 6l-3 6q-16-4-37-4t-37 4z" fill={color} />
          <rect x="82" y="48" width="76" height="24" rx="12" fill={DEEP} />
          <g className="bot-eyes" fill={color}><rect x="94" y="54" width="16" height="12" rx="5" /><rect x="130" y="54" width="16" height="12" rx="5" /></g>
          <rect x="64" y="50" width="10" height="20" rx="4" fill={LIGHT} /><rect x="166" y="50" width="10" height="20" rx="4" fill={DARK} />
          {kind === 'breakout' && greed < 5 && <g><path d="M120 31V6" stroke={LIGHT} strokeWidth="4" /><path d="M106 12q14-14 28 0" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" /><circle cx="120" cy="8" r="5" fill={color} /></g>}
          {kind === 'dip' && <path d="M88 32q32-18 64 0l10 2q-42-10-84 0z" fill={STEEL} />}
        </g>
      </g>
    </svg>
  );
}

function Legs({ kind, color, steel }: { kind: EntryRule['kind']; color: string; steel: string }) {
  const hip = <path d="M84 204h72l-6 18H90z" fill={DARK} />;
  if (kind === 'momentum') return <>{hip}{/* one big wheel: it goes where the price is already going */}
    <path d="M98 214 108 262M142 214 132 262" stroke={LIGHT} strokeWidth="10" strokeLinecap="round" />
    <circle cx="120" cy="260" r="39" fill={DEEP} /><circle cx="120" cy="260" r="30" fill={steel} /><circle cx="120" cy="260" r="30" fill="none" stroke={color} strokeWidth="4" />
    <g className="bot-wheel" stroke={DEEP} strokeWidth="6"><path d="M120 234v52M94 260h52M102 242l36 36M138 242l-36 36" /></g><circle cx="120" cy="260" r="9" fill={LIGHT} /></>;
  if (kind === 'trend') return <>{hip}{/* tracks: slow and steady */}
    {[38, 134].map((x) => <g key={x}><rect x={x} y="232" width="68" height="66" rx="22" fill={DEEP} /><rect x={x + 7} y="239" width="54" height="52" rx="17" fill={steel} />
      {[252, 279].map((y) => <g key={y}><circle cx={x + 34} cy={y} r="10" fill={DARK} /><circle cx={x + 34} cy={y} r="4.5" fill={color} /></g>)}
      <path d={`M${x} 246h-4M${x} 258h-4M${x} 270h-4M${x} 282h-4M${x + 68} 246h4M${x + 68} 258h4M${x + 68} 270h4M${x + 68} 282h4`} stroke={LIGHT} strokeWidth="5" /></g>)}
    <path d="M92 216h56v26H92z" fill={steel} /></>;
  if (kind === 'rocket') return <>{hip}{/* boosters */}
    <g className="bot-flame">{[90, 150].map((x) => <g key={x}><path d={`M${x - 15} 262q15 58 30 0z`} fill="#ff9a3d" /><path d={`M${x - 8} 262q8 36 16 0z`} fill="#ffe9a8" /></g>)}</g>
    {[90, 150].map((x) => <g key={x}><path d={`M${x - 18} 216h36l4 34h-44z`} fill={steel} /><path d={`M${x - 14} 250h28l6 16h-40z`} fill={DEEP} /><path d={`M${x - 20} 232h40`} stroke={color} strokeWidth="6" /></g>)}
    <path d="M70 222 46 262l22-8zM170 222l24 40-22-8z" fill={color} /></>;
  const spring = kind === 'dip';
  return <>{hip}{[92, 148].map((x) => <g key={x}>
    {spring /* springs: it drops, then bounces */
      ? <><rect x={x - 5} y="214" width="10" height="70" fill={DARK} /><path d={`M${x - 15} 222l30 7-30 8 30 8-30 8 30 8-30 8 30 7`} fill="none" stroke={color} strokeWidth="6" strokeLinejoin="round" /></>
      : <><rect x={x - 9} y="214" width="18" height="74" fill={steel} /><rect x={x - 14} y="240" width="28" height="20" rx="6" fill={color} /><path d={`M${x - 9} 226h18M${x - 9} 272h18`} stroke={DEEP} strokeWidth="3" /></>}
    <path d={`M${x - 24} 298q0-16 16-16h18q16 0 16 16z`} fill={steel} /><path d={`M${x - 24} 298h50v-5h-49z`} fill={DEEP} /></g>)}</>;
}
