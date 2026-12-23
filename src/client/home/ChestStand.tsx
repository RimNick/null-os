import { useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { dailyChest, dailyView, RARITY, RARITY_ORDER, type Rarity } from '../../core/loot/loot';
import { emitAudio } from '../audio/hooks';
import { useCanvas } from '../loot/art';
import { collectDaily, untilNextDay, useLoot, type Where } from '../loot/bank';
import { chestName, drawChest } from '../loot/chest';
import { ChestOpening } from '../loot/Opening';
import type { Profile } from '../state/profile';
import { fall, pulled, usePull } from './pull';

/** Your next chest, standing beside the party. Pull its lid up to open it. The daily chest comes first. */
export function ChestStand({ profile, setProfile, still, onLoot }: { profile: Profile; setProfile: (p: Profile) => void; still: boolean; onLoot: () => void }) {
  const state = useLoot(), now = Date.now() + state.skew, day = dailyView(state.book, now), count = RARITY_ORDER.reduce((n, r) => n + state.book.chests[r], 0);
  const best = [...RARITY_ORDER].reverse().find((r) => state.book.chests[r] > 0), daily = day.ready, tier: Rarity = daily ? day.chest : best ?? dailyChest(day.step + 1), empty = !daily && !best;
  const [opening, setOpening] = useState<{ tier: Rarity; where: Where; byHand: boolean } | null>(null), [error, setError] = useState<string | null>(null), busy = useRef(false), last = useRef(0), hot = useRef(false);
  const open = async (byHand: boolean) => {
    if (busy.current) return;
    if (empty) { onLoot(); return; }
    busy.current = true; setError(null);
    try { setOpening({ tier: daily ? await collectDaily(state.where) : tier, where: state.where, byHand }); } catch (e) { setError((e as Error).message); }
    busy.current = false; pull.current.at = 0; pull.current.done = false;
  };
  const box = useRef<HTMLButtonElement>(null);
  const { pull, hands, clicked } = usePull(() => void open(true), () => emitAudio('ui.panel.open'), () => emitAudio('ui.panel.close'), () => Math.max(60, (box.current?.clientHeight ?? 160) * 0.55), !empty);
  const cv = useCanvas((c, w, h, t) => {
    const p = pull.current; fall(p, Math.min(0.05, Math.max(0, t - last.current))); last.current = t;
    const S = Math.min(w * 0.74, h * 0.72), shake = still ? 0 : p.at ** 2 * S * 0.022;
    // Every few seconds something inside knocks.
    const k = t % 6.5, knock = still || empty || p.at > 0 ? 0 : hot.current && k > 1 ? 0 : Math.max(0, 1 - k / 0.5) * Math.sin(k * 44);
    c.save(); c.translate(w / 2 + Math.sin(t * 71) * shake, h * 0.64 + Math.cos(t * 83) * shake * 0.6 - Math.abs(knock) * S * 0.03); c.rotate(knock * 0.03);
    drawChest(c, 0, 0, S, tier, { ...(still ? {} : { t, yaw: -0.36 + Math.sin(t * 0.7) * 0.12 * (1 - p.at) }), empty, ...pulled(p.at) });
    c.restore();
  }, true, [tier, empty, still]);
  return (
    <section className={`stand chest ${empty ? 'none' : ''}`} style={{ '--r': RARITY[tier].color } as CSSProperties} aria-label="Your next chest" data-testid="chest-stand">
      <button ref={box} type="button" className="stand-grab" {...hands} onPointerEnter={() => { hot.current = true; }} onPointerLeave={() => { hot.current = false; }} onClick={(e) => { if (!e.detail || clicked()) void open(false); }} data-no-cue
        aria-label={empty ? 'See your chests' : `Open: ${daily ? 'daily chest' : chestName(tier)}`} data-testid="chest-pull">
        <i className="stand-light" aria-hidden /><canvas ref={cv} aria-hidden />
      </button>
      <div className="stand-text">
        <b>{daily ? 'Daily chest' : empty ? 'Next daily chest' : chestName(tier)}</b>
        <span role={error ? 'alert' : undefined}>{error ?? (empty ? `Ready in ${untilNextDay(now)}` : 'Pull the lid up')}</span>
        {!empty && count + +daily > 1 && <button type="button" className="stand-more" onClick={onLoot}>{count + +daily} waiting</button>}
      </div>
      {/* The stage measures itself, which would hold a full-screen layer inside it. */}
      {opening && createPortal(<ChestOpening tier={opening.tier} where={opening.where} byHand={opening.byHand} profile={profile} setProfile={setProfile} still={still} onClose={() => setOpening(null)} />, box.current?.closest('.play') ?? document.body)}
    </section>
  );
}
