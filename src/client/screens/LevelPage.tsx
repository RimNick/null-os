import type { CSSProperties } from 'react';
import { crestAt, CRESTS, LEVEL_REWARDS, levelStart, playerLevel } from '../../core/cosmetics/level';
import { LevelCrest, LevelRewardArt, nextReward, rewardKind } from '../components/Level';
import { Icon } from '../components/Icon';
import { myAvatar } from '../state/avatar';
import { levelOf, totalXp, type Profile } from '../state/profile';
import { CHALLENGE_RULES } from '../state/challenges';

const n = (v: number) => v.toLocaleString('en-US');

/** Your level on the profile overview. */
export function LevelPlate({ profile, onOpen }: { profile: Profile; onOpen: () => void }) {
  const l = levelOf(profile), next = nextReward(l.level);
  return (
    <button className="hf-plate level" onClick={onOpen} style={{ '--lv': crestAt(l.level).color } as CSSProperties} data-testid="level-plate">
      <LevelCrest level={l.level} size={80} />
      <span className="lp-main"><b>Level {l.level}</b><span className="xp-bar"><i style={{ transform: `scaleX(${l.into / l.need})` }} /></span>
        <small>{n(l.need - l.into)} XP to level {l.level + 1}{next ? `. ${next.name} at level ${next.level}` : ''}</small></span>
    </button>
  );
}

/** Profile, Level: where you stand, what gives XP, and every reward and crest on the way. */
export function LevelPage({ profile }: { profile: Profile }) {
  const xp = totalXp(profile), l = playerLevel(xp), code = myAvatar(profile), crest = crestAt(l.level);
  const stops = [...new Set([...LEVEL_REWARDS.map((r) => r.level), ...CRESTS.map((c) => c.level)])].sort((a, b) => a - b).filter((x) => x > 1);
  const next = stops.find((x) => x > l.level);
  return (
    <div className="lv-page" style={{ '--lv': crest.color } as CSSProperties} data-testid="level-page">
      <section className="lv-hero">
        <LevelCrest level={l.level} size={240} />
        <div>
          <h1>Level {l.level}</h1>
          <p>Your player level never resets. Everything you play counts, in every season.</p>
          <div className="xp-bar big"><i style={{ transform: `scaleX(${l.into / l.need})` }} /></div>
          <div className="lv-count"><span className="mono">{n(l.into)} / {n(l.need)} XP</span><span>{n(xp)} XP in all</span></div>
          <dl><div><dt>120</dt><dd>for a match</dd></div><div><dt>Up to 80</dt><dd>for your placing</dd></div><div><dt>60</dt><dd>for a win</dd></div><div><dt>Up to 60</dt><dd>for profit</dd></div><div><dt>40</dt><dd>for practice, bots and bosses</dd></div><div><dt>{CHALLENGE_RULES.dailyXp} or {CHALLENGE_RULES.weeklyXp}</dt><dd>for a challenge</dd></div></dl>
        </div>
      </section>
      <div className="lv-stops">{stops.map((at) => {
        const got = l.level >= at, rewards = LEVEL_REWARDS.filter((r) => r.level === at), c = CRESTS.find((x) => x.level === at);
        return (
          <article key={at} className={`lv-stop ${got ? 'got' : ''} ${at === next ? 'next' : ''} ${rewards.length > 1 ? 'wide' : ''}`} style={{ '--lv': crestAt(at).color } as CSSProperties}>
            <header><b>Level {at}</b>{got ? <Icon name="check" size={18} /> : at === next ? <span>{n(levelStart(at) - xp)} XP to go</span> : <Icon name="lock" size={16} />}</header>
            <div className="lv-gifts">
              {c && <div><LevelCrest level={at} size={72} /><span>{c.name} crest</span></div>}
              {rewards.map((r) => <div key={r.key}><LevelRewardArt r={r} code={code} off={!got} size={72} /><span>{r.key.startsWith('title:') ? rewardKind(r) : `${r.name} frame`}</span></div>)}
            </div>
          </article>
        );
      })}</div>
    </div>
  );
}
