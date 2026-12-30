import { memo } from 'react';
import { MEDAL_CELLS, medalPixels, type MedalId } from '../art/medals';
import './reward.css';

const made = new Map<MedalId, string>();
const medalUrl = (id: MedalId) => {
  let url = made.get(id);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = MEDAL_CELLS;
    const g = c.getContext('2d')!, d = g.createImageData(MEDAL_CELLS, MEDAL_CELLS);
    d.data.set(medalPixels(id)); g.putImageData(d, 0, 0);
    made.set(id, (url = c.toDataURL('image/png')));
  }
  return url;
};

/** A season badge. `id` is the badge's own id in any season, such as s0_lvl20. */
export const Medal = memo(function Medal({ id, className = '' }: { id: string; className?: string }) {
  const kind = id.replace(/^s\d+_/, '') as MedalId;
  return <img className={`medal ${className}`} src={medalUrl(['lvl10', 'lvl20', 'lvl30'].includes(kind) ? kind : 'finish')} alt="" draggable={false} />;
});

/** A title, cut into a brass name plate. */
export function TitlePlate({ name, big = false }: { name: string; big?: boolean }) {
  return <span className={`t-plate ${big ? 'big' : ''}`}><i /><i /><i /><i /><b>{name}</b></span>;
}
