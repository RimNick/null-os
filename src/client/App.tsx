import { useCallback, useEffect, useRef, useState } from 'react';
import { Startup } from './screens/Startup';
import { TopNav, Unavailable, PLANNED, type NavTarget } from './screens/TopNav';
import { Lobby, type PartyMember } from './screens/Lobby';
import { CollectionScreen, ProfileScreen, effectiveBorder } from './screens/ProfileScreens';
import { SettingsScreen } from './screens/SettingsScreen';
import { Results } from './screens/Results';
import { MatchScreen } from './match/MatchScreen';
import { LocalMatch, FORMATS, type MatchFormat, type MatchResult, type MatchSetup } from '../core/match/match';
import { matchConfigFor } from '../core/config';
import { applyMatchResult, DEFAULT_PROFILE, loadProfile, saveProfile, type Profile } from './state/profile';
import { loadSettings, prefersReducedMotion, saveSettings, type Settings } from './state/settings';
import { clearRecovery, loadRecovery, saveRecovery, type RecoverySnapshot } from './state/recovery';
import { emitAudio } from './audio/hooks';
import { Emblem } from './components/art';
import type { Rank } from '../core/scoring/ranks';

type Screen =
  | { name: 'startup' }
  | { name: 'nav'; target: NavTarget }
  | { name: 'match'; match: LocalMatch }
  | { name: 'results'; result: MatchResult; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; newAchievements: string[] };

type Queue = null | { stage: 'searching' } | { stage: 'found'; deadline: number } | { stage: 'loading'; match: LocalMatch };

