const { contextBridge, ipcRenderer } = require('electron');
// Minimal, explicit bridge. The renderer never receives Node or Electron APIs directly.
contextBridge.exposeInMainWorld('nullDesktop', {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('null:toggle-fullscreen'),
});
// Historical market data: download/cache happens in the main process. Paper trading only:
// there is no trading, account, wallet or credential API anywhere in this bridge.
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
contextBridge.exposeInMainWorld('nullServer', {
  status: () => ipcRenderer.invoke('null:server:status'),
  start: (opts) => ipcRenderer.invoke('null:server:start', opts),
  stop: () => ipcRenderer.invoke('null:server:stop'),
});
