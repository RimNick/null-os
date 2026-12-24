import { createRng, type Rng } from '../rng';
import { MAJOR_EVENT_RULES, type ExecutionConfig, type MarketConfig } from '../config';
import type { Asset, Sector } from './assets';
import { MULTI_SECTORS, SIM_SECTORS } from './assets';
import type { AssetStats, Candle, Headline, HeadlineKind, MajorEventType, MarketEventType, Quote, RevealedEvent } from './types';
import { headlineFor, type WireType } from './headlines';
import type { MarketSession } from './marketSession';
import type { DataProvenance } from '../data/types';
import type { MarketScenario, ScenarioBeat, ScenarioShape } from './scenario';
import { planStories, storyAt, warningHeadline, type Story, type StoryNow } from './moves';

export const SYNTHETIC_PROVENANCE: DataProvenance = { kind: 'synthetic', label: 'Synthetic practice market (simulated prices, fictional news)' };

const SECONDS_PER_YEAR = 365 * 24 * 3600;
/** Fictional session clock origin. Displayed as a simulated time of day only. */
export const SIM_SESSION_OPEN_MS = Date.UTC(2000, 0, 1, 14, 0, 0);

type Effect = {
  target: { kind: 'market' } | { kind: 'sector'; sector: Sector } | { kind: 'asset'; symbol: string };
  driftPerTick: number;
  ticksRemaining: number;
  volMult: number;
  spreadMult: number;
  depthMult: number;
  volumeMult: number;
  then?: Omit<Effect, 'then'>;
  /** Per-coin strength of the drift for market and sector effects: news moves every coin, but not by the same amount. */
  react?: Float64Array;
};

/** A Market Event in progress (private until its recap is published at endTick). */
type MajorRun = { type: MajorEventType; startTick: number; endTick: number; symbols: string[]; sectors: Sector[]; id: string };

type AssetState = {
  asset: Asset;
  idx: number;
  sectorIdx: number;
  logPrice: number;
  sigmaTick: number;
  prices: Float64Array;
  volumes: Float64Array;
  lastTickVolume: number;
  /** Each coin's own story this session (private): a slow trend of its own, its own calm and busy spells, momentum or mean reversion, and rare jumps. */
  trendZ: number;
  volState: number;
  phi: number;
  prevIdio: number;
  jumpProb: number;
};

/** Running sums for stats(): log returns over the last hour, volume over the last day. */
type Roll = { tick: number; sum: number; sum2: number; n: number; dayVol: number };
const ROLL_AFRESH_TICKS = 256;

/** How much of a coin's move it shares with the whole market and with its sector. Kept low enough that coins tell different stories. */
const MARKET_WEIGHT = { Major: 0.6, other: 0.36 };
const SECTOR_WEIGHT = 0.36;
const MIN_IDIO_VAR = 0.3;
/** Own trend: AR(1) in units of the coin's tick volatility (half-life ≈ 350 ticks). */
const TREND_PERSIST = 0.998;
const TREND_SCALE = 0.025;
/** Rare idiosyncratic jumps per tick, by liquidity tier, sized in tick sigmas. */
const JUMP_PROB: Record<number, number> = { 1: 0.0005, 2: 0.0009, 3: 0.0014, 4: 0.002, 5: 0.0028 };
const JUMP_SIGMAS = 7;

/**
 * Deterministic, step-wise simulated market session.
 *
 * Future-data protection: prices are generated one tick at a time from a seed.
 * Data for ticks beyond the current index does not exist anywhere in memory,
 * so nothing that reads this object (UI, bots, intelligence) can see the future.
 * Scheduled event effects are private state and never exposed.
 */
export class SimulatedMarketSession implements MarketSession {
  readonly kind = 'synthetic' as const;
  readonly provenance = SYNTHETIC_PROVENANCE;
  readonly sessionOpenTime = SIM_SESSION_OPEN_MS;
  readonly seed: string;
  readonly assets: Asset[];
  readonly config: MarketConfig;
  readonly execution: ExecutionConfig;
  readonly historyTicks: number;
  readonly sessionTicks: number;
  readonly totalTicks: number;
  readonly simulated = true as const;

  private states: AssetState[];
  private rolls = new Map<number, Roll>();
  private bySymbol = new Map<string, AssetState>();
  private rng: Rng;
  /** Per-coin behaviour has its own seeded stream so the shared market, event and scenario streams keep their sequences. */
  private coinRng: Rng;
  private eventRng: Rng;
  private regime = 0;
  private effects: Effect[] = [];
  private _tick = -1;
  private _headlines: Headline[] = [];
  private _events: RevealedEvent[] = [];
  private _eventTypes = new Map<string, MarketEventType>();
  private sessionOpenPrice = new Map<string, number>();
  private eventCounter = 0;
  /** 0.3.7 Market Events: scheduled live ticks (private: the schedule is never exposed) and runs awaiting their recap. */
  private majorRng: Rng;
  private majorTicks: number[] = [];
  private majorRuns: MajorRun[] = [];
  private majorTypes = new Map<string, MajorEventType>();

  /** Big moves: explosions, fake-outs, coin crashes and market waves (private plan, see moves.ts). */
  private storyRng: Rng;
  private stories: Story[] = [];
  /** What the running stories are doing on the current tick. */
  private storyNow: Array<{ story: Story; now: StoryNow }> = [];

