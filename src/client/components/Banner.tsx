import { ACHIEVEMENTS, type BannerId, type Profile } from '../state/profile';
import { ACCENTS, titleName } from '../state/progression';
import { owns } from '../state/cosmetics';
import { rankLabel, type Rank, type RankTier } from '../../core/scoring/ranks';
import { myAvatar } from '../state/avatar';
import { Avatar } from './Avatar';
import { AchievementIcon, BannerArt, MetalGradient } from './art';

export type BannerProps = {
  uid: string;
  name: string;
  rank: Rank;
  border: RankTier;
  /** Avatar code (0.3.41). */
  avatar: string;
  banner: BannerId;
  featured: string[];
  tag?: string;
  ready?: boolean;
  isLeader?: boolean;
  onRemove?: () => void;
  /** Seasonal Bank shown under the rank (players only; simulated members have none). */
  seasonBank?: number;
  clanTag?: string;
  /** 0.3.6 customisation: earned title, banner pattern and accent colour. */
  title?: string;
  pattern?: string;
  accent?: string;
};

export function PlayerBanner(p: BannerProps) {
  const gid = `frame-${p.uid}`;
  return (
    <div className="pbanner">
      <div className="pbanner-body">
        <BannerArt id={p.banner} uid={p.uid} pattern={p.pattern} accent={p.accent} />
        <svg className="pbanner-frame" viewBox="0 0 200 420" preserveAspectRatio="none" aria-hidden>
          <defs><MetalGradient id={gid} tier={p.border} /></defs>
          <path d="M3 3H197V380L100 417L3 380Z" fill="none" stroke={`url(#${gid})`} strokeWidth="3" vectorEffect="non-scaling-stroke" />
          <path d="M10 10H190V375L100 409L10 375Z" fill="none" stroke={`url(#${gid})`} strokeOpacity="0.35" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="pbanner-content">
          {p.isLeader && <span className="tag leader">Party leader</span>}
          <div className="pbanner-face" style={{ borderColor: `var(--rank-${p.border.toLowerCase()})` }}><Avatar code={p.avatar} size={96} /></div>
          <div className="pbanner-name">{p.clanTag && <span className="mono pbanner-clan">[{p.clanTag}]</span>}{p.name}</div>
          {p.title && <div className="pbanner-title">{p.title}</div>}
          <div className="pbanner-rank" style={{ color: `var(--rank-${p.rank.tier.toLowerCase()}, var(--silver))` }}>{rankLabel(p.rank)}</div>
          {p.seasonBank !== undefined && (
            <div className="pbanner-bank" title="Seasonal Bank: net earnings this season beyond the $10,000 each match starts with" data-testid="banner-bank">
              <span className="caps">Season bank</span>
              <b className={`mono ${p.seasonBank > 0 ? 'up' : p.seasonBank < 0 ? 'down' : ''}`}>{p.seasonBank > 0 ? '+' : p.seasonBank < 0 ? '−' : ''}${Math.abs(p.seasonBank).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
            </div>
          )}
          {p.tag && <span className="tag bot">{p.tag}</span>}
          {p.ready !== undefined && <div className={`pbanner-ready ${p.ready ? 'on' : ''}`}>{p.ready ? 'Ready' : 'Not ready'}</div>}
        </div>
      </div>
      <div className="pbanner-feats">
        {[0, 1, 2].map((i) => {
          const a = ACHIEVEMENTS.find((x) => x.id === p.featured[i]);
          return (
            <div key={i} className={`feat ${a ? '' : 'empty'}`} title={a ? `${a.name}: ${a.description}` : 'Empty featured slot'}>
              {a ? <AchievementIcon icon={a.icon} /> : null}
            </div>
          );
        })}
      </div>
      {p.onRemove && <button className="btn small ghost pbanner-remove" onClick={p.onRemove}>Remove</button>}
    </div>
  );
}

export function EmptySlot({ onInvite }: { onInvite: () => void }) {
  return (
    <div className="pbanner empty">
      <button className="pbanner-body empty-body" onClick={onInvite}>
        <span className="plus">+</span>
        <span className="caps">Invite</span>
      </button>
      <div className="pbanner-feats"><div className="feat empty" /><div className="feat empty" /><div className="feat empty" /></div>
    </div>
  );
}

/** Banner props for the local player's own profile (title, pattern and accent included). */
export function myBanner(profile: Profile): Pick<BannerProps, 'name' | 'rank' | 'avatar' | 'banner' | 'featured' | 'title' | 'pattern' | 'accent'> {
  const pattern = profile.pattern && owns(profile, `pattern:${profile.pattern}`) ? profile.pattern : undefined;
  const accent = profile.accent && owns(profile, `accent:${profile.accent}`) ? ACCENTS.find((a) => a.id === profile.accent && a.id !== 'default')?.color : undefined;
  return { name: profile.name, rank: profile.rank, avatar: myAvatar(profile), banner: profile.banner, featured: profile.featured, title: titleName(profile.title), pattern, accent };
}
