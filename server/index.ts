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
import { ADMIN_PAGE } from './admin-page';
import { HistoricalSource } from './markets';
import { PROTOCOL_VERSION } from '../src/core/net/protocol';

export async function startServer(env: Record<string, string | undefined> = process.env, log: (m: string) => void = (m) => console.log(`${new Date().toISOString()} ${m}`)) {
  const cfg = loadConfig(env);
  const historical = cfg.packsDir ? new HistoricalSource(cfg.packsDir, cfg.maxOnlineAssets) : null;
  if (historical) { const packs = await historical.refresh(); log(`historical packs: ${packs.length} in ${cfg.packsDir}`); }
  const hub = new Hub(cfg, historical, log);
  const http = createServer((req, res) => {
    if (handleApi(hub, req, res, cfg.corsOrigin)) return;
    // 0.3.14 developer panel (only when ADMIN_TOKEN is set). Same origin as the API; inline code only.
    if (cfg.adminToken && (req.url === '/admin' || req.url === '/admin/')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
      res.end(ADMIN_PAGE);
      return;
    }
    if (req.url === '/health' || req.url === '/') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, name: cfg.name, version: SERVER_VERSION, protocol: PROTOCOL_VERSION, accounts: cfg.accounts, ...hub.stats() }));
      return;
    }
    res.writeHead(404).end();
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024, perMessageDeflate: { threshold: 2048 } });
  wss.on('connection', (ws) => hub.connect(ws));
  const beat = setInterval(() => hub.heartbeat(), 15_000);
  const refresh = historical ? setInterval(() => void historical.refresh(), 10 * 60_000) : null;
  await new Promise<void>((resolve) => http.listen(cfg.port, cfg.host, resolve));
  const addr = http.address();
  const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
  log(`NULL server ${SERVER_VERSION} listening on ${cfg.host}:${port} (ws path /ws, season ${cfg.seasonId}, queue wait ${cfg.queueWaitSeconds}s)`);
  const close = async () => {
    clearInterval(beat); if (refresh) clearInterval(refresh);
    hub.shutdown();
    for (const c of wss.clients) c.terminate();
    await new Promise<void>((r) => wss.close(() => r()));
    await new Promise<void>((r) => http.close(() => r()));
  };
  return { hub, port, close, cfg };
}

