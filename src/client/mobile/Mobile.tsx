/**
 * NULL MOBILE (0.4.1): a phone-first interface for the same game. Landscape, two thumbs: a side rail for navigation;
 * in a match the coin list sits under the left thumb, the chart in the middle and the trade panel under the right thumb. Every rule, price, bot and result comes from the same core
 * engine and the same App flows as the desktop build; only the presentation differs.
 */
import type { ReplayClip } from '../../core/scoring/replay';
import { BestTrades, ReplayButton } from '../replay/BestTrades';
import type { SeasonStep } from '../../core/season/season';
import { BankTab, BoardTab, SeasonStepCard } from '../season/SeasonBank';
import { closeEverything, closeShare, flip, setTrail, trailOf, trailSteps, type Outcome } from '../match/actions';
import { positionTag } from '../match/tradeWords';
import { clearExit, exitOf, fitExits, resultAt, setExit } from '../match/exits';
import type { ChartExits } from '../match/ExitGrips';
import { useCharge } from '../match/useCharge';
import { openedAt } from '../match/climb';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LocalMatch, MatchFormat, MatchResult } from '../../core/match/match';
import { FORMATS } from '../../core/match/match';
import { potLine, potRange, potStatus, StakePicker, stakeProblem } from '../match/Pot';
import { POT_RULES } from '../../core/match/pot';
import { isFixedMode, MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../../core/config';
import type { Headline } from '../../core/market/types';
import type { CompletedTrade } from '../../core/trading/types';
import { classifyTrade } from '../../core/scoring/tiers';
import { rankLabel, type Rank } from '../../core/scoring/ranks';
import type { Profile, XpGain } from '../state/profile';
import { XpCard } from '../components/Level';
import { Avatar, avatarOf } from '../components/Avatar';
import { LiveFigure } from '../home/LiveFigure';
import { Coin } from '../components/Coin';
import { myBanner } from '../components/Banner';
import { ModeArt } from '../components/lobbyArt';
import { RewardArt, rewardName } from '../screens/Season';
import { RevealSequence } from '../finish/Reveal';
import { BannerArt, RankMark } from '../components/art';
import type { FinishPair } from '../../core/cosmetics/finish-items';
import { QueueFound, QueueSearching } from '../components/QueueMoment';
import { myAvatar } from '../state/avatar';
import { CURRENT_SEASON, levelOf, seasonBank, totalXp } from '../state/profile';
import type { Settings } from '../state/settings';
import { view as challengeView, type ChallengeState } from '../state/challenges';
import { loadAcademy } from '../state/academy';
import { levelFor, xpIntoLevel, XP_PER_LEVEL, TRACK_LEVELS, SEASON_TRACK } from '../state/progression';
import { COURSE, type Lesson } from '../academy/course';
import { coinOf, isBig, plainTitle, runningStories } from '../match/news';
import { CandleChart, markersFromFills } from '../match/Chart';
import { clock, ordinal, pct, price as fmtPrice, signedPct, signedUsd, usd } from '../format';
import { NullMark, SLASH_A, SLASH_B } from '../components/Logo';
import { AUDIO_FILES } from '../audio/engine';
import { emitAudio, previewPlace, type AudioPlace } from '../audio/hooks';
import { glide, glideWay } from '../glide/glide';
import { useMatchMusic } from '../audio/matchMusic';
import type { RemoteMatch } from '../net/RemoteMatch';
import { hasLeft, onlineLeave } from '../match/leave';
import { TwistBadge, TwistIntro } from '../twist/TwistIntro';
import { twistById } from '../../core/match/twists';
import { boardOrder, onTheLine } from '../match/board';
import { BountyShow, BountyStar, CHALLENGE_NAME, HuntBadge, OutCard, useKnockouts } from '../match/Standing';
import { useReward } from '../loot/AfterMatch';
import type { MatchLoot } from '../loot/bank';
import { EmoteButton, EmoteCard, EmoteTray, useEmotes } from '../match/Emotes';
import { RivalCall, RivalStrip, useRivalry } from '../match/Rivalry';
import type { QueueMode } from '../../core/net/protocol';
import './mobile.css';
import './client-m.css';

/** 0.4.3: online play on the phone. Built by App from the shared online client. */
export type MobileOnline = {
  enabled: boolean; status: string; callsign: string | null; mode: QueueMode | 'bots';
  setEnabled: (on: boolean) => void; setMode: (m: QueueMode | 'bots') => void; onSignIn: () => void;
};

export type MobileTab = 'play' | 'learn' | 'season' | 'loot' | 'profile' | 'more';
/** The tabs in the order they stand on the rail. */
export const MOBILE_TABS: readonly MobileTab[] = ['play', 'learn', 'season', 'loot', 'profile', 'more'];
type MatchLike = LocalMatch | RemoteMatch;

/** Phones and the Android app get the mobile interface; `?desktop` forces the PC layout, `?mobile` the phone one. */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  if (q.has('desktop')) return false;
  if (q.has('mobile')) return true;
  if (/Android|iPhone|iPod/i.test(navigator.userAgent)) return true;
  return Math.min(window.innerWidth, screen.width || Infinity) < 700 && matchMedia('(pointer: coarse)').matches;
}

const md = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