  private readonly sectors: Sector[];
  /** Boss Battles: a scripted scenario (private schedule; players only ever see its prices and public headlines). */
  private readonly scenario?: MarketScenario;
  private scenarioRng?: Rng;
  private scenarioBeats: Array<{ tick: number; beat: ScenarioBeat }> = [];
  /** Big scenario news still waiting for its recap. */
  /** Moves and news the NULL team added to this match from the admin panel. They start on the next tick. */
  private added: ScenarioBeat[] = [];
  private scenarioRecaps: Array<{ from: number; at: number; headline: Headline; recap: { title: string; body: string } }> = [];
  constructor(seed: string, assets: Asset[], config: MarketConfig, execution: ExecutionConfig, scenario?: MarketScenario) {
    this.seed = seed;
    this.assets = assets;
    this.config = config;
    this.execution = execution;
    this.historyTicks = Math.round(config.historySeconds / config.tickSeconds);
    this.sessionTicks = Math.round(config.sessionSeconds / config.tickSeconds);
    this.totalTicks = this.historyTicks + this.sessionTicks;
    this.rng = createRng(`market:${seed}`);
    this.coinRng = createRng(`coin:${seed}`);
    this.eventRng = createRng(`events:${seed}`);
    this.majorRng = createRng(`major:${seed}`);
    this.storyRng = createRng(`stories:${seed}`);
    const ticksPerYear = SECONDS_PER_YEAR / config.tickSeconds;
    // Crypto-only universes keep the original sector list (and so the same random sequence); multi-asset ones add three.
    this.sectors = assets.some((a) => MULTI_SECTORS.includes(a.sector)) ? [...SIM_SECTORS, ...MULTI_SECTORS] : SIM_SECTORS;
    const SECTORS = this.sectors;
    this.states = assets.map((asset, idx) => {
      const s: AssetState = {
        asset,
        idx,
        sectorIdx: SECTORS.indexOf(asset.sector),
        logPrice: Math.log(asset.refPrice) + this.rng.normal() * 0.04,
        sigmaTick: (asset.annualVol * config.intradayVolBoost) / Math.sqrt(ticksPerYear),
        prices: new Float64Array(this.totalTicks + 1),
        volumes: new Float64Array(this.totalTicks + 1),
        lastTickVolume: 0,
        trendZ: this.coinRng.normal(),
        volState: this.coinRng.normal() * 0.3,
        phi: asset.assetClass ? this.coinRng.range(-0.05, 0.05) : this.coinRng.range(-0.15, 0.2),
        prevIdio: 0,
        jumpProb: asset.assetClass ? 0.0002 : JUMP_PROB[asset.tier] ?? 0.001,
      };
      this.bySymbol.set(asset.symbol, s);
      return s;
    });
    // Generate visible pre-session history (in the past relative to session open).
    for (let i = 0; i < this.historyTicks; i++) this.step();
    for (const s of this.states) this.sessionOpenPrice.set(s.asset.symbol, Math.exp(s.logPrice));
    this.scheduleMajors();
    this.stories = planStories(this.storyRng, config.bigMoves ?? 0, assets, this.historyTicks, this.sessionTicks, config.stories);
    this.scenario = scenario;
    if (scenario) this.scheduleScenario(scenario);
  }

  /** Place every beat of the scenario on a live tick (jittered by its own seeded stream, so other random sequences are untouched). */
  private scheduleScenario(sc: MarketScenario) {
    const r = (this.scenarioRng = createRng(`scenario:${sc.id}:${this.seed}`));
    let prev = 0;
    this.scenarioBeats = sc.beats
      .map((beat) => {
        const raw = beat.after !== undefined ? prev + beat.after : beat.at + (beat.jitter ? r.range(-beat.jitter, beat.jitter) : 0);
        const at = (prev = Math.min(0.98, Math.max(0, raw)));
        return { tick: this.historyTicks + Math.round(at * this.sessionTicks), beat };
      })
      .sort((a, b) => a.tick - b.tick);
  }

  /**
   * Online practice market only: play this beat from the next tick on. Fictional, like everything here; real price history has no such door.
   * A beat with no move and no change to trading is just its headline.
   */
  inject(beat: ScenarioBeat) { this.scenarioRng ??= createRng(`scenario:added:${this.seed}`); this.added.push(beat); }

  private scenarioTargets(beat: ScenarioBeat): Effect['target'][] {
    if (Array.isArray(beat.target)) {
      const all = beat.target.flatMap((tg) => this.scenarioTargets({ ...beat, target: tg }));
      return all.filter((x, i) => all.findIndex((y) => JSON.stringify(y) === JSON.stringify(x)) === i);
    }
    const r = this.scenarioRng!;
    const tg = beat.target;
    if (tg.kind === 'market') return [{ kind: 'market' }];
    if (tg.kind === 'symbol') return this.bySymbol.has(tg.symbol) ? [{ kind: 'asset', symbol: tg.symbol }] : [];
    const pool = this.states.filter((s) => !s.asset.assetClass && tg.tiers.includes(s.asset.tier) && !(tg.exclude ?? []).includes(s.asset.symbol)).map((s) => s.asset.symbol);
    const out: string[] = [];
    while (out.length < tg.count && pool.length) out.push(...pool.splice(r.int(0, pool.length - 1), 1));
    return out.map((symbol) => ({ kind: 'asset', symbol }));
  }

  private shapeEffect(target: Effect['target'], sh: ScenarioShape): Omit<Effect, 'then'> {
    const n = Math.max(1, Math.round(sh.span * this.sessionTicks));
    return { target, driftPerTick: Math.log(1 + sh.move) / n, ticksRemaining: n, volMult: sh.vol ?? 1, spreadMult: sh.spread ?? 1, depthMult: sh.depth ?? 1, volumeMult: sh.volume ?? 1 };
  }

