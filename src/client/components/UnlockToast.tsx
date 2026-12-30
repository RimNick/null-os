import { Fragment, useEffect } from 'react';
import { rarityOf } from '../../core/cosmetics/rarity';
import { RARITY } from '../../core/loot/loot';
import { isFinishKey } from '../../core/cosmetics/finish-items';
import { emitAudio } from '../audio/hooks';
import { cosmetic } from '../../core/cosmetics/catalog';
import { isSeasonKey } from '../../core/season/items';

/** 0.3.34: names the items a player just unlocked. Menus only, never over a match. */
export function UnlockToast({ keys, onOpen, onClose }: { keys: string[]; onOpen: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 12_000); return () => clearTimeout(t); }, [keys, onClose]);
  useEffect(() => { emitAudio('cosmetic.unlock'); }, [keys]);
  const names = keys.slice(0, 3).filter((k) => cosmetic(k)).map((k, i) => <Fragment key={k}>{i > 0 && ', '}{k.startsWith('avatar.') ? <b style={{ display: 'inline', font: 'inherit', color: RARITY[rarityOf(k)].color }} title={RARITY[rarityOf(k)].label}>{cosmetic(k)!.name}</b> : cosmetic(k)!.name}</Fragment>);
  const n = keys.filter(isFinishKey).length, what = n === keys.length ? 'animation' : n || keys.some(isSeasonKey) ? 'item' : 'avatar item', worn = keys.every((k) => isFinishKey(k) || isSeasonKey(k));
  return (
    <div className="unlock-toast" role="status" data-testid="unlock-toast">
      <div><b>{keys.length === 1 ? `New ${what}` : `${keys.length} new ${what}s`}</b><span className="dim">{names}{keys.length > 3 ? ` and ${keys.length - 3} more` : ''}</span></div>
      <button className="btn" onClick={onOpen}>{worn ? 'See them' : 'Try them on'}</button>
      <button className="btn ghost" onClick={onClose} aria-label="Dismiss">Close</button>
    </div>
  );
}
