import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMATS } from '../src/core/match/match';
import { MATCH_LENGTH_PRESETS } from '../src/core/config';
import { POT_RULES, STAKES } from '../src/core/match/pot';
import { isTunedMode, tuneKeysFor, TUNING, type MatchTuning, type TunedMode, type Tuning } from '../src/core/match/tuning';
import { twistById, type TwistId } from '../src/core/match/twists';
import { SWITCHES, type SwitchId } from '../src/core/remote/remote';
import { AccountError } from './accounts';
import type { ServerConfig } from './config';

/**
 * LIVE SETTINGS (0.3.32): server settings the admin panel changes while the server runs. Saved in DATA_DIR/live.json,
 * so they survive a restart, and they win over the environment variables until they are put back to the default.
 */
type Tunable = 'name' | 'queueWaitSeconds' | 'acceptSeconds' | 'resultHoldMinutes' | 'maxClients' | 'presets' | 'rankedMarket';
export type LiveShape = {
  /** Text shown to players who try to queue while the server is in maintenance; null = open. */
  maintenance: string | null;
  /** Switched-off parts of the game. */
  off: SwitchId[];
  /** Formats that cannot be queued for. */
  formatsOff: string[];
  /** Overrides of the environment settings. */
  set: Partial<Pick<ServerConfig, Tunable>>;
  /** 0.3.54 Casual scenarios: play this one in every match (null = draw one), and the ones never drawn. */
  scenarios: { force: TwistId | null; off: TwistId[] };
  /** 0.3.54: match numbers that are not the game's own, per mode. New matches only. */
  tune: Partial<Record<TunedMode, Tuning>>;
  /** 0.3.54 Winner Takes All: stakes that are switched off, and how often the same two players may meet in 24 hours. */
  pot: { stakesOff: number[]; sameRivalPerDay: number };
  /** Closed beta: when online matches were opened (null = not yet), and the number of spots if the panel changed it. */
  beta: { openedAt: string | null; spots: number | null };
};
const RANGE = { queueWaitSeconds: [0, 300], acceptSeconds: [5, 60], resultHoldMinutes: [1, 1440], maxClients: [1, 5000] } as const;

export class LiveSettings {
  private file: string;
  private defaults: Pick<ServerConfig, Tunable>;
  data: LiveShape = { maintenance: null, off: [], formatsOff: [], set: {}, scenarios: { force: null, off: [] }, tune: {}, pot: { stakesOff: [], sameRivalPerDay: POT_RULES.sameRivalPerDay }, beta: { openedAt: null, spots: null } };

