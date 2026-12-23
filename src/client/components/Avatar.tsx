import { memo } from 'react';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, renderAvatar } from '../../core/avatar/avatar';
import { avatarOr } from '../../core/avatar/looks';

const GRID = 40, SCALE = 4;
const drawn = new Map<string, string>();
const DEFAULT_CODE = encodeAvatar(DEFAULT_AVATAR);

/**
 * An avatar code as a PNG data URL (160 px, hard pixel edges). Kept, because lists redraw several times a second.
 * `cut` leaves out the background and the frame, so the person can stand in a scene.
 */
export function avatarUrl(code: string, cut = false): string {
  const key = cut ? `cut:${code}` : code;
  const hit = drawn.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = GRID * SCALE;
  const ctx = c.getContext('2d')!;
  const look = decodeAvatar(code) ?? DEFAULT_AVATAR;
  renderAvatar(cut ? { ...look, frame: 'none' } : look, { background: !cut }).forEach((col, i) => { if (col) { ctx.fillStyle = col; ctx.fillRect((i % GRID) * SCALE, Math.floor(i / GRID) * SCALE, SCALE, SCALE); } });
  const url = c.toDataURL('image/png');
  if (drawn.size > 1500) drawn.delete(drawn.keys().next().value!);
  drawn.set(key, url);
  return url;
}

/** The same look without its background and frame, to stand a player in front of other artwork (player cards). */
export function avatarFigureUrl(code: string): string {
  const key = `figure:${code}`;
  const hit = drawn.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = GRID * SCALE;
  const ctx = c.getContext('2d')!;
  renderAvatar({ ...(decodeAvatar(code) ?? DEFAULT_AVATAR), frame: 'none' }, { background: false }).forEach((col, i) => { if (col) { ctx.fillStyle = col; ctx.fillRect((i % GRID) * SCALE, Math.floor(i / GRID) * SCALE, SCALE, SCALE); } });
  const url = c.toDataURL('image/png');
  drawn.set(key, url);
  return url;
}

/** The code to show for a competitor: their own, a steady one for a simulated opponent, or the starting look. */
export const avatarOf = (c: { name: string; isBot?: boolean; avatar?: string | null }) => (c.isBot ? avatarOr(c.avatar, c.name) : c.avatar && decodeAvatar(c.avatar) ? c.avatar : DEFAULT_CODE);

/** Pixel portrait. Decorative next to a name, so it has no alt text unless `label` is given. */
export const Avatar = memo(function Avatar({ code, size = 28, label, className = '' }: { code: string; size?: number; label?: string; className?: string }) {
  return <img className={`avatar ${size >= 80 ? 'big' : ''} ${className}`} src={avatarUrl(code)} width={size} height={size} alt={label ?? ''} draggable={false} />;
});
