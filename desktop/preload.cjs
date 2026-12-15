const { contextBridge, ipcRenderer } = require('electron');
// Minimal, explicit bridge. The renderer never receives Node or Electron APIs directly.
contextBridge.exposeInMainWorld('nullDesktop', {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('null:toggle-fullscreen'),
});
