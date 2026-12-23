import { useEffect, useRef } from 'react';
import { SLASH_A, SLASH_B } from '../components/Logo';
import { emitAudio, type AudioEvent } from '../audio/hooks';
import './startup.css';

/**
 * Startup (0.3.37): in a dark room the two NULL slashes flicker like a failing light, each on its own rhythm, and catch.
 * Then they move into place and the rest of NULL//OS slides out from behind them. Skippable at any time.
 *
 * All styles share one timeline (startup.css). Returning players join it at `skip` and leave it at `end`, so the
 * flicker keeps its pace instead of being sped up. The screen is pure black until `dark`, just before the first strike they
 * see. The room never brightens more than three times in a second.
 */
export const STARTUP = {
  first: { skip: -250, dark: 420, end: 4250 },
  returning: { skip: 600, dark: 940, end: 3700 },
  stillMs: 800,
  /** Times on the shared timeline. The strikes match the peaks of su-room-strike. */
  strikes: [440, 960, 1420],
  glow: 2050,
  wordmark: 2500,
};

/** Chakra Petch 600 outlines (OFL), 150 units tall, so the wordmark never waits for a font. */
const N = 'M0 0H22.7L93.4 109.1H93.9V0H117.6V150H94.9L24.2 41.1H23.8V150H0Z';
const U = 'M0 124.9V0H24.9V116.6L37.1 128.6H81.2L93.4 116.6V0H118.3V124.9L93.2 150H25.1Z';
const L = 'M0 0H24.9V128.8H100.3V150H0Z';
const O = 'M0 125.8V24.2L24.2 0H98.4L122.6 24.2V125.8L98.4 150H24.2ZM85.5 128.6 97.7 116.6V33.4L85.5 21.4H37.1L24.9 33.4V116.6L37.1 128.6Z';
const S = 'M0 127.9V109.1H24.4V120.4L32.6 128.6H79.3L87.9 120V92.4L79.5 84H22.5L0.4 62.1V22.1L22.5 0H88.5L110.6 22.1V41.1H86.1V29.6L77.8 21.4H33.2L24.9 29.6V54.4L33.2 62.6H90.2L112.3 84.6V127.5L89.8 150H22.1Z';
/** Letters by distance from the slashes, which is the order they appear in. */
const LEFT = [{ d: L, x: 709.7 }, { d: L, x: 583.4 }, { d: U, x: 439.1 }, { d: N, x: 295.5 }];
const RIGHT = [{ d: O, x: 1043.7 }, { d: S, x: 1192.3 }];
const SLASHES = `${SLASH_A} ${SLASH_B}`;
const SLASH_HOME = 'translate(922.9 450) scale(2.885) translate(-61.5 -64)';

/** Decorative candles on the wall behind the logo. A fixed drawing, not market data. */
const WALL = Array.from({ length: 48 }, (_, i) => {
  const mid = (k: number) => 470 - k * 3.2 + Math.sin(k * 0.55) * 62 + Math.sin(k * 1.7 + 1) * 34;
  const open = mid(i), close = mid(i + 1);
  return { x: 10 + i * 33.5, top: Math.min(open, close), h: Math.max(6, Math.abs(open - close)), wick: 12 + ((i * 37) % 29), up: close < open };
});

function Letters({ set, side }: { set: typeof LEFT; side: 'l' | 'r' }) {
  return <>{set.map((g, i) => (
    <g key={g.x} transform={`translate(${g.x} 375)`}><path className={`su-letter ${side}`} style={{ ['--i' as string]: i }} d={g.d} /></g>
  ))}</>;
}

/** One slash as a light tube: cold glass, then a glow of stacked strokes (cheaper to animate than a blur) and a hot core. */
function Tube({ d, side }: { d: string; side: 'a' | 'b' }) {
  return (
    <g>
      <path className="su-cold" d={d} />
      <g className={`su-tube ${side}`}>
        {[36, 31, 26, 21, 17, 13, 9, 6, 3].map((w) => <path key={w} className="su-glow" d={d} strokeWidth={w} />)}
        <path className="su-fill" d={d} />
        <path className="su-hot" d={d} />
      </g>
    </g>
  );
}