export function App() {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [profile, setProfileState] = useState<Profile>(loadProfile);
  const [screen, setScreen] = useState<Screen>({ name: 'startup' });
  const [format, setFormat] = useState<MatchFormat>('solo');
  const [party, setParty] = useState<PartyMember[]>([]);
  const [queue, setQueue] = useState<Queue>(null);
  const [recovery, setRecovery] = useState<RecoverySnapshot | null>(null);
  const [now, setNow] = useState(Date.now());
  const returning = useRef(settings.hasLaunchedBefore);
  const reduced = prefersReducedMotion(settings);

  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const setProfile = (p: Profile) => { setProfileState(p); saveProfile(p); };

  useEffect(() => { document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale)); }, [settings.uiScale]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'F11') { e.preventDefault(); (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const startupDone = () => {
    if (!settings.hasLaunchedBefore) setSettings({ ...settings, hasLaunchedBefore: true });
    setRecovery(loadRecovery());
    setScreen({ name: 'nav', target: 'play' });
  };

  const setupFor = (seed: string, f: MatchFormat, partyNames: string[], preset = settings.matchLength): MatchSetup => ({
    seed, format: f, config: matchConfigFor(preset), playerName: profile.name, partyNames,
  });

  // Queue flow: searching -> match found (ready confirmation) -> loading -> preparation.
  const findMatch = () => {
    emitAudio('lobby.find_match');
    setQueue({ stage: 'searching' });
  };
  useEffect(() => {
    if (!queue) return;
    if (queue.stage === 'searching') {
      const t = setTimeout(() => { emitAudio('match.found'); setQueue({ stage: 'found', deadline: Date.now() + 10_000 }); }, reduced ? 400 : 1700);
      return () => clearTimeout(t);
    }
    if (queue.stage === 'found') {
      const i = setInterval(() => { setNow(Date.now()); if (Date.now() > queue.deadline) setQueue(null); }, 200);
      return () => clearInterval(i);
    }
    if (queue.stage === 'loading') {
      const t = setTimeout(() => { setQueue(null); setScreen({ name: 'match', match: queue.match }); }, reduced ? 300 : 2200);
      return () => clearTimeout(t);
    }
  }, [queue, reduced]);

  const accept = () => {
    emitAudio('match.accept');
    const seed = `sim-${Date.now().toString(36)}`;
    const match = new LocalMatch(setupFor(seed, format, party.map((p) => p.name)));
    setQueue({ stage: 'loading', match });
  };

  const persist = useCallback((m: LocalMatch) => {
    saveRecovery({ version: 1, seed: m.setup.seed, format: m.setup.format, preset: settings.matchLength, playerName: m.setup.playerName, partyNames: m.setup.partyNames ?? [], actions: m.actions, liveElapsedMs: m.liveElapsedMs, savedAt: Date.now() });
  }, [settings.matchLength]);

  const resume = () => {
    if (!recovery) return;
    const setup: MatchSetup = { seed: recovery.seed, format: recovery.format, config: matchConfigFor(recovery.preset), playerName: recovery.playerName, partyNames: recovery.partyNames };
    const m = LocalMatch.replay(setup, recovery.actions, recovery.liveElapsedMs);
    setRecovery(null);
    setScreen({ name: 'match', match: m });
  };

  const settled = (m: LocalMatch) => {
    clearRecovery();
    const result = m.settle();
    const applied = applyMatchResult(profile, result);
    setProfile(applied.profile);
    setScreen({ name: 'results', result, rankBefore: applied.rankBefore, rankAfter: applied.profile.rank, promoted: applied.promoted, demoted: applied.demoted, newAchievements: applied.newAchievements });
  };

  const nav = (t: NavTarget) => { emitAudio('ui.navigate'); setScreen({ name: 'nav', target: t }); };

  if (screen.name === 'startup') return <Startup returning={returning.current} reducedMotion={reduced} onDone={startupDone} />;

  return (
    <div className={`app ${reduced ? 'reduced-motion' : ''}`}>
      {screen.name === 'nav' && (
        <>
          <TopNav active={screen.target} profile={profile} onNav={nav} />
          <div className="app-body">
            {screen.target === 'play' && (
              <Lobby profile={profile} border={effectiveBorder(profile)} format={format} setFormat={setFormat} party={party} setParty={setParty} preset={settings.matchLength} reducedMotion={reduced} onFindMatch={findMatch} />
            )}
            {screen.target === 'profile' && <ProfileScreen profile={profile} />}
            {screen.target === 'collection' && <CollectionScreen profile={profile} setProfile={setProfile} />}
            {screen.target === 'settings' && <SettingsScreen settings={settings} setSettings={setSettings} onResetProfile={() => setProfile({ ...DEFAULT_PROFILE })} />}
            {PLANNED[screen.target] && <Unavailable feature={PLANNED[screen.target]!} />}
          </div>
        </>
      )}
      {screen.name === 'match' && (
        <MatchScreen match={screen.match} mode={settings.displayMode} setMode={(d) => setSettings({ ...settings, displayMode: d })} reducedMotion={reduced} onPersist={() => persist(screen.match)} onSettled={() => settled(screen.match)} />
      )}
      {screen.name === 'results' && (
        <Results result={screen.result} emblem={profile.emblem} rankBefore={screen.rankBefore} rankAfter={screen.rankAfter} promoted={screen.promoted} demoted={screen.demoted} newAchievements={screen.newAchievements} reducedMotion={reduced} onLobby={() => nav('play')} />
      )}

      {queue && queue.stage === 'searching' && (
        <div className="modal-back"><div className="modal panel queue">
          <div className="spinner" aria-hidden />
          <h2>Finding match</h2>
          <p className="dim">{FORMATS[format].label} · Local simulated opponents</p>
          <button className="btn ghost" onClick={() => setQueue(null)}>Cancel</button>
        </div></div>
      )}
      {queue && queue.stage === 'found' && (
        <div className="modal-back"><div className="modal panel queue found" data-testid="match-found">
          <div className="caps faint">Ranked Arena · {FORMATS[format].label}</div>
          <h2>Match found</h2>
          <div className="accept-ring mono">{Math.max(0, Math.ceil((queue.deadline - now) / 1000))}</div>
          <div className="queue-btns">
            <button className="btn primary" onClick={accept} data-testid="accept-match">Accept</button>
            <button className="btn" onClick={() => setQueue(null)}>Decline</button>
          </div>
        </div></div>
      )}
      {queue && queue.stage === 'loading' && <LoadingScreen match={queue.match} />}
      {recovery && screen.name === 'nav' && !queue && (
        <div className="modal-back"><div className="modal panel">
          <h2>Resume interrupted match?</h2>
          <p className="dim">A local {FORMATS[recovery.format].label} match was interrupted at {Math.floor(recovery.liveElapsedMs / 60000)}:{String(Math.floor((recovery.liveElapsedMs / 1000) % 60)).padStart(2, '0')}. It will be rebuilt exactly from its seed and your order history.</p>
          <div className="queue-btns">
            <button className="btn primary" onClick={resume}>Resume match</button>
            <button className="btn" onClick={() => { clearRecovery(); setRecovery(null); }}>Abandon (no LP change)</button>
          </div>
        </div></div>
      )}
    </div>
  );
}

function LoadingScreen({ match }: { match: LocalMatch }) {
  const fmt = FORMATS[match.setup.format];
  return (
    <div className="loading-screen" data-testid="loading">
      <div className="caps faint">Loading simulated session · {match.market.assets.length} assets · Seed {match.setup.seed}</div>
      <div className="loading-teams">
        {Array.from({ length: fmt.teams }, (_, t) => (
          <div key={t} className={`loading-team ${t === 0 ? 'mine' : ''}`}>
            <div className="caps">{match.teamName(t)}</div>
            {match.competitors.filter((c) => c.teamId === t).map((c) => (
              <div key={c.id} className="loading-player">
                <Emblem id={c.isPlayer ? 'twin-slash' : 'monolith'} tier={c.isPlayer ? 'NULL' : 'Silver'} size={22} />
                <span>{c.name}</span>{c.isBot && <span className="tag bot">Sim</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="loading-bar"><div /></div>
    </div>
  );
}