  constructor(private cfg: ServerConfig) {
    this.defaults = { name: cfg.name, queueWaitSeconds: cfg.queueWaitSeconds, acceptSeconds: cfg.acceptSeconds, resultHoldMinutes: cfg.resultHoldMinutes, maxClients: cfg.maxClients, presets: cfg.presets, rankedMarket: cfg.rankedMarket };
    mkdirSync(cfg.dataDir, { recursive: true });
    this.file = join(cfg.dataDir, 'live.json');
    if (existsSync(this.file)) try { this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, 'utf8')) }; } catch { /* unreadable: start from the defaults */ }
    this.apply();
  }

  isOff(id: SwitchId) { return this.data.off.includes(id); }
  /** What the panel changed about a new match in this mode. Undefined for ranked, which nothing here ever touches. */
  tuningFor(mode: string): MatchTuning | undefined {
    if (!isTunedMode(mode)) return undefined;
    const noBoosts = this.isOff('boosts'), { force, off } = this.data.scenarios;
    // Boost Party is only about boosts, so it goes with them.
    const twistsOff: TwistId[] = noBoosts ? [...off, 'boost_party'] : off;
    const twist = this.isOff('scenarios') ? null : force && !(noBoosts && force === 'boost_party') ? force : undefined;
    return { numbers: this.data.tune[mode], twistsOff, ...(twist === undefined ? {} : { twist }), noBoosts, noShorts: this.isOff('shorts'), noBounty: this.isOff('bounties') };
  }
  view() { return { ...this.data, now: Object.fromEntries((Object.keys(this.defaults) as Tunable[]).map((k) => [k, this.cfg[k]])), defaults: this.defaults }; }

  /** Change some settings. A null under `set` puts that one back to the server's default. Throws on a bad value. */
  update(b: Record<string, unknown>) {
    const next: LiveShape = { ...this.data, set: { ...this.data.set } };
    if ('maintenance' in b) next.maintenance = b.maintenance === null || b.maintenance === false ? null : String(b.maintenance).trim().slice(0, 200) || 'NULL is being updated. Online matches are back soon.';
    if ('off' in b) { const known = SWITCHES.map((s) => s.id as string); if (!Array.isArray(b.off) || b.off.some((x) => !known.includes(x))) throw new AccountError('Unknown switch.'); next.off = [...new Set(b.off as SwitchId[])]; }
    if ('formatsOff' in b) { if (!Array.isArray(b.formatsOff) || b.formatsOff.some((x) => typeof x !== 'string' || !Object.hasOwn(FORMATS, x))) throw new AccountError('Unknown format.'); next.formatsOff = [...new Set(b.formatsOff as string[])]; }
    for (const [k, v] of Object.entries((b.set ?? {}) as Record<string, unknown>)) {
      if (!Object.hasOwn(this.defaults, k)) throw new AccountError(`Unknown setting ${k}.`);
      if (v === null) { delete next.set[k as Tunable]; continue; }
      if (k in RANGE) {
        const [lo, hi] = RANGE[k as keyof typeof RANGE], n = Number(v);
        if (!Number.isInteger(n) || n < lo || n > hi) throw new AccountError(`${k}: a whole number from ${lo} to ${hi}.`);
        next.set[k as keyof typeof RANGE] = n;
      } else if (k === 'name') { const n = String(v).trim().slice(0, 40); if (!n) throw new AccountError('Give the server a name.'); next.set.name = n; }
      else if (k === 'rankedMarket') { if (v !== 'historical' && v !== 'player') throw new AccountError('Unknown market rule.'); next.set.rankedMarket = v; }
      else { if (!Array.isArray(v) || !v.length || v.some((x) => typeof x !== 'string' || !Object.hasOwn(MATCH_LENGTH_PRESETS, x))) throw new AccountError('Pick at least one match length.'); next.set.presets = [...new Set(v as string[])]; }
    }
    if ('scenarios' in b) {
      const s = (b.scenarios ?? {}) as Record<string, unknown>, known = (x: unknown): x is TwistId => typeof x === 'string' && !!twistById(x);
      if ((s.force ?? null) !== null && !known(s.force)) throw new AccountError('Unknown scenario.');
      if (!Array.isArray(s.off) || !s.off.every(known)) throw new AccountError('Unknown scenario.');
      next.scenarios = { force: (s.force ?? null) as TwistId | null, off: [...new Set(s.off as TwistId[])] };
    }
    if ('tune' in b) {
      const all = (b.tune ?? {}) as Record<string, unknown>;
      next.tune = {};
      for (const [mode, raw] of Object.entries(all)) {
        if (!isTunedMode(mode)) throw new AccountError('Only Casual, Last Trader Standing and Winner Takes All can be changed.');
        const t: Tuning = {}, keys = tuneKeysFor(mode);
        for (const [k, v] of Object.entries((raw ?? {}) as Record<string, unknown>)) {
          const key = keys.find((x) => x === k), n = Number(v);
          if (!key) throw new AccountError(`Unknown setting ${k}.`);
          const row = TUNING[key];
          if (v === '' || v === null || !Number.isInteger(n) || n < row.min || n > row.max) throw new AccountError(`${row.name}: a whole number from ${row.min} to ${row.max}.`);
          if (n !== row.normal) t[key] = n;
        }
        if (Object.keys(t).length) next.tune[mode] = t;
      }
    }
    if ('pot' in b) {
      const p = (b.pot ?? {}) as Record<string, unknown>, n = Number(p.sameRivalPerDay);
      if (!Array.isArray(p.stakesOff) || p.stakesOff.some((x) => !(STAKES as readonly unknown[]).includes(x))) throw new AccountError('Unknown stake.');
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new AccountError('Meetings a day: a whole number from 1 to 100.');
      next.pot = { stakesOff: [...new Set(p.stakesOff as number[])], sameRivalPerDay: n };
    }
    if ('beta' in b) {
      const x = (b.beta ?? {}) as Record<string, unknown>;
      next.beta = { ...this.data.beta };
      if ('open' in x) next.beta.openedAt = x.open === true ? next.beta.openedAt ?? new Date().toISOString() : null;
      if ('spots' in x) {
        const n = Number(x.spots);
        if (!Number.isInteger(n) || n < 1 || n > 100_000) throw new AccountError('Spots: a whole number from 1 to 100,000.');
        next.beta.spots = n;
      }
    }
    // A value equal to the server's own default is not an override, so a later change of the default still counts.
    for (const k of Object.keys(next.set) as Tunable[]) if (JSON.stringify(next.set[k]) === JSON.stringify(this.defaults[k])) delete next.set[k];
    this.data = next;
    this.apply();
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data)); renameSync(tmp, this.file);
  }

  private apply() { Object.assign(this.cfg, this.defaults, this.data.set); }
}
