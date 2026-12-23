/** Clan crests: a shape, a symbol and the clan's colour. Original vector shapes, drawn like the rank emblems. */
export const CREST_SHAPES = {
  hex: 'M50 3 93 25V79L50 113 7 79V25Z',
  shield: 'M50 3C64 12 80 15 93 15V58C93 84 74 102 50 113 26 102 7 84 7 58V15C20 15 36 12 50 3Z',
  diamond: 'M50 2 95 58 50 114 5 58Z',
  spire: 'M50 2 70 18H93V70L50 114 7 70V18H30Z',
} as const;
export const CREST_SYMBOLS = {
  slash: 'M27 74 42 42H52L37 74Z M49 74 64 42H74L59 74Z',
  candles: 'M29 50H37V76H29Z M32 44H34V50H32Z M46 40H54V72H46Z M49 33H51V40H49Z M63 46H71V66H63Z M66 38H68V46H66Z',
  bull: 'M22 38C26 50 34 52 40 52H60C66 52 74 50 78 38 82 52 74 60 67 61L58 80H42L33 61C26 60 18 52 22 38Z',
  bolt: 'M55 32 30 62H47L43 84 70 52H53Z',
  eye: 'M20 58C32 38 68 38 80 58 68 78 32 78 20 58Z M50 48A10 10 0 1 0 50.1 48Z',
  peak: 'M50 34 80 80H20Z M50 50 36 72H64Z',
  crown: 'M26 76 22 44 37 56 50 36 63 56 78 44 74 76Z',
  orbit: 'M50 34A24 24 0 1 0 50.1 34Z M50 43A15 15 0 1 1 49.9 43Z M46 54H54V62H46Z',
} as const;
export type CrestShape = keyof typeof CREST_SHAPES;
export type CrestSymbol = keyof typeof CREST_SYMBOLS;

export function Crest({ color, shape = 'hex', symbol = 'slash', size = 64, uid }: { color: string; shape?: CrestShape; symbol?: CrestSymbol; size?: number; uid: string }) {
  const g = `crest-${uid}`;
  return (
    <svg className="crest" width={size} height={size * 1.16} viewBox="0 0 100 116" aria-hidden>
      <defs>
        <linearGradient id={`${g}-f`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={`color-mix(in srgb, ${color} 42%, #0a0f0c)`} />
          <stop offset="1" stopColor={`color-mix(in srgb, ${color} 7%, #060907)`} />
        </linearGradient>
        <linearGradient id={`${g}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`color-mix(in srgb, ${color} 55%, white)`} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="1" stopColor={`color-mix(in srgb, ${color} 40%, black)`} />
        </linearGradient>
      </defs>
      <path d={CREST_SHAPES[shape]} fill={`url(#${g}-f)`} stroke={`url(#${g}-r)`} strokeWidth="3.2" strokeLinejoin="round" />
      <path d={CREST_SHAPES[shape]} transform="translate(6.5 7.5) scale(0.87)" fill="none" stroke={color} strokeOpacity="0.32" strokeWidth="1.1" />
      <path d={CREST_SYMBOLS[symbol]} fill={`url(#${g}-r)`} fillRule="evenodd" />
    </svg>
  );
}
