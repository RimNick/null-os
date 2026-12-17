import { gunzipSync, gzipSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { decodeTape, encodeTape, type HistoricalTape, type TapeSeal } from '../../core/data/tape';
import { DiskCache } from './cache';
import { sha256Hex } from './zip';

/** What the lobby/settings may show about a pack BEFORE it is played: no calendar date. */
export type PackSummary = {
  id: string;
  providerName: string;
  market: string;
  assets: number;
  tickSeconds: number;
  sessionMinutes: number;
  historyMinutes: number;
  sha256: string;
  bytes: number;
  licence: string;
  attribution: string;
  played: boolean;
  /** When the pack was prepared (ISO). Not the market date. Absent on 0.3.0 packs. */
  createdAt?: string;
};

export const newPackId = () => randomBytes(6).toString('hex');

/**
 * Prepared historical sessions on disk: packs/<id>/{tape.bin.gz, summary.json, seal.json}.
 * The tape is integrity-checked (SHA-256 of the uncompressed bytes) on every load.
 * The seal (real date/window, exclusions) is only handed out after the session is played.
 */
export class PackStore {
  constructor(readonly cache: DiskCache) {}

  async write(tape: HistoricalTape, seal: TapeSeal): Promise<PackSummary> {
    const bytes = encodeTape(tape);
    const sha256 = sha256Hex(bytes);
    const h = tape.header;
    const summary: PackSummary = {
      id: h.id,
      providerName: h.provenance.providerName,
      market: h.provenance.market,
      assets: h.assets.length,
      tickSeconds: h.tickSeconds,
      sessionMinutes: Math.round((h.sessionTicks * h.tickSeconds) / 60),
      historyMinutes: Math.round((h.historyTicks * h.tickSeconds) / 60),
      sha256,
      bytes: bytes.byteLength,
      licence: h.provenance.licence,
      attribution: h.provenance.attribution,
      played: false,
      createdAt: new Date().toISOString(),
    };
    await this.cache.write(`packs/${h.id}/tape.bin.gz`, gzipSync(bytes, { level: 6 }));
    await this.cache.write(`packs/${h.id}/seal.json`, JSON.stringify(seal));
    await this.cache.write(`packs/${h.id}/summary.json`, JSON.stringify(summary));
    return summary;
  }

  async list(): Promise<PackSummary[]> {
    let ids: string[] = [];
    try { ids = (await readdir(this.cache.path('packs'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
    const out: PackSummary[] = [];
    for (const id of ids) {
      const t = await this.cache.readText(`packs/${id}/summary.json`);
      if (t) { try { out.push(JSON.parse(t)); } catch { /* ignore corrupt summary */ } }
    }
    return out.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id));
  }

  /** Raw verified tape bytes (uncompressed). Throws if missing or the checksum does not match. */
  async loadBytes(id: string): Promise<Uint8Array> {
    if (!/^[a-f0-9]{6,32}$/.test(id)) throw new Error('Invalid pack id');
    const st = await this.cache.readText(`packs/${id}/summary.json`);
    const gz = await this.cache.read(`packs/${id}/tape.bin.gz`);
    if (!st || !gz) throw new Error('Historical pack not found in the local cache');
    const summary = JSON.parse(st) as PackSummary;
    const bytes = new Uint8Array(gunzipSync(gz));
    if (sha256Hex(bytes) !== summary.sha256) throw new Error('Historical pack failed its integrity check; delete and prepare it again');
    return bytes;
  }

  async load(id: string): Promise<HistoricalTape> {
    return decodeTape(await this.loadBytes(id));
  }

  /** Reveal the real window. Callers must only do this after settlement (or for tooling). */
  async unseal(id: string): Promise<TapeSeal> {
    if (!/^[a-f0-9]{6,32}$/.test(id)) throw new Error('Invalid pack id');
    const t = await this.cache.readText(`packs/${id}/seal.json`);
    if (!t) throw new Error('Pack seal not found');
    const st = await this.cache.readText(`packs/${id}/summary.json`);
    if (st) {
      const s = JSON.parse(st) as PackSummary;
      if (!s.played) await this.cache.write(`packs/${id}/summary.json`, JSON.stringify({ ...s, played: true }));
    }
    return JSON.parse(t);
  }

  async remove(id: string) {
    if (!/^[a-f0-9]{6,32}$/.test(id)) throw new Error('Invalid pack id');
    await this.cache.remove(`packs/${id}`);
  }
}
