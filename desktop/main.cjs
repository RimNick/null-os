/**
 * NULL desktop shell (Electron). Thin wrapper around the NULL Client build.
 * - Resizable window with saved bounds, full-screen (F11), single instance.
 * - Automatic recovery: if the renderer crashes or hangs it is reloaded; an
 *   in-progress local match resumes from its saved seed + action log.
 * - Strict sandboxing: no Node in the renderer, context isolation on, CSP set.
 * - Historical market data (Binance Public Data) is downloaded, checksum-verified and
 *   cached HERE, in the main process; the renderer never gets network or disk access.
 */
const { app, BrowserWindow, session, ipcMain, screen, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const isDev = process.argv.includes('--dev');
// Test hook: isolate profile + market-data cache (used by scripts/smoke-historical.mjs).
if (process.env.NULL_USER_DATA) app.setPath('userData', process.env.NULL_USER_DATA);
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    });
    return visible ? b : null;
  } catch {
    return null;
  }
}

function createWindow() {
  const saved = loadBounds();
  const win = new BrowserWindow({
    width: saved?.width ?? 1600,
    height: saved?.height ?? 900,
    x: saved?.x,
    y: saved?.y,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#090e0b',
    title: 'NULL',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (saved?.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const persist = () => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }));
    } catch { /* non-fatal */ }
  };
  win.on('close', persist);
  win.webContents.on('render-process-gone', () => setTimeout(() => win.reload(), 500));
  win.on('unresponsive', () => setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 5000));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Headless verification hook: NULL_SCREENSHOT=/path.png captures the window after load and exits.
  if (process.env.NULL_SCREENSHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.NULL_SCREENSHOT, img.toPNG());
      app.exit(0);
    }, 6000));
  }
  if (isDev) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  return win;
}

// ---------------------------------------------------------------------------
// Historical market data services (bundled from src/node/market-data).
// ---------------------------------------------------------------------------
let mdServices = null;
function marketData() {
  if (mdServices) return mdServices;
  const m = require('./generated/market-data.cjs');
  const cache = new m.DiskCache(path.join(app.getPath('userData'), 'market-data'));
  // net.fetch honours the user's system proxy settings.
  const http = new m.HttpClient({ fetch: (url, init) => net.fetch(url, init), concurrency: 6 });
  mdServices = { m, cache, http, store: new m.PackStore(cache), job: null };
  return mdServices;
}
const MAX_ASSET_CHOICES = new Set([50, 100, 150, 250, 400]);

function registerMarketDataIpc() {
  ipcMain.handle('null:data:status', async () => {
    const md = marketData();
    return { packs: await md.store.list(), cacheBytes: await md.cache.size(), rawBytes: await md.cache.size('binance/data'), busy: !!md.job, cacheDir: md.cache.root };
  });
  ipcMain.handle('null:data:prepare', async (e, req) => {
    const md = marketData();
    if (md.job) throw new Error('A download is already running');
    const maxAssets = req && MAX_ASSET_CHOICES.has(req.maxAssets) ? req.maxAssets : req && req.maxAssets === null ? null : 150;
    const date = req && typeof req.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.date) ? req.date : null;
    const time = req && typeof req.time === 'string' && /^\d{2}:\d{2}$/.test(req.time) ? req.time : '14:00';
    const sessionSeconds = 15 * 60 * 8; // all match presets replay 2 market hours (15:00 at 8x)
    const ctl = new AbortController();
    md.job = ctl;
    const sender = e.sender;
    let last = 0;
    try {
      const provider = new md.m.BinancePublicDataProvider({ cache: md.cache, http: md.http, offline: !!(req && req.offline) });
      const metadata = new md.m.CoinGeckoMetadataProvider({ cache: md.cache, apiKey: process.env.COINGECKO_API_KEY || undefined, offline: !!(req && req.offline) });
      const r = await md.m.prepareHistoricalPack({
        provider, metadata, store: md.store, sessionSeconds, maxAssets,
        window: date ? { kind: 'exact', openUtc: `${date}T${time}` } : { kind: 'random' },
        signal: ctl.signal,
        onProgress: (p) => {
          const now = Date.now();
          if (now - last > 150 || p.done === p.total) { last = now; if (!sender.isDestroyed()) sender.send('null:data:progress', p); }
        },
      });
      const reasons = {};
      for (const x of r.excluded) reasons[x.reason] = (reasons[x.reason] || 0) + 1;
      return { summary: r.summary, discovered: r.discovered, excluded: reasons, chosenDate: !!date, stats: provider.stats };
    } finally {
      md.job = null;
    }
  });
  ipcMain.handle('null:data:cancel', () => { const md = marketData(); if (md.job) md.job.abort(new Error('Cancelled')); return true; });
  ipcMain.handle('null:data:load', async (_e, id) => marketData().store.loadBytes(String(id)));
  ipcMain.handle('null:data:reveal', async (_e, id) => {
    const seal = await marketData().store.unseal(String(id));
    const reasons = {};
    for (const x of seal.excluded) reasons[x.reason] = (reasons[x.reason] || 0) + 1;
    return { startMs: seal.window.startMs, openMs: seal.window.openMs, endMs: seal.window.endMs, dates: seal.dates, excluded: reasons };
  });
  ipcMain.handle('null:data:delete', async (_e, id) => { await marketData().store.remove(String(id)); return true; });
  ipcMain.handle('null:data:clear-raw', async () => { await marketData().cache.remove('binance/data'); return true; });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (!isDev) {
      session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
        cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': ["default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'"] } });
      });
    }
    registerMarketDataIpc();
    ipcMain.handle('null:toggle-fullscreen', (e) => {
      const w = BrowserWindow.fromWebContents(e.sender);
      if (w) w.setFullScreen(!w.isFullScreen());
    });
    const win = createWindow();
    app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  });
  app.on('window-all-closed', () => app.quit());
}