// ---------------------------------------------------------------- shell
export function MobileShell(props: {
  tab: MobileTab; setTab: (t: MobileTab) => void; profile: Profile; badge: number; /** Chests to open and the daily chest. */ loot: number; children: ReactNode;
}) {
  const tabs: Array<{ id: MobileTab; label: string; icon: ReactNode }> = [
    { id: 'play', label: 'Play', icon: <path d="M8 5v14l11-7z" /> },
    { id: 'learn', label: 'Learn', icon: <path d="M12 3 1 9l11 6 9-4.9V17h2V9zM5 13.2v4L12 21l7-3.8v-4L12 17z" /> },
    { id: 'season', label: 'Season', icon: <path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z" /> },
    { id: 'loot', label: 'Loot', icon: <path d="M6 4h12a4 4 0 0 1 4 4v3h-7V9.5H9V11H2V8a4 4 0 0 1 4-4zM2 13h7v1.5h6V13h7v7H2z" /> },
    { id: 'profile', label: 'Profile', icon: <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-5 0-9 2.5-9 5.5V22h18v-2.5C21 16.5 17 14 12 14z" /> },
    { id: 'more', label: 'More', icon: <path d="M4 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" /> },
  ];
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo?.(0, 0); }, [props.tab]);
  return (
    <div className="m-app">
      <nav className="m-rail">
        {tabs.map((t) => (
          <button key={t.id} className={props.tab === t.id ? 'on' : ''} onClick={() => { emitAudio('ui.navigate'); props.setTab(t.id); }} data-testid={`m-tab-${t.id}`}>
            <svg viewBox="0 0 24 24" aria-hidden>{t.icon}</svg>
            <span>{t.label}</span>
            {t.id === 'season' && props.badge > 0 && <em>{props.badge}</em>}
            {t.id === 'loot' && props.loot > 0 && <em>{props.loot}</em>}
          </button>
        ))}
      </nav>
      <main className="m-main" ref={main}>
        <header className="mh">
          <NullMark size={22} /><b className="mh-word">NULL</b>
          <span className="mh-rank"><RankMark tier={props.profile.rank.tier} size={22} /><i>{rankLabel(props.profile.rank)}</i>{props.profile.rank.lp} LP</span>
        </header>
        {props.children}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- startup loader
const TIPS = [
  'Blitz markets move faster. Smaller positions keep you in the game.',
  'Market Wire headlines are neutral. Read them, don\'t chase them.',
  'You can never lose more than you put in.',
  'In Casual, tap Down to bet that a coin falls.',
  'A trailing stop follows the price up and sells when it turns.',
  'Ready skips preparation once you have a plan.',
  'Winning trades and losing trades both count. Cut the bad ones early.',
  'The Academy has short lessons on when to buy, sell and wait.',
];

/**
 * Startup (mobile 0.4.1): the NULL mark slams in slash by slash, flashes and glows, the wordmark settles, and a loading
 * bar fills while the sound files really preload. Never shorter than LOADER.minMs so the mark gets its moment; tap to
 * skip once loading is done. Reduced motion shows a still mark.
 */
export const LOADER = { minMs: 3200, holdMs: 350, fileTimeoutMs: 4000 };

export function MobileLoader({ reducedMotion, onDone }: { reducedMotion: boolean; onDone: () => void }) {
  const [loaded, setLoaded] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [tip] = useState(() => TIPS[new Date().getMinutes() % TIPS.length]);
  const doneRef = useRef(false);
  const total = AUDIO_FILES.length + 1;
  useEffect(() => {
    const files = AUDIO_FILES.map((e) => `assets/audio/${e}.ogg`);
    let n = 0;
    const one = () => setLoaded(++n);
    files.forEach((f) => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), LOADER.fileTimeoutMs);
      fetch(f, { signal: ctl.signal }).then((r) => r.blob()).catch(() => null).finally(() => { clearTimeout(t); one(); });
    });
    (document.fonts?.ready ?? Promise.resolve()).then(one, one);
    const t0 = performance.now();
    let raf = 0;
    const tick = () => { setElapsed(performance.now() - t0); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const a = setTimeout(() => emitAudio('startup.flicker'), reducedMotion ? 0 : 350);
    const b = setTimeout(() => emitAudio('startup.glow'), reducedMotion ? 0 : 750);
    const c = setTimeout(() => emitAudio('startup.wordmark'), reducedMotion ? 0 : 1350);
    return () => { cancelAnimationFrame(raf); clearTimeout(a); clearTimeout(b); clearTimeout(c); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const minMs = reducedMotion ? 900 : LOADER.minMs;
  const real = loaded / total;
  const timed = Math.min(1, Math.max(0, (elapsed - (reducedMotion ? 0 : 1200)) / (minMs - (reducedMotion ? 0 : 1200))));
  const progress = Math.min(real, timed);
  const ready = progress >= 1;
  const finish = () => { if (doneRef.current) return; doneRef.current = true; onDone(); };
  useEffect(() => { if (ready) { const t = setTimeout(finish, LOADER.holdMs); return () => clearTimeout(t); } }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`m-load ${reducedMotion ? 'still' : 'run'} ${ready ? 'ready' : ''}`} onClick={() => ready && finish()} data-testid="m-loader">
      <div className="m-load-glow" />
      <div className="m-load-mark">
        <div className="m-load-ring" />
        <svg viewBox="0 0 128 128" aria-label="NULL">
          <path className="sa" d={SLASH_A} />
          <path className="sb" d={SLASH_B} />
        </svg>
        <div className="m-load-flash" />
      </div>
      <div className="m-load-word">{'NULL'.split('').map((ch, i) => <span key={i} style={{ animationDelay: `${1.25 + i * 0.07}s` }}>{ch}</span>)}</div>
      <div className="m-load-foot">
        <p className="m-load-tip"><b>Tip</b> {tip}</p>
        <div className="m-load-bar"><i style={{ width: `${progress * 100}%` }} /></div>
        <div className="m-load-pct"><span>{ready ? 'Ready' : progress < 0.5 ? 'Loading sounds' : 'Opening the arena'}</span><b>{Math.round(progress * 100)}%</b></div>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- play
const FORMAT_ORDER: MatchFormat[] = ['solo', 'duel', 'twos', 'duo', 'trio', 'five'];

const PHONE_MODES: Array<{ id: QueueMode | 'bots'; label: string; line: string }> = [
  { id: 'ranked', label: 'Ranked', line: 'LP at stake' },
  { id: 'casual', label: 'Casual', line: 'Surprise twist' },
  { id: 'standing', label: 'Last Standing', line: 'Last place is out' },
  { id: 'winner', label: 'Winner Takes All', line: 'First takes the pot' },
  { id: 'bots', label: 'Bots', line: 'Starts at once' },
];

/** The player's own character on their banner colours: the head of the Play and Profile tabs. */
function PhoneHero({ profile, still, children }: { profile: Profile; still?: boolean; children?: ReactNode }) {
  const bank = seasonBank(profile), b = myBanner(profile);
  return (
    <section className="ph" style={{ ['--metal' as string]: `var(--rank-${profile.rank.tier.toLowerCase()})` }}>
      <BannerArt id={b.banner} uid="phone" pattern={b.pattern} accent={b.accent} />
      {profile.badge ? <RankMark className="ph-figure" tier={profile.rank.tier} division={profile.rank.division} size={210} live={!still} /> : <>
        <LiveFigure className="ph-figure" code={myAvatar(profile)} name={profile.name} still={still} />
        <span className="ph-emblem"><RankMark tier={profile.rank.tier} division={profile.rank.division} size={62} live /></span></>}
      <div className="ph-text">
        <h1>{profile.name}</h1>
        {b.title && <em>{b.title}</em>}
        <div className="ph-rank"><b>{rankLabel(profile.rank)}</b><span>{profile.rank.lp} LP</span></div>
        <div className="ph-lp"><i style={{ width: `${Math.min(100, profile.rank.lp)}%` }} /></div>
        <dl><div><dt>Season bank</dt><dd className={bank > 0 ? 'up' : bank < 0 ? 'down' : ''}>{signedUsd(bank)}</dd></div>
          <div><dt>Wins</dt><dd>{profile.season.wins} of {profile.season.matches}</dd></div></dl>
        {children}
      </div>
    </section>
  );
}

export function MobilePlay(props: {
  /** Calm effects or reduced motion: your avatar stands still. */
  still?: boolean;
  profile: Profile; format: MatchFormat; setFormat: (f: MatchFormat) => void; preset: MatchLengthPreset; setPreset: (p: MatchLengthPreset) => void;
  onFind: () => void; onPersonal: () => void; online?: MobileOnline; stake: number; setStake: (s: number) => void;
}) {
  const on = props.online, mode = on?.mode ?? 'ranked';
  const signIn = !!on?.enabled && !on.callsign && mode !== 'bots';
  const bank = seasonBank(props.profile), blocked = mode === 'winner' ? stakeProblem(bank, props.stake) : null;
  return (
    <div className="mp">
      <PhoneHero profile={props.profile} still={props.still} />
      <div className="mp-set">
        <div className="mp-modes" role="radiogroup" aria-label="Match type">
          {PHONE_MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={mode === m.id} className={`mp-mode mode-${m.id} ${mode === m.id ? 'on' : ''}`} onClick={() => on?.setMode(m.id)} data-testid={`m-${m.id}`}>
              <ModeArt mode={m.id} /><b>{m.label}</b><span>{m.line}</span>
            </button>
          ))}
        </div>
        {mode === 'winner'
          ? <div className="mp-row"><h2>Your stake <span>from your Seasonal Bank</span></h2><StakePicker className="mp-seg" stake={props.stake} setStake={props.setStake} bank={bank} /><p className="mp-how pot">{blocked ?? `You trade with your ${usd(props.stake, 0)}. First place keeps theirs and takes everyone else's. The pot starts at ${potRange(props.stake)}. Lose and your stake is gone. Make ${POT_RULES.minTrades} trades to be able to win.`}</p></div>
          : mode === 'standing'
          ? <p className="mp-how">Eight traders start together. After two minutes, last place is knocked out every minute until one is left. Hold first place or win a challenge to collect a bounty.</p>
          : <div className="mp-row">
              <h2>Format <span>{FORMATS[props.format].description}</span></h2>
              <div className="mp-seg six" role="radiogroup" aria-label="Format">
                {FORMAT_ORDER.map((f) => <button key={f} role="radio" aria-checked={props.format === f} className={props.format === f ? 'on' : ''} onClick={() => props.setFormat(f)}>{FORMATS[f].label}</button>)}
              </div>
            </div>}
        <div className="mp-two">
          {!isFixedMode(mode) && <div className="mp-row">
            <h2>Length</h2>
            <div className="mp-seg">
              {(['standard', 'blitz'] as MatchLengthPreset[]).filter((k) => k in MATCH_LENGTH_PRESETS).map((k) => (
                <button key={k} className={props.preset === k ? 'on' : ''} onClick={() => props.setPreset(k)}>{k === 'blitz' ? 'Blitz' : 'Standard'} <small>{k === 'blitz' ? '5 min' : '15 min'}</small></button>
              ))}
            </div>
          </div>}
          {on && <div className="mp-row">
            <h2>Players <span>{on.enabled ? on.status : 'simulated opponents'}</span></h2>
            <div className="mp-seg">
              <button className={!on.enabled ? 'on' : ''} onClick={() => on.setEnabled(false)} data-testid="m-local">Local</button>
              <button className={on.enabled ? 'on' : ''} onClick={() => on.setEnabled(true)} data-testid="m-online">Online</button>
            </div>
          </div>}
        </div>
        <div className="mp-go">
          {signIn
            ? <button className="m-find mp-signin" onClick={on!.onSignIn} data-testid="m-signin">Sign in to play online</button>
            : <button className="m-find" onClick={props.onFind} disabled={!!blocked} data-testid="m-find">{mode === 'bots' ? 'Play bots' : 'Find match'}</button>}
          <button className="m-ghost" onClick={props.onPersonal}>Personal Trading</button>
        </div>
        <p className="mp-note">Paper money only. {on?.enabled && mode !== 'bots' ? 'Played on the NULL server, with bots in the empty seats.' : 'Simulated market and opponents.'}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- queue / loading overlays
export function MobileQueue(props: { stage: 'searching' | 'found'; secondsLeft?: number; format: MatchFormat; onAccept: () => void; onCancel: () => void; subtitle?: string; accepted?: boolean; avatar?: string }) {
  const mode = props.subtitle ?? `${FORMATS[props.format].label} · simulated opponents`;
  if (props.stage === 'searching') return <QueueSearching avatar={props.avatar} title="Finding match" mode={mode} note={null} cancel={props.onCancel} />;
  return (
    <QueueFound avatar={props.avatar} mode={mode} left={props.secondsLeft ?? 0} total={10} testId="m-found" buttons={props.accepted
      ? <span className="dim">Accepted. Waiting for the other players…</span>
      : <><button className="btn primary" onClick={props.onAccept} data-testid="m-accept">Accept</button><button className="btn ghost" onClick={props.onCancel}>Decline</button></>} />
  );
}

// ---------------------------------------------------------------- match
type Sheet = null | { side: 'buy' | 'sell' };
/** Trade size presets for the landscape trade panel: share of cash (Buy) or of the holding (Sell). */
export const FRACTIONS: Array<{ label: string; f: number; all?: boolean }> = [
  { label: '10%', f: 0.1 }, { label: '25%', f: 0.25 }, { label: '50%', f: 0.5 }, { label: 'All', f: 1, all: true },
];

export function MobileMatch({ match, onSettled, onPersist, bold = false, muteEmotes, onMuteEmotes }: { match: MatchLike; /** The saved "mute everyone's emotes" setting. */ muteEmotes: boolean; onMuteEmotes: (on: boolean) => void; /** Full effects. */ bold?: boolean; onSettled: () => void; onPersist: () => void }) {
  const [, setV] = useState(0);
  const [intro, setIntro] = useState(() => !!match.twist && match.introRemainingMs > 0);
  useMatchMusic(match);
  const [symbol, setSymbol] = useState(() => (match.market.hasAsset('BTC') ? 'BTC' : match.market.assets[0].symbol));
  const [tf, setTf] = useState(60);
  const [tab, setTab] = useState<'coins' | 'board' | 'news'>('coins');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [fracIdx, setFracIdx] = useState(1);
  const [boostPick, setBoostPick] = useState(1);
  const [trailOpen, setTrailOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'bad' | 'info' } | null>(null);
  const [flash, setFlash] = useState<Headline | null>(null);
  const done = useRef(false);
  const toastT = useRef<ReturnType<typeof setTimeout>>();
  const say = (text: string, kind: 'ok' | 'bad' | 'info' = 'info') => { clearTimeout(toastT.current); setToast({ text, kind }); toastT.current = setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    let raf = 0, last = performance.now(), lastPersist = 0, lastTick = -1, lastRender = 0;
    const loop = (now: number) => {
      const dt = Math.min(250, now - last); last = now;
      const prev = match.phase;
      match.update(dt);
      if (prev === 'prep' && match.phase === 'live') { emitAudio('match.live.start'); }
      if (match.market.tickIndex !== lastTick || now - lastRender > 250) { lastTick = match.market.tickIndex; lastRender = now; setV((x) => x + 1); }
      if (match.phase === 'live' && now - lastPersist > 2000) { lastPersist = now; onPersist(); }
      if (match.phase === 'settled' && !done.current) { done.current = true; emitAudio('match.end'); setTimeout(onSettled, 1200); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    match.player.account.onTradeCompleted = (t: CompletedTrade) => {
      const tier = classifyTrade(t);
      say(t.closedBy === 'wiped' ? `${t.symbol} ${positionTag(t)} wiped out: ${signedUsd(t.netPnl)}` : `${t.symbol} closed ${signedUsd(t.netPnl)} · ${tier[0].toUpperCase()}${tier.slice(1)} trade`, t.netPnl >= 0 ? 'ok' : 'bad');
      emitAudio(`trade.exit.${tier}` as 'trade.exit.gold');
    };
    match.onHeadlines = (hs) => { const big = hs.filter(isBig); const h = big.find((x) => x.major === 'live') ?? big[0]; if (h) { emitAudio('wire.big'); setFlash(h); setTimeout(() => setFlash((cur) => (cur === h ? null : cur)), 9000); } };
    return () => { cancelAnimationFrame(raf); match.player.account.onTradeCompleted = undefined; match.onHeadlines = undefined; };
  }, [match]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = match.market;
  const acct = match.player.account;
  const start = match.config.startingCapital;
  const equity = acct.equity();
  const profit = equity - start;
  const standings = boardOrder(match).map((c) => ({ c, eq: c.account.equity() }));
  // 0.3.40 Last Trader Standing and the bounty.
  useKnockouts(match, (title, sub) => say(`${title}. ${sub}.`));
  const out = match.isOut(match.player.id), bounty = match.bounty;
  // Passing a trader on a hot streak: the header counts down to the money, unless a challenge needs the room.
  const mineSoon = match.phase === 'live' && !bounty?.challenge ? bounty?.rivals?.find((r) => r.chaser === match.player.id) : undefined;
  const line = match.phase === 'settled' ? null : onTheLine(match), nextOut = match.nextOutMs;
  const pot = potStatus(match);
  const danger = !out && line?.id === match.player.id && match.phase === 'live';
  const nameOf = (id: string | null) => (id === match.player.id ? 'you' : match.competitors.find((c) => c.id === id)?.name ?? '');
  const [leaving, setLeaving] = useState(false);
  const leave = 'lastStanding' in match ? onlineLeave(match as unknown as RemoteMatch) : null;
  const place = standings.findIndex((x) => x.c.isPlayer) + 1;
  const emotes = useEmotes(match, muteEmotes, onMuteEmotes);
  const [emoteTray, setEmoteTray] = useState(false);
  const rivalry = useRivalry(match, match.mode !== 'personal' && !('spectating' in match && match.spectating));
  const watch = useMemo(() => {
    const prefer = ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE', 'XRP', 'ADA', 'AVAX', 'BNB'];
    const all = m.assets.map((a) => a.symbol);
    return [...prefer.filter((s) => all.includes(s)), ...all.filter((s) => !prefer.includes(s))].slice(0, 16);
  }, [m]);
  // Coins in the news go first: many of them are small coins the phone's short list would not show.
  const stories = runningStories(m.headlines(), 5).filter((h) => h.symbols.length === 1).map((h) => h.symbols[0]);
  const owned = acct.openPositions().map((p) => p.symbol);
  const coins = [...new Set([...stories, ...(watch.includes(symbol) ? [] : [symbol]), ...owned.filter((s) => !watch.includes(s)), ...watch])];
  const change = (s: string) => m.stats(s).changeSession;
  const candles = m.candles(symbol, tf, 160);
  const q = m.quote(symbol);
  const pos = acct.position(symbol);
  const posValue = pos ? acct.valueOf(pos) : 0;
  const posPnl = pos ? posValue - pos.costBasis : 0;
  const live = match.phase === 'live' && !out;
  const timeLeft = match.phase === 'prep' ? match.prepRemainingMs : match.liveRemainingMs;
  const headlines = m.headlines().slice(-30).reverse();

  // 0.3.40: 'buy' opens a rise (or adds to the open trade), 'sell' closes the open trade, 'down' opens a bet on a fall.
  const canShort = match.rules.short;
  const boost = pos ? pos.boost ?? 1 : match.rules.boosts.includes(boostPick) ? boostPick : 1;
  const openMax = boost > 1 ? Math.min(acct.cash, acct.boostRoom()) : acct.cash;
  const trail = pos ? trailOf(match, symbol) : null;
  const quick = (r: Outcome) => { emitAudio(r.ok ? 'order.filled' : 'order.rejected'); say(r.text, r.ok ? 'ok' : 'bad'); };
  const placed = (r: Outcome) => { emitAudio(r.ok ? 'order.submitted' : 'order.rejected'); if (!r.ok) say(r.text, 'bad'); setV((x) => x + 1); };
  const exits: ChartExits | null = pos && live && !('spectating' in match && match.spectating) ? {
    id: `${symbol}:${openedAt(acct.fills, symbol)}`, target: exitOf(match, symbol, 'target')?.triggerPrice ?? null, stop: exitOf(match, symbol, 'stop')?.triggerPrice ?? null,
    paid: acct.breakEvenPrice(pos), now: acct.closePrice(pos), wipe: acct.wipePrice(pos), short: !!pos.short,
    resultAt: (px) => resultAt(pos, px, match.config.execution.takerFeeRate),
    onSet: (kind, px) => placed(setExit(match, symbol, kind, px)), onClear: (kind) => placed(clearExit(match, symbol, kind)),
  } : null;
  const trade = (side: 'buy' | 'sell' | 'down', dollars: number | 'all') => {
    if (!live) { say(match.phase === 'prep' ? 'Trading opens when preparation ends.' : 'The match has ended.', 'bad'); return; }
    if (side === 'sell' && pos) {
      const r = closeShare(match, symbol, dollars === 'all' || !(posValue > 0) ? 1 : Math.min(1, dollars / posValue));
      quick(r);
      if (r.ok) setSheet(null);
      return;
    }
    const short = side === 'down' || !!pos?.short;
    if (short || boost > 1) {
      const e = acct.estimateOpen(symbol, short, boost, Math.min(openMax, dollars === 'all' ? openMax : dollars));
      if (!(e.fillableQty > 0)) { say(boost > 1 ? `At most ${pct(match.rules.boostShare, 0)} of your money can be boosted at once.` : 'Not enough cash.', 'bad'); return; }
      const r = match.submitOrder({ clientOrderId: `m-${Date.now().toString(36)}-${Math.floor(performance.now())}`, symbol, side: short ? 'sell' : 'buy', type: 'market', quantity: e.fillableQty, ...(short ? { short: true as const } : {}), ...(boost > 1 ? { boost } : {}) });
      quick(r.ok ? { ok: true, text: `${short ? 'Down' : 'Up'}${boost > 1 ? ` ${boost}x` : ''} on ${symbol}. Wiped out at ${fmtPrice(e.wipePrice)}` } : { ok: false, text: r.error });
      if (r.ok) { fitExits(match, symbol); setSheet(null); }
      return;
    }
    let quantity: number;
    if (side === 'buy') {
      const max = acct.maxBuyQuantity(symbol);
      quantity = dollars === 'all' ? max : Math.min(max, (dollars as number) / q.ask);
    } else {
      const held = pos?.quantity ?? 0;
      quantity = dollars === 'all' ? held : Math.min(held, (dollars as number) / q.bid);
    }
    if (!(quantity > 0)) { say(side === 'buy' ? 'Not enough cash.' : `You don't own any ${symbol}.`, 'bad'); return; }
    const r = match.submitOrder({ clientOrderId: `m-${Date.now().toString(36)}-${Math.floor(performance.now())}`, symbol, side, type: 'market', quantity });
    if (r.ok) { fitExits(match, symbol); emitAudio('order.filled'); setSheet(null); } // the chart marks the fill, and closing a trade says its result
    else say(r.error ?? 'Order refused.', 'bad');
  };

  const frac = FRACTIONS[fracIdx];
  const buyDollars = frac.all ? openMax : openMax * frac.f;
  const sellDollars = frac.all ? posValue : posValue * frac.f;
  // Holding Buy (Up, Down) puts in more, as on the PC.
  const hold = { on: live && buyDollars >= 1, base: buyDollars, max: openMax };
  const up = useCharge({ ...hold, key: `${symbol}:up:${boost}`, onRelease: (c) => trade('buy', c.full ? 'all' : c.amount) });
  const down = useCharge({ ...hold, on: hold.on && canShort && !pos, key: `${symbol}:down:${boost}`, onRelease: (c) => trade('down', c.full ? 'all' : c.amount) });
  const power = (c: typeof up.charge) => c && <i className="mm-power" style={{ ['--k' as string]: c.k }} aria-hidden />;
  const held = (c: typeof up.charge) => (c ? `charging ${c.full ? 'full' : ''} ${c.away ? 'away' : ''}` : '');

  return (
    <div className="mm">
      {intro && match.twist && <TwistIntro match={match} twist={match.twist} calm={!bold} onDone={() => setIntro(false)} />}
      <header className="mm-top">
        <div className={`mm-clock ${match.phase}`}><span>{match.phase === 'prep' ? 'Prep' : match.phase === 'live' ? 'Time' : 'Done'}</span><b>{clock(timeLeft)}</b></div>
        <div><span>Money</span><b>{usd(equity, 0)}</b></div>
        <div><span>Profit</span><b className={profit >= 0 ? 'up' : 'down'}>{signedPct(profit / start)}</b></div>
        <div data-place><span>Place</span><b>{ordinal(place)}<i>/{standings.length}</i></b></div>
        {line && nextOut !== null
          ? <div className={`ko ${danger ? 'danger' : ''} ${danger && nextOut <= 10_000 ? 'hot' : ''}`} data-testid="knockout"><span>{danger ? 'You go out in' : 'Next knockout'}</span><b>{clock(nextOut)}{match.phase === 'live' && <i> {danger ? (line.idle ? (acct.openPositions().length ? 'hold your trade' : 'trade now') : `${usd(line.gap, 0)} behind`) : line.name}</i>}</b></div>
          : pot && match.pot ? <div className={`pot ${pot.good ? 'good' : ''}`} data-testid="pot"><span>Pot</span><b>{usd(match.pot.size, 0)}<i> {pot.text}</i></b></div>
          : <div className="mm-cash"><span>Cash</span><b>{usd(acct.cash, 0)}</b></div>}
        {bounty?.challenge && match.phase === 'live' && <div className="bty" data-testid="challenge"><span>{bounty.challenge.best === match.player.id ? 'You lead' : CHALLENGE_NAME[bounty.challenge.kind]} {clock(bounty.challenge.leftMs)}</span><b><HuntBadge kind={bounty.challenge.kind} size={15} />{usd(bounty.challenge.amount, 0)}</b></div>}
        {mineSoon && <div className="bty" data-testid="rival-bounty"><span>Yours in {Math.ceil(mineSoon.holdMs / 1000)}s</span><b><HuntBadge kind="rival" size={15} />{usd(mineSoon.amount, 0)}</b></div>}
        {bounty && bounty.level > 0 && !bounty.challenge && !mineSoon && match.phase === 'live' && <div className="bty" data-testid="bounty"><span>{bounty.challenger ? `${nameOf(bounty.challenger)} in ${Math.ceil(bounty.holdMs / 1000)}s` : `Bounty on ${nameOf(bounty.holder)}`}</span><b><BountyStar level={bounty.level} size={16} />{usd(bounty.amount, 0)}</b></div>}
        {match.twist && <TwistBadge twist={match.twist} />}
        {match.phase === 'prep' && <button className="mm-ready" onClick={() => match.skipPrep()}>Ready</button>}
        {leave && match.phase !== 'settled' && <button className="mm-leave" onClick={() => setLeaving(true)} data-testid="m-leave">Leave</button>}
      </header>

      <div className="mm-body">
        <div className="mm-coins" role="tablist">
          {coins.map((s) => { const ch = change(s); return (
            <button key={s} className={`coin ${s === symbol ? 'on' : ''} ${stories.includes(s) ? 'newsy' : ''}`} onClick={() => setSymbol(s)}>
              {stories.includes(s) && <em>News</em>}<Coin symbol={s} size={22} /><b>{s}</b><span className={ch >= 0 ? 'up' : 'down'}>{signedPct(ch, 1)}</span>{acct.position(s) && <i />}
            </button>); })}
        </div>

        <section className="mm-chart">
          <div className="mm-quote">
            <Coin symbol={symbol} size={24} /><b>{symbol}</b><span>{fmtPrice(q.mid)}</span><em className={change(symbol) >= 0 ? 'up' : 'down'}>{signedPct(change(symbol), 2)}</em>
            <div className="mm-tf">{[60, 300, 900].map((t) => <button key={t} className={tf === t ? 'on' : ''} onClick={() => setTf(t)}>{t / 60}m</button>)}</div>
          </div>
          <div className="mm-canvas">
            <CandleChart candles={candles} timeframeSec={tf} indicators={{ ema20: true, ema50: false, bollinger: false, volume: true }} markers={markersFromFills(acct.fills, symbol, new Map())} headlines={m.headlines().filter((h) => isBig(h) && h.symbols.includes(symbol))} sessionOpen={m.sessionOpenTime} exits={exits} />
          </div>
          {flash && <div className={`mm-flash ${flash.major ? 'major' : ''}`} onClick={() => { const c = coinOf(flash); if (c) setSymbol(c); setFlash(null); }} data-testid="m-news"><span>{flash.major === 'recap' ? 'What it was' : 'Big news'}</span><b>{plainTitle(flash)}</b><small>{flash.body}</small></div>}
          {toast && <div className={`m-toast ${toast.kind}`} role="status">{toast.text}</div>}
        </section>

        <aside className="mm-side">
          <div className="mm-hold">{pos
            ? <><span>{positionTag(pos) || 'You hold'} {symbol}{acct.wipePrice(pos) !== null ? ` · wiped out at ${fmtPrice(acct.wipePrice(pos)!)}` : ''}</span><b>{usd(posValue)}</b><em className={posPnl >= 0 ? 'up' : 'down'}>{signedUsd(posPnl)} · {signedPct(posPnl / pos.costBasis)}</em></>
            : <><span>You hold no {symbol}</span><b>{usd(acct.cash, 0)}</b><em className="dim">{out ? 'locked in' : 'cash ready to trade'}</em></>}</div>
          <div className="mm-frac" role="radiogroup" aria-label="Trade size">
            {FRACTIONS.map((f, i) => <button key={f.label} role="radio" aria-checked={i === fracIdx} className={i === fracIdx ? 'on' : ''} onClick={() => setFracIdx(i)}>{f.label}</button>)}
            <button onClick={() => setSheet({ side: pos ? 'sell' : 'buy' })} aria-label="Custom amount">…</button>
          </div>
          {match.rules.boosts.length > 0 && !pos && (
            <div className="mm-boost" role="radiogroup" aria-label="Boost"><span>Boost</span>
              {[1, ...match.rules.boosts].map((b) => <button key={b} role="radio" aria-checked={b === boost} className={b === boost ? 'on' : ''} onClick={() => setBoostPick(b)} data-testid={`m-boost-${b}`}>{b === 1 ? 'Off' : `${b}x`}</button>)}
            </div>
          )}
          {pos && match.trailing && (trailOpen
            ? <div className="mm-boost" role="radiogroup" aria-label="Trailing stop"><span>Trail</span>
                {[null, ...trailSteps(pos)].map((t) => <button key={String(t)} role="radio" aria-checked={(trail?.trailPct ?? null) === t} className={(trail?.trailPct ?? null) === t ? 'on' : ''} disabled={!live} onClick={() => { quick(setTrail(match, symbol, t)); setTrailOpen(false); }}>{t === null ? 'Off' : `${t * 100}%`}</button>)}
              </div>
            : <div className={`mm-quick ${canShort ? '' : 'two'}`}>
                <button disabled={!live} onClick={() => quick(closeShare(match, symbol, 0.5))} data-testid="m-half">Half</button>
                {canShort && <button disabled={!live} onClick={() => quick(flip(match, symbol))} data-testid="m-flip">Flip {pos.short ? '↑' : '↓'}</button>}
                <button className={trail ? 'on' : ''} disabled={!live} onClick={() => setTrailOpen(true)} data-testid="m-trail">{trail ? `Trail ${+(trail.trailPct! * 100).toFixed(1)}%` : 'Trail'}</button>
              </div>)}
          <div className="mm-trade">
            <button className={`buy ${held(up.charge)}`} disabled={!live || buyDollars < 1} {...up.bind} onClick={() => trade('buy', frac.all ? 'all' : buyDollars)} data-testid="m-buy">{power(up.charge)}<b>{pos && (pos.short || pos.boost) ? 'Add' : canShort && !pos ? 'Up' : 'Buy'}</b><span>{up.charge?.away ? 'Cancel' : usd(up.charge?.amount ?? buyDollars, 0)}</span></button>
            {canShort && !pos
              ? <button className={`sell ${held(down.charge)}`} disabled={!live || buyDollars < 1} {...down.bind} onClick={() => trade('down', frac.all ? 'all' : buyDollars)} data-testid="m-down">{power(down.charge)}<b>Down</b><span>{down.charge?.away ? 'Cancel' : usd(down.charge?.amount ?? buyDollars, 0)}</span></button>
              : <button className="sell" disabled={!live || !pos} onClick={() => trade('sell', frac.all ? 'all' : sellDollars)} data-testid="m-sell"><b>{pos && (pos.short || pos.boost) ? 'Close' : 'Sell'}</b><span>{pos ? usd(sellDollars, 0) : '–'}</span></button>}
          </div>
          <div className="mm-low">
          <BountyShow match={match} bold={bold} />
          <div className={`mm-tabs ${emotes.on ? 'with-emote' : ''}`}>
            {(['coins', 'board', 'news'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'coins' ? `Mine${acct.openPositions().length ? ` ${acct.openPositions().length}` : ''}` : t === 'board' ? 'Board' : 'News'}</button>)}
            {emotes.on && match.phase !== 'settled' && <EmoteButton emotes={emotes} open={emoteTray} setOpen={setEmoteTray} />}
          </div>
          <section className="mm-panel">
            {tab === 'coins' && (acct.openPositions().length === 0
              ? <p className="m-empty">No coins yet. Pick one on the left and tap {canShort ? 'Up or Down' : 'Buy'}.</p>
              : acct.openPositions().map((p) => { const v = acct.valueOf(p); const pl = v - p.costBasis; return (
                <button key={p.symbol} className={`mm-pos ${p.symbol === symbol ? 'on' : ''}`} onClick={() => setSymbol(p.symbol)}>
                  <b><Coin symbol={p.symbol} size={20} />{p.symbol}</b><span>{usd(v, 0)} {positionTag(p) && <i className={p.short ? 'down' : 'up'}>{positionTag(p)}</i>}</span><span className={pl >= 0 ? 'up' : 'down'}>{signedPct(pl / p.costBasis)}</span>
                </button>); }))}
            {tab === 'coins' && acct.openPositions().length > 1 && <button className="mm-all" disabled={!live} onClick={() => quick(closeEverything(match))} data-testid="m-all">Sell everything</button>}
            {tab === 'board' && <RivalStrip match={match} rivalry={{ line: rivalry.line, call: null }} play={bold} />}
            {tab === 'board' && (
              <ol className="mm-board">{standings.map((x, i) => (
                <li key={x.c.id} className={`${x.c.isPlayer ? 'me' : ''} ${match.isOut(x.c.id) ? 'out' : line?.id === x.c.id && match.phase === 'live' ? 'last' : ''}`}><b>{i + 1}</b><span><Avatar code={avatarOf(x.c)} size={20} />{x.c.name}{bounty?.holder === x.c.id && <BountyStar level={bounty.level} size={14} />}{bounty?.rivals?.some((r) => r.on === x.c.id) && <HuntBadge kind="rival" size={13} />}{hasLeft(x.c) ? <em>left</em> : match.isOut(x.c.id) ? <em>out</em> : x.c.isBot && !x.c.isPlayer ? <em>bot</em> : null}</span><span className={x.eq >= start ? 'up' : 'down'}>{signedPct(x.eq / start - 1)}</span></li>
              ))}</ol>
            )}
            {tab === 'news' && (headlines.length === 0 ? <p className="m-empty">No headlines yet.</p> : (
              <ul className="mm-news">{headlines.map((h) => <li key={h.id} className={isBig(h) ? 'big' : ''} onClick={() => { const c = coinOf(h); if (c) setSymbol(c); }}><b>{plainTitle(h)}</b>{isBig(h) && <span>{h.body}</span>}</li>)}</ul>
            ))}
          </section>
          {rivalry.call && !emoteTray && <div className="mm-call"><RivalCall call={{ ...rivalry.call, title: rivalry.call.title.replace(' just', '') }} play={bold} /></div>}
          {emotes.shown.length > 0 && !emoteTray && <div className="mm-emote" key={emotes.shown[emotes.shown.length - 1].key}><EmoteCard match={match} shown={emotes.shown[emotes.shown.length - 1]} size={44} play={bold} /></div>}
          {emoteTray && emotes.on && match.phase !== 'settled' && <EmoteTray match={match} emotes={emotes} onClose={() => setEmoteTray(false)} keys={false} play={bold} />}
          </div>
        </aside>
      </div>

      {sheet && <AmountSheet usual={start / 10} side={sheet.side} symbol={symbol} max={sheet.side === 'buy' ? openMax : posValue} words={{ buy: pos && (pos.short || pos.boost) ? 'Add to' : canShort && !pos ? 'Up on' : 'Buy', sell: pos && (pos.short || pos.boost) ? 'Close' : 'Sell' }} onDown={canShort && !pos ? (d) => trade('down', d) : undefined} size={pos?.boost ?? (pos ? 1 : boost)} price={sheet.side === 'buy' ? q.ask : q.bid} canSell={!!pos} onSide={(s) => setSheet({ side: s })} onClose={() => setSheet(null)} onTrade={(d) => trade(sheet.side, d)} />}
      {leaving && leave && (
        <div className="m-sheet-back" onClick={() => setLeaving(false)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>{leave.confirmTitle}</h2>
            <div className="mm-leave-text">{leave.confirmText}</div>
            <button className="m-go sell" onClick={() => { setLeaving(false); leave.onConfirm(); }} data-testid="m-leave-confirm">{leave.confirmLabel}</button>
            <button className="m-ghost" onClick={() => setLeaving(false)}>Keep playing</button>
          </div>
        </div>
      )}
      <OutCard match={match} bold={bold} onResults={() => ('skipToEnd' in match ? match.skipToEnd() : match.leave())} />
    </div>
  );
}

function AmountSheet(props: { side: 'buy' | 'sell'; symbol: string; max: number; /** What a buy starts at. */ usual: number; price: number; canSell: boolean; words: { buy: string; sell: string }; onDown?: (d: number | 'all') => void; size: number; onSide: (s: 'buy' | 'sell') => void; onClose: () => void; onTrade: (d: number | 'all') => void }) {
  const [amt, setAmt] = useState(() => Math.min(props.side === 'buy' ? props.usual : props.max, props.max));
  useEffect(() => { setAmt(Math.min(props.side === 'buy' ? props.usual : props.max, props.max)); }, [props.side]); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = [0.1, 0.25, 0.5];
  const buy = props.side === 'buy';
  return (
    <div className="m-sheet-back" onClick={props.onClose}>
      <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
        {!(props.onDown && !props.canSell) && <div className="m-sheet-side">
          <button className={buy ? 'on buy' : ''} onClick={() => props.onSide('buy')}>{props.words.buy.split(' ')[0]}</button>
          <button className={!buy ? 'on sell' : ''} disabled={!props.canSell} onClick={() => props.onSide('sell')}>{props.words.sell}</button>
        </div>}
        <h2>{props.onDown && buy ? 'Trade' : buy ? props.words.buy : props.words.sell} {props.symbol}{buy && props.size > 1 ? ` · ${props.size}x` : ''}</h2>
        <div className="m-amt">{usd(amt, 0)}</div>
        <input type="range" min={0} max={Math.max(1, Math.floor(props.max))} step={10} value={Math.floor(amt)} onChange={(e) => setAmt(Number(e.target.value))} aria-label="Amount in dollars" />
        <div className="m-steps">
          {steps.map((s) => <button key={s} onClick={() => setAmt(props.max * s)}>{pct(s, 0)}</button>)}
          <button onClick={() => props.onTrade('all')}>{buy ? 'Max' : 'All'}</button>
        </div>
        <p className="m-est">{buy && props.size > 1 ? `Moves like ${usd(amt * props.size, 0)} of` : `About ${(amt / props.price).toPrecision(4)}`} {props.symbol} at {fmtPrice(props.price)}. Small fee and spread apply.</p>
        <button className={`m-go ${buy ? 'buy' : 'sell'}`} disabled={amt <= 0} onClick={() => props.onTrade(amt)} data-testid="m-confirm">{props.onDown && buy ? 'Up' : buy ? props.words.buy.split(' ')[0] : props.words.sell} {usd(amt, 0)}</button>
        {props.onDown && buy && <button className="m-go sell" disabled={amt <= 0} onClick={() => props.onDown!(amt)} data-testid="m-confirm-down">Down {usd(amt, 0)}</button>}
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- results
export function MobileResults(props: { /** XP this match gave (0.3.69). */ gain?: XpGain; /** 0.3.57: the match's best trade as a clip. */ replay?: ReplayClip | null; /** 0.3.44: what the rewards wheel gave. */ loot?: MatchLoot | null; profile: Profile; setProfile: (p: Profile) => void; result: MatchResult; finish: FinishPair; still: boolean; calm: boolean; bankBefore?: number; bankAfter?: number; online?: boolean; season?: SeasonStep; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean; challenges?: string[]; /** The Rematch button (built by App). */ rematch?: ReactNode; onDone: () => void }) {
  const r = props.result;
  const me = r.player;
  const profit = me.metrics.finalEquity - me.metrics.startingCapital;
  // 0.3.38: the same reveal as on the PC. Personal Trading has no winner, and reduced motion goes straight to the numbers.
  const [reveal, setReveal] = useState(!props.still && r.mode !== 'personal');
  const reward = useReward({ loot: props.loot, victory: r.victory, still: props.still || props.calm, profile: props.profile, setProfile: props.setProfile });
  if (reveal) return <RevealSequence result={r} finish={props.finish} art={(tier, size, division) => <RankMark tier={tier} size={Math.min(size, 190)} division={division} live />} calm={props.calm} onOutcome={() => emitAudio(r.victory ? 'results.victory' : 'results.defeat')} onDone={() => setReveal(false)}
    rankBefore={props.rankBefore} rankAfter={props.rankAfter} promoted={props.promoted} demoted={props.demoted} bankBefore={props.bankBefore} bankAfter={props.bankAfter} online={props.online} />;
  if (reward.stage) return <>{reward.stage}</>;
  return (
    <div className="mr">
      <div className="mr-left">
        <div className={`mr-place ${r.victory ? 'win' : ''}`}><span>{r.forfeited ? 'You left' : r.victory ? 'Victory' : 'Finished'}</span><b>{ordinal(me.placement)}</b><i>of {r.competitors.length}</i></div>
        <div className="mr-grid">
          {r.pot && <div><span>The pot</span><b className={r.pot.net > 0 ? 'up' : 'down'}>{signedUsd(r.pot.net)}</b></div>}
          <div><span>{r.pot ? 'Match profit' : 'Profit'}</span><b className={profit >= 0 ? 'up' : 'down'}>{signedUsd(profit)}</b></div>
          <div><span>Return</span><b className={profit >= 0 ? 'up' : 'down'}>{signedPct(me.metrics.netReturn)}</b></div>
          {r.mode === 'ranked' && <div><span>LP</span><b className={me.lp.total > 0 ? 'up' : me.lp.total < 0 ? 'down' : ''}>{me.lp.total >= 0 ? '+' : ''}{me.lp.total}</b></div>}
          <div><span>Trades</span><b>{me.metrics.completedTrades}</b></div>
          {r.mode !== 'ranked' && <div><span>Biggest dip</span><b>{pct(me.metrics.maxDrawdown, 1)}</b></div>}
        </div>
        {twistById(r.twist) && <div className="mr-twist"><TwistBadge twist={twistById(r.twist)!} /></div>}
        {r.mode === 'ranked' && <div className="mr-rank">{props.promoted ? 'Promoted to ' : props.demoted ? 'Dropped to ' : 'Rank '}<b>{rankLabel(props.rankAfter)}</b></div>}
        {r.pot && <p className="m-fine">{potLine(r)}</p>}
        {me.bounty ? <p className="m-fine">Your profit includes {usd(me.bounty, 0)} in bounties.</p> : null}
        {r.autopilotCut ? <p className="m-fine">Autopilot profits count half, so {usd(r.autopilotCut)} was kept off your Seasonal Bank.</p> : null}
        {r.bankRelief ? <p className="m-fine">A teammate left your team short, so {usd(r.bankRelief)} of your loss was kept off your Seasonal Bank.</p> : null}
        {props.season && <SeasonStepCard step={props.season} bank={props.bankAfter ?? 0} />}
        {!!props.gain?.parts.length && <XpCard gain={props.gain} code={myAvatar(props.profile)} still={props.still} />}
        {reward.line}
        {props.challenges && props.challenges.length > 0 && <div className="mr-chal">Challenge complete: {props.challenges.join(', ')}</div>}
      </div>
      <div className="mr-right">
        <h2 className="m-h2 first">{r.midMatch ? 'Standings when you left' : 'Final standings'}</h2>
        <ol className="mm-board">{[...r.competitors].sort((a, b) => a.placement - b.placement).map((c) => (
          <li key={c.id} className={c.id === me.id ? 'me' : ''}><b>{c.placement}</b><span><Avatar code={avatarOf(c)} size={24} />{c.name}</span><span className={c.metrics.netReturn >= 0 ? 'up' : 'down'}>{signedPct(c.metrics.netReturn)}</span></li>
        ))}</ol>
        <div className="mr-go">{props.replay && <ReplayButton clip={props.replay} profile={props.profile} still={props.still} phone className="m-ghost rp-wide" />}{props.rematch}<button className={props.rematch ? 'm-ghost' : 'm-find'} onClick={props.onDone} data-testid="m-done">Continue</button></div>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- learn
export function MobileLearn() {
  const [open, setOpen] = useState<Lesson | null>(null);
  const [quiz, setQuiz] = useState<Record<number, number>>({});
  useEffect(() => { setQuiz({}); document.querySelector('.m-main')?.scrollTo?.(0, 0); }, [open]);
  if (open) return (
    <article className="ml-lesson">
      <button className="m-back" onClick={() => setOpen(null)}>‹ All lessons</button>
      <h1>{open.title}</h1>
      <p className="ml-intro">{open.intro}</p>
      {open.body.map((b, i) => <p key={i}>{md(b)}</p>)}
      <h2 className="m-h2">Key points</h2>
      <ul className="ml-keys">{open.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
      {open.quiz.length > 0 && <h2 className="m-h2">Check yourself</h2>}
      {open.quiz.map((qz, qi) => (
        <div key={qi} className="ml-q">
          <b>{qz.q}</b>
          {qz.options.map((o, oi) => {
            const picked = quiz[qi] === oi; const answered = quiz[qi] !== undefined;
            return <button key={oi} className={answered ? (oi === qz.answer ? 'right' : picked ? 'wrong' : '') : ''} onClick={() => setQuiz({ ...quiz, [qi]: oi })}>{o}</button>;
          })}
          {quiz[qi] !== undefined && <p className="ml-why">{qz.why}</p>}
        </div>
      ))}
    </article>
  );
  return (
    <div className="ml">
      <h1 className="m-h1">Academy</h1>
      <p className="m-lead">{COURSE.length} short lessons on when to buy, when to sell and when to wait.</p>
      <ul className="ml-list">{COURSE.map((l, i) => (
        <li key={l.id}><button onClick={() => setOpen(l)}><i>{i + 1}</i><b>{l.title}</b><span>{l.minutes} min · {l.intro}</span></button></li>
      ))}</ul>
    </div>
  );
}

// ---------------------------------------------------------------- season
export function MobileSeason({ onSignIn, onPlay, ...track }: { onSignIn: () => void; onPlay: () => void; profile: Profile; challenges: ChallengeState; onClaim: (id: string) => void }) {
  const [tab, setTab] = useState<'track' | 'bank' | 'board'>('track');
  return (
    <>
      <div className="ms-tabs" role="tablist" aria-label="Season">{([['track', 'Track'], ['bank', 'Bank'], ['board', 'Leaderboard']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => glide(() => setTab(id), 'section', glideWay(['track', 'bank', 'board'] as const, tab, id))} data-testid={`ms-${id}`}>{label}</button>)}</div>
      {tab === 'track' ? <MobileTrack {...track} /> : tab === 'bank' ? <BankTab onSignIn={onSignIn} onPlay={onPlay} onBoard={() => setTab('board')} /> : <BoardTab onSignIn={onSignIn} onPlay={onPlay} />}
    </>
  );
}
function MobileTrack({ profile, challenges, onClaim }: { profile: Profile; challenges: ChallengeState; onClaim: (id: string) => void }) {
  const xp = profile.season.xp ?? 0;
  const lvl = levelFor(xp);
  const into = xpIntoLevel(xp);
  const rows = challengeView(challenges, loadAcademy());
  const next = SEASON_TRACK.filter((r) => r.level > lvl).slice(0, 4);
  return (
    <div className="ms">
      <section className="ms-hero">
        <div className="ms-gem"><b>{lvl}</b></div>
        <div className="ms-main"><h1>{CURRENT_SEASON.name}</h1>
          <div className="ms-bar"><i style={{ width: `${(into / XP_PER_LEVEL) * 100}%` }} /></div>
          <p><span>Level {lvl} of {TRACK_LEVELS}</span><span>{lvl >= TRACK_LEVELS ? 'Track complete' : `${XP_PER_LEVEL - into} XP to level ${lvl + 1}`}</span></p></div>
      </section>
      {next.length > 0 && <div className="ms-next">{next.map((r) => <div key={r.level}><span className="ms-art"><RewardArt r={r} /></span><b>{rewardName(r)}</b><span>Level {r.level}</span></div>)}</div>}
      {(['daily', 'weekly'] as const).map((k) => <section key={k}>
        <h2 className="m-h2">{k === 'daily' ? 'Today' : 'This week'}</h2>
        <ul className="ms-chal">{rows.filter((c) => (c.period === 'daily') === (k === 'daily')).map((c) => (
          <li key={c.id} className={c.claimed ? 'claimed' : c.done ? 'done' : ''}>
            <b>{c.text}</b><span className="ms-xp">+{c.xp} XP</span>
            <div className="ms-bar sm"><i style={{ width: `${Math.min(1, c.have / c.need) * 100}%` }} /></div>
            {c.claimed ? <em>Claimed</em> : c.done ? <button onClick={() => onClaim(c.id)}>Claim</button> : <em>{c.money ? usd(c.have, 0) : c.have} / {c.money ? usd(c.need, 0) : c.need}</em>}
          </li>
        ))}</ul></section>)}
    </div>
  );
}

// ---------------------------------------------------------------- profile
export function MobileProfile({ profile, still, calm, onAvatar, onSwapBadge, onFinish }: { profile: Profile; still?: boolean; /** Reduced motion: clips wait for Play. */ calm?: boolean; /** Rank badge or avatar on your card. */ onSwapBadge: () => void; onAvatar: () => void; onFinish: () => void }) {
  const l = profile.lifetime;
  const winRate = l.matches ? l.wins / l.matches : 0;
  const tradeRate = l.trades ? l.profitableTrades / l.trades : 0;
  return (
    <div className="mpf">
      <PhoneHero profile={profile} still={still}>
        <button className="m-ghost" onClick={onAvatar} data-testid="m-avatar">Edit avatar</button>
        <button className="m-ghost" onClick={onSwapBadge} data-testid="m-badge">{profile.badge ? 'Show avatar' : 'Show rank badge'}</button>
        <button className="m-ghost" onClick={onFinish} data-testid="m-finish">Win and loss animations</button>
      </PhoneHero>
      <div className="mpf-main">
      <div className="mr-grid">
        <div><span>Player level</span><b>{levelOf(profile).level}</b></div>
        <div><span>To next level</span><b>{(levelOf(profile).need - levelOf(profile).into).toLocaleString('en-US')} XP</b></div>
        <div><span>All XP</span><b>{totalXp(profile).toLocaleString('en-US')}</b></div>
        <div><span>Matches</span><b>{l.matches}</b></div>
        <div><span>Win rate</span><b>{l.matches ? pct(winRate, 0) : 'None yet'}</b></div>
        <div><span>Trades</span><b>{l.trades}</b></div>
        <div><span>Winning trades</span><b>{l.trades ? pct(tradeRate, 0) : 'None yet'}</b></div>
        <div><span>Best match</span><b className={l.bestReturn !== null && l.bestReturn > 0 ? 'up' : ''}>{l.bestReturn === null ? 'None yet' : signedPct(l.bestReturn)}</b></div>
        <div><span>Achievements</span><b>{Object.keys(profile.achievements).length}</b></div>
      </div>
      <h2 className="m-h2">Best trades</h2>
      <BestTrades profile={profile} still={calm} phone />
      <h2 className="m-h2">Match history</h2>
      {profile.history.length === 0 ? <p className="m-empty">Play a match to start your history.</p> : (
        <ul className="m-list">{profile.history.slice(0, 20).map((h) => (
          <li key={h.seed} className={h.placement === 1 ? 'won' : ''}><b>{ordinal(h.placement)}</b><span>{FORMATS[h.format as MatchFormat]?.label ?? h.format}, {new Date(h.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span><span className={h.netReturn >= 0 ? 'up' : 'down'}>{signedPct(h.netReturn)}</span><span className={h.lp >= 0 ? 'up' : 'down'}>{h.lp >= 0 ? '+' : ''}{h.lp} LP</span></li>
        ))}</ul>
      )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- more
export function MobileMore({ settings, setSettings, profile, setName, onTour, online }: { /** Start the guided tour of the tabs. */ onTour: () => void; settings: Settings; setSettings: (s: Settings) => void; profile: Profile; setName: (n: string) => void; online?: ReactNode }) {
  const [name, setN] = useState(profile.name);
  const row = (label: string, on: boolean, set: (v: boolean) => void) => (
    <label className="mo-row"><span>{label}</span><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /></label>
  );
  const slide = (label: string, k: 'menuVolume' | 'matchVolume', place: AudioPlace) => (
    <label className="mo-row mo-vol"><span>{label}</span><input type="range" min={0} max={1} step={0.05} value={settings[k] ?? 1} onChange={(e) => setSettings({ ...settings, [k]: Number(e.target.value) })} onPointerUp={() => previewPlace(place)} onKeyUp={() => previewPlace(place)} data-testid={`mo-${k}`} /><b>{Math.round((settings[k] ?? 1) * 100)}</b></label>
  );
  return (
    <div className="mo">
      <h1 className="m-h1">Settings</h1>
      <label className="mo-name"><span>Trader name</span><input value={name} maxLength={20} onChange={(e) => setN(e.target.value)} onBlur={() => name.trim() && setName(name.trim())} /></label>
      {row('Sound effects', settings.sfx, (v) => setSettings({ ...settings, sfx: v }))}
      {row('Music', settings.music ?? true, (v) => setSettings({ ...settings, music: v }))}
      {slide('Menus volume', 'menuVolume', 'menu')}
      {slide('Matches volume', 'matchVolume', 'match')}
      {row("Other players' emotes", !settings.muteEmotes, (v) => setSettings({ ...settings, muteEmotes: !v }))}
      {row('Reduced motion', settings.reducedMotion === 'on', (v) => setSettings({ ...settings, reducedMotion: v ? 'on' : 'system' }))}
      <button className="m-ghost" onClick={onTour} data-testid="start-tour">Take the guided tour</button>
      <h2 className="m-h2">Online</h2>
      {online ?? <p className="m-fine">Online play is not available here.</p>}
      <h2 className="m-h2">About</h2>
      <p className="m-fine">NULL {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : ''} · mobile. Paper money only: no real money, no purchases. Practice markets are simulations and labelled as such.</p>
    </div>
  );
}
