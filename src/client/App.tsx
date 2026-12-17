import { useCallback, useEffect, useRef, useState } from 'react';
import { Startup } from './screens/Startup';
import { TopNav, Unavailable, PLANNED, type NavTarget } from './screens/TopNav';
import { Lobby, type PartyMember } from './screens/Lobby';
import { CollectionScreen, ProfileScreen, effectiveBorder } from './screens/ProfileScreens';
import { SettingsScreen, toggleFullscreen } from './screens/SettingsScreen';
import { Results } from './screens/Results';
import { AcademyScreen } from './screens/Academy';
import { MatchScreen } from './match/MatchScreen';
import { LocalMatch, FORMATS, type MatchFormat, type MatchResult, type MatchSetup } from '../core/match/match';
import { historicalMatchConfigFor, matchConfigFor } from '../core/config';
import { historicalAvailable, historicalFactory, loadTape } from './data/historical';
import type { HistoricalTape } from '../core/data/tape';
import { applyMatchResult, DEFAULT_PROFILE, loadProfile, saveProfile, type Profile } from './state/profile';
import { loadSettings, prefersReducedMotion, saveSettings, type Settings } from './state/settings';
import { configureAudio } from './audio/engine';
import { buildRecap, type RecapEntry } from './match/recap';
import { buildReview, type ReviewData } from './match/review';
import { clearRecovery, loadRecovery, saveRecovery, type RecoverySnapshot } from './state/recovery';
import { emitAudio } from './audio/hooks';
import { Emblem } from './components/art';
import type { Rank } from '../core/scoring/ranks';

