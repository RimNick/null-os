/** Original NULL logo geometry (two parallel forward slashes). Do not alter the path data. */
export const SLASH_A = 'M30 90L55 38H66L41 90Z';
export const SLASH_B = 'M57 90L82 38H93L68 90Z';

export function NullMark({ size = 28, tile = false }: { size?: number; tile?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-label="NULL">
      {tile && <rect width="128" height="128" rx="26" fill="#090a0c" />}
      <path d={`${SLASH_A} ${SLASH_B}`} fill="#baff86" />
    </svg>
  );
}
