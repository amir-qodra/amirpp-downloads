const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('amirppDesktop', {
  version: '1.0.12',
  platform: process.platform,
  bridgeStart: (payload) => ipcRenderer.invoke('wa:start', payload),
  bridgeStop: () => ipcRenderer.invoke('wa:stop'),
  collectNow: () => ipcRenderer.invoke('collect:now'),
  scrapeWhatsApp: (payload) => ipcRenderer.invoke('wa:scrape', payload),
  diagLog: () => ipcRenderer.invoke('diag:log'),
  diagSave: () => ipcRenderer.invoke('diag:save'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  applyUpdate: () => ipcRenderer.invoke('app:applyUpdate'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  onUpdateStatus: (cb) => {
    const h = (_e, data) => { try { cb(data); } catch { /* ignore */ } };
    ipcRenderer.on('update:status', h);
    return () => ipcRenderer.removeListener('update:status', h);
  },
  testSend: (payload) => ipcRenderer.invoke('channel:test-send', payload),
  channelConnect: (payload) => ipcRenderer.invoke('channel:connect', payload),
  channelStatus: (payload) => ipcRenderer.invoke('channel:status', payload),
  onChannelConnected: (cb) => { ipcRenderer.removeAllListeners('channel:connected'); ipcRenderer.on('channel:connected', (_e, p) => cb && cb(p)); },
  channelSend: (payload) => ipcRenderer.invoke('channel:send', payload),
  channelStop: () => ipcRenderer.invoke('channel:stop'),
  gatewayOpen: (payload) => ipcRenderer.invoke('gateway:open', payload),
  gatewayTab: (payload) => ipcRenderer.invoke('gateway:tab', payload),
  gatewayStatus: (payload) => ipcRenderer.invoke('gateway:status', payload),
  gatewayClose: () => ipcRenderer.invoke('gateway:close'),
  onGatewayClosed: (cb) => { ipcRenderer.removeAllListeners('gateway:closed'); ipcRenderer.on('gateway:closed', () => cb && cb()); },
  deskLog: (payload) => ipcRenderer.invoke('desk:log', payload),
  setAuth: (payload) => ipcRenderer.invoke('auth:set', payload),
  pagesScan: (payload) => ipcRenderer.invoke('pages:scan', payload),
  campaignKick: (payload) => ipcRenderer.invoke('campaign:kick', payload),
  channelList: () => ipcRenderer.invoke('channel:list'),
  onChannelLog: (cb) => { ipcRenderer.on('channel:log', (_e, row) => cb(row)); },
  onScrapeProgress: (cb) => {
    const h = (_e, data) => { try { cb(data); } catch { /* ignore */ } };
    ipcRenderer.on('wa:scrape-progress', h);
    return () => ipcRenderer.removeListener('wa:scrape-progress', h);
  },
});
