import type { BossId } from '../../core/boss/bosses';
import { Arena, arenaLight } from './arenas';
import { BossFigure } from './BossFigure';
import './boss.css';

/** What drifts through each arena. */
const AIR: Record<BossId, string> = { bear: 'snow', bull: 'dust', whale: 'rain', phantom: 'ember', mirage: 'dust', hydra: 'fly', swan: 'feather', kevin: '' };
/** Fixed places, so nothing jumps when the screen redraws. */
const SPOTS = Array.from({ length: 34 }, (_, i) => ({ left: `${(i * 37.3) % 100}%`, top: `${(i * 23.7) % 88}%`, animationDelay: `${-((i * 1.37) % 9)}s`, animationDuration: `${6 + ((i * 2.9) % 7)}s`, ['--k' as string]: 0.6 + ((i * 7) % 10) / 12 }));

/** A boss standing in their arena. Fills whatever holds it. */
export function BossScene({ id, still, enter }: { id: BossId; still?: boolean; /** The entrance before a fight. */ enter?: boolean }) {
  return (
    <div className={`bs-scene ${enter ? 'enter' : ''} ${still ? 'still' : ''}`} style={{ ['--light' as string]: arenaLight(id) }} data-boss={id} aria-hidden>
      <Arena id={id} layer="back" />
      <BossFigure id={id} />
      <Arena id={id} layer="front" />
      {!still && AIR[id] && <div className={`bs-air ${AIR[id]}`}>{SPOTS.map((s, i) => <i key={i} style={s} />)}</div>}
      <div className="bs-vignette" />
    </div>
  );
}
