import { Emblem } from '../components/Reward';
import { Coin } from '../components/Coin';
import { Empty } from '../components/Empty';
import { isEntry } from '../../core/trading/types';
import { closeEverything, closeShare, flip, setTrail, type Outcome } from './actions';
import { CLOSED_BY, ORDER_NAME, positionTag } from './tradeWords';
import type { CardActions } from './PositionCards';
import { clearExit, exitOf, fitExits, resultAt, setExit } from './exits';
import type { ChartExits } from './ExitGrips';
import { Icon } from '../components/Icon';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { online } from '../net/online';
import type { MatchView } from '../net/view';
import { FORMATS } from '../../core/match/match';
import { SECTORS, type Sector } from '../../core/market/assets';
import { classifyTrade, type TradeTier } from '../../core/scoring/tiers';
import { slippageOf, tradeQuality } from '../../core/scoring/rarity';
import type { Award } from './ribbon';
import type { CompletedTrade } from '../../core/trading/types';
import { CandleChart, markersFromFills, type ChartIndicators, type ChartLevel, type ChartStyle } from './Chart';
import type { RivalMark } from './chartScene';
import { TradeFeed } from '../../core/match/rivalTrades';
import { BigHit, type Hit } from './BigHit';
import { coins, sparks } from '../components/sparks';
import { Avatar, avatarOf } from '../components/Avatar';
import { TwistBadge, TwistIntro } from '../twist/TwistIntro';
import { Confetti, flyToken, Leaderboard, PnlTicker, pulse, RollNum, ShortcutHelp, useFlip } from './fx';
import { earnOf, openedAt, type Climb, type Earn, plainReturn } from './climb';
import { PositionCards, type SoldCard } from './PositionCards';
import type { OrderCommand } from './OrderEntry';
import { BigNews, LiveStories, MarketWire } from './MarketWire';
import { NewsDesk, useNewsDesk } from './NewsDesk';
import { isBig, runningStories } from './news';
import { OrderEntry } from './OrderEntry';
import { DEPARTMENTS, observe } from './intelligence';
import { clock, compact, ordinal, pct, price as fmtPrice, qty as fmtQty, signedPct, signedUsd, simTime, upDown, usd } from '../format';
import { Term } from '../components/Term';
import { Walkthrough } from './Walkthrough';
import { streakEarn, winSize } from './climb';
import { MomentLayer, useMoments } from './moments';
import type { DisplayMode, Settings } from '../state/settings';
import { GameMenu, type MenuLeave } from '../components/GameMenu';
import { emitAudio } from '../audio/hooks';
import { useMatchMusic } from '../audio/matchMusic';
import { NullMark } from '../components/Logo';
import { AutopilotCard, AutopilotPanel, hasAutopilot } from './Autopilot';
import type { StrategySpec } from '../../core/workshop/strategy';
import { BossGoal } from './BossGoal';
import { hasLeft, onlineLeave } from './leave';
import { boardOrder, onTheLine } from './board';
import { PotStat } from './Pot';
import { BountyBar, BountyShow, BountyStar, HuntBadge, HuntBar, KnockoutStat, OutCard, useKnockouts } from './Standing';
import type { RemoteMatch } from '../net/RemoteMatch';
import { EmoteButton, EmoteCard, EmoteTray, useEmotes } from './Emotes';
import { RivalStrip, useRivalry } from './Rivalry';
import '../screens/bosses.css';

type Prefs = { chartStyle: ChartStyle; favorites: string[]; shortcuts: boolean; theme: string; advancedTrade: boolean; walkthroughDone: boolean };
type SortKey = 'watch' | 'mcap' | 'volume' | 'volatility' | 'spread' | 'age' | 'gainers' | 'losers';
type Toast = { id: number; text: string; kind: 'info' | 'error' | TradeTier };

