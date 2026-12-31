import { useState, type CSSProperties } from 'react';
import { BORDER_THEMES, crestAt, CRESTS, LEVEL_FRAMES, LEVEL_TITLES, levelStart, playerLevel } from '../../core/cosmetics/level';
import { LevelCrest, LevelRewardArt, nextReward } from '../components/Level';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar } from '../../core/avatar/avatar';
import { myAvatar } from '../state/avatar';
import { levelOf, totalXp, type Profile } from '../state/profile';
import { CHALLENGE_RULES } from '../state/challenges';

const n = (v: number) => v.toLocaleString('en-US');

/** Your level on the profile overview. */
export function LevelPlate({ profile, onOpen }: { profile: Profile; onOpen: () => void }) {
  const l = levelOf(profile), next = nextReward(l.level);
  return (
    <button className="hf-plate level" onClick={onOpen} style={{ '--lv': crestAt(l.level).color } as CSSProperties} data-testid="level-plate">
      <LevelCrest level={l.level} size={84} />
      <span className="lp-main"><b>Level {l.level}</b><span className="xp-bar"><i style={{ transform: `scaleX(${l.into / l.need})` }} /></span>
        <small>{n(l.need - l.into)} XP to level {l.level + 1}{next ? `. ${next.name} at level ${next.level}` : ''}</small></span>
    </button>
  );
}

/** Your avatar in another border. */
const inBorder = (code: string, frame: string) => encodeAvatar({ ...(decodeAvatar(code) ?? DEFAULT_AVATAR), frame });

/** Profile, Level: where you stand, what gives XP, and the border of every milestone. Pick one to see it large on your own avatar. */
export function LevelPage({ profile, onWear }: { profile: Profile; onWear: (avatar: string) => void }) {
  const xp = totalXp(profile), l = playerLevel(xp), code = myAvatar(profile), worn = decodeAvatar(code)?.frame;
  const next = CRESTS.find((c) => c.level > l.level) ?? CRESTS[CRESTS.length - 1], [picked, pick] = useState(next.id);
  const show = CRESTS.find((c) => c.id === picked) ?? next, got = l.level >= show.level;
  const early = [...LEVEL_TITLES.map((t) => ({ level: t.level, key: `title:${t.id}`, name: t.name })), ...LEVEL_FRAMES.slice(0, 1).map((f) => ({ level: f.level, key: `avatar.frame:${f.id}`, name: f.name }))].sort((a, b) => a.level - b.level);
  return (
    <div className="lv-page" style={{ '--lv': crestAt(l.level).color } as CSSProperties} data-testid="level-page">
      <section className="lv-hero">
        <LevelCrest level={l.level} size={224} />
        <div>
          <h1>Level {l.level}</h1>
          <p>Your player level never resets. Everything you play counts, in every season.</p>
          <div className="xp-bar big"><i style={{ transform: `scaleX(${l.into / l.need})` }} /></div>
          <div className="lv-count"><span className="mono">{n(l.into)} / {n(l.need)} XP</span><span>{n(xp)} XP in all</span></div>
          <dl><div><dt>120</dt><dd>for a match</dd></div><div><dt>Up to 80</dt><dd>for your placing</dd></div><div><dt>60</dt><dd>for a win</dd></div><div><dt>Up to 60</dt><dd>for profit</dd></div><div><dt>40</dt><dd>for practice, bots and bosses</dd></div><div><dt>{CHALLENGE_RULES.dailyXp} or {CHALLENGE_RULES.weeklyXp}</dt><dd>for a challenge</dd></div></dl>
        </div>
      </section>
      <div className="lv-pick">
      <div className="lv-themes">{BORDER_THEMES.map((t) => (
        <section key={t.name}>
          <h2>{t.name}<span>Levels {t.borders[0].level} to {t.borders[3].level}</span></h2>
          <div>{t.borders.map((b) => {
            const has = l.level >= b.level;
            return (
              <button key={b.id} className={`lv-stop ${has ? 'got' : ''} ${b.id === next.id && !has ? 'next' : ''} ${b.id === show.id ? 'on' : ''}`} style={{ '--lv': b.color } as CSSProperties} onClick={() => pick(b.id)} aria-pressed={b.id === show.id} data-testid={`border-${b.level}`}>
                <span className="lv-pics"><LevelCrest level={b.level} size={84} /><Avatar code={inBorder(code, b.id)} size={80} live={false} /></span>
                <span className="lv-name"><b>{b.name}</b>{has ? <Icon name="check" size={16} /> : <Icon name="lock" size={14} />}</span>
              </button>
            );
          })}</div>
        </section>
      ))}</div>
        <aside className="lv-show" style={{ '--lv': show.color } as CSSProperties} data-testid="level-show">
          <Avatar key={show.id} code={inBorder(code, show.id)} size={200} />
          <div><LevelCrest level={show.level} size={112} /><b>{show.name}</b><span>{got ? 'Yours' : `Level ${show.level}, ${n(levelStart(show.level) - xp)} XP to go`}</span>
            {got && <button className="btn" disabled={worn === show.id} onClick={() => onWear(inBorder(code, show.id))} data-testid="wear-border">{worn === show.id ? 'On your avatar' : 'Put on my avatar'}</button>}</div>
        </aside>
      </div>
      <section className="lv-early"><h2>Titles and first frame</h2><div>{early.map((r) => <div key={r.key} className={l.level >= r.level ? 'got' : ''}><LevelRewardArt r={r} code={code} off={l.level < r.level} size={64} /><span>Level {r.level}{r.key.startsWith('title:') ? '' : ` · ${r.name}`}</span></div>)}</div></section>
    </div>
  );
}