export function Startup({ returning, reducedMotion, calm = false, onDone }: { returning: boolean; reducedMotion: boolean; calm?: boolean; onDone: () => void }) {
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  // Calm has no strikes to show, so it always takes the shorter cut.
  const cut = returning || calm ? STARTUP.returning : STARTUP.first;
  useEffect(() => {
    const cues: Array<[AudioEvent, number]> = reducedMotion ? [['startup.wordmark', 0]] : [
      ...(calm ? [] : STARTUP.strikes.map((t): [AudioEvent, number] => ['startup.flicker', t])),
      ['startup.glow', STARTUP.glow], ['startup.wordmark', STARTUP.wordmark],
    ];
    const skip = reducedMotion ? 0 : cut.skip;
    const timers = cues.filter(([, t]) => t >= skip).map(([e, t]) => setTimeout(() => emitAudio(e), t - skip));
    timers.push(setTimeout(finish, reducedMotion ? STARTUP.stillMs : cut.end - cut.skip));
    const key = () => finish();
    window.addEventListener('keydown', key);
    return () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className={`startup ${reducedMotion ? 'still' : calm ? 'run calm' : 'run'}`}
      style={{ ['--skip' as string]: `${cut.skip}ms`, ['--end' as string]: `${cut.end}ms`, ['--dark' as string]: `${calm ? 840 : cut.dark}ms` }}
      onClick={finish} role="presentation" data-testid="startup"
    >
      <div className="su-scene"><div className="su-dark">
        <div className="su-room"><i className="su-lit" /></div>
        <div className="su-green" />
        <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-label="NULL//OS" role="img">
          <defs>
            <radialGradient id="su-fall" gradientUnits="userSpaceOnUse" cx="800" cy="450" r="640"><stop offset="0" stopColor="#fff" /><stop offset="0.45" stopColor="#fff" stopOpacity="0.45" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
            <mask id="su-wall-mask"><rect width="1600" height="900" fill="url(#su-fall)" /></mask>
            <linearGradient id="su-shine" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.85" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            <linearGradient id="su-floor" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="535" y2="640"><stop offset="0" stopColor="#fff" stopOpacity="0.2" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            <mask id="su-floor-mask"><rect y="535" width="1600" height="110" fill="url(#su-floor)" /></mask>
            {/* Slanted edges of the slashes: letters appear from behind them. */}
            <clipPath id="su-clip-l"><path d="M0 200H988L748 700H0Z" /></clipPath>
            <clipPath id="su-clip-r"><path d="M1097.8 200H1600V700H857.4Z" /></clipPath>
            <clipPath id="su-word-clip">
              {[...LEFT, ...RIGHT].map((g) => <path key={g.x} d={g.d} clipRule="evenodd" transform={`translate(${g.x} 375)`} />)}
              <path d={SLASHES} transform={SLASH_HOME} />
            </clipPath>
          </defs>

          <g className="su-wall-out"><g className="su-wall" mask="url(#su-wall-mask)"><g className="su-lit">
            {WALL.map((c) => <g key={c.x}><rect x={c.x + 7.2} y={c.top - c.wick} width="1.6" height={c.h + c.wick * 2} /><rect x={c.x} y={c.top} width="16" height={c.h} rx="1.5" /></g>)}
          </g></g></g>

          <g mask="url(#su-floor-mask)"><g className="su-floor" transform="translate(0 1064) scale(1 -1)">
            {[...LEFT, ...RIGHT].map((g) => <path key={g.x} className="w" d={g.d} transform={`translate(${g.x} 375)`} />)}
            <path className="s" d={SLASHES} transform={SLASH_HOME} />
          </g></g>
          <g clipPath="url(#su-clip-l)"><Letters set={LEFT} side="l" /></g>
          <g clipPath="url(#su-clip-r)"><Letters set={RIGHT} side="r" /></g>
          <g className="su-mark">
            <Tube d={SLASH_A} side="a" />
            <Tube d={SLASH_B} side="b" />
          </g>
          <g clipPath="url(#su-word-clip)"><g transform="skewX(-25.6)"><rect className="su-sweep" x="0" y="360" width="170" height="180" fill="url(#su-shine)" /></g></g>
        </svg>
      </div></div>
      <div className="startup-skip">Click or press any key to skip</div>
    </div>
  );
}