export function MatchScreen(props: {
  match: MatchView;
  mode: DisplayMode;
  setMode: (m: DisplayMode) => void;
  reducedMotion: boolean;
  /** Full effects: big win takeovers, coins, confetti and the pulsing final seconds. Off at the calm level and with reduced motion. */
  bold?: boolean;
  /** The face-off is still on screen: the walkthrough waits for it. */
  covered?: boolean;
  onPersist: () => void;
  onSettled: () => void;
  prefs?: Prefs;
  setPrefs?: (p: Partial<Pick<Prefs, 'chartStyle' | 'favorites' | 'advancedTrade' | 'walkthroughDone'>>) => void;
  /** In-game menu (Escape): settings it can change, and leaving a watched match. */
  settings?: Settings;
  setSettings?: (s: Settings) => void;
  onStopWatching?: () => void;
  /** 0.3.18: the player's Workshop strategies, offered to the Autopilot in Casual modes. */
  strategies?: StrategySpec[];
}) {
  const { match, mode } = props;
  const watching = 'spectating' in match && !!match.spectating;
  const [version, setVersion] = useState(0);
  const [symbol, setSymbol] = useState(() => (match.market.hasAsset('BTC') ? 'BTC' : match.market.assets[0].symbol));
  const [tf, setTf] = useState(60);
  const [ind, setInd] = useState<ChartIndicators>({ ema20: false, ema50: false, bollinger: false, volume: false });
  const prefs: Prefs = props.prefs ?? { chartStyle: 'candles', favorites: ['BTC', 'ETH', 'SOL', 'DOGE', 'LINK', 'PEPE'], shortcuts: true, theme: 'null', advancedTrade: false, walkthroughDone: false };
  const [advanced, setAdvancedState] = useState(prefs.advancedTrade);
  const setAdvanced = (v: boolean) => { setAdvancedState(v); props.setPrefs?.({ advancedTrade: v }); };
  // First-match walkthrough: opens by itself during the first preparation phase, replayable from the header.
  const [tour, setTour] = useState(() => !prefs.walkthroughDone && match.phase === 'prep');
  /** Casual: the scenario's opening. The walkthrough waits for it. */
  const [intro, setIntro] = useState(() => !!match.twist && match.introRemainingMs > 0);
  const tourRef = useRef(tour);
  tourRef.current = tour && !intro;
  const endTour = () => { setTour(false); props.setPrefs?.({ walkthroughDone: true }); };
  const [chartMenu, setChartMenu] = useState(false);
  const personal = match.mode === 'personal';
  useMatchMusic(match);
  const boss = match.mode === 'boss' ? match.setup.boss : undefined;
  /** 0.3.40 Last Trader Standing: you were knocked out and only watch now. */
  const out = match.isOut(match.player.id);
  // Personal Trading can pause (there are no opponents to wait for). Ranked matches never pause.
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const { moments, push: pushMoment } = useMoments();
  /** Positions that just closed: their cards stay for a moment showing the result, then fold away. */
  const [sold, setSold] = useState<SoldCard[]>([]);
  /** Colour of each open trade by what it is earning now (see climb.ts). */
  const earning = useRef(new Map<string, Earn>());
  const sentPower = useRef(0); // how far that button was charged
  const sentAt = useRef(0); // when the player last pressed the trade button (its token starts there)
  const [streak, setStreak] = useState(0);
  const [streakLost, setStreakLost] = useState(0);
  const [hit, setHit] = useState<Hit | null>(null);
  const boldRef = useRef(false);
  const lastHit = useRef(-1e9);
  boldRef.current = !!props.bold && !props.reducedMotion;
  const streakRef = useRef(0);
  // Favourites persist between matches (Settings); assets missing from this market are kept but not shown.
  const [watchAll, setWatchAll] = useState<string[]>(() => prefs.favorites);
  const watch = useMemo(() => watchAll.filter((s) => match.market.hasAsset(s)), [watchAll, match]);
  const setWatch = (f: (w: string[]) => string[]) => setWatchAll((w) => { const n = f(w); props.setPrefs?.({ favorites: n }); return n; });
  const [chartStyle, setChartStyleState] = useState<ChartStyle>(prefs.chartStyle);
  const setChartStyle = (c: ChartStyle) => { setChartStyleState(c); props.setPrefs?.({ chartStyle: c }); };
  const [cmd, setCmd] = useState<OrderCommand | null>(null);
  const [help, setHelp] = useState(false);
  const [confetti, setConfetti] = useState<{ n: number; colors: string[] }>({ n: 0, colors: [] });
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('watch');
  const [sector, setSector] = useState<Sector | 'all'>('all');
  const [bottomTab, setBottomTab] = useState<'positions' | 'orders' | 'history' | 'news' | 'intel' | 'autopilot'>('positions');
  // 0.3.16: Autopilot exists only in casual local modes (Personal Trading, custom lobbies); never ranked or online.
  const ap = !watching && hasAutopilot(match) ? match : null;
  const [newsSeen, setNewsSeen] = useState(0);
  const newsDesk = useNewsDesk();
  const [toasts, setToasts] = useState<Toast[]>([]);
  /** The rarity light to play on the chart. It waits until a full-screen hit has left, then is not interrupted by a new one. */
  const [award, setAward] = useState<(Award & { symbol: string }) | null>(null);
  const awardSeen = useRef<string | null>(null);
  const [settling, setSettling] = useState(false);
  // In-game menu (Escape). Personal Trading pauses while it is open; matches with opponents keep running.
  const [menu, setMenuState] = useState(false);
  const menuRef = useRef(false);
  menuRef.current = menu;
  const pausedBeforeMenu = useRef(false);
  const setMenu = (open: boolean) => {
    if (open === menuRef.current) return;
    if (personal) {
      if (open) { pausedBeforeMenu.current = pausedRef.current; setPaused(true); }
      else setPaused(pausedBeforeMenu.current);
    }
    setMenuState(open);
  };
  const overlaysRef = useRef({ chartMenu: false, help: false });
  const emotes = useEmotes(match, !!props.settings?.muteEmotes, (on) => { if (props.settings) props.setSettings?.({ ...props.settings, muteEmotes: on }); });
  const [emoteTray, setEmoteTray] = useState(false);
  const rivalry = useRivalry(match, !personal && !watching);
  const finalAnnounced = useRef(false);
  const toastId = useRef(0);

  const notify = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3200);
  }, []);

  // Trade completion feedback (tier-specific colour + audio hook). Trade tiers never award LP.
  useEffect(() => {
    match.player.account.onTradeCompleted = (t: CompletedTrade) => {
      if (t.closedBy === 'settlement') return;
      const tier = classifyTrade(t);
      emitAudio(`trade.exit.${tier}` as const);
      const { rarity } = tradeQuality(t, slippageOf(t, match.player.account.fills));
      if (kb.current.symbol === t.symbol) setAward({ id: t.id, rarity, time: t.closedTime, symbol: t.symbol });
      const card: SoldCard = { id: t.id, symbol: t.symbol, pnl: t.netPnl, ret: t.netReturn, tier, earn: earnOf(plainReturn(t.netReturn, t.boost), earning.current.get(t.symbol)), avg: t.avgEntryPrice, wiped: t.closedBy === 'wiped', tag: positionTag(t), from: openedAt(match.player.account.fills, t.symbol), rarity };
      setSold((x) => [...x, card]);
      setTimeout(() => setSold((x) => x.filter((y) => y !== card)), props.reducedMotion ? 900 : 1300);
      // Streaks and exit moments.
      if (t.netPnl <= 0 && streakRef.current >= 2) { setStreakLost(streakRef.current); setTimeout(() => setStreakLost(0), 1600); }
      streakRef.current = t.netPnl > 0 ? streakRef.current + 1 : 0;
      setStreak(streakRef.current);
      const size = winSize(t.netPnl, t.netReturn, match.player.account.startingCapital, card.earn);
      const start = match.player.account.startingCapital;
      const full = boldRef.current;
      if (t.closedBy === 'stop_loss') { emitAudio('moment.stop'); pushMoment({ kind: 'stop', title: 'Stop-loss triggered', sub: `${t.symbol} closed at ${signedUsd(t.netPnl)}${t.netPnl < 0 ? ': the loss stopped there' : ''}`, tone: 'down', icon: '⛨' }); }
      else if (t.closedBy === 'take_profit') { emitAudio('moment.target'); pushMoment({ kind: 'target', title: 'Target hit!', sub: `${t.symbol} sold for ${signedUsd(t.netPnl)}`, tone: 'up', icon: '◎' }); }
      else if (t.closedBy === 'trailing_stop') { emitAudio(t.netPnl > 0 ? 'moment.target' : 'moment.stop'); pushMoment({ kind: 'trail', title: 'Trailing stop closed it', sub: `${t.symbol} turned back: ${signedUsd(t.netPnl)}`, tone: t.netPnl > 0 ? 'up' : 'down', icon: '⤵' }); }
      else if (t.closedBy === 'wiped') { emitAudio('moment.stop'); pushMoment({ kind: 'wiped', title: 'Wiped out', sub: `${t.symbol}${t.boost ? ` at ${t.boost}x` : ''} moved too far against you: ${signedUsd(t.netPnl)}`, tone: 'down', icon: '✕' }); }
      // The smallest hit takes a rest between uses; bigger wins always get theirs.
      const takeover = full && !!size && (size !== 'big' || performance.now() - lastHit.current > 15_000);
      if (takeover) lastHit.current = performance.now();
      // The chart (when that coin is open on it) or the takeover already shows the result.
      if (kb.current.symbol !== t.symbol && !takeover) notify(`Closed ${t.symbol}  ${signedUsd(t.netPnl)} (${signedPct(t.netReturn)})`, tier);
      if (size && takeover) setHit({ id: Date.now(), look: size, title: size === 'mega' ? 'Mega win' : size === 'gold' ? 'Golden trade' : 'Big win', sub: `on ${t.symbol}${positionTag(t) ? ` ${positionTag(t)}` : ''}`, pnl: t.netPnl, ret: t.netReturn, streak: streakRef.current });
      else if (size) pushMoment({ kind: 'bigwin', title: size === 'big' ? 'Big win!' : size === 'gold' ? 'Golden trade!' : 'Mega win!', sub: `${signedUsd(t.netPnl)} on ${t.symbol} (${signedPct(t.netReturn)})`, tone: 'gold', icon: '★' });
      else if (streakRef.current >= 2) { emitAudio('moment.streak'); pushMoment({ kind: 'streak', title: `${streakRef.current} wins in a row`, sub: streakRef.current >= 4 ? 'You are on fire' : 'Keep it going', tone: 'up', icon: '⚡' }); }
      if (full && t.netPnl > 0) {
        const n = Math.round(Math.min(16, 4 + (t.netPnl / start) * 400));
        requestAnimationFrame(() => { const q = (x: string) => document.querySelector(`.match ${x}`); const money = q('[data-money]'); coins(q(`[data-card="${t.symbol}"]`) ?? q('[data-tab="positions"]'), money, `var(--gold)`, n, () => pulse(money, 'up')); });
      }
      if (size && full) {
        const css = getComputedStyle(document.documentElement);
        const c = (v: string) => css.getPropertyValue(v).trim();
        setConfetti((k) => ({ n: k.n + 1, colors: card.earn === 'gold' ? [c('--gold'), '#fff3c4', c('--up')] : card.earn === 'purple' ? [c('--amethyst'), '#e9d8ff', c('--up')] : [c('--up'), c('--emerald'), '#ffffff'] }));
      }
    };
    // Small stories arrive silently; only big news makes a sound (the same one whether it is good or bad).
    match.onHeadlines = (hs) => { if (hs.some(isBig)) emitAudio('wire.big'); };
    return () => { match.player.account.onTradeCompleted = undefined; match.onHeadlines = undefined; };
  }, [match, notify, pushMoment]);

  // Match clock: drives NULL Core and re-renders when the market or timer changes.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastRender = 0;
    let lastPersist = 0;
    let lastTick = match.market.tickIndex;
    let lastCountdown = -1;
    const loop = (now: number) => {
      const dt = Math.min(1000, now - last);
      last = now;
      const prevPhase = match.phase;
      // The preparation clock waits while the walkthrough is open (no trading happens in preparation).
      if (!(tourRef.current && match.phase === 'prep') && !pausedRef.current) match.update(dt);
      if (prevPhase === 'prep' && match.phase === 'live') emitAudio('match.live.start');
      if (match.inFinalPhase && !finalAnnounced.current) { finalAnnounced.current = true; emitAudio('match.final_minute'); }
      if (match.phase === 'live') {
        const secs = Math.ceil(match.liveRemainingMs / 1000);
        if (secs <= 10 && secs >= 1 && secs !== lastCountdown) { lastCountdown = secs; emitAudio('match.countdown'); }
      }
      if (match.market.tickIndex !== lastTick || now - lastRender > 250) {
        lastTick = match.market.tickIndex;
        lastRender = now;
        setVersion((v) => v + 1);
      }
      if (match.phase === 'live' && now - lastPersist > 2000) { lastPersist = now; props.onPersist(); }
      if (match.phase === 'settled') {
        emitAudio('match.end');
        setSettling(true);
        setTimeout(props.onSettled, props.reducedMotion ? 300 : 1600);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    emitAudio('match.prep.start');
    return () => cancelAnimationFrame(raf);
  }, [match]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = match.market;
  const acct = match.player.account;

  // Every fill sends a token across the screen: cash into the coin on a buy, the proceeds back to your money on a sell.
  const seenFills = useRef(acct.fills.length);
  useEffect(() => {
    const news = acct.fills.slice(seenFills.current);
    seenFills.current = acct.fills.length;
    for (const s of new Set(news.filter(isEntry).map((f) => f.symbol))) fitExits(match, s);
    if (!news.length || props.reducedMotion) return;
    const q = (sel: string) => document.querySelector(`.match ${sel}`);
    const byHand = performance.now() - sentAt.current < 1500;
    // One token per coin and side, and never more than three at once (an Autopilot can fill several orders in one tick).
    const groups = new Map<string, { symbol: string; buy: boolean; value: number }>();
    for (const f of news) {
      if (f.reason === 'settlement') continue;
      const k = `${f.symbol}:${f.side}`;
      const g = groups.get(k) ?? { symbol: f.symbol, buy: isEntry(f), value: 0 };
      g.value += f.cash ?? f.quantity * f.price;
      groups.set(k, g);
    }
    for (const g of [...groups.values()].slice(-3)) {
      const card = q(`[data-card="${g.symbol}"] .pc-top > :first-child`) ?? q(`[data-card="${g.symbol}"]`) ?? q('[data-tab="positions"]');
      const desk = byHand ? q('[data-testid=submit-order]') : q('[data-chart-live]');
      const money = q('[data-money]');
      if (g.buy && byHand) sparks(desk, 'var(--buy)', Math.round(22 + 50 * sentPower.current), 60 + 130 * sentPower.current);
      if (g.buy) flyToken(desk, card, `${usd(g.value, 0)} ${g.symbol}`, 'buy');
      else flyToken(card, money, `${usd(g.value, 0)} cash`, 'sell', () => pulse(money, 'up'));
    }
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trading opens: say so once.
  const phaseWas = useRef(match.phase);
  useEffect(() => {
    if (phaseWas.current === 'prep' && match.phase === 'live') pushMoment({ kind: 'open', title: 'Trading is open', sub: personal ? 'Take your time' : match.config.knockout ? 'Last place is knocked out every minute' : 'Best return when the clock runs out wins', tone: 'up', icon: '▶' });
    phaseWas.current = match.phase;
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape opens the in-game menu (whether or not trading shortcuts are on). The walkthrough, the chart menu,
  // the shortcut help and the coin search take Escape first; the menu itself closes on Escape (GameMenu).
  overlaysRef.current = { chartMenu, help };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || menuRef.current || tourRef.current || settling) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      if (overlaysRef.current.chartMenu || overlaysRef.current.help) return;
      e.preventDefault();
      setMenu(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settling]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts (see fx.tsx SHORTCUTS). Ignored while typing, except Enter/Escape handled by fields.
  const kb = useRef({ symbol, list: [] as string[] });
  const quick = useRef<CardActions & { all: () => void }>({ onShare: () => {}, onFlip: () => {}, onTrail: () => {}, all: () => {} });
  useEffect(() => {
    if (!prefs.shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
      if (tourRef.current) return;
      if (e.key === 'Escape') {
        if (chartMenu) { setChartMenu(false); return; }
        if (help) { setHelp(false); return; }
        if (el === searchRef.current) { setSearch(''); searchRef.current?.blur(); }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const cur = kb.current;
      const go = (fn: () => void) => { e.preventDefault(); fn(); };
      if (e.key === '?') go(() => setHelp((h) => !h));
      else if (e.key === ' ' && personal) go(() => setPaused((p) => !p));
      else if (k === 'b') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'buy' })));
      else if (k === 's') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'sell' })));
      else if (e.key === 'Enter') go(() => !e.repeat && setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'submit' })));
      else if (k === 'q' || k === 'w' || k === 'e') go(() => setCmd((c) => ({ n: (c?.n ?? 0) + 1, action: 'portion', f: { q: 0.25, w: 0.5, e: 1 }[k] })));
      else if (k === 'x') go(() => { if (e.repeat) return; if (e.shiftKey) quick.current.all(); else quick.current.onShare(cur.symbol, 1); });
      else if (k === 'h') go(() => { if (!e.repeat) quick.current.onShare(cur.symbol, 0.5); });
      else if (k === 'r' && match.rules.short) go(() => { if (!e.repeat) quick.current.onFlip(cur.symbol); });
      else if (k === 'f') go(() => setWatch((w) => (w.includes(cur.symbol) ? w.filter((x) => x !== cur.symbol) : [...w, cur.symbol])));
      else if (k === 'c') go(() => setChartStyle(chartStyleRef.current === 'candles' ? 'line' : 'candles'));
      else if (k === 't' && emotes.on) go(() => setEmoteTray(true));
      else if (k === '/') go(() => searchRef.current?.focus());
      else if (k === '1' || k === '2' || k === '3') go(() => setTf({ '1': 60, '2': 300, '3': 900 }[k]));
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') go(() => {
        const L = cur.list;
        if (!L.length) return;
        const i = L.indexOf(cur.symbol);
        const n = e.key === 'ArrowDown' ? (i + 1) % L.length : (i - 1 + L.length) % L.length;
        setSymbol(L[i < 0 ? 0 : n]);
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prefs.shortcuts, help, chartMenu, match, notify]); // eslint-disable-line react-hooks/exhaustive-deps
  const chartStyleRef = useRef(chartStyle);
  chartStyleRef.current = chartStyle;
  const equity = acct.equity();
  const nowEarning = new Map<string, Earn>();
  for (const p of acct.openPositions()) nowEarning.set(p.symbol, earnOf(plainReturn(acct.pnlOf(p) / p.costBasis, p.boost), earning.current.get(p.symbol)));
  earning.current = nowEarning;
  const climb = useMemo<Climb | null>(() => {
    const p = acct.position(symbol);
    const from = openedAt(acct.fills, symbol);
    if (p && from !== null) {
      const pnl = acct.pnlOf(p);
      return { id: `${symbol}:${from}`, from, avg: acct.breakEvenPrice(p), pnl, ret: pnl / p.costBasis, earn: earning.current.get(symbol) ?? 'even', ended: false, tag: positionTag(p) };
    }
    const s = [...sold].reverse().find((x) => x.symbol === symbol);
    return s && s.from !== null ? { id: `${symbol}:${s.from}`, from: s.from, avg: s.avg, pnl: s.pnl, ret: s.ret, earn: s.earn, ended: true, tag: s.tag, rarity: s.rarity } : null;
  }, [version, symbol, sold]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another coin on the chart ends it: the trail belongs to the line it was earned on.
  useEffect(() => setAward((a) => (a && a.symbol !== symbol ? null : a)), [symbol]);
  const playing = award && award.symbol === symbol && (!hit || awardSeen.current === award.id) ? award : null;
  if (playing) awardSeen.current = playing.id;
  const ret = equity / acct.startingCapital - 1;
  const fmt = FORMATS[match.setup.format];

  // Live standings (placement by current return). Re-ranked at most every 0.75 s so the slide animation stays readable.
  const standings = useMemo(() => {
    const rows = boardOrder(match).map((c) => ({ c, r: c.account.equity() / c.account.startingCapital - 1 })); // the knocked out and players who left finish last
    const last = match.phase === 'live' ? onTheLine(match)?.id : undefined;
    const extra = (id: string) => ({ badge: match.bounty?.holder === id && match.bounty.level ? <BountyStar level={match.bounty.level} size={18} /> : match.bounty?.rivals?.some((r) => r.on === id) ? <HuntBadge kind="rival" size={16} /> : undefined, state: match.isOut(id) ? 'out' as const : last === id ? 'last' as const : undefined });
    const teams = Array.from({ length: match.mode === 'personal' ? 1 : match.mode === 'boss' ? new Set(match.competitors.map((c) => c.teamId)).size : fmt.teams }, (_, t) => {
      const mem = rows.filter((x) => x.c.teamId === t);
      return { t, name: match.teamName(t), r: mem.reduce((s, x) => s + x.r, 0) / mem.length, members: mem };
    }).sort((a, b) => b.r - a.r || a.t - b.t);
    const lbRows = fmt.teamSize === 1
      ? rows.map((x) => ({ id: x.c.id, name: x.c.name, r: x.r, isPlayer: x.c.isPlayer, avatar: avatarOf(x.c), tag: hasLeft(x.c) ? 'Left' : match.isOut(x.c.id) ? 'Out' : x.c.isBot ? 'Bot' : undefined, ...extra(x.c.id) }))
      : teams.flatMap((t) => [
          { id: `team-${t.t}`, name: t.name, r: t.r, isPlayer: t.t === 0 },
          ...(t.t === 0 ? t.members.map((x) => ({ id: x.c.id, name: x.c.name, r: x.r, isPlayer: x.c.isPlayer, avatar: avatarOf(x.c), tag: hasLeft(x.c) ? 'Left' : x.c.isBot && !x.c.isPlayer ? 'Sim' : undefined, sub: true, ...extra(x.c.id) })) : []),
        ]);
    return { rows, teams, lbRows, place: rows.findIndex((x) => x.c.isPlayer) + 1, teamPlace: teams.findIndex((x) => x.t === 0) + 1 };
  }, [Math.floor(match.liveElapsedMs / 750), match.phase, match.outs.length, match.bounty?.level, match.bounty?.holder, match.bounty?.rivals?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter on static asset fields first so stats are only computed for rows that can be shown,
  // and recompute only when the market tick changes (not on every 250 ms timer render).
  // New high, rank changes and close finishes (live only).
  const peakRef = useRef({ equity: acct.startingCapital, announced: acct.startingCapital });
  useEffect(() => {
    if (match.phase !== 'live') return;
    const eq = acct.equity();
    const pk = peakRef.current;
    if (eq > pk.equity) pk.equity = eq;
    if (eq > acct.startingCapital * 1.004 && eq > pk.announced * 1.004 && eq >= pk.equity) {
      if (pushMoment({ kind: 'high', title: 'New high!', sub: `${usd(eq)} · ${upDown(eq / acct.startingCapital - 1)}`, tone: 'gold', icon: '▲' }, 9000)) { pk.announced = eq; emitAudio('moment.high'); }
    }
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  useKnockouts(match, (title, sub) => pushMoment({ kind: 'knock', title, sub, tone: match.isOut(match.player.id) ? 'info' : 'up', icon: '✕' }));
  const lastPlace = useRef<number | null>(null);
  const ledOnce = useRef(false);
  useEffect(() => {
    if (personal || match.phase !== 'live' || match.liveElapsedMs < 4000) { lastPlace.current = standings.place; return; }
    const prev = lastPlace.current;
    lastPlace.current = standings.place;
    if (prev === null || prev === standings.place || out) return;
    if (standings.place === 1 && boldRef.current && !ledOnce.current && match.liveElapsedMs > match.config.matchSeconds * 250) { ledOnce.current = true; emitAudio('moment.lead'); setHit((h) => h ?? { id: Date.now(), look: 'lead', title: '1st place', sub: 'You have taken the lead' }); }
    else if (standings.place === 1) { emitAudio('moment.lead'); pushMoment({ kind: 'rank', title: "You're in the lead!", sub: `1st of ${match.competitors.length}`, tone: 'gold', icon: '♛' }, 5000); }
    // Every other change of places is a call-out on the leaderboard, with the name of the player (Rivalry.tsx).
  }, [standings]); // eslint-disable-line react-hooks/exhaustive-deps
  // Close finish: the gap to the player just above or below is tiny in the final minute.
  const closeRace = useMemo(() => {
    if (personal || out || !match.inFinalPhase) return null;
    const rows = standings.rows;
    const i = rows.findIndex((x) => x.c.isPlayer);
    const above = rows[i - 1], below = rows[i + 1];
    const me = rows[i]?.r ?? 0;
    const gapUp = above ? above.r - me : Infinity, gapDown = below ? me - below.r : Infinity;
    const T = 0.0015;
    if (gapUp < T && gapUp <= gapDown) return `${(gapUp * 100).toFixed(2)}% behind ${ordinal(i)}`;
    if (gapDown < T) return `${(gapDown * 100).toFixed(2)}% ahead of ${ordinal(i + 2)}`;
    return null;
  }, [standings, match.inFinalPhase]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The last 30 seconds of a match with opponents: the gap that matters most is always on screen. */
  const tense = !personal && !out && match.phase === 'live' && match.liveRemainingMs <= 30_000;
  const chase = useMemo(() => {
    if (!tense || match.competitors.length < 2) return null;
    const i = standings.rows.findIndex((x) => x.c.isPlayer);
    const me = standings.rows[i]?.r ?? 0;
    return i > 0 ? { label: `To catch ${ordinal(i)}`, gap: standings.rows[i - 1].r - me, lead: false } : { label: 'Your lead', gap: me - (standings.rows[1]?.r ?? me), lead: true };
  }, [standings, tense]); // eslint-disable-line react-hooks/exhaustive-deps
  const tenseSaid = useRef(false);
  useEffect(() => {
    if (!tense || tenseSaid.current) return;
    tenseSaid.current = true;
    pushMoment({ kind: 'close', title: 'Last 30 seconds', sub: standings.place === 1 ? 'Hold your lead' : `You are ${ordinal(standings.place)}`, tone: 'gold', icon: '◷' });
  }, [tense]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeAnnounced = useRef(false);
  useEffect(() => {
    if (closeRace && !closeAnnounced.current) { closeAnnounced.current = true; emitAudio('moment.close'); pushMoment({ kind: 'close', title: 'Close finish!', sub: closeRace, tone: 'info', icon: '⚑' }); }
  }, [closeRace]); // eslint-disable-line react-hooks/exhaustive-deps

  const assetList = useRef<HTMLDivElement>(null);
  const tickKey = m.tickIndex;
  const market = useMemo(() => {
    let assets = m.assets;
    if (search) {
      const q = search.toLowerCase();
      assets = assets.filter((a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    } else if (sort === 'watch') assets = assets.filter((a) => watch.includes(a.symbol));
    if (sector !== 'all') assets = assets.filter((a) => a.sector === sector);
    const list = assets.map((a) => ({ a, s: m.stats(a.symbol) }));
    const by: Record<SortKey, (x: (typeof list)[number]) => number> = {
      watch: (x) => -watch.indexOf(x.a.symbol), mcap: (x) => x.s.marketCap, volume: (x) => x.s.volume24h, volatility: (x) => x.s.volatility1h,
      spread: (x) => -x.s.halfSpreadBps, age: (x) => (Number.isFinite(x.a.listingAgeDays) ? -x.a.listingAgeDays : -Infinity), gainers: (x) => x.s.changeSession, losers: (x) => -x.s.changeSession,
    };
    return list.sort((x, y) => by[sort](y) - by[sort](x));
  }, [tickKey, search, sort, sector, watch]);
  kb.current = { symbol, list: market.slice(0, 120).map((x) => x.a.symbol) }; // eslint-disable-line react-hooks/exhaustive-deps

  // Rows slide when a live sort (risers, fallers) reorders them; picking another list just shows it.
  useFlip(assetList, market.slice(0, 120).map((x) => x.a.symbol).join('|'), props.reducedMotion || !!search);

  const candles = useMemo(() => m.candles(symbol, tf, 400), [version, symbol, tf]); // eslint-disable-line react-hooks/exhaustive-deps
  const tierByExit = useMemo(() => new Map(acct.trades.filter((t) => t.symbol === symbol).map((t) => [t.closedTime, classifyTrade(t)])), [version, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => markersFromFills(acct.fills, symbol, tierByExit), [version, symbol, tierByExit]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Other players' trades on this coin, shown a few seconds late so nobody can copy them. The latest few only. */
  const feed = useRef(new TradeFeed());
  const rivalMarks = useMemo<RivalMark[]>(() => {
    if (!match.seenTrades) feed.current.release(match.competitors, m.now, match.config.acceleration);
    const seen = match.seenTrades ?? feed.current.shown, count = new Map<string, number>();
    const out: RivalMark[] = [];
    for (let i = seen.length - 1; i >= 0 && out.length < 6; i--) {
      const t = seen[i], n = count.get(t.by) ?? 0, c = t.symbol === symbol && t.by !== match.player.id && n < 2 && match.competitors.find((x) => x.id === t.by);
      if (c) { count.set(t.by, n + 1); out.push({ id: t.id, name: c.name, avatar: avatarOf(c), time: t.time, price: t.price, buy: t.buy }); }
    }
    return out;
  }, [version, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const headlines = m.headlines();
  const symbolHeadlines = useMemo(() => headlines.filter((h) => h.symbols.includes(symbol)), [headlines.length, symbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const intel = useMemo(() => (bottomTab === 'intel' && mode !== 'focus' ? observe(match, symbol) : []), [Math.floor(version / 8), bottomTab, symbol, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = m.stats(symbol);
  const handsOn = !watching && !out && match.phase === 'live';
  const exits = useMemo<ChartExits | null>(() => {
    const p = handsOn ? acct.position(symbol) : undefined;
    if (!p) return null;
    const said = (r: Outcome) => { told(r, true, 'order.submitted'); setVersion((v) => v + 1); };
    return {
      id: `${symbol}:${openedAt(acct.fills, symbol)}`, target: exitOf(match, symbol, 'target')?.triggerPrice ?? null, stop: exitOf(match, symbol, 'stop')?.triggerPrice ?? null,
      paid: acct.breakEvenPrice(p), now: acct.closePrice(p), wipe: acct.wipePrice(p), short: !!p.short,
      resultAt: (px) => resultAt(p, px, match.config.execution.takerFeeRate),
      onSet: (kind, px) => said(setExit(match, symbol, kind, px)), onClear: (kind) => said(clearExit(match, symbol, kind)),
    };
  }, [version, symbol, handsOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const levels = useMemo<ChartLevel[]>(() => {
    const out: ChartLevel[] = [];
    const p = acct.position(symbol);
    if (p) {
      const avg = acct.breakEvenPrice(p), wipe = acct.wipePrice(p);
      out.push({ price: avg, kind: 'avg', label: `AVG ${fmtPrice(avg)} ${signedPct(acct.closePrice(p) / avg - 1)}` });
      if (wipe !== null) out.push({ price: wipe, kind: 'stop', label: `WIPED OUT ${fmtPrice(wipe)}` });
    }
    // The target and stop you can move by hand draw themselves (ExitGrips).
    const byHand = handsOn ? [exitOf(match, symbol, 'target')?.id, exitOf(match, symbol, 'stop')?.id] : [];
    for (const o of acct.openOrders()) {
      if (o.symbol !== symbol || byHand.includes(o.id)) continue;
      if (o.type === 'stop_loss') out.push({ price: o.triggerPrice!, kind: 'stop', label: `SL ${fmtPrice(o.triggerPrice!)}` });
      else if (o.type === 'trailing_stop') out.push({ price: o.triggerPrice!, kind: 'stop', label: `TRAIL ${fmtPrice(o.triggerPrice!)}` });
      else if (o.type === 'take_profit') out.push({ price: o.triggerPrice!, kind: 'target', label: `TP ${fmtPrice(o.triggerPrice!)}` });
      else if (o.type === 'limit') out.push({ price: o.limitPrice!, kind: 'limit', label: `${o.side === 'buy' ? 'BUY' : 'SELL'} LMT ${fmtPrice(o.limitPrice!)}` });
    }
    return out;
  }, [version, symbol, handsOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const asset = m.assets.find((a) => a.symbol === symbol)!;
  /** The highest and lowest price of the candles on the chart. */
  const range = useMemo(() => candles.reduce((r, c) => ({ hi: Math.max(r.hi, c.high), lo: Math.min(r.lo, c.low) }), { hi: -Infinity, lo: Infinity }), [candles]);

  const timer = match.phase === 'prep' ? match.prepRemainingMs : match.liveRemainingMs;
  const historical = m.kind === 'historical';
  const capLabel = (v: number) => (v > 0 ? `${compact(v)}${historical ? ' est.' : ''}` : '—');
  const final = match.inFinalPhase;
  const critical = match.phase === 'live' && match.liveRemainingMs <= 10_000;
  const progress = match.phase === 'prep' ? 1 - match.prepRemainingMs / (match.config.prepSeconds * 1000 || 1) : match.liveElapsedMs / (match.config.matchSeconds * 1000);

  const unrealised = acct.unrealizedPnl();
  const profit = equity - acct.startingCapital;
  const newsNew = headlines.slice(newsSeen).filter(isBig).length;
  useEffect(() => { if (bottomTab === 'news') setNewsSeen(headlines.length); }, [bottomTab, headlines.length]);
  const [flashNews, setFlashNews] = useState<string | null>(null);
  const flashCount = useRef(headlines.length);
  useEffect(() => {
    // 0.3.39: only big news interrupts. If a new story and an old one's recap land together, the new story wins.
    const added = headlines.slice(flashCount.current).filter(isBig);
    const h = [...added].reverse().find((x) => x.major === 'live') ?? added[added.length - 1];
    if (h) {
      setFlashNews(h.id);
      window.setTimeout(() => setFlashNews((x) => (x === h.id ? null : x)), h.major === 'live' ? 8000 : 6000);
    }
    flashCount.current = headlines.length;
  }, [headlines.length]); // eslint-disable-line react-hooks/exhaustive-deps
  /** How far the news banner reaches into the chart. A long story takes two lines in a small window. */
  const [newsH, setNewsH] = useState(84), newsAt = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = newsAt.current?.firstElementChild as HTMLElement | null; if (!el) return; const size = () => setNewsH(el.offsetTop + el.offsetHeight + 4), ro = new ResizeObserver(size); size(); ro.observe(el); return () => ro.disconnect(); }, [flashNews]);
  const flashHeadline = flashNews ? headlines.find((h) => h.id === flashNews) ?? null : null;
  // One-tap trades. A finished trade announces itself, so only the rest needs a message.
  const told = (r: Outcome, quiet = false, sound: 'order.filled' | 'order.submitted' = 'order.filled') => { emitAudio(r.ok ? sound : 'order.rejected'); if (!r.ok || !quiet) notify(r.text, r.ok ? 'info' : 'error'); };
  const actions = {
    onShare: (s: string, share: number) => { const r = closeShare(match, s, share); told(r, share >= 1 && !acct.position(s)); },
    onFlip: (s: string) => told(flip(match, s)),
    onTrail: (s: string, pct: number | null) => told(setTrail(match, s, pct), false, 'order.submitted'),
    all: () => told(closeEverything(match)),
  };
  quick.current = actions;
  const showWireRight = newsDesk;
  const stories = runningStories(headlines);
  const storyOf = new Map(stories.filter((h) => h.symbols.length === 1).map((h) => [h.symbols[0], h]));
  const moveSince = (h: { tickIndex: number }, sym: string) => {
    if (!m.hasAsset(sym)) return null;
    const back = m.tickIndex - h.tickIndex + 1;
    if (back < 1 || back > 5000) return null;
    const px = m.recentPrices(sym, back);
    return px.length ? m.quote(sym).mid / px[0] - 1 : null;
  };

  const coinRow = ({ a, s }: (typeof market)[number], pinned = false) => (
    <div key={a.symbol} data-flip={pinned ? undefined : a.symbol} className={`asset-row ${a.symbol === symbol ? 'on' : ''} ${acct.position(a.symbol) ? 'held' : ''} ${storyOf.has(a.symbol) ? 'newsy' : ''}`} onClick={() => setSymbol(a.symbol)}>
      <button className={`star ${watch.includes(a.symbol) ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); setWatch((w) => (w.includes(a.symbol) ? w.filter((x) => x !== a.symbol) : [...w, a.symbol])); }} aria-label={`Toggle ${a.symbol} favourite`}>★</button>
      <Coin symbol={a.symbol} size={28} />
      <div className="asset-id"><b>{search ? <Hl text={a.symbol} q={search} /> : a.symbol}</b><span className="faint">{sort === 'mcap' ? capLabel(s.marketCap) : sort === 'volume' ? compact(s.volume24h) : sort === 'spread' ? `${(s.halfSpreadBps * 2).toFixed(1)}bp${historical ? ' est.' : ''}` : sort === 'age' ? (Number.isFinite(a.listingAgeDays) ? `${a.listingAgeDays}d` : '—') : sort === 'volatility' ? `σ ${pct(s.volatility1h, 1)}` : a.name}</span></div>
      <div className={`asset-px mono ${fmtPrice(s.price).length > 9 ? 'long' : ''}`}>{fmtPrice(s.price)}</div>
      <div className={`asset-ch mono ${s.changeSession > 0 ? 'up' : s.changeSession < 0 ? 'down' : ''}`}>{signedPct(s.changeSession)}</div>
    </div>
  );

  // What "leave" means here (see LocalMatch.forfeit): ranked and custom count as last place; Personal Trading ends the
  // session; a boss fight is lost. Online the server takes the player out and the match goes on without them (onlineLeave).
  const local = 'forfeit' in match;
  const bossName = match.mode === 'boss' ? match.setup.boss?.name ?? 'the boss' : '';
  const leaveNow = () => { if ('forfeit' in match) (match as unknown as { forfeit: () => void }).forfeit(); };
  const leave: MenuLeave = watching
    ? { label: 'Stop watching', confirmTitle: 'Stop watching?', confirmText: 'You go back to the lobby. The match carries on without you watching.', confirmLabel: 'Stop watching', onConfirm: () => props.onStopWatching?.() }
    : 'lastStanding' in match
      ? onlineLeave(match as unknown as RemoteMatch)
      : match.mode === 'personal'
        ? { label: 'End session', confirmTitle: 'End this session?', confirmText: <p>Your open orders are cancelled and your coins are sold at today's prices. The session is saved to your journal as it stands.</p>, confirmLabel: 'End session', onConfirm: leaveNow }
        : match.mode === 'boss'
          ? { label: 'Give up', confirmTitle: `Give up against ${bossName}?`, confirmText: <p>Your coins are sold at current prices and this fight counts as a loss. No trophy. Boss Battles never change your rank.</p>, confirmLabel: 'Give up', onConfirm: leaveNow }
          : match.pot
            ? { label: 'Leave match', confirmTitle: `Give up your ${usd(match.pot.stake, 0)} stake?`, confirmText: <p>Your coins are sold and you finish last. <b>You lose your {usd(match.pot.stake, 0)} stake</b>, and the money you have now stays in the pot for whoever wins. Your LP and rank do not change.</p>, confirmLabel: 'Leave and lose my stake', onConfirm: leaveNow }
          : match.mode === 'casual' || match.mode === 'standing'
            ? { label: 'Leave match', confirmTitle: 'Leave this match?', confirmText: out ? <p>You are already out, so your place and your money stay as they are. You go straight to your results.</p> : <p>Your coins are sold at current prices and you {match.mode === 'standing' ? 'are knocked out now' : 'finish last'}. Your profit or loss still goes to your Seasonal Bank. Your LP and rank do not change.</p>, confirmLabel: 'Leave match', onConfirm: leaveNow }
          : match.mode === 'custom' || match.mode === 'bots'
            ? { label: 'Leave match', confirmTitle: 'Leave this match?', confirmText: <p>Your coins are sold at current prices and you finish last. {match.mode === 'bots' ? 'Matches against bots' : 'Custom lobbies'} never change your LP or rank.</p>, confirmLabel: 'Leave match', onConfirm: leaveNow }
            : { label: 'Forfeit match', confirmTitle: 'Forfeit this ranked match?', confirmText: <><p>Your coins are sold at current prices and the match counts as a <b>defeat in last place</b>: you lose LP as if you finished last.</p><p className="faint">Want a break instead? Quit to desktop keeps the match: you can resume it next time you open NULL.</p></>, confirmLabel: 'Forfeit', onConfirm: leaveNow };
  const resumable = local && (match.mode === 'ranked' || match.mode === 'casual' || match.mode === 'standing' || match.mode === 'winner' || match.mode === 'personal' || match.mode === 'bots') && !match.setup.universe;
  const quitNote = !local
    ? (watching ? 'NULL will close.' : 'NULL will close. Your seat is kept until the match ends: open NULL again to rejoin.')
    : resumable ? 'NULL will close. This match is saved: next time you open NULL you can resume it where you left off.' : `NULL will close. This ${match.mode === 'boss' ? 'boss fight' : 'match'} can't be resumed and will be lost.`;

  /** The top three wear their cup beside the place. Not in teams, where the place shown is your own and the team's is what counts. */
  const cup = fmt.teamSize > 1 ? undefined : (['trophy', 'silver-cup', 'bronze-cup'] as const)[standings.place - 1];

  return (
    <div className={`match mode-${mode} ${final ? 'final' : ''} ${critical ? 'critical' : ''} ${tense ? 'tense' : ''} ${streak >= 2 ? `streaking earn-${streakEarn(streak)}` : ''} ${personal ? 'personal' : ''}`} data-testid="match-screen">
      {menu && props.settings && props.setSettings && (
        <GameMenu title={match.mode === 'boss' ? bossName : match.mode === 'personal' ? 'Personal Trading' : watching ? 'Watching a match' : `${FORMATS[match.setup.format].label} match`}
          subtitle={match.phase === 'prep' ? 'Preparation' : personal ? 'Paused while the menu is open' : 'The match keeps running while the menu is open'}
          onClose={() => setMenu(false)} settings={props.settings} setSettings={props.setSettings}
          displayMode={mode} setDisplayMode={props.setMode} onHowToPlay={() => setTour(true)} leave={leave} quitNote={quitNote} />
      )}
      <header className="m-top">
        <div className="m-brand"><NullMark size={26} /><div className="m-tags">
          {historical
            ? <><span className="tag hist" data-testid="market-kind" title={`Genuine historical prices and volumes: ${m.provenance.kind === 'historical' ? m.provenance.attribution : ''}. The date is hidden until the match ends.`}>Historical market</span>
                {mode === 'advanced' && <span className="tag est" title="Spreads, depth, slippage and fills are estimated from genuine volume and volatility. Binance Public Data contains no historical order book.">Estimated fills</span>}</>
            : <span className="tag sim" data-testid="market-kind" title="Prices and news are generated by a deterministic simulator, not historical market data">Practice market</span>}
          {match.twist && <TwistBadge twist={match.twist} />}
        </div></div>
        <div className={`m-timer ${match.phase}`} data-testid="match-timer" data-tour="timer">
          <div className="m-timer-txt">
            <span className="caps">{match.phase === 'prep' ? (tour ? 'Preparation · paused' : 'Preparation') : final ? 'Final minute' : 'Time left'}</span>
            <span className="mono t" key={critical || tense ? Math.ceil(timer / 1000) : 'n'}>{clock(timer)}</span>
          </div>
          <span className="m-progress" aria-hidden><i style={{ width: `${Math.min(100, progress * 100)}%` }} /></span>
          {match.phase === 'prep' && <button className="btn small primary" onClick={() => match.skipPrep()}>Ready</button>}
        </div>
        <div className="m-score" data-tour="money">
          <span className="m-me" aria-hidden><Avatar code={avatarOf(match.player)} size={52} /></span>
          <div className="m-stat big"><span className="caps"><Term k="equity" side="bottom">{watching ? 'Their money' : 'Your money'}</Term></span><span data-money><RollNum value={equity} format={usd} disabled={props.reducedMotion} className="mono" /></span></div>
          <div className="m-stat big"><span className="caps"><Term k="return" side="bottom">Profit</Term></span>
            <span className={`mono ${ret > 0 ? 'up' : ret < 0 ? 'down' : ''}`}><RollNum value={ret} format={upDown} disabled={props.reducedMotion} /> <RollNum value={profit} format={signedUsd} disabled={props.reducedMotion} className="m-sub" /></span></div>
          {boss && match.competitors.length === 1
            ? <div className="m-stat big" style={{ ['--bc' as string]: boss.color }}><span className="caps">Boss Battle</span><span className="m-boss">{boss.name} <span className="m-sub">no LP</span></span></div>
            : personal
            ? <div className="m-stat big"><span className="caps">Mode</span><span className="m-personal">Personal Trading <span className="m-sub">no LP</span></span></div>
            : <div className={`m-stat big ${closeRace ? 'close-race' : ''}`} data-place><span className="caps"><Term k="placement" side="bottom">{watching ? 'Their place' : 'Your place'}</Term></span>
              <span className="mono">{!watching && cup && <Emblem id={cup} />}{ordinal(standings.place)} <span className="m-sub"><span className={fmt.teamSize > 1 ? 'm-of' : undefined}>of {match.competitors.length}{fmt.teamSize > 1 ? ' · ' : ''}</span>{fmt.teamSize > 1 ? `team ${ordinal(standings.teamPlace)}` : ''}</span></span>
              {closeRace && !chase && <span className="close-tag">{closeRace}</span>}</div>}
          {!watching && <KnockoutStat match={match} />}
          {!watching && <PotStat match={match} />}
          {chase && !match.config.knockout && !match.pot && <div className={`m-stat big chase ${chase.lead ? 'lead' : ''}`} data-testid="chase"><span className="caps">{chase.label}</span><span className="mono"><RollNum value={chase.gap} format={(v) => pct(v, 2)} disabled={props.reducedMotion} /></span></div>}
          {streak >= 2 && <div className="streak earn-text" key={streak} data-testid="streak" title="Winning trades in a row. Just for show: it never changes your profit.">
            <b className="mono">×{streak}</b><span><em>Win streak</em><i aria-hidden>{[1, 2, 3, 4, 5].map((n) => <u key={n} className={n <= streak ? 'on' : ''} />)}</i></span></div>}
          {streak < 2 && streakLost > 0 && <div className="streak lost" aria-hidden><b className="mono">×{streakLost}</b><span><em>Streak over</em></span></div>}
          {mode === 'advanced' && <>
            <div className="m-stat"><span className="caps"><Term k="cash" side="bottom">Cash</Term></span><span className="mono">{usd(acct.cash)}</span></div>
            <div className="m-stat"><span className="caps"><Term k="fee" side="bottom">Fees</Term> + <Term k="slippage" side="bottom">slippage</Term></span><span className="mono">{usd(acct.feesPaid + acct.slippagePaid)}</span></div>
            <div className="m-stat"><span className="caps">Market time{historical ? ' (UTC)' : ''}</span><span className="mono">{simTime(m.now)} <span className="faint">{match.config.acceleration}×{historical ? ' · date hidden' : ''}</span>{match.config.acceleration >= 48 && match.config.matchSeconds === 300 && <> <span className="blitz-pill" title="Blitz: 4 hours of market in 5 minutes">Blitz</span></>}</span></div>
          </>}
        </div>
        <div className="m-tools">
          {mode === 'advanced' && <div className="m-conn" title="Local simulation. No server connection is used."><span className="dot" /> Local</div>}
          {personal && <button className={`btn small ${paused ? 'primary' : ''}`} onClick={() => setPaused((p) => !p)} data-testid="pause" title="Pause or resume (Space)">{paused ? '▶ Resume' : '❚❚ Pause'}</button>}
          <button className="btn small ghost" onClick={() => setTour(true)} data-testid="tour-open" title="Show the walkthrough again">How to play</button>
          {props.settings && <button className="btn small ghost" onClick={() => setMenu(true)} data-testid="menu-open" title="Menu (Esc)"><Icon name="menu" /> Menu</button>}
          {prefs.shortcuts && <button className="btn small ghost m-keys" onClick={() => setHelp(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Icon name="keys" size={20} /></button>}
          <div className="seg m-modes" role="radiogroup" aria-label="Display mode" title="How much detail to show. Every mode has the same tools.">
            {(['focus', 'essential', 'advanced'] as DisplayMode[]).map((d) => <button key={d} className={mode === d ? 'on' : ''} onClick={() => props.setMode(d)}>{d === 'focus' ? 'Simple' : d === 'essential' ? 'Standard' : 'Advanced'}</button>)}
          </div>
        </div>
      </header>

      <aside className="m-left">
        <section className="panel discover" data-tour="markets">
          <div className="panel-h"><h3><Emblem id="candles" />Coins</h3><span className="faint">{m.assets.length} to choose from</span></div>
          <div className="disc-controls">
            <div className="search-box">
              <input ref={searchRef} placeholder={`Search ${m.assets.length} coins  ( / )`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search assets" data-testid="asset-search"
                onKeyDown={(e) => { if (e.key === 'Enter' && market[0]) { setSymbol(market[0].a.symbol); e.currentTarget.blur(); } }} />
              {search && <button className="search-clear" onClick={() => setSearch('')} aria-label="Clear search">×</button>}
            </div>
            <div className="disc-row">
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
                <option value="watch">★ Favourites ({watch.length})</option><option value="mcap">Biggest (market cap)</option><option value="volume">Most traded</option>
                <option value="volatility">Most jumpy (volatility)</option><option value="spread">Cheapest to trade (spread)</option><option value="age">Newest listings</option>
                <option value="gainers">Biggest risers</option><option value="losers">Biggest fallers</option>
              </select>
              {mode === 'advanced' && (
                <select value={sector} onChange={(e) => setSector(e.target.value as Sector | 'all')} aria-label="Sector">
                  <option value="all">All sectors</option>
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="asset-list" ref={assetList}>
            {!search && storyOf.size > 0 && <div className="in-news"><span className="in-news-h">In the news</span>{[...storyOf.keys()].filter((x) => m.hasAsset(x)).map((x) => coinRow({ a: m.assets.find((y) => y.symbol === x)!, s: m.stats(x) }, true))}</div>}
            {market.slice(0, 120).map((x) => coinRow(x))}
            {market.length === 0 && <div className="faint pad">{search ? `No coins match “${search}”.` : sort === 'watch' ? 'No favourites yet. Star a coin (or press F) to pin it here.' : 'No coins match.'}</div>}
            {market.length > 120 && <div className="faint pad small-note">Showing 120 of {market.length}. Search to narrow.</div>}
          </div>
        </section>
        {boss && <BossGoal match={match} />}
        <BountyShow match={match} bold={!!props.bold && !props.reducedMotion} />
        <HuntBar match={match} />
        <BountyBar match={match} />
        {!personal && !(boss && match.competitors.length === 1) && (
          <section className={`panel standings ${mode === 'focus' ? 'slim' : ''}`} data-tour="leaderboard">
            <div className="panel-h"><h3><Emblem id="trophy" />{mode === 'focus' ? 'Rivals' : fmt.teamSize === 1 ? 'Leaderboard' : 'Teams'}</h3>{emotes.on && match.phase !== 'settled' ? <EmoteButton emotes={emotes} open={emoteTray} setOpen={setEmoteTray} hint={prefs.shortcuts ? 'T' : undefined} /> : <span className="faint">by profit</span>}</div>
            <RivalStrip match={match} rivalry={rivalry} play={!props.reducedMotion} />
            {mode === 'focus'
              ? emotes.shown.length > 0 && <div className="emo-float" key={emotes.shown[emotes.shown.length - 1].key}><EmoteCard match={match} shown={emotes.shown[emotes.shown.length - 1]} play={!!props.bold && !props.reducedMotion} /></div>
              : <div className="stand-list">
                  <Leaderboard rows={standings.lbRows} reducedMotion={props.reducedMotion} onPick={watching && 'matchId' in match ? (id) => online.spectate(String(match.matchId), id) : undefined}
                    emotes={emotes.shown.map((x) => ({ key: x.key, row: standings.lbRows.some((r) => r.id === x.id) ? x.id : `team-${match.competitors.find((c) => c.id === x.id)?.teamId}`, card: <EmoteCard match={match} shown={x} size={48} play={!!props.bold && !props.reducedMotion} /> }))} />
                </div>}
          </section>
        )}
        {emoteTray && emotes.on && match.phase !== 'settled' && <EmoteTray match={match} emotes={emotes} onClose={() => setEmoteTray(false)} keys={prefs.shortcuts} play={!!props.bold && !props.reducedMotion} />}
      </aside>

      <main className="m-center panel" data-tour="chart">
        <div className="chart-bar">
          <div className="chart-sym"><Coin symbol={symbol} size={34} /><span className="chart-nm"><b>{symbol}</b><span className="faint">{asset.name}</span></span></div>
          <div className="mono chart-px">{fmtPrice(st.price)} <span className={`chg-pill ${st.changeSession > 0 ? 'up' : st.changeSession < 0 ? 'down' : ''}`}>{upDown(st.changeSession, 2)}</span></div>
          <div className="chart-tools">
            <div className="seg" aria-label="Candle size">{[60, 300, 900].map((t) => <button key={t} className={tf === t ? 'on' : ''} onClick={() => setTf(t)} title={`Each candle is ${t / 60} minute${t > 60 ? 's' : ''} (${t === 60 ? 1 : t === 300 ? 2 : 3})`}>{t / 60} min</button>)}</div>
            <div className="chart-menu-wrap">
              <button className={`btn small ${chartMenu ? 'on' : ''}`} onClick={() => setChartMenu((v) => !v)} aria-expanded={chartMenu} data-testid="chart-options">Chart options ▾</button>
              {chartMenu && (
                <div className="chart-menu panel" onMouseLeave={() => setChartMenu(false)}>
                  <div className="caps faint">Style</div>
                  <div className="seg chart-type" aria-label="Chart style">
                    <button className={chartStyle === 'candles' ? 'on' : ''} onClick={() => setChartStyle('candles')} title="Candles (C)">Candles</button>
                    <button className={chartStyle === 'line' ? 'on' : ''} onClick={() => setChartStyle('line')} title="Line (C)">Line</button>
                  </div>
                  <div className="caps faint">Extras on the chart</div>
                  <label><input type="checkbox" checked={ind.volume} onChange={() => setInd({ ...ind, volume: !ind.volume })} /> Volume bars <span className="faint">how much was traded</span></label>
                  <label><input type="checkbox" checked={ind.ema20} onChange={() => setInd({ ...ind, ema20: !ind.ema20 })} /> EMA 20 <span className="faint">short-term average line</span></label>
                  <label><input type="checkbox" checked={ind.ema50} onChange={() => setInd({ ...ind, ema50: !ind.ema50 })} /> EMA 50 <span className="faint">longer average line</span></label>
                  <label><input type="checkbox" checked={ind.bollinger} onChange={() => setInd({ ...ind, bollinger: !ind.bollinger })} /> Bollinger bands <span className="faint">normal price range</span></label>
                </div>
              )}
            </div>
            <button className={`btn small fav-btn ${watch.includes(symbol) ? 'on' : ''}`} onClick={() => setWatch((w) => (w.includes(symbol) ? w.filter((x) => x !== symbol) : [...w, symbol]))} title="Favourite (F)">★</button>
          </div>
          {mode === 'advanced' && <div className="mono faint chart-adv"><Term k="spread">Spread</Term> {(st.halfSpreadBps * 2).toFixed(1)}bp{historical ? ' (est.)' : ''} · <Term k="volatility">σ1h</Term> {pct(st.volatility1h, 2)} · Vol {compact(st.volume24h)}{historical && st.marketCap > 0 ? ` · Cap ${capLabel(st.marketCap)}` : ''} · {asset.sector}</div>}
        </div>
        {mode === 'advanced' && <PnlTicker match={match} onSymbol={setSymbol} reducedMotion={props.reducedMotion} />}
        <div className="chart-strip">
          {!historical && stories.length > 0 && <LiveStories stories={stories} viewing={symbol} moveSince={moveSince} onSymbol={setSymbol} />}
          <dl className="coin-facts">
            <div><dt>High</dt><dd className="mono">{fmtPrice(range.hi)}</dd></div>
            <div><dt>Low</dt><dd className="mono">{fmtPrice(range.lo)}</dd></div>
            <div><dt>Last hour</dt><dd className={`mono ${st.change1h > 0 ? 'up' : st.change1h < 0 ? 'down' : ''}`}>{signedPct(st.change1h)}</dd></div>
            <div className="cf-more"><dt>Traded today</dt><dd className="mono">{compact(st.volume24h)}{historical ? ' est.' : ''}</dd></div>
            <div className="cf-more"><dt>Group</dt><dd>{asset.sector}</dd></div>
          </dl>
        </div>
        {flashHeadline && <div className="big-news-at" ref={newsAt}><BigNews headline={flashHeadline} move={flashHeadline.symbols[0] ? moveSince(flashHeadline, flashHeadline.symbols[0]) : null} viewing={symbol} held={flashHeadline.symbols.length === 1 && !!acct.position(flashHeadline.symbols[0])} onSymbol={setSymbol} onClose={() => setFlashNews(null)} /></div>}
        <CandleChart candles={candles} timeframeSec={tf} indicators={ind} markers={markers} headlines={symbolHeadlines} sessionOpen={m.sessionOpenTime} award={playing} calm={!props.bold} onAwardDone={() => setAward(null)}
          style={chartStyle} levels={levels} climb={climb} reducedMotion={props.reducedMotion} themeKey={prefs.theme} big headroom={flashHeadline ? newsH : 0} rivals={rivalMarks} me={avatarOf(match.player)} exits={exits} />
      </main>

      <aside className="m-right">
        {watching
          ? <div className="panel spectate-panel" data-testid="spectate-panel"><span className="caps faint">Watching</span><b className="race-who"><Avatar code={avatarOf(match.player)} size={40} />{match.player.name}</b><p className="dim">You are watching this match live. Orders are off. The positions and fills shown are {match.player.name}&apos;s. Click anyone on the leaderboard to follow them instead.</p></div>
          : out ? <div className="panel spectate-panel"><span className="caps faint">You are out</span><b>{ordinal(standings.place)} place</b><p className="dim">Your trades are closed and your money is locked in. The rest play on until one is left.</p></div>
          : <OrderEntry match={match} symbol={symbol} version={version} notify={notify} command={cmd} onSent={(power) => { sentAt.current = performance.now(); sentPower.current = power; }} reducedMotion={props.reducedMotion} advanced={advanced} setAdvanced={setAdvanced} />}
        {ap && !out && <AutopilotCard match={ap} onOpen={() => setBottomTab('autopilot')} />}
        {showWireRight && <NewsDesk headlines={headlines} running={stories} now={m.now} acceleration={match.config.acceleration} viewing={symbol} held={(s) => !!acct.position(s)} historical={historical} moveSince={moveSince} candles={(s) => m.candles(s, 60, 400)} onSymbol={setSymbol} />}
      </aside>

      <section className="m-bottom panel" data-tour="positions">
        <div className="tabs">
          <button data-tab="positions" className={bottomTab === 'positions' ? 'on' : ''} onClick={() => setBottomTab('positions')}>{watching ? `${match.player.name}'s coins` : 'Your coins'} <span className="tab-n">{acct.openPositions().length}</span></button>
          <button className={bottomTab === 'orders' ? 'on' : ''} onClick={() => setBottomTab('orders')}>Waiting orders <span className="tab-n">{acct.openOrders().length}</span></button>
          <button className={bottomTab === 'history' ? 'on' : ''} onClick={() => setBottomTab('history')}>Finished trades <span className="tab-n">{acct.trades.length}</span></button>
          {!showWireRight && <button className={bottomTab === 'news' ? 'on' : ''} onClick={() => setBottomTab('news')} data-testid="news-tab">News {newsNew > 0 && bottomTab !== 'news' ? <span className="tab-n new">{newsNew} new</span> : <span className="tab-n">{headlines.length}</span>}</button>}
          {mode !== 'focus' && <button className={bottomTab === 'intel' ? 'on' : ''} onClick={() => setBottomTab('intel')}>Insights</button>}
          {ap && <button className={bottomTab === 'autopilot' ? 'on' : ''} onClick={() => setBottomTab('autopilot')} data-testid="autopilot-tab">Autopilot {ap.autopilot && <span className="tab-n new">on</span>}</button>}
          {!watching && match.phase === 'live' && acct.openPositions().length > 0 && <button className="btn small tabs-all" onClick={actions.all} title="Close every open trade now (Shift + X)" data-testid="close-everything">Sell <span className="long">everything</span><span className="short">all</span></button>}
          <span className="tabs-meta mono faint">
            <Term k="unrealised">On coins you hold</Term> <span className={unrealised > 0 ? 'up' : unrealised < 0 ? 'down' : ''}>{signedUsd(unrealised)}</span> · <Term k="realised">Locked in</Term> <span className={acct.realizedPnl > 0 ? 'up' : acct.realizedPnl < 0 ? 'down' : ''}>{signedUsd(acct.realizedPnl)}</span>{mode === 'advanced' ? ` · Reserved ${usd(acct.reserved)}` : ''}
          </span>
        </div>
        <div className="tab-body" key={bottomTab}>
          {bottomTab === 'positions' && (
            <PositionCards match={match} symbol={symbol} sold={sold} earning={earning.current} watching={watching} reducedMotion={props.reducedMotion} onPick={setSymbol} actions={actions} />
          )}
          {bottomTab === 'orders' && acct.openOrders().length === 0 && <Empty icon="target" title="No waiting orders">Open Advanced options in the trade panel to buy at your own price, or to set a stop-loss or take profit. They wait here until the price gets there.</Empty>}
          {bottomTab === 'orders' && acct.openOrders().length > 0 && (
            <table className="grid">
              <thead><tr><th>Coin</th><th>Kind</th><th>Side</th><th>Amount</th><th>Filled</th><th>Price</th><th>Status</th><th /></tr></thead>
              <tbody>
                {acct.openOrders().map((o) => (
                  <tr key={o.id}>
                    <td><span className="cell-coin"><Coin symbol={o.symbol} size={22} /><b>{o.symbol}</b></span></td><td>{ORDER_NAME[o.type]}{o.trailPct ? ` ${+(o.trailPct * 100).toFixed(1)}%` : ''}{o.triggered ? ' (triggered)' : ''}</td><td>{o.side === 'buy' ? 'Buy' : 'Sell'}</td><td className="mono">{fmtQty(o.quantity)}</td>
                    <td className="mono">{fmtQty(o.filledQty)}</td><td className="mono">{fmtPrice(o.limitPrice ?? o.triggerPrice ?? 0)}</td><td>{o.status.replace('_', ' ')}</td>
                    <td><button className="btn small" onClick={() => { if (match.cancelOrder(o.id)) { emitAudio('order.cancelled'); notify('Order cancelled.'); } }}>Cancel</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {bottomTab === 'history' && acct.trades.length === 0 && <Empty icon="chart" title="No finished trades yet">Close a trade and its result is listed here, best and worst alike.</Empty>}
          {bottomTab === 'history' && acct.trades.length > 0 && (
            <table className="grid">
              <thead><tr><th>Coin</th><th>Opened</th><th>Closed</th><th>Closed at</th><th><Term k="fee">Fees</Term></th><th>Result</th>{mode === 'advanced' && <th><Term k="drawdown">Max adverse</Term></th>}<th>How it closed</th></tr></thead>
              <tbody>
                {[...acct.trades].reverse().map((t) => {
                  const tier = classifyTrade(t);
                  return (
                    <tr key={t.id}>
                      <td><span className="cell-coin"><Coin symbol={t.symbol} size={22} /><b>{t.symbol}</b> <span className="faint">{positionTag(t)}</span><span className={`tier-dot tier-${tier}`} /></span></td><td className="mono">{simTime(t.openedTime)}</td><td className="mono">{simTime(t.closedTime)}</td>
                      <td className="mono">{fmtPrice(t.avgExitPrice)}</td><td className="mono">{usd(t.fees)}</td>
                      <td className={`mono ${t.netPnl > 0 ? 'up' : t.netPnl < 0 ? 'down' : ''}`}>{signedUsd(t.netPnl)} ({positionTag(t) ? signedPct(t.netReturn, 1) : upDown(t.netReturn, 1)})</td>
                      {mode === 'advanced' && <td className="mono">{pct(t.maxAdverse)}</td>}<td>{CLOSED_BY[t.closedBy]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {bottomTab === 'news' && !showWireRight && <MarketWire headlines={headlines} compact={false} onSymbol={setSymbol} historical={historical} moveSince={moveSince} />}
          {bottomTab === 'autopilot' && ap && <AutopilotPanel match={ap} strategies={props.strategies} />}
          {bottomTab === 'intel' && mode !== 'focus' && (
            <div className="intel">
              {intel.map((o) => (
                <div key={o.dept} className="intel-card">
                  <div className="intel-h"><b>{o.dept}</b><span className="faint">{o.role}</span></div>
                  <div>{o.title}</div>
                  <div className="faint">{o.evidence}</div>
                  <div className="faint intel-ex">{o.explanation}</div>
                </div>
              ))}
              {mode === 'advanced' && (
                <div className="intel-card unavailable-depts">
                  <div className="intel-h"><b>Not in this build</b></div>
                  <div className="faint">{DEPARTMENTS.filter((d) => !d.implemented).map((d) => d.dept).join(' · ')}</div>
                </div>
              )}
              <div className="faint intel-note">Observations use only information available at this moment of the session. They are not predictions.</div>
            </div>
          )}
        </div>
      </section>

      <Confetti fire={confetti.n} colors={confetti.colors} />
      {hit && <BigHit key={hit.id} hit={hit} onDone={() => setHit(null)} />}
      {!watching && <OutCard match={match} bold={!!props.bold && !props.reducedMotion} onResults={() => leave.onConfirm()} />}
      <MomentLayer moments={moments} reducedMotion={props.reducedMotion} />
      {paused && !menu && <div className="pause-overlay" onClick={() => setPaused(false)} data-testid="paused"><div><h2>Paused</h2><p className="dim">The market is frozen. Press Space or click to resume.</p></div></div>}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      {intro && match.twist && <TwistIntro match={match} twist={match.twist} calm={!props.bold || props.reducedMotion} onDone={() => setIntro(false)} />}
      {tour && !intro && !props.covered && <Walkthrough onDone={endTour} live={match.phase !== 'prep'} />}
      {critical && <div className="countdown-big mono" key={Math.ceil(timer / 1000)} aria-hidden>{Math.ceil(timer / 1000)}</div>}
      <div className="toast-stack">
        {toasts.slice(-2).map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''} ${t.kind !== 'info' && t.kind !== 'error' ? `tier-toast tier-${t.kind}` : ''}`}>{t.text}</div>)}
      </div>

      {match.phase === 'prep' && !tour && (
        <div className="prep-banner">
          <div className="prep-clock"><span>Trading opens in</span><b className="mono">{clock(match.prepRemainingMs)}</b></div>
          <div className="prep-text"><b>{match.twist ? match.twist.name : 'Look around and pick your coins'}</b><span>{match.twist ? `${match.twist.rule} ${match.twist.tip}` : 'The market is moving already. Find something you like before the bell.'}</span></div>
        </div>
      )}
      {settling && (
        <div className="settle-overlay">
          <div className="settle-box">
            <span className="settle-mark" aria-hidden />
            <h2>Match complete</h2>
            <p className="dim">Cancelling waiting orders and valuing your coins at final prices…</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Highlights the matched part of a search result. */
function Hl({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}