type Screen =
  | { name: 'startup' }
  | { name: 'nav'; target: NavTarget }
  | { name: 'match'; match: LocalMatch }
  | { name: 'results'; result: MatchResult; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; newAchievements: string[]; recap: RecapEntry[]; review: ReviewData | null };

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const returning = useRef(settings.hasLaunchedBefore);
  const reduced = prefersReducedMotion(settings);

  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const setProfile = (p: Profile) => { setProfileState(p); saveProfile(p); };

  useEffect(() => { document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale)); }, [settings.uiScale]);
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  useEffect(() => { configureAudio({ enabled: settings.sfx, master: settings.masterVolume, wire: settings.wireVolume }); }, [settings.sfx, settings.masterVolume, settings.wireVolume]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const startupDone = () => {
    if (!settings.hasLaunchedBefore) setSettings({ ...settings, hasLaunchedBefore: true });
    setRecovery(loadRecovery());
    setScreen({ name: 'nav', target: 'play' });
  };

  const setupFor = (seed: string, f: MatchFormat, partyNames: string[], preset = settings.matchLength, hist?: { packId: string; tape: HistoricalTape }): MatchSetup =>
    hist
      ? { seed, format: f, config: historicalMatchConfigFor(preset), playerName: profile.name, partyNames, marketSource: { kind: 'historical', packId: hist.packId }, marketFactory: historicalFactory(hist.tape) }
      : { seed, format: f, config: matchConfigFor(preset), playerName: profile.name, partyNames, marketSource: { kind: 'synthetic' } };

  const useHistorical = settings.marketSource === 'historical' && !!settings.historicalPackId && historicalAvailable();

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

  const accept = async () => {
    emitAudio('match.accept');
    const partyNames = party.map((p) => p.name);
    if (useHistorical) {
      const packId = settings.historicalPackId!;
      try {
        const tape = await loadTape(packId);
        const match = new LocalMatch(setupFor(`hist-${packId}-${Date.now().toString(36)}`, format, partyNames, settings.matchLength, { packId, tape }));
        setQueue({ stage: 'loading', match });
      } catch (e) {
        setQueue(null);
        const msg = (e as Error).message;
        if (/not found|integrity|truncated|Not a NULL tape|Unsupported tape/i.test(msg)) {
          // The pack is gone or damaged: fall back so the next Find Match works, and say why.
          setSettings({ ...settings, marketSource: 'synthetic', historicalPackId: null });
          setLoadError(`${msg} Switched to synthetic practice; prepare a new pack in Settings → Market data.`);
        } else setLoadError(msg);
      }
      return;
    }
    const seed = `sim-${Date.now().toString(36)}`;
    const match = new LocalMatch(setupFor(seed, format, partyNames));
    setQueue({ stage: 'loading', match });
  };

  const persist = useCallback((m: LocalMatch) => {
    saveRecovery({ version: 1, seed: m.setup.seed, format: m.setup.format, preset: settings.matchLength, playerName: m.setup.playerName, partyNames: m.setup.partyNames ?? [], actions: m.actions, liveElapsedMs: m.liveElapsedMs, savedAt: Date.now(), marketSource: m.setup.marketSource });
  }, [settings.matchLength]);

  const resume = async () => {
    if (!recovery) return;
    const src = recovery.marketSource ?? { kind: 'synthetic' as const };
    try {
      const hist = src.kind === 'historical' ? { packId: src.packId, tape: await loadTape(src.packId) } : undefined;
      const setup = setupFor(recovery.seed, recovery.format, recovery.partyNames, recovery.preset, hist);
      const m = LocalMatch.replay({ ...setup, playerName: recovery.playerName }, recovery.actions, recovery.liveElapsedMs);
      setRecovery(null);
      setScreen({ name: 'match', match: m });
    } catch (e) {
      setLoadError(`The interrupted match could not be rebuilt: ${(e as Error).message}`);
      clearRecovery();
      setRecovery(null);
    }
  };

  const settled = (m: LocalMatch) => {
    clearRecovery();
    const result = m.settle();
    const applied = applyMatchResult(profile, result);
    setProfile(applied.profile);
    let recap: RecapEntry[] = [];
    try { recap = buildRecap(m, result); } catch { recap = []; }
    let review: ReviewData | null = null;
    try { review = buildReview(m, result); } catch { review = null; }
    setScreen({ name: 'results', result, rankBefore: applied.rankBefore, rankAfter: applied.profile.rank, promoted: applied.promoted, demoted: applied.demoted, newAchievements: applied.newAchievements, recap, review });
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
              <Lobby profile={profile} border={effectiveBorder(profile)} format={format} setFormat={setFormat} party={party} setParty={setParty} preset={settings.matchLength} reducedMotion={reduced} onFindMatch={findMatch} historical={useHistorical} onOpenMarketData={historicalAvailable() ? () => nav('settings') : undefined} />
            )}
            {screen.target === 'profile' && <ProfileScreen profile={profile} />}
            {screen.target === 'collection' && <CollectionScreen profile={profile} setProfile={setProfile} />}
            {screen.target === 'settings' && <SettingsScreen settings={settings} setSettings={setSettings} onResetProfile={() => setProfile({ ...DEFAULT_PROFILE })} />}
            {screen.target === 'academy' && <AcademyScreen onPlay={() => nav('play')} />}
            {PLANNED[screen.target] && <Unavailable feature={PLANNED[screen.target]!} />}
          </div>
        </>
      )}
      {screen.name === 'match' && (
        <MatchScreen match={screen.match} mode={settings.displayMode} setMode={(d) => setSettings({ ...settings, displayMode: d })} reducedMotion={reduced} onPersist={() => persist(screen.match)} onSettled={() => settled(screen.match)}
          prefs={{ chartStyle: settings.chartStyle, favorites: settings.favorites, shortcuts: settings.shortcuts, theme: settings.theme, advancedTrade: settings.advancedTrade, walkthroughDone: settings.walkthroughDone }}
          setPrefs={(p) => setSettingsState((cur) => { const n = { ...cur, ...p }; saveSettings(n); return n; })} />
      )}
      {screen.name === 'results' && (
        <Results result={screen.result} emblem={profile.emblem} rankBefore={screen.rankBefore} rankAfter={screen.rankAfter} promoted={screen.promoted} demoted={screen.demoted} newAchievements={screen.newAchievements} reducedMotion={reduced} onLobby={() => nav('play')} recap={screen.recap} review={screen.review} theme={settings.theme} chartStyle={settings.chartStyle} />
      )}

      {queue && queue.stage === 'searching' && (
        <div className="modal-back"><div className="modal panel queue">
          <div className="spinner" aria-hidden />
          <h2>Finding match</h2>
          <p className="dim">{FORMATS[format].label} · {useHistorical ? 'Historical market' : 'Synthetic practice market'} · Local simulated opponents</p>
          <button className="btn ghost" onClick={() => setQueue(null)}>Cancel</button>
        </div></div>
      )}
      {queue && queue.stage === 'found' && (
        <div className="modal-back"><div className="modal panel queue found" data-testid="match-found">
          <div className="caps faint">Ranked Arena · {FORMATS[format].label}</div>
          <h2>Match found</h2>
          <div className="accept-ring mono">{Math.max(0, Math.ceil((queue.deadline - now) / 1000))}</div>
          <div className="queue-btns">
            <button className="btn primary" onClick={() => void accept()} data-testid="accept-match">Accept</button>
            <button className="btn" onClick={() => setQueue(null)}>Decline</button>
          </div>
        </div></div>
      )}
      {queue && queue.stage === 'loading' && <LoadingScreen match={queue.match} />}
      {loadError && (
        <div className="modal-back"><div className="modal panel" data-testid="load-error">
          <h2>Historical session unavailable</h2>
          <p className="dim">{loadError}</p>
          <p className="faint">Prepare or choose another pack in Settings → Market data, or switch to the synthetic practice market.</p>
          <div className="queue-btns"><button className="btn primary" onClick={() => setLoadError(null)}>OK</button></div>
        </div></div>
      )}
      {recovery && screen.name === 'nav' && !queue && (
        <div className="modal-back"><div className="modal panel">
          <h2>Resume interrupted match?</h2>
          <p className="dim">A local {FORMATS[recovery.format].label} match was interrupted at {Math.floor(recovery.liveElapsedMs / 60000)}:{String(Math.floor((recovery.liveElapsedMs / 1000) % 60)).padStart(2, '0')}. It will be rebuilt exactly from its seed and your order history.</p>
          <div className="queue-btns">
            <button className="btn primary" onClick={() => void resume()}>Resume match</button>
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
      <div className="caps faint">
        {match.market.kind === 'historical'
          ? <>Loading historical session · {match.market.provenance.kind === 'historical' ? match.market.provenance.providerName : ''} · {match.market.assets.length} assets · date revealed after the match</>
          : <>Loading synthetic practice session · {match.market.assets.length} assets · Seed {match.setup.seed}</>}
      </div>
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
