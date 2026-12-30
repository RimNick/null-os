/**
 * NULL desktop shell (Electron). Thin wrapper around the NULL Client build.
 * - Opens in full screen unless the player chose a window (F11 or Settings); saved window bounds, single instance.
 * - Automatic recovery: if the renderer crashes or hangs it is reloaded; an
 *   in-progress local match resumes from its saved seed + action log.
 * - Strict sandboxing: no Node in the renderer, context isolation on, CSP set.
 * - Historical market data (Binance Public Data) is downloaded, checksum-verified and
 *   cached HERE, in the main process; the renderer never gets network or disk access.
 */
const { app, BrowserWindow, session, ipcMain, screen, net, shell, safeStorage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// 0.3.37: a dark window frame, and no white frame while the window opens.
nativeTheme.themeSource = 'dark';
// On Linux the GTK toolkit paints the window once in its own light theme before the page is drawn.
if (process.platform === 'linux') process.env.GTK_THEME ||= 'Adwaita:dark';

const isDev = process.argv.includes('--dev');
// Test hook: isolate profile + market-data cache (used by scripts/smoke-historical.mjs).
if (process.env.NULL_USER_DATA) app.setPath('userData', process.env.NULL_USER_DATA);
// ---------------------------------------------------------------------------
// 0.3.65: crash reports (off until the player turns them on) and "Playing NULL" on Discord. Both need a public id in services.cjs.
// ---------------------------------------------------------------------------
const services = require('./services.cjs');
const crashFile = () => path.join(app.getPath('userData'), 'crash-reports.json');
let crash = null;
// Sentry has to be set up before the program is ready, so it always is, and sends nothing until it is told to.
if (services.sentryDsn) {
  try {
    const m = require('./generated/crash.cjs');
    let on = false;
    try { on = JSON.parse(fs.readFileSync(crashFile(), 'utf8')).on === true; } catch { /* never turned on */ }
    m.startCrashReports(services.sentryDsn, app.getVersion(), on);
    crash = m;
  } catch (e) { console.error('Crash reports are not available:', e.message); }
}
let discord = null;
function registerServicesIpc() {
  ipcMain.handle('null:services', () => ({ discord: !!services.discordApp, crash: !!services.sentryDsn }));
  ipcMain.handle('null:crash:enable', (_e, on) => { try { fs.writeFileSync(crashFile(), JSON.stringify({ on: on === true })); } catch { /* asked again next time */ } if (crash) crash.allowCrashReports(on === true); });
  ipcMain.on('null:crash:error', (_e, err) => { if (crash && err && typeof err === 'object') crash.reportWindowError(err); });
  ipcMain.handle('null:discord:enable', (_e, on) => { if (!services.discordApp) return; discord ??= require('./discord.cjs').createDiscord(services.discordApp); discord.enable(on === true); });
  ipcMain.on('null:discord:place', (_e, place) => { if (services.discordApp) { discord ??= require('./discord.cjs').createDiscord(services.discordApp); discord.place(String(place)); } });
}

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) ?? {}; } catch { return {}; }
}
/** The saved window position, or null when there is none or no connected display shows it. */
function loadBounds(b) {
  try {
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    });
    return visible ? b : null;
  } catch {
    return null;
  }
}

/** Full screen or a window, as the player asked for it (F11, Settings, the game menu). Remembered for the next launch. */
let setScreenMode = () => undefined;

