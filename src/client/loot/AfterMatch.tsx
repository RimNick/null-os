import { useEffect, useState, type ReactNode } from 'react';
import { dailyChest, dailyView, RARITY } from '../../core/loot/loot';
import { emitAudio } from '../audio/hooks';
import type { Profile } from '../state/profile';
import { ChestArt } from './art';
import { useLoot, type MatchLoot } from './bank';
import { ChestOpening } from './Opening';
import { LootLine, WheelStage } from './Wheel';

/**
 * The wheel after a match, for the PC and the phone results. `stage` is the full-screen wheel or chest while one is up
 * (after the reveal, before the numbers); `line` is the row for the results page.
 */
export function useReward({ loot, victory, still, profile, setProfile }: { loot?: MatchLoot | null; victory: boolean; /** Reduced motion or calm effects. */ still: boolean; profile: Profile; setProfile: (p: Profile) => void }): { stage: ReactNode; line: ReactNode } {
  const spin = loot?.outcome.kind === 'spin' ? loot.outcome : null;
  const [seen, setSeen] = useState(false), [opening, setOpening] = useState(false), [opened, setOpened] = useState(false);
  const open = () => { setSeen(true); setOpened(true); setOpening(true); };
  const stage = !loot || !spin ? null
    : opening ? <ChestOpening tier={spin.chest} where={loot.where} profile={profile} setProfile={setProfile} still={still} onClose={() => setOpening(false)} />
      : !seen ? <WheelStage spin={spin} victory={victory} still={still} onOpen={open} onDone={() => setSeen(true)} /> : null;
  return { stage, line: loot ? <LootLine outcome={loot.outcome} onOpen={opened ? undefined : open} /> : null };
}

const SEEN = 'null.loot.daily-seen';
/** Reminds you once a day, on the menus, that the free chest is ready. */
export function DailyToast({ onOpen }: { onOpen: () => void }) {
  const s = useLoot(), now = Date.now() + s.skew, v = dailyView(s.book, now), day = String(Math.floor(now / 86_400_000));
  const [late, setLate] = useState(false), [gone, setGone] = useState(() => { try { return sessionStorage.getItem(SEEN); } catch { return null; } });
  // The account's own book arrives a moment after the menus.
  useEffect(() => { const t = setTimeout(() => setLate(true), 2500); return () => clearTimeout(t); }, []);
  const close = () => { setGone(day); try { sessionStorage.setItem(SEEN, day); } catch { /* only this page then */ } };
  const show = late && !s.away && v.ready && gone !== day;
  useEffect(() => { if (show) emitAudio('ui.panel.open'); }, [show]);
  if (!show) return null;
  const r = dailyChest(v.step);
  return (
    <div className="unlock-toast daily-toast" role="status" style={{ ['--r' as string]: RARITY[r].color }} data-testid="daily-toast">
      <div className="dt-row"><ChestArt tier={r} /><span><b>Your daily chest is ready</b><span className="dim">Today it is {/^[aeiou]/i.test(r) ? 'an' : 'a'} {RARITY[r].label} chest.</span></span></div>
      <button className="btn" onClick={() => { close(); onOpen(); }}>Collect</button>
      <button className="btn ghost" onClick={close} aria-label="Dismiss">Close</button>
    </div>
  );
}
