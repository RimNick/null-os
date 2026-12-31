import { ACHIEVEMENTS, type BannerId, type Profile } from '../state/profile';
import { ACCENTS, titleName } from '../state/progression';
import { owns } from '../state/cosmetics';
import { parseRank, rankLabel, type Rank, type RankTier } from '../../core/scoring/ranks';
import { LevelCrest } from './Level';
import { myAvatar } from '../state/avatar';
import { signedUsd } from '../format';
import { LiveFigure } from '../home/LiveFigure';
import { LivePicture } from './Avatar';
import { BannerArt, MetalGradient, RankFrame, RankMark } from './art';
import { Icon } from './Icon';
import { Award } from './Reward';

/** How many letters a name line holds (the clan tag is set smaller), so fit.css can shrink a long one instead of cutting it. */
export const nameFit = (name: string, clanTag?: string) => ({ ['--chars' as string]: Math.max(1, name.length + (clanTag ? (clanTag.length + 3) * 0.8 : 0)) });

export type BannerProps = {
  uid: string;
  name: string;
  rank: Rank;
  border: RankTier;
  /** Avatar code (0.3.41). */
  avatar: string;
  /** The player chose to show their rank badge in place of their avatar. Without a known rank the avatar stays. */
  badge?: boolean;
  /** Your own card: swap between avatar and badge. */
  onSwap?: () => void;
  banner: BannerId;
  featured: string[];
  tag?: string;
  ready?: boolean;
  isLeader?: boolean;
  onRemove?: () => void;
  /** Seasonal Bank shown under the rank (players only; simulated members have none). */
  seasonBank?: number;
  clanTag?: string;
  /** Player level. Simulated members have none. */
  level?: number;
  /** 0.3.6 customisation: earned title, banner pattern and accent colour. */
  title?: string;
  pattern?: string;
  accent?: string;
  /** Last matches, newest first (your own card in the lobby). */
  form?: Array<{ win: boolean; text: string }>;
  /** Shown instead of `rank` when only the text is known (online party members). */
  rankText?: string;
  onCustomise?: () => void;
  /** On the home screen the avatar moves and can be poked. `still` keeps it from moving (calm effects, reduced motion). */
  live?: 'moves' | 'still';
};

/** The outline every card shares: straight sides that close in a point. Stretches to any card size. */
const EDGE = 'M2 2H198V384L100 418L2 384Z';
const INNER = 'M9 9H191V379L100 410.5L9 379Z';

/**
 * A player card (0.3.42). Layers, back to front: the banner artwork, the player's avatar standing in front of it,
 * the rank-metal frame, then who they are. It fills the width it is given; the lobby also sets its height.
 */
