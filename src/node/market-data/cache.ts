import { mkdir, readFile, rename, rm, stat, writeFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/**
 * On-disk cache rooted at one directory (Electron: %APPDATA%\NULL\market-data).
 * Keys are relative POSIX paths; writes are atomic (temp file + rename); keys that
 * would escape the root are refused.
 */
export class DiskCache {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }

  path(key: string) {
    const p = resolve(this.root, ...key.split('/'));
    if (p !== this.root && !p.startsWith(this.root + sep)) throw new Error(`Cache key escapes root: ${key}`);
    return p;
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.path(key)));
    } catch {
      return null;
    }
  }

  async readText(key: string): Promise<string | null> {
    const b = await this.read(key);
    return b ? new TextDecoder().decode(b) : null;
  }

  async write(key: string, data: Uint8Array | string) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    const tmp = `${p}.tmp-${process.pid}-${Date.now().toString(36)}`;
    await writeFile(tmp, data);
    await rename(tmp, p);
  }

  async remove(key: string) {
    await rm(this.path(key), { recursive: true, force: true });
  }

  async exists(key: string) {
    try { await stat(this.path(key)); return true; } catch { return false; }
  }

  /** Total bytes under a key prefix (directory). */
  async size(key = ''): Promise<number> {
    const walk = async (dir: string): Promise<number> => {
      let total = 0;
      let entries;
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return 0; }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) total += await walk(p);
        else { try { total += (await stat(p)).size; } catch { /* raced */ } }
      }
      return total;
    };
    return walk(key ? this.path(key) : this.root);
  }

  /** Delete temp files left by writes interrupted by a crash or power loss. Returns how many were removed. */
  async sweepTemp(): Promise<number> {
    let n = 0;
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) await walk(p);
        else if (/\.tmp-\d+-[a-z0-9]+$/.test(e.name)) { try { await rm(p, { force: true }); n++; } catch { /* in use */ } }
      }
    };
    await walk(this.root);
    return n;
  }
}
