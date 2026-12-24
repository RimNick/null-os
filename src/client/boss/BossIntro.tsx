import type { BossDef } from '../../core/boss/bosses';
import { avatarUrl } from '../components/Avatar';
import { BossScene } from './BossScene';

/** The entrance: the boss arrives in their arena while the match loads. */
export function BossIntro({ boss, name, avatar, still }: { boss: BossDef; name: string; avatar: string; still: boolean }) {
  return (
    <div className={`loading-screen bi ${still ? 'still' : ''}`} style={{ ['--bc' as string]: boss.color }} data-testid="loading">
      <BossScene id={boss.id} still={still} enter />
      <div className="bi-bars" aria-hidden />
      <div className="bi-title"><span>{boss.tagline}</span><h1>{boss.name}</h1></div>
      <div className="bi-you"><img src={avatarUrl(avatar, true)} alt="" draggable={false} /><b>{name}</b></div>
      <div className="bi-load" aria-hidden><i /></div>
    </div>
  );
}