export function PlayerBanner(p: BannerProps) {
  const gid = `frame-${p.uid}`;
  const feats = p.featured.map((id) => ACHIEVEMENTS.find((x) => x.id === id)).filter((a) => !!a).slice(0, 3);
  const bank = p.seasonBank, badge = p.badge ? (p.rankText !== undefined ? parseRank(p.rankText) : p.rank) : null;
  return (
    <div className={`pbanner ${p.ready ? 'is-ready' : ''} ${bank === undefined ? 'brief' : ''}`} style={{ ['--metal' as string]: `var(--rank-${p.border.toLowerCase()})` }}>
      <div className="pbanner-body">
        <span className="pbanner-shadow" aria-hidden />
        {/* Background artwork: whatever draws the banner goes in here and fills it. */}
        <div className="pbanner-art"><BannerArt id={p.banner} uid={p.uid} pattern={p.pattern} accent={p.accent} /></div>
        {badge ? <RankMark className="pbanner-figure pbanner-badge" tier={badge.tier} size={240} live={p.live === 'moves'} /> : p.live ? <LiveFigure className="pbanner-figure" code={p.avatar} name={p.name} still={p.live === 'still'} /> : <LivePicture className="pbanner-figure" code={p.avatar} cut alt="" draggable={false} />}
        <div className="pbanner-shade" />
        <svg className="pbanner-frame" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
          <defs><MetalGradient id={gid} tier={p.border} /></defs>
          <path d={EDGE} fill="none" stroke={`url(#${gid})`} strokeWidth="4" vectorEffect="non-scaling-stroke" />
          <path d={INNER} fill="none" stroke={`url(#${gid})`} strokeOpacity="0.4" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <RankFrame tier={p.border} live={p.live === 'moves'} />
        {(p.isLeader || p.tag) && <span className="pbanner-flag">{p.isLeader ? 'Party leader' : p.tag}</span>}
        {p.onCustomise && <button className="pbanner-edit" onClick={p.onCustomise} data-testid="customise"><Icon name="edit" size={14} />Customise</button>}
        {p.onSwap && <button className="pbanner-edit pbanner-swap" onClick={p.onSwap} title={p.badge ? 'Show your avatar on your card' : 'Show your rank badge in place of your avatar'} data-testid="swap-badge"><Icon name={p.badge ? 'user' : 'trophy'} size={14} />{p.badge ? 'Show avatar' : 'Show rank badge'}</button>}
        {p.onRemove && <button className="pbanner-edit pbanner-remove" onClick={p.onRemove}>Remove</button>}
        {p.level !== undefined && <span className="pbanner-level"><LevelCrest level={p.level} size={60} /></span>}
        <div className="pbanner-content">
          <div className="pbanner-name" style={nameFit(p.name, p.clanTag)}>{p.clanTag && <span className="mono pbanner-clan">[{p.clanTag}]</span>}{p.name}</div>
          {p.title && <div className="pbanner-title">{p.title}</div>}
          <div className="pbanner-rank" style={{ color: `var(--rank-${p.rank.tier.toLowerCase()}, var(--silver))` }}>{p.rankText ?? rankLabel(p.rank)}{!p.rankText && p.rank.division !== null && <span>{p.rank.lp} LP</span>}</div>
          {!p.rankText && p.rank.division !== null && <span className="pbanner-lp" title={`${p.rank.lp} of 100 LP to the next division`}><i style={{ width: `${Math.min(100, p.rank.lp)}%` }} /></span>}
          {bank !== undefined && (
            <div className="pbanner-bank" title="Seasonal Bank: net earnings this season beyond the $10,000 each match starts with" data-testid="banner-bank">
              <span>Season bank</span>
              <b className={`mono ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`}>{signedUsd(bank)}</b>
            </div>
          )}
          {p.form && p.form.length > 0 && <div className="pbanner-form" aria-label="Recent matches, newest first">{p.form.map((f, i) => <i key={i} className={f.win ? 'w' : 'l'} title={f.text}>{f.win ? 'W' : 'L'}</i>)}</div>}
          {feats.length > 0 && <div className="pbanner-feats">{feats.map((a) => <span key={a.id} className="feat" title={`${a.name}: ${a.description}`}><Award id={a.id} small /></span>)}</div>}
        </div>
        {p.ready !== undefined && <div className={`pbanner-ready ${p.ready ? 'on' : ''}`}>{p.ready ? 'Ready' : 'Waiting'}</div>}
      </div>
      {!badge && <span className="pbanner-crest" aria-hidden><RankMark tier={p.border} size={64} live={p.onCustomise !== undefined} /></span>}
    </div>
  );
}

/** A hollow place in the party. `note` says what filling it does; without `onInvite` it only marks the place. */
export function EmptySlot({ onInvite, label = 'Invite', note, inTeam, uid }: { onInvite?: () => void; label?: string; note?: string; inTeam?: boolean; uid: string }) {
  const inner = <>
    <svg className="slot-lines" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
      <path d={EDGE} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <path d={INNER} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 7" vectorEffect="non-scaling-stroke" />
    </svg>
    <svg className="slot-ghost" viewBox="0 0 40 40" shapeRendering="crispEdges" aria-hidden>
      <defs><linearGradient id={`ghost-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.2" /><stop offset="1" stopColor="currentColor" stopOpacity="0.02" /></linearGradient></defs>
      <path fill={`url(#ghost-${uid})`} d="M14 7H26V8H28V10H29V13H30V23H29V26H27V28H25V31H29V32H32V33H34V35H35V40H5V35H6V33H8V32H11V31H15V28H13V26H11V23H10V13H11V10H12V8H14Z" />
    </svg>
    <span className="slot-text">{onInvite && <span className="slot-plus"><Icon name="plus" size={20} /></span>}<b>{label}</b>{note && <span>{note}</span>}</span>
  </>;
  return (
    <div className={`pbanner empty ${inTeam ? 'in-team' : ''}`} data-testid="empty-slot">
      {onInvite ? <button className="pbanner-body" onClick={onInvite} title={note}>{inner}</button> : <div className="pbanner-body">{inner}</div>}
    </div>
  );
}

/** Banner props for the local player's own profile (title, pattern and accent included). */
export function myBanner(profile: Profile): Pick<BannerProps, 'name' | 'rank' | 'avatar' | 'badge' | 'banner' | 'featured' | 'title' | 'pattern' | 'accent'> {
  const pattern = profile.pattern && owns(profile, `pattern:${profile.pattern}`) ? profile.pattern : undefined;
  const accent = profile.accent && owns(profile, `accent:${profile.accent}`) ? ACCENTS.find((a) => a.id === profile.accent && a.id !== 'default')?.color : undefined;
  return { name: profile.name, rank: profile.rank, avatar: myAvatar(profile), badge: profile.badge, banner: profile.banner, featured: profile.featured, title: titleName(profile.title), pattern, accent };
}
