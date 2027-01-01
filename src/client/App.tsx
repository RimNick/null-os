import { useServiceLink } from './state/services';
import type { SeasonTab } from './screens/Season';
import type { SeasonStep } from '../core/season/season';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Startup } from './screens/Startup';
import { NAV_ORDER, SwitchedOff, TopNav, Unavailable, PLANNED, type NavTarget } from './screens/TopNav';
import { Lobby, type LobbyModeInfo, type PartyMember } from './screens/Lobby';
import { CollectionScreen } from './screens/Collection';
import { ProfileScreen, effectiveBorder } from './screens/ProfileScreens';
import { type SettingsSection, SettingsScreen } from './screens/SettingsScreen';
import { toggleFullscreen } from './state/fullscreen';
import { Results } from './screens/Results';
import { AcademyScreen } from './academy/AcademyHome';
import { buildCoachFor, type CoachData } from './academy/CoachPanel';
import { COURSE } from './academy/course';
import { RecapModal, SeasonScreen } from './screens/Season';
import { universeFor } from '../core/market/assets';
import type { SeasonRecap } from './state/progression';
import { PersonalScreen } from './screens/Personal';
import { DevTradingScreen } from './screens/DevTrading';
import { devBridge } from './dev/devApi';
import { GameMenu } from './components/GameMenu';
import { BossesScreen } from './screens/Bosses';
import { BossIntro } from './boss/BossIntro';
import { bossMatchConfig, type BossDef } from '../core/boss/bosses';
import { loadBossRecords, recordBossResult, saveBossRecords, type BossRecords } from './state/bosses';
import { WorkshopScreen } from './screens/Workshop';
import { clanNet, useClanNet } from './net/clans';
import { ClansScreen } from './screens/Clans';
import { Backdrop } from './components/Backdrop';
import { bankMatches } from '../core/clans/progress';
import { LoadingScreen } from './screens/Loading';
import { FaceOff } from './faceoff/FaceOff';
import { freshStart, hasFaceOff } from './faceoff/plan';
import { forgetAllModelMemories, loadClan, loadJournal, loadStrategies, saveClan, saveJournal, saveModelMemories, saveStrategies, syncClan, type Clan, type JournalEntry } from './state/local';
import type { StrategySpec } from '../core/workshop/strategy';
import { MatchScreen } from './match/MatchScreen';
import { LocalMatch, FORMATS, type MatchFormat, type MatchMode, type MatchResult, type MatchSetup } from '../core/match/match';
import { breathe } from './pace';
import { botSkillFor, withModeRules, customHistoricalMatchConfig, customMatchConfig, historicalMatchConfigFor, matchConfigFor, BOT_MATCH, isFixedMode, MATCH_LENGTH_PRESETS, type MatchLengthPreset, presetMarketSeconds } from '../core/config';
import { historicalAvailable, historicalFactory, loadTape } from './data/historical';
import { markHistoryPlayed, onRotation, pickHistoryPack, refreshHistoryReady, rotationState, topUpHistory } from './data/rotation';
import type { CustomSetup } from './screens/CustomLobby';
import type { HistoricalTape } from '../core/data/tape';
import { applyMatchResult, applyPersonalXp, DEFAULT_PROFILE, levelOf, loadProfile, personalGain, saveProfile, seasonBank, type Profile, type XpGain } from './state/profile';
import { loadSettings, prefersReducedMotion, saveSettings, type Settings } from './state/settings';
import { configureAudio, setAudioPlace, setMusic } from './audio/engine';
import { configureGlide, glide, glideWay, resetGlide } from './glide/glide';
import { loadAcademy, saveAcademy } from './state/academy';
import { applyOp, freshOps, rememberOps, snapshotOf, type LocalState } from './state/remote';
import { claim, claimable, loadChallenges, recordMatch, saveChallenges, view, type ChallengeState, type MatchContext } from './state/challenges';
import { buildRecap, type RecapEntry } from './match/recap';
import { clearReplays, keepReplays } from './replay/store';
import type { ReplayClip } from '../core/scoring/replay';
import { buildReview, type ReviewData } from './match/review';
import { clearRecovery, loadRecovery, saveRecovery, type RecoverySnapshot } from './state/recovery';
import { emitAudio } from './audio/hooks';
import { rankIndex, rankLabel, type Rank } from '../core/scoring/ranks';
import { online, useOnline } from './net/online';
import { DEFAULT_AVATAR, encodeAvatar } from '../core/avatar/avatar';
import { DEFAULT_FINISH } from '../core/cosmetics/finish-items';
import { AvatarMaker } from './screens/AvatarMaker';
import { RematchButton } from './components/Rematch';
import { LevelToast } from './components/Level';
import { UnlockToast } from './components/UnlockToast';
import { QueueFound, SearchStatus, type Search } from './components/QueueMoment';
import { collectUnlocks, myAvatar } from './state/avatar';
import { FinishPicker } from './finish/FinishPicker';
import { isFinishKey } from '../core/cosmetics/finish-items';
import { myFinish, wearOnlyOwned } from './state/cosmetics';
import { DailyToast } from './loot/AfterMatch';
import { lootBadge, matchPlayed, useLoot, type MatchLoot } from './loot/bank';
import { LootScreen } from './loot/LootScreen';
import { playedSeconds } from '../core/loot/loot';
import { GuidedTour } from './tour/GuidedTour';
import { openSteps, PC_TOUR, PHONE_TOUR } from './tour/steps';
import { UpdateBanner } from './components/UpdateBanner';
import { OnlineDock, OnlineMatchHud, OnlineModals, OnlineSettings, searchNote, TeamMessages } from './net/OnlineUI';
import { SignInScreen, signInSkipped, STAY_KEY } from './screens/SignIn';
import { MobileOnlineQueue, MobileOnlineSettings } from './mobile/MobileOnline';
import { QUEUE_LABEL, queueTitle, type QueueMode } from '../core/net/protocol';
import { canStake, isStake, STAKES } from '../core/match/pot';
import { RemoteMatch } from './net/RemoteMatch';
import { withServerBank } from './net/view';
import { isMobileDevice, MobileLearn, MobileLoader, MobileMatch, MobileMore, MobilePlay, MobileProfile, MobileQueue, MobileResults, MobileSeason, MobileShell, MOBILE_TABS, type MobileTab } from './mobile/Mobile';

/** What Discord calls the match on screen. */
const place = (s: { mode?: MatchMode; online?: MatchMode }) => { const m = s.online ?? s.mode ?? 'ranked'; return m === 'ranked' ? 'ranked' : m === 'personal' ? 'solo' : 'match'; };
type Screen =
  | { name: 'startup' }
  | { name: 'nav'; target: NavTarget }
  | { name: 'match'; match: LocalMatch | RemoteMatch }
  | { name: 'results'; /** XP this match gave. */ gain?: XpGain; result: MatchResult; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; newAchievements: string[]; recap: RecapEntry[]; review: ReviewData | null; bankBefore: number; /** The bank right after this match. Kept, so nothing that changes the bank later can hide the safe. */ bankAfter?: number; online?: boolean; season?: SeasonStep; coach?: CoachData | null; events?: MarketEventRecap[]; challenges?: string[]; /** 0.3.44: what the rewards wheel gave. */ loot?: MatchLoot | null };

type MarketEventRecap = { title: string; body: string };
/** 0.3.7: recaps of the Market Events that ran this match (already-public headlines). */
const eventsOf = (m: { market: { headlines(): Array<{ title: string; body: string; major?: 'live' | 'recap' }> } }): MarketEventRecap[] =>
  m.market.headlines().filter((h) => h.major === 'recap').map((h) => ({ title: h.title, body: h.body }));
const isBlitz = (c: { matchSeconds: number; acceleration: number }) => c.matchSeconds === 300 && c.acceleration >= 48;

type Queue = null | { stage: 'searching'; since: number } | { stage: 'found'; deadline: number } | { stage: 'loading'; match: LocalMatch; /** Short loading screen (rematch). */ quick?: boolean };

