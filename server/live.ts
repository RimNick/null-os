import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMATS } from '../src/core/match/match';
import { MATCH_LENGTH_PRESETS } from '../src/core/config';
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
};
const RANGE = { queueWaitSeconds: [0, 300], acceptSeconds: [5, 60], resultHoldMinutes: [1, 1440], maxClients: [1, 5000] } as const;

export class LiveSettings {
  private file: string;
  private defaults: Pick<ServerConfig, Tunable>;
  data: LiveShape = { maintenance: null, off: [], formatsOff: [], set: {} };

  constructor(private cfg: ServerConfig) {
    this.defaults = { name: cfg.name, queueWaitSeconds: cfg.queueWaitSeconds, acceptSeconds: cfg.acceptSeconds, resultHoldMinutes: cfg.resultHoldMinutes, maxClients: cfg.maxClients, presets: cfg.presets, rankedMarket: cfg.rankedMarket };
    mkdirSync(cfg.dataDir, { recursive: true });
    this.file = join(cfg.dataDir, 'live.json');
    if (existsSync(this.file)) try { this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, 'utf8')) }; } catch { /* unreadable: start from the defaults */ }
    this.apply();
  }

  isOff(id: SwitchId) { return this.data.off.includes(id); }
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
    // A value equal to the server's own default is not an override, so a later change of the default still counts.
    for (const k of Object.keys(next.set) as Tunable[]) if (JSON.stringify(next.set[k]) === JSON.stringify(this.defaults[k])) delete next.set[k];
    this.data = next;
    this.apply();
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data)); renameSync(tmp, this.file);
  }

  private apply() { Object.assign(this.cfg, this.defaults, this.data.set); }
}
