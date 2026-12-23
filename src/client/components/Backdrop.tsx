import type { NavTarget } from '../screens/TopNav';

/** Each tab's own light behind the page. Colours only from the approved palette. */
const TINT: Partial<Record<NavTarget, string>> = {
  profile: 'var(--gold)', collection: 'var(--amethyst)', avatar: 'var(--amethyst)', loot: 'var(--gold)', season: 'var(--gold)', bosses: 'var(--crimson)', clans: 'var(--null-green)',
};
/** Candle skyline: x, top, width. Fixed shapes, not market data. */
const TOWERS: Array<[number, number, number]> = [[-20, 640, 60], [72, 560, 60], [164, 470, 60], [256, 610, 60], [348, 690, 60], [440, 650, 60], [532, 730, 60], [624, 700, 60], [716, 620, 60], [808, 660, 60], [900, 560, 60], [992, 520, 60], [1084, 390, 60], [1176, 450, 60], [1268, 270, 60], [1360, 330, 60], [1452, 150, 60], [1544, 230, 60]];

/** The still scene behind every tab except Play (which has the arena). Purely decorative. */
export function Backdrop({ target, tint }: { target: NavTarget; tint?: string }) {
  return (
    <div className="backdrop" style={{ ['--tint' as string]: tint ?? TINT[target] ?? 'var(--null-green)' }} aria-hidden>
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="bd-t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--tint)" stopOpacity="0.075" /><stop offset="1" stopColor="var(--tint)" stopOpacity="0.02" /></linearGradient>
        </defs>
        {TOWERS.map(([x, y, w]) => <g key={x}><rect x={x} y={y} width={w} height={900 - y} fill="url(#bd-t)" /><path d={`M${x + w / 2} ${y - 60}V${y}`} stroke="var(--tint)" strokeOpacity="0.06" strokeWidth="2" /></g>)}
        <path d="M1130 0 700 900M1190 0 760 900" stroke="var(--tint)" strokeOpacity="0.07" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