export function App() {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [profile, setProfileState] = useState<Profile>(loadProfile);
  const [screen, setScreen] = useState<Screen>({ name: 'startup' });
  const [chal, setChal] = useState<ChallengeState>(loadChallenges);
  useEffect(() => { saveChallenges(chal); }, [chal]);
  /** 0.3.7: count a finished match towards daily/weekly challenges; returns the ones it completed. */
  const trackChallenges = (mode: MatchMode, result: MatchResult, blitz: boolean): string[] => {
    if (result.forfeited) return []; // leaving early never completes a challenge
    if (result.autopilot?.length) return []; // 0.3.18: a model's trades never complete your challenges
    const pl = result.player;
    const ctx: MatchContext = { mode, victory: result.victory, placement: pl.placement, competitors: result.competitors.length, netReturn: pl.metrics.netReturn,
      profit: pl.metrics.finalEquity - pl.metrics.startingCapital, maxDrawdown: pl.metrics.maxDrawdown, tiers: pl.trades.map((t) => t.tier), pnls: pl.trades.map((t) => t.netPnl), symbols: pl.trades.map((t) => t.symbol), blitz };
    const r = recordMatch(chal, ctx, new Date());
    setChal(r.state);
    return r.completed;
  };
  const [format, setFormat] = useState<MatchFormat>('solo');
  /** The face-off on screen. A local match starts as its sides part (`open`); an online one is already running behind it. */
  const [face, setFace] = useState<null | { match: LocalMatch | RemoteMatch; short: boolean; open: boolean }>(null);
  /** 0.3.18: which queue Find Match joins. Casual: Seasonal Bank counts, no LP, Autopilot allowed. */
  const [queueMode, setQueueMode] = useState<LobbyQueue>('ranked');
  const [party, setParty] = useState<PartyMember[]>([]);
  const [queue, setQueue] = useState<Queue>(null);
  const [recovery, setRecovery] = useState<RecoverySnapshot | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recapView, setRecapView] = useState<{ recap: SeasonRecap; live: boolean } | null>(null);
  const [journal, setJournalState] = useState<JournalEntry[]>(loadJournal);
  const [strategies, setStrategiesState] = useState<StrategySpec[]>(loadStrategies);
  const [clan, setClanState] = useState<Clan | null>(loadClan);
  const [bossRecords, setBossRecordsState] = useState<BossRecords>(loadBossRecords);
  const setBossRecords = (r: BossRecords) => { setBossRecordsState(r); saveBossRecords(r); };
  const setJournal = (j: JournalEntry[]) => { setJournalState(j); saveJournal(j); };
  const setStrategies = (x: StrategySpec[]) => { setStrategiesState(x); saveStrategies(x); };
  const setClan = (c: Clan | null) => { setClanState(c); saveClan(c); };
  // Bank finished ranked matches on the clan, because the profile only keeps the latest 25.
  useEffect(() => {
    if (!clan || clan.online) return;
    const totals = bankMatches(clan.totals, clan.createdAt, profile.history);
    if (totals !== clan.totals) setClan({ ...clan, totals });
  }, [clan, profile.history]);
  const returning = useRef(settings.hasLaunchedBefore);
  /** The match on the results screen, for Rematch, and whether an online rematch was asked for. */
  const lastSetup = useRef<MatchSetup | (RemoteMatch['setup'] & { online: MatchMode }) | null>(null);
  const rematching = useRef(false);
  /** 0.3.57: the best trade of the match on the results screen, as a clip. */
  const bestReplay = useRef<ReplayClip | null>(null);
  const reduced = prefersReducedMotion(settings);
  const bold = !reduced && settings.effects !== 'calm';
  document.documentElement.dataset.avatars = bold ? 'move' : 'still'; // read by LivePicture, before anything below is drawn
  useServiceLink(settings, screen.name === 'match' ? (screen.match.setup.boss ? 'boss' : place(screen.match.setup)) : screen.name === 'results' ? 'results'
    : queue?.stage === 'searching' ? 'search' : screen.name === 'nav' && screen.target === 'academy' ? 'academy' : 'menu');
  const net = useOnline(), lootWaiting = lootBadge(useLoot());
  /** 0.4.0: phones get the mobile interface (local play; online comes to mobile later). */
  const mobile = useRef(isMobileDevice()).current;
  const [mobileAvatar, setMobileAvatar] = useState(false);
  const [mobileFinish, setMobileFinish] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('play');
  const playOnline = net.prefs.enabled; // 0.4.3: phones play online too
  // 0.3.16: one name everywhere. Signed in online, the profile name follows the account's callsign.
  useEffect(() => { if (net.account && net.account.callsign !== latest.current.name) setProfile({ ...latest.current, name: net.account.callsign }); }, [net.account?.callsign]); // eslint-disable-line react-hooks/exhaustive-deps

  // 0.3.22 Developer tab: only when the official server signs a grant for the signed-in developer account (checked in
  // the desktop main process against the key built into the program). Any other signed-in account removes a stored grant.
  const [devUnlocked, setDevUnlocked] = useState(false);
  useEffect(() => {
    const d = devBridge();
    if (!d || mobile) return;
    let alive = true;
    void (async () => {
      if (net.account) { const g = await online.developerGrant(); if (g) await d.unlock(g); else await d.lock(); }
      const st = await d.status();
      if (alive) setDevUnlocked(st.unlocked);
    })().catch(() => undefined);
    return () => { alive = false; };
  }, [net.account?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  /** The newest profile, for effects that may run in the same pass (bank, name, admin changes) and must not undo each other. */
  const latest = useRef(profile);
  /** A level reached in the menus, for example by claiming a challenge. After a match the results show it. */
  const [levelUp, setLevelUp] = useState<{ from: number; to: number } | null>(null);
  const setProfile = (p: Profile) => {
    const from = levelOf(latest.current).level, to = levelOf(p).level;
    if (to > from) setLevelUp((l) => ({ from: l?.from ?? from, to })); else if (to < from) setLevelUp(null);
    latest.current = p; setProfileState(p); saveProfile(p);
  };
  useEffect(() => { if (screen.name === 'results') setLevelUp(null); }, [screen.name]);

  useEffect(() => { document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale)); }, [settings.uiScale]);
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  useEffect(() => { configureAudio({ enabled: settings.sfx, master: settings.masterVolume, wire: settings.wireVolume, menus: settings.menuVolume, matches: settings.matchVolume, music: settings.music, musicVolume: settings.musicVolume }); }, [settings.sfx, settings.masterVolume, settings.wireVolume, settings.menuVolume, settings.matchVolume, settings.music, settings.musicVolume]);
  useEffect(() => { setMusic(screen.name === 'startup' ? null : face && !face.open ? (face.short ? 'match' : 'intro') : screen.name === 'match' ? 'match' : screen.name === 'results' ? 'results' : 'lobby'); }, [screen.name, face]);
  // The line-up, the face-off, the match and its results use the matches volume; everything else uses the menus volume.
  const inMatch = !!face || screen.name === 'match' || screen.name === 'results' || queue?.stage === 'loading';
  useLayoutEffect(() => { setAudioPlace(inMatch ? 'match' : 'menu'); }, [inMatch]);
  useEffect(() => { configureGlide(reduced); }, [reduced]);
  useEffect(() => { if (screen.name !== 'nav') resetGlide(); }, [screen.name]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'F11') { e.preventDefault(); toggleFullscreen(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // Online: connect when enabled, and open the match screen as soon as the server starts a match
  // (also after an app restart mid-match: the server gives the seat back).
  useEffect(() => { if (playOnline) online.start(profile.name, rankLabel(profile.rank)); }, [playOnline, profile.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (net.match && !(screen.name === 'match' && screen.match === net.match) && screen.name !== 'startup' && (screen.name !== 'results' || rematching.current)) { rematching.current = false; setQueue(null); setScreen({ name: 'match', match: net.match }); if (!net.match.spectating && hasFaceOff(net.match) && freshStart(net.match)) setFace({ match: net.match, short: false, open: false }); }
  }, [net.match, screen]);

  // A ranked rematch nobody else wants becomes a normal search, which shows in the lobby.
  useEffect(() => { if (screen.name === 'results' && rematching.current && net.searching) { rematching.current = false; setScreen({ name: 'nav', target: 'play' }); } }, [net.searching, screen]);

  // The server's Seasonal Bank is authoritative whenever you play online.
  useEffect(() => {
    if (!playOnline || !net.bank) return;
    if (seasonBank(latest.current) !== net.bank.net) setProfile(withServerBank(latest.current, net.bank));
  }, [playOnline, net.bank]); // eslint-disable-line react-hooks/exhaustive-deps

  // 0.3.34 avatar: use the account's saved look on a new device, take off what the server took away, and record finished tasks.
  const [fresh, setFresh] = useState<string[]>([]);
  useEffect(() => {
    const now = latest.current;
    const adopt = (!now.avatar && net.avatar) || (!now.finish && net.finish);
    const got = collectUnlocks(!adopt ? now : { ...now, ...(!now.avatar && net.avatar ? { avatar: net.avatar } : {}), ...(!now.finish && net.finish ? { finish: net.finish } : {}) });
    const p = net.cosmetics ? wearOnlyOwned(got.profile, net.cosmetics) : got.profile;
    if (got.fresh.length) setFresh((f) => [...f, ...got.fresh]);
    if (p !== now) setProfile(p);
  }, [profile, screen, bossRecords, net.cosmetics, net.avatar, net.finish]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (net.status === 'online') online.sendAvatar(profile.avatar, profile.earnedItems ?? [], profile.finish, profile.banner, !!profile.badge); }, [net.status, profile.avatar, profile.earnedItems, profile.finish, profile.banner, profile.badge]);
  const closeToast = useCallback(() => setFresh([]), []);
  // 0.3.32: changes the NULL team made in the admin panel. Each is applied once, then confirmed to the server.
  // Never in the middle of a match or its results: those screens finish with the profile they started from.
  useEffect(() => {
    if (!net.remote.length || screen.name !== 'nav') return;
    const fresh = freshOps(net.remote);
    if (fresh.length) {
      const before: LocalState = { profile: latest.current, challenges: chal, academy: loadAcademy(), bosses: bossRecords, clan };
      const next = fresh.reduce((s, q) => applyOp(s, q.change, COURSE.map((l) => l.id)), before);
      if (next.profile !== before.profile) setProfile(wearOnlyOwned(next.profile, net.cosmetics));
      if (next.challenges !== before.challenges) setChal(next.challenges);
      if (next.academy !== before.academy) saveAcademy(next.academy);
      if (next.bosses !== before.bosses) setBossRecords(next.bosses);
      if (next.clan !== before.clan) setClan(next.clan);
      if (next.forgetAutopilot) forgetAllModelMemories();
      rememberOps(fresh.map((q) => q.id));
    }
    online.ackRemote(net.remote.map((q) => q.id));
  }, [net.remote, screen.name]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tell the admin panel how this profile looks now (shortly after connecting, and after each change).
  useEffect(() => {
    if (net.status !== 'online') return;
    const t = setTimeout(() => online.sendProfile(snapshotOf({ profile, challenges: chal, academy: loadAcademy(), bosses: bossRecords, clan }, { version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '', strategies: strategies.length, personalSessions: journal.length })), 800);
    return () => clearTimeout(t);
  }, [net.status, profile, chal, bossRecords, clan, strategies, journal, screen.name]);
  // Your online clan is the server's to say: asked when you sign in or connect, and after each match.
  const clanSays = useClanNet();
  useEffect(() => { void clanNet.refresh(); }, [net.account?.token, net.status, profile.history]);
  useEffect(() => { const next = syncClan(clan, !!net.account, clanSays.account === net.account?.token ? clanSays.mine : undefined); if (next !== clan) setClan(next); }, [net.account?.token, clanSays, clan]); // eslint-disable-line react-hooks/exhaustive-deps
  // The NULL team called off the match on screen.
  useEffect(() => { if (net.calledOff && screen.name === 'match' && screen.match instanceof RemoteMatch && screen.match.matchId === net.calledOff) setScreen({ name: 'nav', target: 'play' }); }, [net.calledOff]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 0.3.14: sign-in page after startup on the desktop program when nobody is signed in. */
  const [signIn, setSignIn] = useState(false);
  const startupDone = () => {
    if (!settings.hasLaunchedBefore) setSettings({ ...settings, hasLaunchedBefore: true });
    setRecovery(loadRecovery());
    setScreen({ name: 'nav', target: 'play' });
    {
      let stay = true; try { stay = localStorage.getItem(STAY_KEY) !== '0'; } catch { /* storage unavailable */ }
      if (!stay && online.getSnapshot().account) void online.signOut();
      if ((!stay || !online.getSnapshot().account) && !signInSkipped()) setSignIn(true);
    }
  };

  /** Winner Takes All: what the next match costs to enter. */
  const stake = isStake(settings.stake) ? settings.stake : STAKES[0];
  const setStake = (s: number) => setSettings({ ...settings, stake: s });
  const setupFor = (seed: string, f: MatchFormat, partyNames: string[], preset = settings.matchLength, hist?: { packId: string; tape: HistoricalTape }, mode: MatchMode = queueMode): MatchSetup =>
    hist
      ? { seed, format: f, mode, config: withModeRules(historicalMatchConfigFor(preset), mode), playerName: profile.name, playerAvatar: myAvatar(profile), partyNames, botSkill: rankSkill, marketSource: { kind: 'historical', packId: hist.packId }, marketFactory: historicalFactory(hist.tape) }
      : { seed, format: f, mode, config: withModeRules(mode === 'bots' ? { ...matchConfigFor(preset), prepSeconds: BOT_MATCH.prepSeconds } : matchConfigFor(preset), mode), ...(mode === 'winner' ? { stake } : {}), playerName: profile.name, playerAvatar: myAvatar(profile), partyNames, marketSource: { kind: 'synthetic' }, botSkill: rankSkill, ...(settings.multiAsset && !isFixedMode(mode) ? { universe: universeFor({ multiAsset: true }) } : {}) };
  const rankSkill = botSkillFor(rankIndex(profile.rank), rankIndex({ tier: 'NULL', division: null, lp: 0 }));
  const presetOf = useRef<Record<string, MatchLengthPreset>>({});
  /** Where the Academy opens when a Coach link sends you there (consumed on the next normal visit). */
  const academyOpen = useRef<{ tab: 'course' | 'drills'; lesson?: string } | null>(null);

  /** Makes the match while the screen keeps moving, then starts loading. A second press in that moment does nothing. */
  const preparing = useRef(false);
  const load = async (setup: MatchSetup, quick?: boolean) => {
    if (preparing.current) return;
    preparing.current = true;
    try { const match = await LocalMatch.prepare(setup, breathe); setQueue({ stage: 'loading', match, quick }); } finally { preparing.current = false; }
  };

  /** Starting something else ends a search. */
  const leaveSearch = () => { online.leaveSearch(); setQueue((q) => (q?.stage === 'searching' ? null : q)); };
  // The server may have found a match just before it heard that. You are playing something else, so let the others go on.
  const playingHere = queue?.stage === 'loading' || (screen.name === 'match' && screen.match instanceof LocalMatch);
  useEffect(() => { if (net.found && !net.found.accepted && playingHere) online.decline(); }, [net.found, playingHere]);

  // Personal Trading: straight to loading, no queue. Never applies LP or touches the Seasonal Bank.
  // 0.3.19: real history comes from the pinned pack or, by default, the same rotating packs as ranked.
  const startPersonal = async (preset: MatchLengthPreset, historical: boolean) => {
    if (net.off.includes('personal')) { setLoadError('Personal Trading is switched off right now.'); return; }
    leaveSearch();
    const seed = `personal-${Date.now().toString(36)}`;
    presetOf.current[seed] = preset;
    const practice = () => load(setupFor(seed, 'solo', [], preset, undefined, 'personal'));
    if (!historical) { await practice(); return; }
    try {
      const packId = settings.historicalPackId ?? await pickHistoryPack(Math.random(), presetMarketSeconds(preset) / 60);
      if (!packId) {
        setLoadError('No real-history pack is ready for that length yet (NULL is fetching one in the background). This session uses the practice market.');
        void topUpHistory();
        await practice();
        return;
      }
      const match = new LocalMatch(setupFor(seed, 'solo', [], preset, { packId, tape: await loadTape(packId) }, 'personal'));
      if (!settings.historicalPackId) markHistoryPlayed(packId);
      setQueue({ stage: 'loading', match });
    } catch (e) { setLoadError((e as Error).message); }
  };

  // Bots only: no search and no accept step, straight to loading. Runs on this device, also while Online is on.
  // No LP, rank or Seasonal Bank, so an instant win can't be farmed.
  const startBots = () => {
    if (net.off.includes('bots')) { setLoadError('Matches against bots are switched off right now.'); return; }
    leaveSearch();
    const seed = `bots-${Date.now().toString(36)}`;
    presetOf.current[seed] = settings.matchLength;
    emitAudio('match.accept');
    void load(setupFor(seed, format, party.map((p) => p.name), settings.matchLength, undefined, 'bots'));
  };

  // Rematch on this device: the finished match's own setup (mode, format, rules, opponents) on a new market.
  const rematchLocal = async (old: MatchSetup) => {
    const mode = old.mode ?? 'ranked';
    if (net.off.includes(mode === 'boss' ? 'bosses' : mode)) { setLoadError('That mode is switched off right now.'); return; }
    const seed = `${mode}-${Date.now().toString(36)}`;
    let setup: MatchSetup = { ...old, seed, rosterSeed: old.rosterSeed ?? old.seed, playerName: profile.name, playerAvatar: myAvatar(profile), botSkill: rankSkill };
    if (old.marketSource?.kind === 'historical') {
      try {
        const packId = settings.historicalPackId ?? await pickHistoryPack(Math.random(), (old.config.matchSeconds * old.config.acceleration) / 60);
        if (!packId) { setLoadError('No real-history pack is ready for a rematch yet. NULL is fetching one in the background.'); void topUpHistory(); return; }
        setup = { ...setup, marketSource: { kind: 'historical', packId }, marketFactory: historicalFactory(await loadTape(packId)) };
        if (!settings.historicalPackId) markHistoryPlayed(packId);
      } catch (e) { setLoadError((e as Error).message); return; }
    }
    presetOf.current[seed] = presetOf.current[old.seed] ?? settings.matchLength;
    emitAudio('match.accept');
    await load(setup, true);
  };
  /** The Rematch button for the results screen. */
  const rematchButton = (className?: string) => {
    const old = lastSetup.current;
    if (!old) return null;
    if (old.stake && !canStake(seasonBank(profile), old.stake)) return null;
    if (!('online' in old)) return <RematchButton className={className} label={old.mode === 'personal' ? 'New session' : old.mode === 'boss' ? 'Fight again' : 'Rematch'} onClick={() => { if (!queue) void rematchLocal(old); }} />;
    if (!playOnline || (!net.rematch && net.status !== 'online')) return null;
    // Ranked needs a real opponent, and an offer can run out: then it is a normal search with the same settings.
    const offer = net.rematch && !net.rematch.closed && !(old.online === 'ranked' && net.rematch.others === 0) ? net.rematch : null;
    return <RematchButton className={className} state={net.rematch} label={offer ? 'Rematch' : 'Find new match'} onClick={() => {
      if (offer) { rematching.current = true; emitAudio('lobby.ready'); online.rematch(true); return; }
      online.rematch(false);
      emitAudio('lobby.find_match');
      setScreen({ name: 'nav', target: 'play' });
      online.queue(old.format, old.preset as MatchLengthPreset, old.online as QueueMode, old.stake);
    }} />;
  };
  /** Leaving the results: the others should not wait for a rematch. */
  const noRematch = () => { rematching.current = false; online.rematch(false); };

  // Boss Battles: straight to loading, practice market with the boss's scripted conditions. No LP, rank or Seasonal Bank.
  const startBoss = (boss: BossDef, preset: MatchLengthPreset) => {
    if (net.off.includes('bosses')) { setLoadError('Boss Battles are switched off right now.'); return; }
    leaveSearch();
    const seed = `boss-${boss.id}-${Date.now().toString(36)}`;
    presetOf.current[seed] = preset;
    const setup: MatchSetup = { seed, format: 'solo', mode: 'boss', boss, config: bossMatchConfig(boss, preset), playerName: profile.name, playerAvatar: myAvatar(profile), partyNames: [], marketSource: { kind: 'synthetic' }, botSkill: rankSkill };
    emitAudio('match.accept');
    void load(setup);
  };

  // Custom lobby (0.3.6): unranked, your own rules, straight to loading.
  // 0.3.19: real history by default when a pack long enough for the chosen market time is ready; otherwise the practice market.
  const startCustom = async (rules: CustomSetup, multiAsset: boolean) => {
    if (net.off.includes('custom')) { setLoadError('Custom lobbies are switched off right now.'); return; }
    leaveSearch();
    setSettings({ ...settings, customRules: rules, multiAsset });
    const seed = `custom-${Date.now().toString(36)}`;
    const base = { seed, format, mode: 'custom' as const, playerName: profile.name, playerAvatar: myAvatar(profile), partyNames: party.map((p) => p.name), botSkill: rankSkill };
    const practice = (): MatchSetup => ({ ...base, config: customMatchConfig(rules), marketSource: { kind: 'synthetic' }, universe: universeFor({ multiAsset, coinSet: rules.coinSet }) });
    let setup = practice();
    if ((rules.market ?? 'historical') === 'historical' && useHistoricalPossible) {
      try {
        const config = customHistoricalMatchConfig(rules);
        const minutes = (config.matchSeconds * config.acceleration) / 60;
        const packId = settings.historicalPackId && (await window.nullData!.status()).packs.some((p) => p.id === settings.historicalPackId && p.sessionMinutes >= minutes)
          ? settings.historicalPackId : await pickHistoryPack(Math.random(), minutes);
        if (packId) {
          setup = { ...base, config, marketSource: { kind: 'historical', packId }, marketFactory: historicalFactory(await loadTape(packId)) };
          if (packId !== settings.historicalPackId) markHistoryPlayed(packId);
        } else {
          setLoadError(`No real-history pack covers ${rules.marketHours} market hours yet (NULL is fetching one in the background). This match uses the practice market.`);
          void topUpHistory();
        }
      } catch (e) { setLoadError(`${(e as Error).message} This match uses the practice market instead.`); }
    }
    emitAudio('match.accept');
    void load(setup);
  };

  // 0.3.13: ranked plays real history by default (desktop app). A pack picked in Settings is pinned; otherwise the
  // rotation picks the least-played pack and fetches new windows in the background.
  const useHistorical = settings.marketSource === 'historical' && historicalAvailable();
  useEffect(() => { if (settings.marketSource === 'historical') void topUpHistory(); }, [settings.marketSource]);
  // 0.3.19: Personal Trading and custom lobbies can use real history once any pack is ready (pinned or rotating).
  const [rotationReady, setRotationReady] = useState(rotationState().ready);
  useEffect(() => { const off = onRotation((st) => setRotationReady(st.ready)); void refreshHistoryReady(); return off; }, []);
  const useHistoricalPossible = historicalAvailable() && (!!settings.historicalPackId || rotationReady > 0);

  // Queue flow: searching -> match found (ready confirmation) -> loading -> preparation.
  const findMatch = () => {
    emitAudio('lobby.find_match');
    if (queueMode === 'bots') { startBots(); return; }
    if (queueMode === 'winner' && !canStake(seasonBank(profile), stake)) return; // the lobby says why
    // Last Trader Standing and Winner Takes All have one shape: eight traders and their own length.
    if (playOnline) { if (isFixedMode(queueMode)) online.queue('solo', queueMode, queueMode, queueMode === 'winner' ? stake : undefined); else online.queue(format, settings.matchLength, queueMode); return; }
    if (queueMode !== 'ranked' && net.off.includes(queueMode)) { setLoadError('That mode is switched off right now.'); return; }
    setQueue({ stage: 'searching', since: Date.now() });
  };
  if (queue?.stage === 'loading' && hasFaceOff(queue.match) && face?.match !== queue.match) setFace({ match: queue.match, short: !!queue.quick || queue.match.mode === 'bots' || queue.match.mode === 'casual', open: false });
  const faceOff = face && <FaceOff key={`face:${face.match.setup.seed}`} match={face.match} profile={profile} clanTag={clan?.tag} short={face.short} still={!bold}
    onOpen={() => { setFace((f) => f && { ...f, open: true }); if (face.match instanceof LocalMatch) { setQueue(null); setScreen({ name: 'match', match: face.match }); } }} onDone={() => setFace(null)} />;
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
    if (queue.stage === 'loading' && !hasFaceOff(queue.match)) {
      const t = setTimeout(() => { setQueue(null); setScreen({ name: 'match', match: queue.match }); }, reduced ? 300 : queue.quick ? 1500 : 3900);
      return () => clearTimeout(t);
    }
  }, [queue, reduced]);

  const accept = async () => {
    emitAudio('match.accept');
    const partyNames = party.map((p) => p.name);
    // Casual plays the practice market (0.3.39, owner's choice): that is where explosions, crashes and rumours happen.
    const onHistory = useHistorical && queueMode === 'ranked';
    const packId = onHistory ? settings.historicalPackId ?? await pickHistoryPack(Math.random()) : null;
    if (onHistory && packId) {
      try {
        const tape = await loadTape(packId);
        const match = new LocalMatch(setupFor(`hist-${packId}-${Date.now().toString(36)}`, format, partyNames, settings.matchLength, { packId, tape }));
        if (!settings.historicalPackId) markHistoryPlayed(packId);
        setQueue({ stage: 'loading', match });
      } catch (e) {
        const msg = (e as Error).message;
        if (/market minutes; the selected match length needs/.test(msg)) {
          // An older pack is too short for this mode (Blitz needs 4 market hours): play the practice market instead, keep the pack.
          setLoadError(`${msg} This match uses the practice market instead. Prepare a new pack in Settings → Market data to play ${MATCH_LENGTH_PRESETS[settings.matchLength].short} on historical prices.`);
          void load(setupFor(`sim-${Date.now().toString(36)}`, format, partyNames));
          return;
        }
        setQueue(null);
        if (/not found|integrity|truncated|Not a NULL tape|Unsupported tape/i.test(msg)) {
          // The pack is gone or damaged: fall back so the next Find Match works, and say why.
          if (settings.historicalPackId) { setSettings({ ...settings, historicalPackId: null }); setLoadError(`${msg} That pack is gone, so ranked goes back to rotating real-history packs.`); }
          else {
            // A damaged rotation pack: delete it, fetch another, and play this match on the practice market.
            void window.nullData?.remove(packId).catch(() => false).then(() => topUpHistory());
            void load(setupFor(`sim-${Date.now().toString(36)}`, format, partyNames));
          }
        } else setLoadError(msg);
      }
      return;
    }
    const seed = `sim-${Date.now().toString(36)}`;
    if (isFixedMode(queueMode)) presetOf.current[seed] = queueMode;
    await load(isFixedMode(queueMode) ? setupFor(seed, 'solo', [], queueMode) : setupFor(seed, format, partyNames));
  };

  const persist = useCallback((m: LocalMatch | RemoteMatch) => {
    if (m instanceof RemoteMatch) return; // online matches live on the server; reconnecting restores them
    if (m.mode === 'custom' || m.mode === 'boss' || m.setup.universe) return; // boss battles are not rebuilt by the recovery snapshot either // custom rules and multi-asset markets are not rebuilt by the recovery snapshot
    saveRecovery({ version: 1, seed: m.setup.seed, format: m.setup.format, mode: m.mode, preset: presetOf.current[m.setup.seed] ?? settings.matchLength, stake: m.setup.stake, playerName: m.setup.playerName, partyNames: m.setup.partyNames ?? [], actions: m.actions, liveElapsedMs: m.liveElapsedMs, savedAt: Date.now(), marketSource: m.setup.marketSource });
  }, [settings.matchLength]);

  const resume = async () => {
    if (!recovery) return;
    const src = recovery.marketSource ?? { kind: 'synthetic' as const };
    try {
      const hist = src.kind === 'historical' ? { packId: src.packId, tape: await loadTape(src.packId) } : undefined;
      const setup = setupFor(recovery.seed, recovery.format, recovery.partyNames, recovery.preset, hist, recovery.mode ?? 'ranked');
      presetOf.current[recovery.seed] = recovery.preset;
      const m = LocalMatch.replay({ ...setup, stake: recovery.stake, playerName: recovery.playerName }, recovery.actions, recovery.liveElapsedMs);
      setRecovery(null);
      setScreen({ name: 'match', match: m });
    } catch (e) {
      setLoadError(`The interrupted match could not be rebuilt: ${(e as Error).message}`);
      clearRecovery();
      setRecovery(null);
    }
  };

  const settled = (m: LocalMatch | RemoteMatch) => {
    lastSetup.current = m instanceof RemoteMatch ? { ...m.setup, online: m.mode } : m.setup;
    if (m instanceof RemoteMatch) return settledOnline(m);
    clearRecovery();
    const result = m.settle();
    bestReplay.current = keepReplays(m, result);
    try { saveModelMemories(m.learnedMemories()); } catch { /* storage full or unavailable: the models just don't remember this match */ }
    const done = trackChallenges(m.mode, result, isBlitz(m.config));
    // 0.3.44: the rewards wheel. Signed in, the server decides, so the answer can come a moment after the results.
    void matchPlayed({ mode: m.mode, victory: result.victory, trades: result.player.metrics.completedTrades, seconds: playedSeconds(m, m.player.id), autopilot: !!result.autopilot?.length, forfeited: result.forfeited })
      .then((loot) => { if (loot) setScreen((s) => (s.name === 'results' && s.result === result ? { ...s, loot } : s)); }).catch(() => undefined);
    if (m.mode === 'boss') {
      const rec = recordBossResult(bossRecords, result);
      setBossRecords(rec.records);
      let review: ReviewData | null = null;
      try { review = buildReview(m, result); } catch { review = null; }
      let coach: CoachData | null = null;
      try { coach = buildCoachFor(m, result, review); } catch { coach = null; }
      let recap: RecapEntry[] = [];
      try { recap = buildRecap(m, result); } catch { recap = []; }
      setProfile(applyPersonalXp(profile));
      setScreen({ name: 'results', gain: personalGain(profile), result, rankBefore: profile.rank, rankAfter: profile.rank, promoted: false, demoted: false, newAchievements: [], recap, review, coach, bankBefore: seasonBank(profile), events: eventsOf(m), challenges: done });
      return;
    }
    if (m.mode === 'custom' || m.mode === 'bots') {
      let review: ReviewData | null = null;
      try { review = buildReview(m, result); } catch { review = null; }
      let coach: CoachData | null = null;
      try { coach = buildCoachFor(m, result, review); } catch { coach = null; }
      let recap: RecapEntry[] = [];
      try { recap = buildRecap(m, result); } catch { recap = []; }
      setProfile(applyPersonalXp(profile));
      setScreen({ name: 'results', gain: personalGain(profile), result, rankBefore: profile.rank, rankAfter: profile.rank, promoted: false, demoted: false, newAchievements: [], recap, review, coach, bankBefore: seasonBank(profile), events: eventsOf(m), challenges: done });
      return;
    }
    if (m.mode === 'personal') {
      const met = result.player.metrics;
      const preset = presetOf.current[m.setup.seed] ?? 'standard';
      setJournal([{ id: m.setup.seed, at: new Date().toISOString(), market: result.provenance.kind === 'historical' ? 'historical' : 'synthetic', preset: preset === 'blitz' ? 'Blitz 5:00' : MATCH_LENGTH_PRESETS[preset].label.replace(/^Dev test /, '').replace(/^Standard /, '').replace(/ \(.*\)$/, ''),
        netReturn: met.netReturn, profit: met.finalEquity - met.startingCapital, trades: met.completedTrades, winRate: met.winRate, maxDrawdown: met.maxDrawdown, note: '' }, ...journal]);
      let recap: RecapEntry[] = [];
      try { recap = buildRecap(m, result); } catch { recap = []; }
      let review: ReviewData | null = null;
      try { review = buildReview(m, result); } catch { review = null; }
    let coach: CoachData | null = null;
    try { coach = buildCoachFor(m, result, review); } catch { coach = null; }
      setProfile(applyPersonalXp(profile));
      setScreen({ name: 'results', gain: personalGain(profile), result, rankBefore: profile.rank, rankAfter: profile.rank, promoted: false, demoted: false, newAchievements: [], recap, review, coach, bankBefore: seasonBank(profile), events: eventsOf(m), challenges: done });
      return;
    }
    const applied = applyMatchResult(profile, result, { blitz: isBlitz(m.config), sessionTicks: m.market.sessionTicks });
    setProfile(applied.profile);
    let recap: RecapEntry[] = [];
    try { recap = buildRecap(m, result); } catch { recap = []; }
    let review: ReviewData | null = null;
    try { review = buildReview(m, result); } catch { review = null; }
    let coach: CoachData | null = null;
    try { coach = buildCoachFor(m, result, review); } catch { coach = null; }
    setScreen({ name: 'results', gain: applied.gain, result, rankBefore: applied.rankBefore, rankAfter: applied.profile.rank, promoted: applied.promoted, demoted: applied.demoted, newAchievements: applied.newAchievements, recap, review, coach, bankBefore: seasonBank(profile), bankAfter: seasonBank(applied.profile), events: eventsOf(m), challenges: done });
  };

  /** Online: LP/rank apply locally as usual; the Seasonal Bank comes from the server (authoritative). */
  const settledOnline = (m: RemoteMatch) => {
    if (m.spectating) return stopWatching(m, true);
    const result = m.settle();
    bestReplay.current = keepReplays(m, result);
    const done = trackChallenges(result.mode ?? 'ranked', result, isBlitz(m.config));
    const applied = applyMatchResult(profile, result, { blitz: isBlitz(m.config), sessionTicks: m.market.sessionTicks });
    const bankBefore = m.bank && m.profit !== null ? Math.round((m.bank.net - m.profit) * 100) / 100 : seasonBank(profile);
    const nextProfile = m.bank ? withServerBank(applied.profile, m.bank) : applied.profile;
    setProfile(nextProfile);
    online.finishMatch();
    let recap: RecapEntry[] = [];
    try { recap = buildRecap(m, result); } catch { recap = []; }
    let review: ReviewData | null = null;
    try { review = buildReview(m, result); } catch { review = null; }
    let coach: CoachData | null = null;
    try { coach = buildCoachFor(m, result, review); } catch { coach = null; }
    setScreen({ name: 'results', gain: applied.gain, result, rankBefore: applied.rankBefore, rankAfter: applied.profile.rank, promoted: applied.promoted, demoted: applied.demoted, newAchievements: applied.newAchievements, recap, review, coach, bankBefore, bankAfter: seasonBank(nextProfile), online: true, season: m.season, events: eventsOf(m), challenges: done, loot: m.loot && { outcome: m.loot, where: 'account' } });
  };

  /** 0.3.10: leave a watched match. Nothing applies to your profile: you did not play it. */
  const stopWatching = (m: RemoteMatch, ended: boolean) => {
    const board = m.spectateEnd?.standings ?? [...m.competitors].map((c) => ({ name: c.name, equity: c.account.equity() })).sort((a, b) => b.equity - a.equity);
    if (!ended) online.unspectate();
    online.finishMatch();
    if (ended && board.length) online.notify('Match over. ' + board.slice(0, 3).map((b, i) => (i + 1) + '. ' + b.name + ' ' + '$' + Math.round(b.equity).toLocaleString('en-US')).join('   '));
    setScreen({ name: 'nav', target: 'play' });
  };

  // Escape on the menus (lobby, profile, ...) opens the game menu too, unless something else is open.
  const [navMenu, setNavMenu] = useState(false);
  useEffect(() => {
    if (screen.name !== 'nav' || mobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      if ((queue && queue.stage !== 'searching') || signIn || recapView || profile.pendingRecap || loadError || recovery) return;
      if (document.querySelector('[aria-modal="true"], .modal-back, .modal')) return;
      setNavMenu(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const [settingsAt, setSettingsAt] = useState<SettingsSection | undefined>();
  const [seasonAt, setSeasonAt] = useState<SeasonTab | undefined>();
  const [collectionAt, setCollectionAt] = useState<'finish' | undefined>();
  const [profileAt, setProfileAt] = useState<'level' | undefined>();
  const openSettings = (at: SettingsSection) => nav('settings', { settings: at });
  /** Go to a tab, and to a section of it if one is given. From tab to tab the pages glide; from a match or its results the page just appears. */
  const nav = (t: NavTarget, at: { settings?: SettingsSection; season?: SeasonTab; collection?: 'finish'; profile?: 'level' } = {}) => {
    emitAudio('ui.navigate');
    const from = screen.name === 'nav' && screen.target !== 'dev' && t !== 'dev' ? screen.target : null;
    glide(() => {
      setSettingsAt(at.settings); setCollectionAt(at.collection); setSeasonAt(at.season); setProfileAt(at.profile);
      if (t !== 'academy') academyOpen.current = null;
      // A glide starts a moment after the click. If a match has opened by then, it stays.
      setScreen((cur) => (from && cur.name !== 'nav' ? cur : { name: 'nav', target: t }));
      if (from !== t) document.querySelector('.app-body')?.scrollTo(0, 0);
    }, 'tab', from && glideWay(NAV_ORDER, from, t));
  };

  // The guided tour: offered once to someone who has never played, and there again in Settings and the menu.
  const [guide, setGuide] = useState<false | 'offer' | 'asked'>(false);
  const searching = !!net.searching || queue?.stage === 'searching';
  const matchComing = !!net.found || !!net.match || (!!queue && queue.stage !== 'searching');
  // A match is here: whatever was opened during the search makes room for it.
  useEffect(() => { if (matchComing) setNavMenu(false); }, [matchComing]);
  useEffect(() => { if (net.match) setSignIn(false); }, [net.match]);
  // The tour can run during a search on PC. On the phone the search covers the screen.
  const menusBusy = !!((queue && (mobile || queue.stage !== 'searching')) || recovery || signIn || loadError || recapView || profile.pendingRecap || (mobile && net.searching) || net.found || net.match || net.invite);
  const endGuide = () => { setGuide(false); setSettings({ ...settings, guideDone: true }); };
  const newHere = !settings.guideDone && !settings.walkthroughDone && profile.lifetime.matches === 0 && profile.history.length === 0;
  useEffect(() => {
    if (screen.name !== 'nav' || menusBusy) { setGuide(false); return; }
    if (!newHere || searching) return;
    const t = setTimeout(() => setGuide((g) => g || 'offer'), 900);
    return () => clearTimeout(t);
  }, [screen.name, menusBusy, newHere, searching]);
  const startGuide = () => { if (!menusBusy) setGuide('asked'); };
  const guideOn = !!guide && screen.name === 'nav' && !menusBusy;
  const guidePlay = net.off.includes('bots') ? undefined : () => { endGuide(); setQueueMode('bots'); startBots(); };

  const levelToast = levelUp && screen.name === 'nav' && !guideOn && !queue && !menusBusy && !searching && <LevelToast {...levelUp} code={myAvatar(profile)} onOpen={() => { setLevelUp(null); if (mobile) setMobileTab('profile'); else nav('profile', { profile: 'level' }); }} onClose={() => setLevelUp(null)} />;

  if (mobile) {
    if (screen.name === 'startup') return <MobileLoader reducedMotion={reduced} onDone={startupDone} />;
    const claimIt = (id: string) => { const r = claim(chal, profile, id, loadAcademy()); if (r) { setChal(r.state); setProfile(r.profile); emitAudio('ui.confirm'); } };
    return (
      <>
        {screen.name === 'nav' && (
          <MobileShell tab={mobileTab} setTab={(t) => glide(() => { setMobileAvatar(false); setMobileFinish(false); setMobileTab(t); }, 'tab', glideWay(MOBILE_TABS, mobileTab, t), matchMedia('(orientation: portrait)').matches ? 'x' : 'y')} profile={profile} badge={claimable(chal, loadAcademy())} loot={lootWaiting}>
            {mobileTab === 'play' && <MobilePlay still={!bold} stake={stake} setStake={setStake} profile={profile} format={format} setFormat={setFormat} preset={settings.matchLength === 'blitz' ? 'blitz' : 'standard'} setPreset={(pr) => setSettings({ ...settings, matchLength: pr })} onFind={findMatch} onPersonal={() => void startPersonal(settings.matchLength === 'blitz' ? 'blitz' : 'standard', false)}
              online={{ enabled: net.prefs.enabled, status: net.status === 'online' ? `connected${net.rttMs != null ? ` · ${net.rttMs} ms` : ''}` : net.status === 'connecting' || net.status === 'reconnecting' ? 'connecting…' : 'not connected', callsign: net.account?.callsign ?? null, mode: queueMode, setEnabled: (on) => online.setPrefs({ enabled: on }, { name: profile.name, rank: rankLabel(profile.rank) }), setMode: setQueueMode, onSignIn: () => setSignIn(true) }} />}
            {mobileTab === 'profile' && (mobileAvatar ? <AvatarMaker profile={profile} setProfile={setProfile} still={reduced} onBack={() => setMobileAvatar(false)} /> : mobileFinish ? <FinishPicker profile={profile} setProfile={setProfile} still={reduced} onBack={() => setMobileFinish(false)} /> : <MobileProfile calm={reduced} still={!bold} onSwapBadge={() => setProfile({ ...profile, badge: !profile.badge })} profile={profile} onAvatar={() => setMobileAvatar(true)} onFinish={() => setMobileFinish(true)} />)}
            {mobileTab === 'learn' && (net.off.includes('academy') ? <SwitchedOff onBack={() => setMobileTab('play')} /> : <MobileLearn />)}
            {mobileTab === 'season' && (net.off.includes('season') ? <SwitchedOff onBack={() => setMobileTab('play')} /> : <MobileSeason onSignIn={() => setSignIn(true)} onPlay={() => setMobileTab('play')} profile={profile} challenges={chal} onClaim={claimIt} />)}
            {mobileTab === 'loot' && (net.off.includes('loot') ? <SwitchedOff onBack={() => setMobileTab('play')} /> : <LootScreen profile={profile} setProfile={setProfile} still={reduced} calm={!bold} onPlay={() => setMobileTab('play')} />)}
            {mobileTab === 'more' && <MobileMore onTour={startGuide} settings={settings} setSettings={setSettings} profile={profile} setName={(n) => setProfile({ ...profile, name: n })} online={<MobileOnlineSettings name={profile.name} rank={rankLabel(profile.rank)} onSignIn={() => setSignIn(true)} />} />}
          </MobileShell>
        )}
        {screen.name === 'match' && <MobileMatch bold={bold} muteEmotes={!!settings.muteEmotes} onMuteEmotes={(on) => setSettings({ ...settings, muteEmotes: on })} key={screen.match.setup.seed} match={screen.match} onPersist={() => persist(screen.match)} onSettled={() => settled(screen.match)} />}
        {screen.name === 'results' && <MobileResults gain={screen.gain} replay={bestReplay.current} loot={screen.loot} profile={profile} setProfile={setProfile} result={screen.result} finish={myFinish(profile)} still={reduced} calm={!bold} bankBefore={screen.bankBefore} bankAfter={screen.bankAfter ?? seasonBank(profile)} online={screen.online} season={screen.season} rankBefore={screen.rankBefore} rankAfter={screen.rankAfter} promoted={screen.promoted} demoted={screen.demoted} challenges={screen.challenges} rematch={rematchButton('m-find')} onDone={() => { noRematch(); setScreen({ name: 'nav', target: 'play' }); }} />}
        {faceOff}
        {queue?.stage === 'loading' && !hasFaceOff(queue.match) && <LoadingScreen match={queue.match} profile={profile} clanTag={clan?.tag} reducedMotion={reduced} />}
        {queue && queue.stage !== 'loading' && <MobileQueue avatar={myAvatar(profile)} stage={queue.stage} format={format} subtitle={isFixedMode(queueMode) ? `${QUEUE_LABEL[queueMode]} · simulated opponents` : undefined} secondsLeft={queue.stage === 'found' ? Math.max(0, Math.ceil((queue.deadline - now) / 1000)) : undefined} onAccept={() => void accept()} onCancel={() => { emitAudio('queue.cancel'); setQueue(null); }} />}
        {recovery && screen.name === 'nav' && !queue && (
          <div className="m-over"><div className="m-card">
            <h2>Resume your match?</h2>
            <p>A {FORMATS[recovery.format].label} match was interrupted. It can be rebuilt exactly where you left it.</p>
            <button className="m-find" onClick={() => void resume()}>Resume</button>
            <button className="m-ghost" onClick={() => { clearRecovery(); setRecovery(null); }}>Abandon (no LP change)</button>
          </div></div>
        )}
        {levelToast}
        {screen.name === 'nav' && !guideOn && !levelToast && !(mobileTab === 'profile' && mobileAvatar) && fresh.length > 0 && <UnlockToast code={myAvatar(profile)} keys={fresh} onOpen={() => { const fin = fresh.every(isFinishKey); closeToast(); setMobileTab('profile'); setMobileAvatar(!fin); setMobileFinish(fin); }} onClose={closeToast} />}
        {screen.name === 'nav' && !guideOn && !levelToast && mobileTab === 'play' && !fresh.length && !queue && !recovery && !signIn && !loadError && !net.searching && !net.found && !net.off.includes('loot') && <DailyToast onOpen={() => setMobileTab('loot')} />}
        {playOnline && (net.searching || net.found) && !net.match && <MobileOnlineQueue avatar={myAvatar(profile)} />}
        {playOnline && net.notice && screen.name === 'nav' && <div className="m-notice" role="status"><span>{net.notice}</span><button onClick={() => online.dismissNotice()}>OK</button></div>}
        {guideOn && <GuidedTour steps={openSteps(PHONE_TOUR, net.off)} tab={mobileTab} tabAt={(t) => `[data-testid="m-tab-${t}"]`} page=".m-main" still={!bold} onGo={(t) => { emitAudio('ui.navigate'); setMobileAvatar(false); setMobileFinish(false); setMobileTab(t); }} onDone={endGuide} onPlay={guidePlay} from={guide === 'asked' ? 1 : 0} />}
        {signIn && <SignInScreen name={profile.name} rank={rankLabel(profile.rank)} onDone={() => setSignIn(false)} />}
        {loadError && <div className="m-over"><div className="m-card"><h2>Couldn't start</h2><p>{loadError}</p><button className="m-find" onClick={() => setLoadError(null)}>OK</button></div></div>}
      </>
    );
  }

  if (screen.name === 'startup') return <Startup returning={returning.current} reducedMotion={reduced} calm={!bold} onDone={startupDone} />;

  const queueName = queueMode === 'bots' ? 'Bots' : `${queueTitle(queueMode, FORMATS[format].label)}${queueMode === 'winner' ? ` · $${stake.toLocaleString('en-US')} stake` : ''}`;
  const cancelSearch = () => { emitAudio('queue.cancel'); online.leaveSearch(); setQueue((q) => (q?.stage === 'searching' ? null : q)); };
  const search: Search | undefined = queue?.stage === 'searching'
    ? { since: queue.since, mode: queueName, note: `${useHistorical && queueMode === 'ranked' ? 'Real price history' : 'Practice market'}, simulated opponents`, cancel: cancelSearch }
    : playOnline && net.searching && !net.match ? { since: net.searchingSince, mode: 'Online', note: searchNote(net.searching), cancel: cancelSearch } : undefined;
  return (
    <div className={`app ${reduced ? 'reduced-motion' : ''} ${bold ? 'fx-full' : ''}`}>
      {screen.name === 'nav' && screen.target === 'dev' && devUnlocked && <DevTradingScreen onExit={() => nav('play')} reducedMotion={reduced} />}
      {search && screen.name === 'nav' && screen.target === 'dev' && devUnlocked && <SearchStatus float search={search} onOpen={() => nav('play')} />}
      {screen.name === 'nav' && !(screen.target === 'dev' && devUnlocked) && (
        <>
          <TopNav active={screen.target} profile={profile} onNav={nav} clanTag={clan?.tag} badges={{ season: claimable(chal, loadAcademy()), loot: lootWaiting }} developer={devUnlocked} off={net.off} search={search} />
          {screen.target !== 'play' && screen.target !== 'bosses' && <Backdrop target={screen.target} tint={screen.target === 'clans' ? clan?.color : undefined} />}
          <div className="app-body">
            {net.off.includes(screen.target) ? <SwitchedOff onBack={() => nav('play')} /> : <>
            {screen.target === 'play' && (
              <Lobby profile={profile} onSwapBadge={() => setProfile({ ...profile, badge: !profile.badge })} border={effectiveBorder(profile)} format={format} setFormat={setFormat} party={party} setParty={setParty} preset={settings.matchLength} setPreset={(pr) => setSettings({ ...settings, matchLength: pr })} multiAsset={!!settings.multiAsset} setMultiAsset={(v) => setSettings({ ...settings, multiAsset: v })} customRules={settings.customRules} historyReady={useHistoricalPossible} onCustom={startCustom} reducedMotion={reduced} calm={!bold} onFindMatch={findMatch} search={search} historical={useHistorical && queueMode === 'ranked'} onPlayBots={startBots} onOpenMarketData={historicalAvailable() ? () => openSettings('market') : undefined} onNav={nav} clanTag={clan?.tag} journal={journal} clan={clan} online={playOnline && net.status === 'online'} onlinePlayers={playOnline && net.status === 'online' ? net.players.filter((p) => !p.you).map((p) => ({ name: p.name, seasonBank: p.seasonBank, rank: p.rank, level: p.level, avatar: p.avatar })) : undefined} onInvite={playOnline && net.status === 'online' ? (n) => { if (net.party?.members.some((m) => m.name === n)) return; online.partyInvite(n); } : undefined} goals={view(chal, loadAcademy()).filter((c) => c.period === 'daily')} queueMode={queueMode} setQueueMode={setQueueMode} stake={stake} setStake={setStake} modes={LOBBY_QUEUES} onlineParty={net.party} dock={<OnlineDock name={profile.name} rank={rankLabel(profile.rank)} onOpenSettings={() => openSettings('online')} />} />
            )}
            {screen.target === 'profile' && <ProfileScreen key={profileAt ?? 'profile'} setProfile={setProfile} initial={profileAt} still={reduced} profile={profile} clanName={clan?.name} clanTag={clan?.tag} onGo={(w) => nav(w)} />}
            {screen.target === 'season' && <SeasonScreen key={seasonAt ?? 'season'} initial={seasonAt} onSignIn={() => setSignIn(true)} onPlay={() => nav('play')} profile={profile} challenges={chal} onClaim={(id) => { const r = claim(chal, profile, id, loadAcademy()); if (r) { setChal(r.state); setProfile(r.profile); emitAudio('ui.confirm'); } }} onRecap={(r) => setRecapView({ recap: r, live: r.endedAt === '' })} />}
            {(screen.target === 'collection' || screen.target === 'avatar') && <CollectionScreen key={screen.target === 'avatar' ? 'avatar' : collectionAt ?? 'collection'} initial={screen.target === 'avatar' ? 'avatar' : collectionAt} profile={profile} setProfile={setProfile} still={reduced} onLoot={() => nav('loot')} />}
            {screen.target === 'loot' && <LootScreen profile={profile} setProfile={setProfile} still={reduced} calm={!bold} onPlay={() => nav('play')} />}
            {screen.target === 'settings' && <SettingsScreen key={settingsAt ?? 'settings'} initial={settingsAt} settings={settings} setSettings={setSettings} onTour={startGuide} onResetProfile={() => { clearReplays(); setProfile({ ...DEFAULT_PROFILE, avatar: encodeAvatar(DEFAULT_AVATAR), finish: { ...DEFAULT_FINISH } }); }} extra={<OnlineSettings name={profile.name} rank={rankLabel(profile.rank)} />} />}
            {screen.target === 'academy' && <AcademyScreen avatar={myAvatar(profile)} key={academyOpen.current ? JSON.stringify(academyOpen.current) : 'a'} initialTab={academyOpen.current?.tab} initialLesson={academyOpen.current?.lesson ? COURSE.find((l) => l.title.startsWith(academyOpen.current!.lesson!))?.id : undefined} onPlay={() => nav('play')} onPersonal={() => nav('personal')} historicalPackId={settings.historicalPackId} reducedMotion={reduced} />}
            {screen.target === 'personal' && <PersonalScreen journal={journal} setJournal={setJournal} historicalReady={useHistoricalPossible} onStart={(p, h) => void startPersonal(p, h)} />}
            {screen.target === 'bosses' && <BossesScreen records={bossRecords} still={reduced} onFight={startBoss} />}
            {screen.target === 'workshop' && <WorkshopScreen strategies={strategies} setStrategies={setStrategies} />}
            {screen.target === 'clans' && <ClansScreen profile={profile} clan={clan} setClan={setClan} onPlay={() => nav('play')} onSettings={() => openSettings('online')} onSignIn={() => setSignIn(true)} />}
            {PLANNED[screen.target] && <Unavailable feature={PLANNED[screen.target]!} />}
            </>}
          </div>
        </>
      )}
      {screen.name === 'match' && (
        <MatchScreen key={`${screen.match.setup.seed}:${screen.match.player.id}`} covered={!!face} match={screen.match} mode={settings.displayMode} setMode={(d) => setSettings({ ...settings, displayMode: d })} reducedMotion={reduced} bold={bold} onPersist={() => persist(screen.match)} onSettled={() => settled(screen.match)}
          prefs={{ chartStyle: settings.chartStyle, favorites: settings.favorites, shortcuts: settings.shortcuts, theme: settings.theme, advancedTrade: settings.advancedTrade, walkthroughDone: settings.walkthroughDone }}
          setPrefs={(p) => setSettingsState((cur) => { const n = { ...cur, ...p }; saveSettings(n); return n; })}
          strategies={strategies} settings={settings} setSettings={setSettings} onStopWatching={screen.match instanceof RemoteMatch && screen.match.spectating ? () => stopWatching(screen.match as RemoteMatch, false) : undefined} />
      )}
      {screen.name === 'match' && screen.match instanceof RemoteMatch && <OnlineMatchHud match={screen.match} onStopWatching={screen.match.spectating ? () => stopWatching(screen.match as RemoteMatch, false) : undefined} />}
      {screen.name === 'nav' && playOnline && <OnlineModals avatar={myAvatar(profile)} />}
      {screen.name === 'nav' && navMenu && <GameMenu title="Menu" onClose={() => setNavMenu(false)} settings={settings} setSettings={setSettings} onOpenSettingsPage={() => nav('settings')} onHowToPlay={startGuide} howLabel="Guided tour" />}
      {guideOn && screen.name === 'nav' && <GuidedTour steps={openSteps(PC_TOUR, net.off)} tab={screen.target} tabAt={(t) => `.topnav [data-nav="${t}"]`} page=".app-body" still={!bold} onGo={nav} onDone={endGuide} onPlay={guidePlay} from={guide === 'asked' ? 1 : 0} />}
      {playOnline && <TeamMessages />}
      <UpdateBanner />
      {levelToast}
      {screen.name === 'nav' && !guideOn && !levelToast && screen.target === 'play' && !queue && fresh.length > 0 && <UnlockToast code={myAvatar(profile)} keys={fresh} onOpen={() => { const fin = fresh.every(isFinishKey); closeToast(); nav(fin ? 'collection' : 'avatar', fin ? { collection: 'finish' } : {}); }} onClose={closeToast} />}
      {screen.name === 'nav' && !guideOn && !levelToast && screen.target === 'play' && !fresh.length && !queue && !recovery && !signIn && !loadError && !recapView && !profile.pendingRecap && !net.searching && !net.found && !net.off.includes('loot') && <DailyToast onOpen={() => nav('loot')} />}
      {signIn && <SignInScreen name={profile.name} rank={rankLabel(profile.rank)} onDone={() => setSignIn(false)} />}
      {screen.name === 'nav' && recapView && <RecapModal recap={recapView.recap} live={recapView.live} onClose={() => setRecapView(null)} />}
      {screen.name === 'nav' && !recapView && profile.pendingRecap && <RecapModal recap={profile.pendingRecap} onClose={() => setProfile({ ...profile, pendingRecap: null })} />}
      {screen.name === 'results' && (
        <Results gain={screen.gain} replay={bestReplay.current} loot={screen.loot} profile={profile} setProfile={setProfile} result={screen.result} finish={myFinish(profile)} rankBefore={screen.rankBefore} rankAfter={screen.rankAfter} promoted={screen.promoted} demoted={screen.demoted} newAchievements={screen.newAchievements} reducedMotion={reduced} calm={!bold} rematch={rematchButton()} onLobby={() => { noRematch(); nav(screen.result.mode === 'personal' ? 'personal' : screen.result.mode === 'boss' ? 'bosses' : 'play'); }} recap={screen.recap} review={screen.review} bankBefore={screen.bankBefore} bankAfter={screen.bankAfter ?? seasonBank(profile)} online={screen.online} season={screen.season} onBoard={() => { noRematch(); nav('season', { season: 'board' }); }} coach={screen.coach} events={screen.events} challenges={screen.challenges} onLesson={(t) => { noRematch(); academyOpen.current = { tab: 'course', lesson: t }; nav('academy'); }} onDrills={() => { noRematch(); academyOpen.current = { tab: 'drills' }; nav('academy'); }} theme={settings.theme} chartStyle={settings.chartStyle} />
      )}

      {queue && queue.stage === 'found' && (
        <QueueFound avatar={myAvatar(profile)} mode={queueName} left={(queue.deadline - now) / 1000} total={10} testId="match-found"
          buttons={<><button className="btn primary" onClick={() => void accept()} data-testid="accept-match">Accept</button><button className="btn ghost" onClick={() => setQueue(null)}>Decline</button></>} />
      )}
      {queue && queue.stage === 'loading' && (queue.match.setup.boss ? <BossIntro boss={queue.match.setup.boss} name={profile.name} avatar={myAvatar(profile)} still={reduced} /> : !hasFaceOff(queue.match) && <LoadingScreen match={queue.match} profile={profile} clanTag={clan?.tag} reducedMotion={reduced} />)}
      {faceOff}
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


type LobbyQueue = QueueMode | 'bots';
/** The lobby's match types, in order. Add an entry here (and its picture in lobbyArt.tsx) to offer another one. */
const LOBBY_QUEUES: LobbyModeInfo[] = [
  { id: 'ranked', label: 'Ranked', line: 'Climb the ladder', stake: 'Your rank and LP at stake', note: 'LP and rank · Seasonal Bank · your own trading only' },
  { id: 'casual', label: 'Casual', line: 'A surprise every match', stake: 'Season bank counts, no LP', note: 'A surprise scenario every match · Seasonal Bank, no LP · bounties · bet on falls, boosts, Autopilot' },
  { id: 'standing', label: 'Last Trader Standing', line: 'Last place is out every minute', stake: 'Season bank counts, no LP', note: 'Last place is knocked out every minute · Seasonal Bank counts · no LP' },
  { id: 'winner', label: 'Winner Takes All', line: 'First place takes the pot', stake: 'Your Season bank at risk', note: 'Everyone trades with the same stake from their Seasonal Bank · first place takes all the money in the match · 20x boosts · no LP, no Autopilot' },
  { id: 'bots', label: 'Bots', line: 'Practice, starts at once', stake: 'Nothing at stake', note: 'Starts at once · no LP or Seasonal Bank · bet on falls, boost trades, use the Autopilot' },
];
