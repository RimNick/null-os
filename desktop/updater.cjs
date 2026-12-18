/**
 * 0.3.15 PC auto-updates (Windows installer builds only; not the portable exe or dev runs).
 * Checks the official NULL server's /updates/latest.json at startup and every 6 hours. A newer installer is downloaded
 * in the background to the app's data folder and its SHA-256 checked. It installs silently when NULL closes (so the next
 * launch is the new version), or straight away with "Restart now". Progress, settings and accounts are kept.
 */
const { app, net, ipcMain, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const UPDATE_RULES = { feed: process.env.NULL_UPDATE_URL || 'https://null-server-8t37.onrender.com/updates/', firstCheckMs: 8000, everyMs: 6 * 3600_000 };
let state = { state: 'idle', version: null, progress: null, error: null };
let pending = null; // path of a verified installer
let launched = false;

const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function send() { for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('null:update:status', state); } catch { /* closing */ } } }
function set(s) { state = { ...state, ...s }; send(); }

async function download(url, dest, sha256, size) {
  const r = await net.fetch(url);
  if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = `${dest}.part`, out = fs.createWriteStream(part), hash = crypto.createHash('sha256');
  let got = 0, last = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value); got += buf.length; hash.update(buf);
    if (!out.write(buf)) await new Promise((res) => out.once('drain', res));
    if (Date.now() - last > 500) { last = Date.now(); set({ progress: size ? got / size : null }); }
  }
  await new Promise((res, rej) => { out.end(res); out.on('error', rej); });
  if (hash.digest('hex') !== sha256) { fs.rmSync(part, { force: true }); throw new Error('Downloaded update failed its checksum.'); }
  fs.renameSync(part, dest);
}

async function check() {
  if (state.state === 'downloading' || pending) return;
  try {
    const r = await net.fetch(new URL('latest.json', UPDATE_RULES.feed).toString(), { cache: 'no-store' });
    if (!r.ok) return; // nothing published yet
    const m = await r.json();
    if (!m || !/^\d+\.\d+\.\d+$/.test(m.version) || !/^NULL-Setup-[\d.]+\.exe$/.test(m.file) || !/^[0-9a-f]{64}$/.test(m.sha256)) return;
    if (!newer(m.version, app.getVersion())) return;
    const dest = path.join(app.getPath('userData'), 'updates', m.file);
    set({ state: 'downloading', version: m.version, progress: 0, error: null });
    await download(new URL(m.file, UPDATE_RULES.feed).toString(), dest, m.sha256, m.size);
    pending = dest;
    for (const f of fs.readdirSync(path.dirname(dest))) if (f !== m.file) fs.rmSync(path.join(path.dirname(dest), f), { force: true });
    set({ state: 'ready', progress: 1 });
  } catch (e) {
    set({ state: 'error', error: String(e && e.message || e) });
  }
}

function install(run) {
  if (!pending || launched) return false;
  launched = true;
  spawn(pending, run ? ['/S', '/RUN'] : ['/S'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

function registerUpdater() {
  ipcMain.handle('null:update:status', () => state);
  ipcMain.handle('null:update:restart', () => { if (install(true)) app.quit(); return true; });
  const enabled = app.isPackaged && process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_FILE && !process.env.NULL_NO_UPDATES;
  if (!enabled) return;
  app.on('will-quit', () => { install(false); });
  setTimeout(() => void check(), UPDATE_RULES.firstCheckMs);
  setInterval(() => void check(), UPDATE_RULES.everyMs);
}

module.exports = { registerUpdater, UPDATE_RULES, newer };
