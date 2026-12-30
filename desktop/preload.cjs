const { contextBridge, ipcRenderer } = require('electron');
// Minimal, explicit bridge. The renderer never receives Node or Electron APIs directly.
contextBridge.exposeInMainWorld('nullDesktop', {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('null:toggle-fullscreen'),
  setFullscreen: (on) => ipcRenderer.invoke('null:set-fullscreen', on),
  isFullscreen: () => ipcRenderer.invoke('null:is-fullscreen'),
  onFullscreen: (cb) => { const h = (_e, on) => cb(on); ipcRenderer.on('null:fullscreen', h); return () => ipcRenderer.removeListener('null:fullscreen', h); },
  quit: () => ipcRenderer.invoke('null:quit'),
  // 0.3.65: which outside services are set up, "Playing NULL" on Discord, and crash reports.
  services: () => ipcRenderer.invoke('null:services'),
  discordEnable: (on) => ipcRenderer.invoke('null:discord:enable', on),
  discordPlace: (place) => ipcRenderer.send('null:discord:place', place),
  crashEnable: (on) => ipcRenderer.invoke('null:crash:enable', on),
  crashError: (e) => ipcRenderer.send('null:crash:error', e),
});
// Historical market data: download/cache happens in the main process. Paper trading only in this bridge.
// The single exception is the developer-only nullDev bridge at the end of this file.
contextBridge.exposeInMainWorld('nullData', {
  status: () => ipcRenderer.invoke('null:data:status'),
  prepare: (req) => ipcRenderer.invoke('null:data:prepare', req),
  cancel: () => ipcRenderer.invoke('null:data:cancel'),
  load: (id) => ipcRenderer.invoke('null:data:load', id),
  reveal: (id) => ipcRenderer.invoke('null:data:reveal', id),
  remove: (id) => ipcRenderer.invoke('null:data:delete', id),
  clearRaw: () => ipcRenderer.invoke('null:data:clear-raw'),
  onProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('null:data:progress', h);
    return () => ipcRenderer.removeListener('null:data:progress', h);
  },
});
// Online play: host a NULL server on this PC (main process). No trading or account API.
// 0.3.15: PC auto-updates (desktop/updater.cjs).
contextBridge.exposeInMainWorld('nullUpdate', {
  status: () => ipcRenderer.invoke('null:update:status'),
  restart: () => ipcRenderer.invoke('null:update:restart'),
  onStatus: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('null:update:status', h); return () => ipcRenderer.removeListener('null:update:status', h); },
});
contextBridge.exposeInMainWorld('nullServer', {
  status: () => ipcRenderer.invoke('null:server:status'),
  start: (opts) => ipcRenderer.invoke('null:server:start', opts),
  stop: () => ipcRenderer.invoke('null:server:stop'),
  // 0.3.6: share over the internet through a free relay (Cloudflare Quick Tunnel). No account or router setup.
  share: () => ipcRenderer.invoke('null:server:share'),
  unshare: () => ipcRenderer.invoke('null:server:unshare'),
  // 0.3.14: open the developer panel of the server hosted here (the admin key is made and kept in the main process).
  openAdmin: () => ipcRenderer.invoke('null:server:admin'),
  onStatus: (cb) => {
    const h = (_e, s) => cb(s);
    ipcRenderer.on('null:server:status-changed', h);
    return () => ipcRenderer.removeListener('null:server:status-changed', h);
  },
});
// 0.3.22 Developer tab (developer only: the main process refuses everything until a server-signed grant is stored).
// API keys go IN through saveKeys and never come back out: no call returns them.
contextBridge.exposeInMainWorld('nullDev', {
  status: () => ipcRenderer.invoke('null:dev:status'),
  unlock: (grant) => ipcRenderer.invoke('null:dev:unlock', grant),
  open: () => ipcRenderer.invoke('null:dev:open'),
  close: () => ipcRenderer.invoke('null:dev:close'),
  lock: () => ipcRenderer.invoke('null:dev:lock'),
  saveKeys: (venue, apiKey, secret) => ipcRenderer.invoke('null:dev:save-keys', venue, apiKey, secret),
  forgetKeys: (venue) => ipcRenderer.invoke('null:dev:forget-keys', venue),
  setVenue: (venue, phrase) => ipcRenderer.invoke('null:dev:venue', venue, phrase),
  setLimits: (limits) => ipcRenderer.invoke('null:dev:limits', limits),
  setWatch: (list) => ipcRenderer.invoke('null:dev:watch', list),
  topCoins: (n) => ipcRenderer.invoke('null:dev:top', n),
  setKill: (on) => ipcRenderer.invoke('null:dev:kill', on),
  setAutopilot: (model, on, phrase) => ipcRenderer.invoke('null:dev:autopilot', model, on, phrase),
  preview: (order) => ipcRenderer.invoke('null:dev:preview', order),
  place: (arg) => ipcRenderer.invoke('null:dev:place', arg),
  cancel: (id) => ipcRenderer.invoke('null:dev:cancel', id),
  klines: (symbol, interval) => ipcRenderer.invoke('null:dev:klines', symbol, interval),
  resetPaper: () => ipcRenderer.invoke('null:dev:reset-paper'),
  onUpdate: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('null:dev:update', h); return () => ipcRenderer.removeListener('null:dev:update', h); },
});