function createWindow() {
  const state = loadState();
  const saved = loadBounds(state);
  // Full screen unless the player chose a window. Files from older versions have no choice in them.
  let wantFull = state.fullScreen !== false;
  // The window behind full screen, for when the player goes back to it. Full screen itself does not report it reliably.
  let behind = { x: saved?.x, y: saved?.y, width: saved?.width ?? 1600, height: saved?.height ?? 900, maximized: !!saved?.maximized };
  const current = () => ({ ...win.getNormalBounds(), maximized: win.isMaximized() });
  const win = new BrowserWindow({
    width: saved?.width ?? 1600,
    height: saved?.height ?? 900,
    x: saved?.x,
    y: saved?.y,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#000000', // the startup begins in pure black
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
  // maximize() also shows the window, so it waits for the first drawn (black) page too.
  win.once('ready-to-show', () => {
    if (wantFull) win.setFullScreen(true);
    else if (behind.maximized) win.maximize();
    win.show();
  });
  const persist = () => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify({ ...(win.isFullScreen() ? behind : current()), fullScreen: wantFull }));
    } catch { /* non-fatal */ }
  };
  win.on('close', persist);
  setScreenMode = (on) => {
    wantFull = on;
    if (on !== win.isFullScreen()) {
      if (on) behind = current();
      win.setFullScreen(on);
    }
    persist();
  };
  const tell = (on) => { if (!win.webContents.isDestroyed()) win.webContents.send('null:fullscreen', on); };
  win.on('enter-full-screen', () => tell(true));
  win.on('leave-full-screen', () => { if (behind.maximized && !win.isMaximized()) win.maximize(); tell(false); });
  win.webContents.on('render-process-gone', (_e, d) => { if (crash && d.reason !== 'clean-exit') crash.reportGone(d.reason); setTimeout(() => win.reload(), 500); });
  win.on('unresponsive', () => setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 5000));
  // 0.3.14: only Stripe's hosted Checkout and Customer Portal may open, and only in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url)) void shell.openExternal(url);
    // 0.3.14 "Continue with…": the provider sign-in must run in the real browser (providers block embedded windows).
    else if (/^https?:\/\/[^/]+\/api\/oauth\/(google|discord|microsoft)\/start\?poll=[A-Za-z0-9_-]+$/.test(url)) void shell.openExternal(url);
    // 0.3.57: "Post on X" on a saved replay. Only the page for writing a post, with its text.
    else if (/^https:\/\/x\.com\/intent\/post\?text=[^&#]+$/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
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
/** Rough disk need per asset per UTC day touched (raw archive + share of the pack). */
const BYTES_PER_ASSET_DAY = 2.5e6;

/** Turn low-level failures into messages a player can act on. */
function friendlyError(e) {
  const msg = String((e && e.message) || e || 'Unknown error');
  if (/cancel/i.test(msg)) return 'Cancelled. Files already downloaded are kept, so preparing again resumes quickly.';
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|fetch failed|ERR_CONNECTION|ECONNRESET|ETIMEDOUT|Timeout after|ERR_NETWORK_CHANGED|ERR_PROXY/i.test(msg))
    return 'Could not reach data.binance.vision. Check your internet connection (or proxy/firewall) and try again. Files already downloaded are kept.';
  if (/HTTP 403|HTTP 451/.test(msg)) return 'The Binance data archive refused the request from this network (HTTP 403/451). Some regions or networks block it; try another network.';
  if (/HTTP 429|HTTP 418/.test(msg)) return 'The Binance data archive is rate-limiting this computer. Wait a few minutes and try again.';
  if (/ENOSPC|not enough disk/i.test(msg)) return msg.startsWith('Not enough') ? msg : 'The disk is full. Free some space or clear raw archives, then try again.';
  if (/Required asset BTC/.test(msg)) return 'Bitcoin data could not be downloaded for the chosen date, so no session was built. Try again or pick another date.';
  if (/Date range too small|openUtc|Invalid date/.test(msg)) return 'That date is outside the available range (2021-01-01 to a few days ago).';
  if (/Offline and no cached/.test(msg)) return 'Offline mode needs data downloaded earlier. Go online once to prepare a session.';
  return msg;
}

function registerMarketDataIpc() {
  ipcMain.handle('null:data:status', async () => {
    const md = marketData();
    if (!md.swept) { md.swept = true; try { await md.cache.sweepTemp(); } catch { /* non-fatal */ } }
    return { packs: await md.store.list(), cacheBytes: await md.cache.size(), rawBytes: await md.cache.size('binance/data'), busy: !!md.job, cacheDir: md.cache.root };
  });
  ipcMain.handle('null:data:prepare', async (e, req) => {
    const md = marketData();
    if (md.job) throw new Error('A download is already running');
    const maxAssets = req && MAX_ASSET_CHOICES.has(req.maxAssets) ? req.maxAssets : req && req.maxAssets === null ? null : 150;
    const date = req && typeof req.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.date) ? req.date : null;
    const time = req && typeof req.time === 'string' && /^\d{2}:\d{2}$/.test(req.time) ? req.time : '14:00';
    const sessionSeconds = 4 * 60 * 60; // longest preset: Blitz replays 4 market hours (5:00 at 48x); Standard uses the first 2 (MAX_PRESET_MARKET_SECONDS)
    // Disk check before downloading anything (statfs: Node 18.15+ / Electron 25+).
    try {
      const st = await fs.promises.statfs(md.cache.root).catch(() => fs.promises.statfs(app.getPath('userData')));
      const free = Number(st.bavail) * Number(st.bsize);
      const need = (maxAssets ?? 450) * BYTES_PER_ASSET_DAY * 2;
      if (Number.isFinite(free) && free < need) throw new Error(`Not enough disk space: about ${Math.ceil(need / 1e9 * 10) / 10} GB is needed and ${(free / 1e9).toFixed(1)} GB is free. Choose fewer assets or free some space.`);
    } catch (err) {
      if (/Not enough disk/.test(String(err && err.message))) throw new Error(err.message);
    }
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
    } catch (err) {
      throw new Error(friendlyError(err));
    } finally {
      md.job = null;
    }
  });
  ipcMain.handle('null:data:cancel', () => { const md = marketData(); if (md.job) md.job.abort(new Error('Cancelled')); return true; });
  ipcMain.handle('null:data:load', async (_e, id) => {
    try { return await marketData().store.loadBytes(String(id)); } catch (err) { throw new Error(friendlyError(err)); }
  });
  ipcMain.handle('null:data:reveal', async (_e, id) => {
    const seal = await marketData().store.unseal(String(id));
    const reasons = {};
    for (const x of seal.excluded) reasons[x.reason] = (reasons[x.reason] || 0) + 1;
    return { startMs: seal.window.startMs, openMs: seal.window.openMs, endMs: seal.window.endMs, dates: seal.dates, excluded: reasons };
  });
  ipcMain.handle('null:data:delete', async (_e, id) => { await marketData().store.remove(String(id)); return true; });
  ipcMain.handle('null:data:clear-raw', async () => { await marketData().cache.remove('binance/data'); return true; });
}

