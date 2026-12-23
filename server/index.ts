import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
/**
 * NULL online match server.
 *   npm run server            (development, runs TypeScript directly)
 *   npm run build:server && node server-dist/null-server.mjs   (production bundle)
 * Settings: environment variables, see server/README.md.
 */
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { loadConfig } from './config';
import { Hub, SERVER_VERSION } from './hub';
import { handleApi } from './api';
import { handleUpdates } from './updates';
import { APP_VERSION, FEATURES } from './version';
import { PRIVACY_PAGE, TERMS_PAGE } from './legal-pages';
import { ADMIN_PAGE } from './admin-page';
import { HistoricalSource } from './markets';
import { startPackFill } from './packfill';
import { PROTOCOL_VERSION } from '../src/core/net/protocol';

export async function startServer(env: Record<string, string | undefined> = process.env, log: (m: string) => void = (m) => console.log(`${new Date().toISOString()} ${m}`)) {
  const cfg = loadConfig(env);
  const historical = cfg.packsDir ? new HistoricalSource(cfg.packsDir, cfg.maxOnlineAssets) : null;
  if (historical) { const packs = await historical.refresh(); log(`historical packs: ${packs.length} in ${cfg.packsDir}`); }
  const hub = new Hub(cfg, historical, log);
  const site = loadSite(cfg.siteFile, cfg.billing.publicUrl, log);
  const siteImages = loadSiteImages(cfg.siteFile, log);
  const http = createServer((req, res) => {
    if (handleApi(hub, req, res, cfg.corsOrigin)) return;
    if (handleUpdates(cfg.dataDir, req, res)) return; // 0.3.15 PC auto-updates
    // 0.3.14 developer panel (only when ADMIN_TOKEN is set). Same origin as the API; inline code only.
    if (cfg.adminToken && (req.url === '/admin' || req.url === '/admin/')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
      res.end(ADMIN_PAGE);
      return;
    }
    // 0.3.14: optional website on the same address (SITE_FILE), so one host serves the site, the API and sign-in.
    // Browsers asking for a page get the site; the game and health checks still get JSON.
    if (site && (req.url === '/' || req.url?.startsWith('/?')) && (/text\/html/.test(req.headers.accept ?? '') || LINK_PREVIEW.test(req.headers['user-agent'] ?? ''))) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'strict-origin-when-cross-origin' });
      res.end(site);
      return;
    }
    // The website's pictures (V47): only files read at startup are ever served.
    const image = req.method === 'GET' || req.method === 'HEAD' ? siteImages.get((req.url ?? '').split('?')[0]) : undefined;
    if (image) {
      res.writeHead(200, { 'content-type': image.type, 'content-length': image.body.length, 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : image.body);
      return;
    }
    if (req.url === '/privacy' || req.url === '/terms') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
      res.end(req.url === '/privacy' ? PRIVACY_PAGE : TERMS_PAGE);
      return;
    }
    if (req.url === '/health' || req.url === '/') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, name: cfg.name, version: SERVER_VERSION, app: APP_VERSION, features: FEATURES, protocol: PROTOCOL_VERSION, accounts: cfg.accounts, ...hub.stats() }));
      return;
    }
    res.writeHead(404).end();
  });
  http.requestTimeout = 15 * 60_000; // installer uploads (/updates/upload) can take a few minutes
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024, perMessageDeflate: { threshold: 2048 } });
  wss.on('connection', (ws) => hub.connect(ws));
  const beat = setInterval(() => hub.heartbeat(), 15_000);
  const refresh = historical ? setInterval(() => void historical.refresh(), 10 * 60_000) : null;
  const fill = historical && cfg.autoPacks > 0 ? startPackFill({ packsDir: cfg.packsDir, target: cfg.autoPacks, maxAssets: Math.min(cfg.autoPackAssets, cfg.maxOnlineAssets), onPack: () => historical.refresh(), log }) : null;
  await new Promise<void>((resolve) => http.listen(cfg.port, cfg.host, resolve));
  const addr = http.address();
  const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
  log(`NULL server ${SERVER_VERSION} listening on ${cfg.host}:${port} (ws path /ws, season ${cfg.seasonId}, queue wait ${cfg.queueWaitSeconds}s)`);
  const close = async () => {
    clearInterval(beat); if (refresh) clearInterval(refresh); fill?.stop();
    hub.shutdown();
    for (const c of wss.clients) c.terminate();
    await new Promise<void>((r) => wss.close(() => r()));
    await new Promise<void>((r) => http.close(() => r()));
  };
  return { hub, port, close, cfg };
}


/** Services that fetch a page to draw its link preview. Several don't ask for text/html, so they are known by name. */
const LINK_PREVIEW = /twitterbot|facebookexternalhit|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|redditbot/i;
const IMAGE_TYPES: Record<string, string> = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };

/** The pictures in the `site` folder beside the website file, by address (/site/<name>). */
function loadSiteImages(file: string, log: (m: string) => void): Map<string, { type: string; body: Buffer }> {
  const out = new Map<string, { type: string; body: Buffer }>();
  if (!file) return out;
  const dir = join(dirname(file), 'site');
  try {
    for (const name of readdirSync(dir)) {
      const type = IMAGE_TYPES[extname(name)];
      if (type) out.set(`/site/${name}`, { type, body: readFileSync(join(dir, name)) });
    }
  } catch (e) { log(`Website pictures in ${dir} could not be read: ${(e as Error).message}`); }
  return out;
}

/** Reads the website file once at startup and tells it to use this server as its account API. */
function loadSite(file: string, publicUrl: string, log: (m: string) => void): string | null {
  if (!file) return null;
  try {
    const html = readFileSync(file, 'utf8');
    log(`Serving the website from ${file} at /`);
    return html.replaceAll('__SITE_URL__', publicUrl.replace(/\/$/, '')).replace('</head>', '<script>window.NULL_API=location.origin</script></head>');
  } catch (e) { log(`SITE_FILE ${file} could not be read: ${(e as Error).message}`); return null; }
}
