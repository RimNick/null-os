/**
 * NULL desktop shell (Electron). Thin wrapper around the NULL Client build.
 * - Resizable window with saved bounds, full-screen (F11), single instance.
 * - Automatic recovery: if the renderer crashes or hangs it is reloaded; an
 *   in-progress local match resumes from its saved seed + action log.
 * - Strict sandboxing: no Node in the renderer, context isolation on, CSP set.
 */
const { app, BrowserWindow, session, ipcMain, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const isDev = process.argv.includes('--dev');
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

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    if (!isDev) {
      session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
        cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': ["default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'"] } });
      });
    }
    ipcMain.handle('null:toggle-fullscreen', (e) => {
      const w = BrowserWindow.fromWebContents(e.sender);
      if (w) w.setFullScreen(!w.isFullScreen());
    });
    const win = createWindow();
    app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  });
  app.on('window-all-closed', () => app.quit());
}