// ---------------------------------------------------------------------------
// "Host on this PC": the NULL online server (bundled from server/) running in the
// main process, so friends on the same network (or via port forwarding) can join.
// ---------------------------------------------------------------------------
let hosted = null;
function lanAddresses() {
  const out = [];
  for (const list of Object.values(require('node:os').networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}
let tunnel = null; // { url, stop, child }
let tunnelState = { sharing: false, publicUrl: null, progress: null, error: null };
function hostStatus() {
  const base = hosted ? { running: true, port: hosted.port, addresses: lanAddresses() } : { running: false, port: null, addresses: lanAddresses() };
  return { ...base, ...tunnelState };
}
function stopTunnel() { if (tunnel) { try { tunnel.stop(); } catch { /* already gone */ } tunnel = null; } tunnelState = { sharing: false, publicUrl: null, progress: null, error: null }; }
// 0.3.14: the hosted server's developer panel key. Made once per PC (32 random bytes), kept in the app's data folder,
// and only ever handed to the system browser for this PC's own panel.
function adminKey() {
  const dir = path.join(app.getPath('userData'), 'server');
  const file = path.join(dir, 'admin-key.txt');
  try { const k = fs.readFileSync(file, 'utf8').trim(); if (/^[0-9a-f]{64}$/.test(k)) return k; } catch { /* first run */ }
  const k = require('node:crypto').randomBytes(32).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, k, { mode: 0o600 });
  return k;
}
function registerServerIpc() {
  ipcMain.handle('null:server:status', () => hostStatus());
  ipcMain.handle('null:server:start', async (_e, opts) => {
    if (hosted) return hostStatus();
    const m = require('./generated/null-server.cjs');
    const port = Number(opts && opts.port) || 8787;
    const name = String((opts && opts.name) || 'NULL').replace(/[^\p{L}\p{N} _.\-]/gu, '').slice(0, 20) || 'NULL';
    hosted = await m.startServer({
      PORT: String(port), HOST: '0.0.0.0', SERVER_NAME: `${name}'s PC`,
      DATA_DIR: path.join(app.getPath('userData'), 'server'),
      PACKS_DIR: path.join(app.getPath('userData'), 'market-data'),
      ADMIN_TOKEN: adminKey(),
    }, (msg) => console.log(`[server] ${msg}`));
    return hostStatus();
  });
  ipcMain.handle('null:server:stop', async () => { stopTunnel(); if (hosted) { const h = hosted; hosted = null; await h.close(); } return hostStatus(); });
  // Internet sharing through a free Cloudflare Quick Tunnel (desktop/relay.cjs). Needs hosting to be running.
  ipcMain.handle('null:server:share', async (e) => {
    if (!hosted) throw new Error('Start hosting first.');
    if (tunnel) return hostStatus();
    const relay = require('./relay.cjs');
    tunnelState = { sharing: true, publicUrl: null, progress: 0, error: null };
    const send = () => { try { e.sender.send('null:server:status-changed', hostStatus()); } catch { /* window closed */ } };
    try {
      const bin = await relay.ensureCloudflared(path.join(app.getPath('userData'), 'bin'), (p) => { tunnelState.progress = p; send(); });
      tunnelState.progress = null; send();
      tunnel = await relay.startTunnel(bin, hosted.port, (m) => console.log(`[relay] ${m}`));
      tunnel.child.on('exit', () => { if (tunnel) { tunnel = null; tunnelState = { sharing: false, publicUrl: null, progress: null, error: 'The relay closed. Press Share again for a new address.' }; send(); } });
      tunnelState = { sharing: true, publicUrl: tunnel.url, progress: null, error: null };
    } catch (err) {
      stopTunnel();
      tunnelState.error = err && err.message ? err.message : String(err);
    }
    send();
    return hostStatus();
  });
  ipcMain.handle('null:server:admin', async () => {
    if (!hosted) throw new Error('Start hosting first.');
    await shell.openExternal(`http://localhost:${hosted.port}/admin#key=${adminKey()}`);
    return true;
  });
  ipcMain.handle('null:server:unshare', async () => { stopTunnel(); return hostStatus(); });
  app.on('before-quit', () => { stopTunnel(); if (hosted) void hosted.close(); });
}

// ---------------------------------------------------------------------------
// 0.3.22 Developer tab: real trading on Binance for the developer only (src/node/devtrade, bundled).
// Nothing here works until a grant signed by the official server for the developer's account is stored (verified
// against the public key built into the program). API keys are encrypted with safeStorage (Windows DPAPI) and never
// sent to the renderer, the NULL server, logs or anywhere but Binance's own request signatures.
// ---------------------------------------------------------------------------
let devSvc = null;
function devService() {
  if (devSvc) return devSvc;
  const m = require('./generated/devtrade.cjs');
  const vault = {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (cipher) => safeStorage.decryptString(cipher),
  };
  devSvc = new m.DevTradeService(path.join(app.getPath('userData'), 'dev-trading'), (url, init) => net.fetch(url, init), vault);
  return devSvc;
}
function registerDevIpc() {
  const own = (e) => BrowserWindow.fromWebContents(e.sender);
  const svc = () => devService();
  const wrap = (fn) => async (e, ...args) => {
    if (!own(e)) throw new Error('Not allowed.');
    return fn(e, ...args);
  };
  ipcMain.handle('null:dev:status', wrap(() => svc().status()));
  ipcMain.handle('null:dev:unlock', wrap((e, token) => {
    const s = svc();
    const ok = s.unlock(token);
    if (ok) { s.listener = (st) => { if (!e.sender.isDestroyed()) e.sender.send('null:dev:update', st); }; s.start(); }
    return ok;
  }));
  ipcMain.handle('null:dev:open', wrap((e) => {
    const s = svc();
    if (!s.unlocked) return s.status();
    s.listener = (st) => { if (!e.sender.isDestroyed()) e.sender.send('null:dev:update', st); };
    s.start();
    return s.status();
  }));
  ipcMain.handle('null:dev:close', wrap(() => { if (devSvc) devSvc.stop(); return true; }));
  ipcMain.handle('null:dev:lock', wrap(() => { svc().lock(); return true; }));
  ipcMain.handle('null:dev:save-keys', wrap((_e, venue, apiKey, secret) => svc().saveKeys(venue, apiKey, secret)));
  ipcMain.handle('null:dev:forget-keys', wrap((_e, venue) => { svc().forgetKeys(venue); return svc().status(); }));
  ipcMain.handle('null:dev:venue', wrap((_e, venue, phrase) => svc().setVenue(venue, phrase)));
  ipcMain.handle('null:dev:limits', wrap((_e, limits) => svc().setLimits(limits)));
  ipcMain.handle('null:dev:watch', wrap((_e, list) => { svc().setWatch(list); return true; }));
  ipcMain.handle('null:dev:top', wrap((_e, n) => svc().topCoins(n)));
  ipcMain.handle('null:dev:kill', wrap((_e, on) => svc().setKill(!!on)));
  ipcMain.handle('null:dev:autopilot', wrap((_e, model, on, phrase) => svc().setAutopilotToExchange(String(model), !!on, phrase)));
  ipcMain.handle('null:dev:preview', wrap((_e, order) => svc().preview(order)));
  ipcMain.handle('null:dev:place', wrap((_e, arg) => svc().place(arg || {})));
  ipcMain.handle('null:dev:cancel', wrap((_e, id) => svc().cancel(String(id))));
  ipcMain.handle('null:dev:klines', wrap((_e, symbol, interval) => svc().klines(String(symbol), ['1m', '5m', '15m'].includes(interval) ? interval : '1m')));
  ipcMain.handle('null:dev:reset-paper', wrap(() => { svc().resetPaper(); return true; }));
  app.on('before-quit', () => { if (devSvc) devSvc.stop(); });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (!isDev) {
      session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
        cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': ["default-src 'self'; connect-src 'self' ws: wss: http: https:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'"] } });
      });
    }
    registerMarketDataIpc();
    registerServerIpc();
    registerDevIpc();
    registerServicesIpc();
    require('./updater.cjs').registerUpdater();
    ipcMain.handle('null:toggle-fullscreen', (e) => {
      const w = BrowserWindow.fromWebContents(e.sender);
      if (w) setScreenMode(!w.isFullScreen());
    });
    ipcMain.handle('null:set-fullscreen', (_e, on) => { setScreenMode(on === true); });
    ipcMain.handle('null:is-fullscreen', (e) => !!BrowserWindow.fromWebContents(e.sender)?.isFullScreen());
    // In-game menu → Quit to desktop.
    ipcMain.handle('null:quit', () => { app.quit(); return true; });
    const win = createWindow();
    app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  });
  app.on('window-all-closed', () => app.quit());
}
