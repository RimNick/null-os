import { Fragment, useEffect } from 'react';
import { rarityOf } from '../../core/cosmetics/rarity';
import { RARITY } from '../../core/loot/loot';
import { isFinishKey } from '../../core/cosmetics/finish-items';
import { emitAudio } from '../audio/hooks';
import { cosmetic } from '../../core/cosmetics/catalog';
import { isSeasonKey } from '../../core/season/items';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar } from '../../core/avatar/avatar';
import { Avatar } from './Avatar';
import { TitlePlate } from './Reward';

/** What was unlocked, as a picture: avatar items on the player, titles as their plate. Others only have their name. */
function Pic({ k, code }: { k: string; code: string }) {
  const [kind, id] = k.split(':');
  if (kind === 'title') return <TitlePlate name={cosmetic(k)!.name} />;
  return <Avatar code={encodeAvatar({ ...(decodeAvatar(code) ?? DEFAULT_AVATAR), [kind.slice(7)]: id } as typeof DEFAULT_AVATAR)} size={76} live={false} />;
}

/** 0.3.34: names the items a player just unlocked. Menus only, never over a match. */
export function UnlockToast({ keys, code, onOpen, onClose }: { keys: string[]; code: string; onOpen: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 8_000); return () => clearTimeout(t); }, [keys, onClose]);
  useEffect(() => { emitAudio('cosmetic.unlock'); }, [keys]);
  const names = keys.slice(0, 3).filter((k) => cosmetic(k)).map((k, i) => <Fragment key={k}>{i > 0 && ', '}{k.startsWith('avatar.') ? <b style={{ display: 'inline', font: 'inherit', color: RARITY[rarityOf(k)].color }} title={RARITY[rarityOf(k)].label}>{cosmetic(k)!.name}</b> : cosmetic(k)!.name}</Fragment>);
  const pics = keys.filter((k) => cosmetic(k) && (k.startsWith('avatar.') || k.startsWith('title:'))).slice(0, 3);
  const n = keys.filter(isFinishKey).length, what = n === keys.length ? 'animation' : n || keys.some(isSeasonKey) ? 'item' : 'avatar item', worn = keys.every((k) => isFinishKey(k) || isSeasonKey(k));
  return (
    <div className="unlock-toast" role="status" data-testid="unlock-toast">
      {pics.length > 0 && <div className="ut-pics" aria-hidden>{pics.map((k) => <Pic key={k} k={k} code={code} />)}</div>}
      <div><b>{keys.length === 1 ? `New ${what}` : `${keys.length} new ${what}s`}</b><span className="dim">{names}{keys.length > 3 ? ` and ${keys.length - 3} more` : ''}</span></div>
      <button className="btn" onClick={onOpen}>{worn ? 'See them' : 'Try them on'}</button>
      <button className="btn ghost" onClick={onClose} aria-label="Dismiss">Close</button>
    </div>
  );
}
