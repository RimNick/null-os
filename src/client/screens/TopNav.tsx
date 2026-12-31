import { NullMark } from '../components/Logo';
import { rankLabel } from '../../core/scoring/ranks';
import { levelOf, seasonBank, type Profile } from '../state/profile';
import { signedUsd } from '../format';
import { Avatar } from '../components/Avatar';
import { myAvatar } from '../state/avatar';
import { Emblem } from '../components/Reward';
import type { EmblemId } from '../art/emblems';
import { LevelCrest } from '../components/Level';
import { SearchStatus, type Search } from '../components/QueueMoment';

export type NavTarget = 'play' | 'profile' | 'collection' | 'season' | 'workshop' | 'clans' | 'settings' | 'personal' | 'academy' | 'bosses' | 'dev' | 'avatar' | 'loot';
/** Nav entries that are not built yet (none since 0.3.4; kept so a future area can be marked Planned). */
export const PLANNED: Partial<Record<NavTarget, string>> = {};

const LEFT: Array<[NavTarget, string]> = [['season', 'Season'], ['clans', 'Clans'], ['bosses', 'Boss Battles'], ['personal', 'Personal Trading'], ['workshop', 'Workshop'], ['academy', 'Academy']];
const RIGHT: Array<[NavTarget, string, EmblemId]> = [['profile', 'Profile', 'person'], ['collection', 'Collection', 'jacket'], ['loot', 'Loot', 'chest'], ['settings', 'Settings', 'gear']];

/** Every tab in the order it stands on screen, so changing tab moves the right way. The avatar maker is part of Collection. */
export const NAV_ORDER: readonly NavTarget[] = ['play', ...LEFT.map(([t]) => t), 'dev', 'profile', 'collection', 'avatar', 'loot', 'settings'];

/** The menu bar (0.3.35): Play stands apart on the left, places to go in the middle, everything about you on the right. */
export function TopNav({ active, profile, onNav, clanTag, badges, developer, off = [], search }: { /** A search for a match is running: it takes the place of Play. */ search?: Search; /** 0.3.32: areas the NULL team switched off. */ off?: string[]; active: NavTarget; profile: Profile; onNav: (t: NavTarget) => void; clanTag?: string; badges?: Partial<Record<NavTarget, number>>; /** 0.3.22: developer grant verified on this PC. */ developer?: boolean }) {
  const bank = seasonBank(profile);
  const cls = (t: NavTarget, extra = '') => `nav-item ${extra} ${active === t || (t === 'collection' && active === 'avatar') ? 'on' : ''} ${PLANNED[t] ? 'planned' : ''}`;
  const badge = (t: NavTarget) => !!badges?.[t] && <span className="nav-badge mono" title={`${badges[t]} ready to ${t === 'loot' ? 'open or collect' : 'claim'}`}>{badges[t]}</span>;
  return (
    <header className="topnav">
      {search ? <SearchStatus search={search} on={active === 'play'} onOpen={() => onNav('play')} /> : <button className={cls('play', 'nav-play')} data-nav="play" onClick={() => onNav('play')} aria-current={active === 'play' ? 'page' : undefined}><NullMark size={30} /><span>Play</span></button>}
      <nav className="topnav-main" aria-label="Main">
        {LEFT.filter(([t]) => !off.includes(t)).map(([t, label]) => <button key={t} data-nav={t} className={cls(t)} onClick={() => onNav(t)} aria-current={active === t ? 'page' : undefined}>{label}{PLANNED[t] && <span className="nav-soon">Planned</span>}{badge(t)}</button>)}
        {developer && <button className={cls('dev', 'nav-dev')} onClick={() => onNav('dev')} data-testid="nav-dev" title="Developer only: real trading on Binance">Developer</button>}
      </nav>
      <nav className="topnav-side" aria-label="You">
        {RIGHT.filter(([t]) => !off.includes(t)).map(([t, label, icon]) => <button key={t} data-nav={t} className={cls(t, 'nav-ic')} onClick={() => onNav(t)} aria-current={active === t ? 'page' : undefined}><Emblem id={icon} /><span>{label}</span>{badge(t)}</button>)}
      </nav>
      <button className="topnav-me" onClick={() => onNav('profile')} aria-label={`${profile.name}, level ${levelOf(profile).level}, open your profile`}>
        <span className="me-ring"><Avatar code={myAvatar(profile)} size={42} /></span>
        <LevelCrest level={levelOf(profile).level} size={56} />
        <div>
          <div className="me-name">{clanTag && <span className="me-clan mono">[{clanTag}]</span>}{profile.name}</div>
          <div className="me-rank">{rankLabel(profile.rank)} · {profile.rank.lp} LP · <span className={`mono ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`} title="Seasonal Bank: your net earnings this season beyond the $10,000 each match starts with">{signedUsd(bank)}</span></div>
        </div>
      </button>
    </header>
  );
}

/** 0.3.32: an area switched off from the admin panel. */
export function SwitchedOff({ onBack }: { onBack: () => void }) {
  return (
    <div className="unavailable" data-testid="switched-off">
      <h1>Back soon</h1>
      <p className="dim">The NULL team has switched this part of the game off for now. Nothing you earned here is lost.</p>
      <button className="btn" onClick={onBack}>Back to Play</button>
    </div>
  );
}

export function Unavailable({ feature }: { feature: string }) {
  const phase: Record<string, string> = {
    Workshop: 'Phase 7 (no-code strategy builder, backtesting, saved strategies).',
    Clans: 'Phase 7 (Clan Wars 10v10, clan headquarters, recruitment).',
    'Personal Trading': 'a later milestone (independent paper portfolio, journals, replay and backtesting). It will never affect competitive capital or rank.',
    Academy: 'Phase 7 (optional beginner lessons).',
  };
  return (
    <div className="unavailable">
      <span className="tag na">Not available in this build</span>
      <h1>{feature}</h1>
      <p className="dim">This area is part of the approved product plan but is not implemented in the first milestone. It is scheduled for {phase[feature] ?? 'a later phase.'}</p>
      <p className="faint">No placeholder data is shown here on purpose. See ROADMAP.md.</p>
    </div>
  );
}
