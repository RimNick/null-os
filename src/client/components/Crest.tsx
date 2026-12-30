import { CREST_SHAPES, CREST_SYMBOLS, type CrestShape, type CrestSymbol } from '../../core/clans/crest';

export { CREST_SHAPES, CREST_SYMBOLS, type CrestShape, type CrestSymbol };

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
