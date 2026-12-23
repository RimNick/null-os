import { useEffect } from 'react';
import { emitAudio } from '../audio/hooks';
import { cosmetic } from '../../core/cosmetics/catalog';

/** 0.3.34: names the avatar items a player just unlocked. Menus only, never over a match. */
export function UnlockToast({ keys, onOpen, onClose }: { keys: string[]; onOpen: () => void; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 12_000); return () => clearTimeout(t); }, [keys, onClose]);
  useEffect(() => { emitAudio('cosmetic.unlock'); }, [keys]);
  const names = keys.slice(0, 3).map((k) => cosmetic(k)?.name).filter(Boolean).join(', ');
  return (
    <div className="unlock-toast" role="status" data-testid="unlock-toast">
      <div><b>{keys.length === 1 ? 'New avatar item' : `${keys.length} new avatar items`}</b><span className="dim">{names}{keys.length > 3 ? ` and ${keys.length - 3} more` : ''}</span></div>
      <button className="btn" onClick={onOpen}>Try them on</button>
      <button className="btn ghost" onClick={onClose} aria-label="Dismiss">Close</button>
    </div>
  );
}
