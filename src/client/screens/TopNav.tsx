import { NullMark } from '../components/Logo';
import { rankLabel } from '../../core/scoring/ranks';
import { seasonBank, type Profile } from '../state/profile';
import { signedUsd } from '../format';
import { Avatar } from '../components/Avatar';
import { myAvatar } from '../state/avatar';

export type NavTarget = 'play' | 'profile' | 'collection' | 'season' | 'workshop' | 'clans' | 'settings' | 'personal' | 'academy' | 'bosses' | 'dev' | 'avatar';
/** Nav entries that are not built yet (none since 0.3.4; kept so a future area can be marked Planned). */
export const PLANNED: Partial<Record<NavTarget, string>> = {};

export function TopNav({ active, profile, onNav, clanTag, badges, developer, off = [] }: { /** 0.3.32: areas the NULL team switched off. */ off?: string[]; active: NavTarget; profile: Profile; onNav: (t: NavTarget) => void; clanTag?: string; badges?: Partial<Record<NavTarget, number>>; /** 0.3.22: developer grant verified on this PC. */ developer?: boolean }) {
  const item = (t: NavTarget, label: string) => off.includes(t) ? null : (
    <button key={t} className={`nav-item ${active === t ? 'on' : ''} ${PLANNED[t] ? 'planned' : ''}`} onClick={() => onNav(t)} title={PLANNED[t] ? 'Planned for a later phase' : undefined}>
      {label}
      {PLANNED[t] && <span className="nav-soon">Planned</span>}
      {!!badges?.[t] && <span className="nav-badge mono" title={`${badges[t]} ready to claim`}>{badges[t]}</span>}
    </button>
  );
  return (
    <header className="topnav">
      <div className="topnav-brand"><NullMark size={30} /><span>NULL</span></div>
      <nav className="topnav-main">
        {item('play', 'Play')}
        {item('profile', 'Profile')}
        {item('collection', 'Collection')}
        {item('season', 'Season')}
        {item('workshop', 'Workshop')}
        {item('clans', 'Clans')}
        {item('settings', 'Settings')}
      </nav>
      <nav className="topnav-side">
        {item('bosses', 'Boss Battles')}
        {item('personal', 'Personal Trading')}
        {item('academy', 'Academy')}
        {developer && <button className={`nav-item nav-dev ${active === 'dev' ? 'on' : ''}`} onClick={() => onNav('dev')} data-testid="nav-dev" title="Developer only: real trading on Binance">Developer</button>}
      </nav>
      <button className="topnav-me" onClick={() => onNav('profile')}>
        <Avatar code={myAvatar(profile)} size={34} />
        <div>
          <div className="me-name">{clanTag && <span className="me-clan mono">[{clanTag}]</span>}{profile.name}</div>
          <div className="me-rank">{rankLabel(profile.rank)} · {profile.rank.lp} LP · <span className={`mono ${seasonBank(profile) > 0 ? 'up' : seasonBank(profile) < 0 ? 'down' : ''}`} title="Seasonal Bank: your net earnings this season beyond the $10,000 each match starts with">{signedUsd(seasonBank(profile))}</span></div>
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