  private spawnScenarioBeat(t: number, beat: ScenarioBeat) {
    const targets = this.scenarioTargets(beat);
    if (!targets.length) return;
    for (const target of targets) {
      const first = this.shapeEffect(target, beat);
      this.effects.push(beat.then ? { ...first, then: this.shapeEffect(target, beat.then) } : first);
    }
    const symbols = targets.flatMap((x) => (x.kind === 'asset' ? [x.symbol] : [])).concat([beat.target].flat().some((x) => x.kind === 'market') ? ['BTC', 'ETH'].filter((x) => this.bySymbol.has(x)) : []);
    if (!beat.headline) return;
    const fill = (x: string) => x.replace(/\{sym\}/g, symbols[0] ?? 'BTC').replace(/\{syms\}/g, symbols.join(', '));
    const id = `s${++this.eventCounter}`;
    const { recap } = beat.headline;
    const headline: Headline = { id: `n-${id}`, time: this.timeAt(t), tickIndex: t, kind: beat.headline.kind ?? 'markets', title: `${recap ? 'Market event · ' : ''}${fill(beat.headline.title)}`, body: fill(beat.headline.body), symbols, source: 'NULL SIM WIRE (fictional)', fictional: true, ...(recap ? { major: 'live' as const } : {}) };
    this._headlines.push(headline);
    if (recap) {
      const ticks = Math.round((beat.span + (beat.then?.span ?? 0)) * this.sessionTicks);
      this.scenarioRecaps.push({ from: Math.max(0, t - 1), at: Math.min(this.totalTicks - 1, t + Math.max(1, ticks)), headline, recap: { title: fill(recap.title), body: fill(recap.body) } });
    }
    this._events.push({ id, tickIndex: t, time: headline.time, symbols, headlineId: headline.id });
    this._eventTypes.set(id, beat.type ?? 'noise');
  }

  /** Say what became of big scenario news, using only prices up to t. */
  private recapScenario(t: number) {
    const due = this.scenarioRecaps.filter((x) => x.at === t);
    if (!due.length) return;
    this.scenarioRecaps = this.scenarioRecaps.filter((x) => x.at !== t);
    for (const { from, headline: h, recap } of due) {
      const p = this.state(h.symbols[0]).prices;
      let hi = from, lo = from;
      for (let k = from; k <= t; k++) { if (p[k] > p[hi]) hi = k; if (p[k] < p[lo]) lo = k; }
      const pct = (k: number) => { const x = p[k] / p[from] - 1; return `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(0)}%`; };
      const fill = (x: string) => x.replace(/\{move\}/g, pct(t)).replace(/\{high\}/g, pct(hi)).replace(/\{low\}/g, pct(lo));
      this._headlines.push({ ...h, id: `${h.id}-recap`, time: this.timeAt(t), tickIndex: t, title: `Recap · ${fill(recap.title)}`, body: fill(recap.body), major: 'recap' });
    }
  }

  private scheduleMajors() {
    const n = Math.max(0, Math.floor(this.config.majorEvents ?? 0));
    if (!n || this.sessionTicks < 200) return;
    const [a, b] = MAJOR_EVENT_RULES.window;
    const r = this.majorRng;
    const picks: number[] = [];
    for (let tries = 0; picks.length < n && tries < 50; tries++) {
      const f = r.range(a, b);
      if (picks.every((p) => Math.abs(p - f) >= MAJOR_EVENT_RULES.minGap)) picks.push(f);
    }
    this.majorTicks = picks.sort((x, y) => x - y).map((f) => this.historyTicks + Math.round(f * this.sessionTicks));
  }

