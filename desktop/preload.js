const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('amirppDesktop', {
  version: '1.0.12',
  platform: process.platform,
  bridgeStart: (payload) => ipcRenderer.invoke('wa:start', payload),
  bridgeStop: () => ipcRenderer.invoke('wa:stop'),
  collectNow: () => ipcRenderer.invoke('collect:now'),
  scrapeWhatsApp: (payload) => ipcRenderer.invoke('wa:scrape', payload),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  applyUpdate: () => ipcRenderer.invoke('app:applyUpdate'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  onUpdateStatus: (cb) => {
    const h = (_e, data) => { try { cb(data); } catch { /* ignore */ } };
    ipcRenderer.on('update:status', h);
    return () => ipcRenderer.removeListener('update:status', h);
  },
  onScrapeProgress: (cb) => {
    const h = (_e, data) => { try { cb(data); } catch { /* ignore */ } };
    ipcRenderer.on('wa:scrape-progress', h);
    return () => ipcRenderer.removeListener('wa:scrape-progress', h);
  },
});
