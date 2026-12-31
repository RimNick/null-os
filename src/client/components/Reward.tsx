import { memo, type CSSProperties } from 'react';
import { MEDAL_CELLS, medalPixels, type MedalId } from '../art/medals';
import { COIN_CELLS, COINS, coinPixels, EMBLEM_CELLS, emblemPixels, type EmblemId } from '../art/emblems';
import './reward.css';

const made = new Map<string, string>();
/** Each picture is worked out once and kept, so a page full of them costs nothing. */
export const picture = (key: string, cells: number, draw: () => Uint8ClampedArray) => {
  let url = made.get(key);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = cells;
    const g = c.getContext('2d')!, d = g.createImageData(cells, cells);
    d.data.set(draw()); g.putImageData(d, 0, 0);
    made.set(key, (url = c.toDataURL('image/png')));
  }
  return url;
};
const medalUrl = (id: MedalId) => picture(id, MEDAL_CELLS, () => medalPixels(id));

/** An achievement's medal. Not earned yet: the same medal, unlit. `small` smooths it where it is shown under its own size. */
export const Award = memo(function Award({ id, off = false, small = false }: { id: string; off?: boolean; small?: boolean }) {
  const look = COINS[id] ?? COINS.victory;
  return <img className={`medal award ${off ? 'off' : ''} ${small ? 'small' : ''}`} src={picture(`coin:${id}`, COIN_CELLS, () => coinPixels(look))} alt="" draggable={false} />;
});

/** The address of a mark's picture, for drawings that place it themselves. */
export const emblemUrl = (id: EmblemId) => picture(`emblem:${id}`, EMBLEM_CELLS, () => emblemPixels(id));

/** A mark on its own: trophies, targets, swords. */
export const Emblem = memo(function Emblem({ id, small = false }: { id: EmblemId; small?: boolean }) {
  return <img className={`medal emblem ${small ? 'small' : ''}`} src={emblemUrl(id)} alt="" draggable={false} />;
});

/** A season badge. `id` is the badge's own id in any season, such as s0_lvl20. */
export const Medal = memo(function Medal({ id, className = '' }: { id: string; className?: string }) {
  const kind = id.replace(/^s\d+_/, '') as MedalId;
  return <img className={`medal ${className}`} src={medalUrl(['lvl10', 'lvl20', 'lvl30'].includes(kind) ? kind : 'finish')} alt="" draggable={false} />;
});

/** A title, cut into a brass name plate. `metal` casts it in another colour (chest rarities); `off` is one you don't have yet. */
export function TitlePlate({ name, big = false, off = false, metal }: { name: string; big?: boolean; off?: boolean; metal?: string }) {
  return <span className={`t-plate ${big ? 'big' : ''} ${off ? 'off' : metal ? 'cast' : ''}`} style={metal && !off ? { '--m': metal } as CSSProperties : undefined}><i /><i /><i /><i /><b>{name}</b></span>;
}