  private spawnMajor(t: number) {
    const r = this.majorRng;
    const R = MAJOR_EVENT_RULES;
    const base = { volMult: 1, spreadMult: 1, depthMult: 1, volumeMult: 1 };
    const span = (x: [number, number]) => r.range(x[0], x[1]);
    const ticks = (x: [number, number]) => r.int(x[0], x[1]);
    const crypto = this.states.filter((s) => !s.asset.assetClass);
    const sectorsWith = this.sectors.filter((sec) => !MULTI_SECTORS.includes(sec) && crypto.some((s) => s.asset.sector === sec));
    const type = r.pick<MajorEventType>(sectorsWith.length >= 2 ? ['flash_crash', 'short_squeeze', 'sector_rotation', 'volatility_storm'] : ['flash_crash', 'short_squeeze', 'volatility_storm']);
    let symbols: string[] = [], sectors: Sector[] = [], end = t, title = '', body = '';
    switch (type) {
      case 'flash_crash': {
        const n1 = ticks(R.flashCrash.dropTicks), n2 = ticks(R.flashCrash.recoverTicks);
        const drop = span(R.flashCrash.drop), back = span(R.flashCrash.recover);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 - drop) / n1, ticksRemaining: n1, volMult: 2.6, volumeMult: 4, spreadMult: 2.2, depthMult: 0.4,
          then: { ...base, target: { kind: 'market' }, driftPerTick: Math.log((1 - drop * back) / (1 - drop)) / n2 /* win back `back` of the drop */, ticksRemaining: n2, volMult: 1.6, volumeMult: 2 } });
        symbols = ['BTC', 'ETH'].filter((x) => this.bySymbol.has(x));
        end = t + n1 + n2;
        title = 'Circuit monitors flag unusual market-wide activity';
        body = 'Exchanges report a sudden burst of orders across major pairs. Spreads are wider than usual.';
        break;
      }
      case 'short_squeeze': {
        const pool = crypto.filter((s) => s.asset.tier >= 2);
        const target = (pool.length ? pool : crypto)[r.int(0, (pool.length ? pool : crypto).length - 1)];
        const n1 = ticks(R.shortSqueeze.riseTicks), n2 = ticks(R.shortSqueeze.fadeTicks);
        const rise = span(R.shortSqueeze.rise), fade = span(R.shortSqueeze.fade);
        const sym = target.asset.symbol;
        this.effects.push({ ...base, target: { kind: 'asset', symbol: sym }, driftPerTick: Math.log(1 + rise) / n1, ticksRemaining: n1, volMult: 2, volumeMult: 6, spreadMult: 1.5,
          then: { ...base, target: { kind: 'asset', symbol: sym }, driftPerTick: Math.log((1 + rise * (1 - fade)) / (1 + rise)) / n2, ticksRemaining: n2, volMult: 1.6, volumeMult: 3 } });
        symbols = [sym];
        end = t + n1 + n2;
        title = `Unusual derivatives activity concentrated in ${sym}`;
        body = `Open interest and trading volume in ${sym} are far above normal for this time of day.`;
        break;
      }
      case 'sector_rotation': {
        const i = r.int(0, sectorsWith.length - 1);
        let j = r.int(0, sectorsWith.length - 2); if (j >= i) j++;
        const up = sectorsWith[i], down = sectorsWith[j];
        const n = ticks(R.sectorRotation.ticks);
        this.effects.push({ ...base, target: { kind: 'sector', sector: up }, driftPerTick: Math.log(1 + span(R.sectorRotation.up)) / n, ticksRemaining: n, volMult: 1.3, volumeMult: 2.5 });
        this.effects.push({ ...base, target: { kind: 'sector', sector: down }, driftPerTick: Math.log(1 - span(R.sectorRotation.down)) / n, ticksRemaining: n, volMult: 1.3, volumeMult: 2.5 });
        // Announce both sectors in a random order so the headline itself never says which way money moves.
        sectors = r.next() < 0.5 ? [up, down] : [down, up];
        symbols = sectors.flatMap((sec) => crypto.filter((s) => s.asset.sector === sec).slice(0, 2).map((s) => s.asset.symbol));
        end = t + n;
        title = `Fund managers report reallocation between ${sectors[0]} and ${sectors[1]} assets`;
        body = 'Portfolio flow data shows large positions being moved between the two groups.';
        break;
      }
      case 'volatility_storm': {
        const n = ticks(R.volatilityStorm.ticks);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: 0, ticksRemaining: n, volMult: R.volatilityStorm.volMult, spreadMult: R.volatilityStorm.spreadMult, volumeMult: 2.5, depthMult: 0.6 });
        symbols = ['BTC', 'ETH'].filter((x) => this.bySymbol.has(x));
        end = t + n;
        title = 'Volatility alert issued across markets';
        body = 'Risk desks report rapid price swings in both directions. Spreads are wider than usual.';
        break;
      }
    }
    const id = `m${++this.eventCounter}`;
    const headline: Headline = { id: `n-${id}`, time: this.timeAt(t), tickIndex: t, kind: 'markets', title: `Market event · ${title}`, body, symbols, source: 'NULL SIM WIRE (fictional)', fictional: true, major: 'live' };
    this._headlines.push(headline);
    this._events.push({ id, tickIndex: t, time: headline.time, symbols, headlineId: headline.id });
    this.majorTypes.set(id, type);
    // Nearest standard type, so the post-match review annotates it sensibly (the recap headline names it exactly).
    this._eventTypes.set(id, ({ flash_crash: 'crash', short_squeeze: 'false_breakout', sector_rotation: 'exchange_development', volatility_storm: 'liquidity_crisis' } as const)[type]);
    this.majorRuns.push({ type, startTick: t, endTick: Math.min(end, this.totalTicks - 1), symbols, sectors, id });
  }

  /** Publish the recap of every Market Event that ended on tick t, using only prices up to t. */
  private recapMajors(t: number) {
    const done = this.majorRuns.filter((m) => m.endTick === t);
    if (!done.length) return;
    this.majorRuns = this.majorRuns.filter((m) => m.endTick !== t);
    const pctS = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}%`;
    const mins = (n: number) => Math.max(1, Math.round((n * this.config.tickSeconds) / 60));
    for (const m of done) {
      const t0 = Math.max(0, m.startTick - 1);
      const move = (sym: string, a: number, b: number) => { const s = this.bySymbol.get(sym); return s ? s.prices[b] / s.prices[a] - 1 : 0; };
      const extreme = (sym: string, hi: boolean) => {
        const s = this.bySymbol.get(sym); if (!s) return t0;
        let best = t0; for (let k = t0; k <= t; k++) if (hi ? s.prices[k] > s.prices[best] : s.prices[k] < s.prices[best]) best = k; return best;
      };
      let title = '', body = '';
      const lead = m.symbols[0] ?? 'BTC';
      switch (m.type) {
        case 'flash_crash': {
          const lo = extreme(lead, false);
          title = 'Recap · That was a flash crash';
          body = `${lead} moved ${pctS(move(lead, t0, lo))} in ${mins(lo - t0)} min, then ${pctS(move(lead, lo, t))} over the next ${mins(t - lo)} min. Sharp drops like this often bounce back part of the way.`;
          break;
        }
        case 'short_squeeze': {
          const hi = extreme(lead, true);
          title = `Recap · That was a short squeeze in ${lead}`;
          body = `${lead} moved ${pctS(move(lead, t0, hi))} in ${mins(hi - t0)} min, then ${pctS(move(lead, hi, t))} as it faded. Squeezes are fast; chasing late is risky.`;
          break;
        }
        case 'sector_rotation': {
          const avg = (sec: Sector) => {
            const xs = this.states.filter((s) => s.asset.sector === sec && !s.asset.assetClass).map((s) => s.prices[t] / s.prices[t0] - 1);
            return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
          };
          title = 'Recap · That was a sector rotation';
          body = `Over ${mins(t - t0)} min, ${m.sectors[0]} assets averaged ${pctS(avg(m.sectors[0]))} and ${m.sectors[1]} assets ${pctS(avg(m.sectors[1]))}. Money moved from one group to the other.`;
          break;
        }
        case 'volatility_storm': {
          const hi = this.bySymbol.get(lead) ? Math.max(...Array.from(this.bySymbol.get(lead)!.prices.slice(t0, t + 1))) : 0;
          const lo = this.bySymbol.get(lead) ? Math.min(...Array.from(this.bySymbol.get(lead)!.prices.slice(t0, t + 1))) : 0;
          title = 'Recap · That was a volatility storm';
          body = `${lead} swung through a ${lo > 0 ? ((hi / lo - 1) * 100).toFixed(1) : '0'}% range in ${mins(t - t0)} min and finished ${pctS(move(lead, t0, t))}. Big swings without a clear direction punish tight stops and large positions.`;
          break;
        }
      }
      const headline: Headline = { id: `n-${m.id}-recap`, time: this.timeAt(t), tickIndex: t, kind: 'markets', title, body, symbols: m.symbols, source: 'NULL SIM WIRE (fictional)', fictional: true, major: 'recap' };
      this._headlines.push(headline);
    }
  }

  private announceStory(t: number, st: Story) {
    const id = (st.id = `b${++this.eventCounter}`);
    const text = warningHeadline(st, this.storyRng);
    const symbols = st.symbol ? [st.symbol] : ['BTC', 'ETH'].filter((x) => this.bySymbol.has(x));
    const headline: Headline = { id: `n-${id}`, time: this.timeAt(t), tickIndex: t, kind: 'markets', title: `Market event · ${text.title}`, body: text.body, symbols, source: 'NULL SIM WIRE (fictional)', fictional: true, major: 'live' };
    this._headlines.push(headline);
    this._events.push({ id, tickIndex: t, time: headline.time, symbols, headlineId: headline.id });
    this._eventTypes.set(id, st.kind);
  }

  /** Say what a finished story was, measured from revealed prices only. */
  private recapStory(t: number, st: Story) {
    const sym = st.symbol ?? (this.bySymbol.has('BTC') ? 'BTC' : this.states[0].asset.symbol);
    const p = this.state(sym).prices;
    const t0 = Math.max(0, st.startTick - 1);
    let hi = t0, lo = t0;
    for (let k = t0; k <= t; k++) { if (p[k] > p[hi]) hi = k; if (p[k] < p[lo]) lo = k; }
    const move = (a: number, b: number) => { const x = p[b] / p[a] - 1; return `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(0)}%`; };
    const [title, body] = st.kind === 'explosion'
      ? [`Recap · ${sym} exploded ${move(t0, hi)}`, `${sym} moved ${move(t0, hi)} from the first signs to its top, then ${move(hi, t)} from there. Volume usually keeps building before a real one.`]
      : st.kind === 'fakeout'
        ? [`Recap · ${sym} was a fake-out`, `${sym} moved ${move(t0, hi)} and then ${move(hi, t)}. Volume that jumps early and then dries up is often a warning.`]
        : st.kind === 'false_rumour'
          ? [`Recap · The ${sym} rumour came to nothing`, `${sym} moved ${move(t0, t)} in all. A rumour with no lasting volume behind it is often just noise.`]
          : st.kind === 'market_wave'
            ? [`Recap · The whole market ${p[t] >= p[t0] ? 'rose' : 'fell'}`, `${sym} ranged from ${move(t0, lo)} to ${move(t0, hi)} and ended ${move(t0, t)}. Small coins usually swing further than the big ones.`]
            : [`Recap · ${sym} crashed ${move(t0, lo)}`, `${sym} moved ${move(t0, lo)} to its low, then ${move(lo, t)} from there. A slipping price with widening spreads is often the first sign.`];
    this._headlines.push({ id: `n-${st.id}-recap`, time: this.timeAt(t), tickIndex: t, kind: 'markets', title, body, symbols: [sym], source: 'NULL SIM WIRE (fictional)', fictional: true, major: 'recap' });
  }

  /** Index of the latest revealed tick (history included). */
  get tickIndex() {
    return this._tick;
  }
  /** Ticks elapsed in the live session (0 at open). */
  get sessionTick() {
    return Math.max(0, this._tick - (this.historyTicks - 1));
  }
  get isFinished() {
    return this._tick >= this.totalTicks - 1;
  }
  timeAt(tickIndex: number) {
    return SIM_SESSION_OPEN_MS + (tickIndex - (this.historyTicks - 1)) * this.config.tickSeconds * 1000;
  }
  get now() {
    return this.timeAt(this._tick);
  }

  /** Reveal the next tick. Returns headlines that became public on this tick. */
  advance(): Headline[] {
    if (this.isFinished) return [];
    const before = this._headlines.length;
    this.step();
    return this._headlines.slice(before);
  }

  private step() {
    const t = ++this._tick;
    const live = t >= this.historyTicks;
    const rng = this.rng;
    this.maybeSpawnEvent(t, live);
    if (live && this.majorTicks.length && this.majorTicks[0] === t) { this.majorTicks.shift(); this.spawnMajor(t); }
    if (live && this.scenario) {
      if (t === this.historyTicks && this.scenario.baseline) {
        // Session-long backdrop (trend, calmer or rougher prices, thinner books). Re-applied as one effect lasting the whole session.
        this.effects.push(this.shapeEffect({ kind: 'market' }, { ...this.scenario.baseline, span: 1 }));
      }
      while (this.scenarioBeats.length && this.scenarioBeats[0].tick === t) this.spawnScenarioBeat(t, this.scenarioBeats.shift()!.beat);
    }

    if (live) while (this.added.length) this.spawnScenarioBeat(t, this.added.shift()!);

    if (live && this.stories.length) {
      this.storyNow = this.stories.flatMap((story) => { const now = storyAt(story, t); return now ? [{ story, now }] : []; });
      for (const st of this.stories) if (st.headlineTick === t) this.announceStory(t, st);
    }

    this.regime = 0.996 * this.regime + 0.04 * rng.normal();
    const regimeMult = Math.exp(Math.max(-0.6, Math.min(0.9, this.regime)));
    const zMarket = rng.normal();
    const zSector = this.sectors.map(() => rng.normal());

    const ticksPerDay = 86400 / this.config.tickSeconds;
    const cr = this.coinRng;
    for (const e of this.effects) {
      if (e.react || e.target.kind === 'asset') continue;
      const wide = e.target.kind === 'market';
      e.react = Float64Array.from(this.states, (st) => (st.asset.sector === 'Major' ? cr.range(0.75, 1.2) : wide ? cr.range(0.05, 1.7) : cr.range(0.45, 1.55)));
    }
    const trendShock = Math.sqrt(1 - TREND_PERSIST * TREND_PERSIST);
    for (const s of this.states) {
      const fx = this.effectFor(s);
      s.volState = 0.995 * s.volState + 0.06 * cr.normal();
      s.trendZ = TREND_PERSIST * s.trendZ + trendShock * cr.normal();
      const ownVol = Math.exp(Math.max(-0.5, Math.min(0.7, s.volState)));
      const sigma = s.sigmaTick * regimeMult * ownVol * fx.volMult;
      const wm = (s.asset.sector === 'Major' ? MARKET_WEIGHT.Major : MARKET_WEIGHT.other) * s.asset.beta;
      const ws = SECTOR_WEIGHT * s.asset.sectorLoading;
      const wi = Math.sqrt(Math.max(MIN_IDIO_VAR, 1 - wm * wm - ws * ws));
      const idio = rng.normal() + s.phi * s.prevIdio;
      s.prevIdio = idio;
      const jump = cr.next() < s.jumpProb ? cr.normal() * JUMP_SIGMAS : 0;
      const z = wm * zMarket + ws * zSector[s.sectorIdx] + wi * idio + jump;
      const drift = fx.drift * (s.asset.sector === 'Major' ? 1 : s.asset.beta) + fx.storyDrift + TREND_SCALE * s.sigmaTick * s.trendZ;
      const r = sigma * z + drift - 0.5 * sigma * sigma;
      s.logPrice += r;
      const vol =
        (s.asset.dailyVolume / ticksPerDay) * fx.volumeMult * Math.exp(0.45 * rng.normal() - 0.1) * (1 + 40 * Math.abs(r));
      s.prices[t] = Math.exp(s.logPrice);
      s.volumes[t] = vol;
      s.lastTickVolume = vol;
    }
    if (this.majorRuns.length) this.recapMajors(t);
    if (live) for (const st of this.stories) if (st.endTick === t && st.id) this.recapStory(t, st);
    if (this.scenarioRecaps.length) this.recapScenario(t);
    for (const e of this.effects) e.ticksRemaining--;
    const next: Effect[] = [];
    for (const e of this.effects) {
      if (e.ticksRemaining > 0) next.push(e);
      else if (e.then) next.push({ ...e.then });
    }
    this.effects = next;
  }

  private effectFor(s: AssetState) {
    let drift = 0, storyDrift = 0, volMult = 1, spreadMult = 1, depthMult = 1, volumeMult = 1;
    for (const e of this.effects) {
      const hit =
        e.target.kind === 'market' ||
        (e.target.kind === 'sector' && e.target.sector === s.asset.sector) ||
        (e.target.kind === 'asset' && e.target.symbol === s.asset.symbol);
      if (!hit) continue;
      drift += e.driftPerTick * (e.react ? e.react[s.idx] : 1);
      volMult *= e.volMult;
      spreadMult *= e.spreadMult;
      depthMult *= e.depthMult;
      volumeMult *= e.volumeMult;
    }
    for (const { story, now } of this.storyNow) {
      if (story.symbol !== null && story.symbol !== s.asset.symbol) continue;
      // Applied as written (not scaled by the coin's beta), so an explosion is as big as planned on every coin.
      storyDrift += now.drift * (story.react ? story.react[s.idx] : 1);
      volMult *= now.vol;
      spreadMult *= now.spread;
      depthMult *= now.depth;
      volumeMult *= now.volume;
    }
    return { drift, storyDrift, volMult, spreadMult, depthMult, volumeMult };
  }

  private maybeSpawnEvent(t: number, live: boolean) {
    const r = this.eventRng;
    const p = this.config.expectedEvents / this.sessionTicks;
    if (r.next() >= p) return;
    const types: WireType[] = [
      'crash', 'rally', 'false_breakout', 'liquidity_crisis', 'recovery',
      'economic_announcement', 'exchange_development', 'volume_surge', 'noise', 'noise',
    ];
    let type = r.pick(types);
    // Recoveries only follow a meaningful decline (natural market behaviour, independent of players).
    if (type === 'recovery') {
      const btc = this.bySymbol.get('BTC') ?? this.states[0];
      const ref = this.sessionOpenPrice.get(btc.asset.symbol) ?? btc.prices[Math.max(0, t - 720)];
      const last = Math.exp(btc.logPrice);
      if (!(ref && last / ref < 0.975)) type = 'economic_announcement';
    }
    const asset = this.pickEventAsset(r);
    const sector = asset.asset.sector;
    const base = { volMult: 1, spreadMult: 1, depthMult: 1, volumeMult: 1 };
    const pct = (a: number, b: number) => r.range(a, b) / 100;
    let symbols: string[] = [];
    let kind: HeadlineKind = 'markets';
    const ticks = (a: number, b: number) => r.int(a, b);
    switch (type) {
      case 'crash': {
        const n = ticks(8, 30);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 - pct(2.5, 6)) / n, ticksRemaining: n, volMult: 2.4, volumeMult: 3, spreadMult: 1.8, depthMult: 0.5 });
        symbols = ['BTC', 'ETH'];
        kind = 'markets';
        break;
      }
      case 'rally': {
        const n = ticks(10, 40);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + pct(2.5, 6)) / n, ticksRemaining: n, volMult: 1.6, volumeMult: 2.2 });
        symbols = ['BTC', 'ETH'];
        kind = 'macro';
        break;
      }
      case 'false_breakout': {
        const up = pct(4, 10);
        const n1 = ticks(5, 15);
        const n2 = ticks(15, 40);
        this.effects.push({
          ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: Math.log(1 + up) / n1, ticksRemaining: n1, volMult: 1.5, volumeMult: 3,
          then: { ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: Math.log(1 / (1 + up * r.range(0.8, 1.15))) / n2, ticksRemaining: n2, volMult: 1.4, volumeMult: 2 },
        });
        symbols = [asset.asset.symbol];
        kind = 'onchain';
        break;
      }
      case 'liquidity_crisis': {
        const n = ticks(60, 200);
        this.effects.push({ ...base, target: { kind: 'sector', sector }, driftPerTick: Math.log(1 + pct(-3, 1)) / n, ticksRemaining: n, volMult: 1.6, spreadMult: 3.5, depthMult: 0.25, volumeMult: 0.5 });
        symbols = this.states.filter((s) => s.asset.sector === sector).slice(0, 4).map((s) => s.asset.symbol);
        kind = 'liquidity';
        break;
      }
      case 'recovery': {
        const n = ticks(30, 90);
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + pct(1.5, 4)) / n, ticksRemaining: n, volMult: 1.2, volumeMult: 1.6 });
        symbols = ['BTC'];
        kind = 'markets';
        break;
      }
      case 'economic_announcement': {
        const n = ticks(3, 10);
        const sign = r.next() < 0.5 ? -1 : 1;
        this.effects.push({ ...base, target: { kind: 'market' }, driftPerTick: Math.log(1 + sign * pct(0.8, 3)) / n, ticksRemaining: n, volMult: 2, volumeMult: 2.5 });
        symbols = ['BTC', 'ETH'];
        kind = 'macro';
        break;
      }
      case 'exchange_development': {
        const n = ticks(10, 40);
        const sign = r.next() < 0.5 ? -1 : 1;
        this.effects.push({ ...base, target: { kind: 'sector', sector }, driftPerTick: Math.log(1 + sign * pct(2, 7)) / n, ticksRemaining: n, volMult: 1.5, volumeMult: 2.2 });
        symbols = [asset.asset.symbol];
        kind = r.next() < 0.5 ? 'exchange' : 'listing';
        break;
      }
      case 'volume_surge': {
        const n = ticks(30, 100);
        this.effects.push({ ...base, target: { kind: 'asset', symbol: asset.asset.symbol }, driftPerTick: (r.next() - 0.5) * 0.004, ticksRemaining: n, volMult: 1.5, volumeMult: 5 });
        symbols = [asset.asset.symbol];
        kind = 'onchain';
        break;
      }
      case 'noise': {
        symbols = [asset.asset.symbol];
        kind = r.pick<HeadlineKind>(['protocol', 'regulation', 'onchain', 'exchange']);
        break;
      }
    }
    const id = `${live ? 'e' : 'h'}${++this.eventCounter}`;
    const text = headlineFor(type, kind, symbols, sector, r);
    const headline: Headline = {
      id: `n-${id}`,
      time: this.timeAt(t),
      tickIndex: t,
      kind,
      title: text.title,
      body: text.body,
      symbols,
      source: 'NULL SIM WIRE (fictional)',
      fictional: true,
    };
    this._headlines.push(headline);
    this._events.push({ id, tickIndex: t, time: headline.time, symbols, headlineId: headline.id });
    this._eventTypes.set(id, type);
  }

  private pickEventAsset(r: Rng): AssetState {
    // Weighted toward liquid assets but any asset can be affected.
    // Crypto only: the fictional headline templates are crypto stories (stocks, forex and metals move on the market alone).
    const weights = this.states.map((s) => (s.asset.assetClass ? 0 : 1 / s.asset.tier));
    const total = weights.reduce((a, b) => a + b, 0);
    let x = r.next() * total;
    for (let i = 0; i < this.states.length; i++) {
      x -= weights[i];
      if (x <= 0) return this.states[i];
    }
    return this.states[this.states.length - 1];
  }

  private state(symbol: string): AssetState {
    const s = this.bySymbol.get(symbol);
    if (!s) throw new Error(`Unknown asset ${symbol}`);
    return s;
  }

  hasAsset(symbol: string) {
    return this.bySymbol.has(symbol);
  }

  quote(symbol: string): Quote {
    const s = this.state(symbol);
    const fx = this.effectFor(s);
    const mid = s.prices[this._tick];
    const halfSpreadBps = s.asset.baseSpreadBps * this.execution.spreadMultiplier * fx.spreadMult;
    return {
      symbol,
      mid,
      bid: mid * (1 - halfSpreadBps / 1e4),
      ask: mid * (1 + halfSpreadBps / 1e4),
      halfSpreadBps,
      tickVolume: s.lastTickVolume,
      depth1Pct: s.asset.dailyVolume * this.execution.depthFactor * fx.depthMult,
      time: this.now,
    };
  }

  /** Close prices for revealed ticks only, most recent last. */
  recentPrices(symbol: string, count: number): number[] {
    const s = this.state(symbol);
    const end = this._tick + 1;
    const start = Math.max(0, end - count);
    return Array.from(s.prices.subarray(start, end));
  }

  candles(symbol: string, timeframeSeconds: number, limit = 240): Candle[] {
    const s = this.state(symbol);
    const per = Math.max(1, Math.round(timeframeSeconds / this.config.tickSeconds));
    const out: Candle[] = [];
    const last = this._tick;
    // Align buckets so that a bucket boundary falls on session open.
    const offset = ((this.historyTicks % per) + per) % per;
    let firstBucket = Math.floor((Math.max(0, last - per * limit) - offset) / per);
    for (let b = firstBucket; ; b++) {
      const start = Math.max(0, b * per + offset);
      if (start > last) break;
      const end = Math.min(last, b * per + offset + per - 1);
      if (end < start) continue;
      const prev = start > 0 ? s.prices[start - 1] : s.prices[start];
      let high = Math.max(prev, s.prices[start]);
      let low = Math.min(prev, s.prices[start]);
      let volume = 0;
      for (let i = start; i <= end; i++) {
        const p = s.prices[i];
        if (p > high) high = p;
        if (p < low) low = p;
        volume += s.volumes[i];
      }
      out.push({ time: this.timeAt(b * per + offset), open: prev, high, low, close: s.prices[end], volume });
    }
    return out.slice(-limit);
  }

  /**
   * Sums over the last hour (returns) and day (volume). The online server asks for every coin on every tick, so a tick adds
   * the newest value and takes out the oldest one. Started afresh now and then, so rounding never builds up.
   */
  private rollTo(s: AssetState, t: number, hour: number, day: number): Roll {
    const ret = (i: number) => Math.log(s.prices[i] / s.prices[i - 1]);
    let r = this.rolls.get(s.idx);
    if (r?.tick === t) return r;
    if (!r || r.tick !== t - 1 || t % ROLL_AFRESH_TICKS === 0) {
      r = { tick: t, sum: 0, sum2: 0, n: 0, dayVol: 0 };
      for (let i = Math.max(1, t - hour + 1); i <= t; i++) { const x = ret(i); r.sum += x; r.sum2 += x * x; r.n++; }
      for (let i = Math.max(0, t - day + 1); i <= t; i++) r.dayVol += s.volumes[i];
      this.rolls.set(s.idx, r);
      return r;
    }
    const x = ret(t);
    r.tick = t; r.sum += x; r.sum2 += x * x; r.n++; r.dayVol += s.volumes[t];
    if (t - hour >= 1) { const y = ret(t - hour); r.sum -= y; r.sum2 -= y * y; r.n--; }
    if (t - day >= 0) r.dayVol -= s.volumes[t - day];
    return r;
  }

  stats(symbol: string): AssetStats {
    const s = this.state(symbol);
    const t = this._tick;
    const price = s.prices[t];
    const open = this.sessionOpenPrice.get(symbol) ?? s.prices[0];
    const hourTicks = Math.round(3600 / this.config.tickSeconds);
    const p1h = s.prices[Math.max(0, t - hourTicks)];
    const day = Math.round(86400 / this.config.tickSeconds), dayTicks = Math.min(t + 1, day);
    const { sum, sum2, n, dayVol } = this.rollTo(s, t, hourTicks, day);
    const vol = (dayVol * day) / dayTicks;
    const variance = n > 1 ? sum2 / n - (sum / n) ** 2 : 0;
    return {
      symbol,
      price,
      changeSession: price / open - 1,
      change1h: price / p1h - 1,
      volatility1h: Math.sqrt(Math.max(0, variance) * hourTicks),
      volume24h: vol,
      marketCap: s.asset.marketCap * (price / s.asset.refPrice),
      halfSpreadBps: this.quote(symbol).halfSpreadBps,
    };
  }

  /** Headlines public as of the current tick. */
  headlines(): Headline[] {
    return this._headlines;
  }

  /** Events whose headlines are public (no classification: players interpret the news themselves). */
  revealedEvents(): RevealedEvent[] {
    return this._events;
  }

  /**
   * Post-match annotation of what each revealed event actually was.
   * Only call after settlement (match review); never during a live match.
   */
  reviewAnnotations(): Array<RevealedEvent & { type: MarketEventType }> {
    return this._events.map((e) => ({ ...e, type: this._eventTypes.get(e.id) ?? 'noise' }));
  }

  /** Determinism fingerprint of all revealed prices (used by replay verification). */
  fingerprint(): string {
    let h = 0;
    for (const s of this.states) {
      const p = s.prices[this._tick];
      h = (h * 31 + Math.round(p * 1e6) % 1000003) % 2147483647;
    }
    return `${this._tick}:${h}`;
  }
}
