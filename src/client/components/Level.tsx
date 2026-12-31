import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { crestAt, CRESTS, LEVEL_REWARDS, playerLevel, rewardsBetween, type LevelReward } from '../../core/cosmetics/level';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar } from '../../core/avatar/avatar';
import { CREST_CELLS, crestPixels } from '../art/levelCrest';
import { emitAudio } from '../audio/hooks';
import type { XpGain } from '../state/profile';
import { useCountUp } from '../screens/ResultsFx';
import { Avatar } from './Avatar';
import { picture, TitlePlate } from './Reward';
import { sparks } from './sparks';
import './level.css';

/** A player's level on its crest, in the border of the last milestone. `size` includes the border. The number is text, so it reads from the menu bar up to the profile. */
export const LevelCrest = memo(function LevelCrest({ level, size = 56 }: { level: number; size?: number }) {
  const c = crestAt(level), digits = String(level).length;
  return (
    <span className="lv-crest" style={{ '--s': `${size}px`, '--n': `${size * (digits > 3 ? 0.16 : digits > 2 ? 0.205 : 0.27)}px`, '--lv': c.color } as CSSProperties} title={`Player level ${level}`}>
      <img src={picture(`crest:${c.id}`, CREST_CELLS, () => crestPixels(CRESTS.indexOf(c) - 1))} alt="" draggable={false} /><b>{level}</b>
    </span>
  );
});

/** What a level gives, as a picture: a title's plate, or the frame around your own avatar. */
export function LevelRewardArt({ r, code, off, size = 76 }: { r: LevelReward; code: string; off?: boolean; size?: number }) {
  if (r.key.startsWith('title:')) return <TitlePlate name={r.name} off={off} />;
  return <Avatar code={encodeAvatar({ ...(decodeAvatar(code) ?? DEFAULT_AVATAR), frame: r.key.split(':')[1] })} size={size} live={false} />;
}
export const rewardKind = (r: LevelReward) => (r.key.startsWith('title:') ? 'Title' : 'Avatar border');
export const nextReward = (level: number) => LEVEL_REWARDS.find((r) => r.level > level);

/** After a match: what you earned and what it was for, and the bar filling up, through a new level if there is one. */
export function XpCard({ gain, code, still }: { gain: XpGain; code: string; still?: boolean }) {
  const earned = gain.parts.reduce((a, p) => a + p.xp, 0), from = playerLevel(gain.before), to = playerLevel(gain.before + earned);
  const now = playerLevel(Math.round(useCountUp(gain.before + earned, { from: gain.before, ms: 1800, still })));
  const up = to.level > from.level, reached = up && now.level >= to.level, crest = useRef<HTMLDivElement>(null), said = useRef(false);
  useEffect(() => {
    if (!reached || said.current) return;
    said.current = true;
    emitAudio('profile.level_up');
    if (!still) sparks(crest.current, crestAt(to.level).color, 36, 120);
  }, [reached, still, to.level]);
  const rewards = rewardsBetween(from.level, to.level), next = nextReward(to.level);
  return (
    <section className={`xp-card ${reached ? 'up' : ''}`} style={{ '--lv': crestAt(now.level).color } as CSSProperties} data-testid="xp-card">
      <div className="xp-crest" ref={crest}><LevelCrest level={now.level} size={112} /></div>
      <div className="xp-main">
        <header><b>{reached ? `Level up! You are level ${to.level}` : `Level ${now.level}`}</b><span className="mono">+{earned} XP</span></header>
        <div className="xp-bar"><i style={{ transform: `scaleX(${now.into / now.need})` }} /></div>
        <p><span>{gain.parts.map((p) => `${p.label} ${p.xp}`).join(' · ')}</span><span>{(now.need - now.into).toLocaleString('en-US')} XP to level {now.level + 1}</span></p>
      </div>
      {reached && rewards.length > 0
        ? <div className="xp-got">{rewards.map((r) => <div key={r.key}><LevelRewardArt r={r} code={code} size={64} /><span>New {rewardKind(r).toLowerCase()}</span></div>)}</div>
        : next && <div className="xp-got"><div><LevelRewardArt r={next} code={code} off size={64} /><span>{rewardKind(next)} at level {next.level}</span></div></div>}
    </section>
  );
}

/** A level reached in the menus, by claiming a challenge. */
export function LevelToast({ from, to, code, onOpen, onClose }: { from: number; to: number; code: string; onOpen: () => void; onClose: () => void }) {
  const [close] = useState(() => onClose);
  useEffect(() => { emitAudio('profile.level_up'); const t = setTimeout(close, 8_000); return () => clearTimeout(t); }, [to, close]);
  const got = rewardsBetween(from, to);
  return (
    <div className="unlock-toast level-toast" role="status" data-testid="level-toast">
      <div className="lt-row"><LevelCrest level={to} size={84} /><span><b>Level {to}</b><span className="dim">{got.length ? `New: ${got.map((r) => r.name).join(', ')}` : 'Your player level went up'}</span></span></div>
      {got.length > 0 && <div className="ut-pics" aria-hidden>{got.slice(0, 2).map((r) => <LevelRewardArt key={r.key} r={r} code={code} />)}</div>}
      <button className="btn" onClick={onOpen}>See levels</button>
      <button className="btn ghost" onClick={onClose} aria-label="Dismiss">Close</button>
    </div>
  );
}
