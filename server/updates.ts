/**
 * 0.3.15 PC auto-updates. The server keeps the newest Windows installer on its data disk:
 *   GET /updates/latest.json   -> { version, file, sha256, size, at }
 *   GET /updates/<file>        -> the installer
 *   PUT /updates/upload?file=NULL-Setup-x.y.z.exe&version=x.y.z  (header x-update-key) -> stores it, writes latest.json
 * Only the SHA-256 of the publish key is in the code, so the repository holds no secret. Older installers are deleted.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

export const UPDATE_RULES = { maxBytes: 400 * 1024 * 1024, keySha256: '6b1a7364a829da8711fe798b1449e2f4f9c3dcd2b8c86948983cc959a54f0069' };
const FILE = /^NULL-Setup-\d+\.\d+\.\d+\.exe$/;
const VERSION = /^\d+\.\d+\.\d+$/;

function keyOk(k: unknown, expected = process.env.UPDATE_KEY_SHA256 || UPDATE_RULES.keySha256): boolean {
  if (typeof k !== 'string' || !k) return false;
  const a = createHash('sha256').update(k).digest(), b = Buffer.from(expected, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The PC update players are offered now, for the admin panel. Null when none was published. */
export function latestUpdate(dataDir: string): { version: string; at: string; file: string; size: number } | null {
  try { const j = JSON.parse(readFileSync(join(dataDir, 'updates', 'latest.json'), 'utf8')); return { version: String(j.version), at: String(j.at), file: String(j.file), size: Number(j.size) }; } catch { return null; }
}

/** Returns true when the request was an /updates request (handled). */
export function handleUpdates(dataDir: string, req: IncomingMessage, res: ServerResponse): boolean {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/updates/')) return false;
  const dir = join(dataDir, 'updates');
  const name = url.pathname.slice('/updates/'.length);
  const json = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

  if (req.method === 'GET' && name === 'latest.json') {
    const f = join(dir, 'latest.json');
    if (!existsSync(f)) { json(404, { error: 'No update published yet.' }); return true; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' }); res.end(readFileSync(f)); return true;
  }
  if (req.method === 'GET' && FILE.test(name)) {
    const f = join(dir, name);
    if (!existsSync(f)) { json(404, { error: 'Not found.' }); return true; }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(statSync(f).size), 'cache-control': 'public, max-age=31536000, immutable' });
    createReadStream(f).pipe(res); return true;
  }
  if (req.method === 'PUT' && name === 'upload') {
    const file = url.searchParams.get('file') ?? '', version = url.searchParams.get('version') ?? '';
    if (!keyOk(req.headers['x-update-key'])) { json(403, { error: 'Wrong publish key.' }); req.resume(); return true; }
    if (!FILE.test(file) || !VERSION.test(version) || !file.includes(version)) { json(400, { error: 'Bad file name or version.' }); req.resume(); return true; }
    mkdirSync(dir, { recursive: true });
    const tmp = join(dir, `${file}.part`), out = createWriteStream(tmp), hash = createHash('sha256');
    let size = 0, failed = false;
    req.on('data', (c: Buffer) => { size += c.length; if (size > UPDATE_RULES.maxBytes && !failed) { failed = true; out.destroy(); json(413, { error: 'Too large.' }); req.destroy(); } else hash.update(c); });
    req.pipe(out);
    out.on('finish', () => {
      if (failed) return;
      const sha256 = hash.digest('hex');
      renameSync(tmp, join(dir, file));
      writeFileSync(join(dir, 'latest.json'), JSON.stringify({ version, file, sha256, size, at: new Date().toISOString() }));
      for (const f of readdirSync(dir)) if (f !== file && f !== 'latest.json' && /\.exe(\.part)?$/.test(f)) { try { unlinkSync(join(dir, f)); } catch { /* in use */ } }
      json(200, { ok: true, version, file, sha256, size });
    });
    out.on('error', (e) => { if (!failed) { failed = true; json(500, { error: e.message }); } });
    return true;
  }
  json(404, { error: 'Not found.' });
  return true;
}
