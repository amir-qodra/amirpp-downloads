# -*- coding: utf-8 -*-
# تحديث داخل البرنامج: يشيّك على /api/version، ينزّل ZIP، يفك الضغط، يستبدل الملفات، ويعيد التشغيل
p = 'desktop/main.js'
s = open(p, encoding='utf-8').read()

code = r'''
/* ---------- التحديث من جوه البرنامج ---------- */

const { execFile, spawn } = require('child_process');
let updateBusy = false;
let latestInfo = null;

function vnum(v) {
  return String(v || '0').split('.').map((x) => parseInt(x, 10) || 0);
}

function isNewer(remote, local) {
  const a = vnum(remote);
  const b = vnum(local);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

function updateStatus(payload) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('update:status', payload);
  } catch { /* ignore */ }
}

async function fetchLatest() {
  try {
    const res = await net.fetch(APP_URL + '/api/version?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.version) return null;
    latestInfo = data;
    return data;
  } catch {
    return null;
  }
}

function downloadTo(url, dest) {
  return new Promise((resolve, reject) => {
    const req = net.request(url);
    req.on('response', (res) => {
      if (res.statusCode !== 200) {
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      const ws = fs.createWriteStream(dest);
      res.on('data', (chunk) => ws.write(chunk));
      res.on('end', () => ws.end(() => resolve(dest)));
      res.on('error', (err) => reject(err));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

function runPowerShell(args) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command'].concat(args), { windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message)));
      else resolve(String(stdout || ''));
    });
  });
}

async function applyUpdate(info) {
  if (updateBusy) return { ok: false, error: 'فيه تحديث شغال بالفعل' };
  if (!app.isPackaged) return { ok: false, error: 'التحديث بيشتغل من النسخة المثبتة بس' };
  updateBusy = true;
  const appDir = path.dirname(app.getPath('exe'));
  const tmpRoot = path.join(app.getPath('temp'), 'amirpp-update-' + Date.now());
  const zipPath = path.join(tmpRoot, 'update.zip');
  const outDir = path.join(tmpRoot, 'files');
  try {
    fs.mkdirSync(outDir, { recursive: true });
    updateStatus({ phase: 'download', pct: 0 });
    await downloadTo(APP_URL + (info.url || '/dl/AmirPP-Campaigns-Portable.zip'), zipPath);
    updateStatus({ phase: 'extract', pct: 60 });
    await runPowerShell(['Expand-Archive', '-LiteralPath', "'" + zipPath + "'", '-DestinationPath', "'" + outDir + "'", '-Force']);
    updateStatus({ phase: 'apply', pct: 85 });

    // سكربت بيستنى البرنامج يقفل، بينسخ الملفات الجديدة، ويفتح البرنامج تاني
    const bat = path.join(tmpRoot, 'apply-update.cmd');
    const lines = [
      '@echo off',
      'timeout /t 3 /nobreak >nul',
      'robocopy "' + outDir + '" "' + appDir + '" /E /IS /R:2 /W:1 /NFL /NDL /NJH /NJS >nul',
      'start "" "' + path.join(appDir, 'AmirPP.exe') + '"',
      'rmdir /s /q "' + tmpRoot + '"',
      'del "%~f0"',
    ];
    fs.writeFileSync(bat, lines.join('\r\n'), 'utf8');
    updateStatus({ phase: 'restart', pct: 100 });
    notify('تحديث Amir++', 'البرنامج هيتقفل ويشتغل تاني على النسخة ' + info.version + ' — بياناتك زي ما هي.');
    const child = spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    setTimeout(() => {
      quitting = true;
      app.quit();
    }, 1200);
    return { ok: true };
  } catch (e) {
    updateBusy = false;
    updateStatus({ phase: 'error', error: String((e && e.message) || e) });
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function checkForUpdate(interactive) {
  const info = await fetchLatest();
  const local = app.getVersion();
  if (!info) {
    if (interactive) notify('التحديث', 'مش قادر أوصل للسيرفر دلوقتي — جرّب تاني.');
    return { ok: false, error: 'no-server' };
  }
  if (!isNewer(info.version, local)) {
    if (interactive) notify('التحديث', 'انت على أحدث نسخة (' + local + ').');
    updateStatus({ phase: 'uptodate', version: local });
    return { ok: true, upToDate: true, version: local };
  }
  updateStatus({ phase: 'available', version: info.version, notes: info.notes || '' });
  if (!interactive) return { ok: true, available: true, version: info.version };
  const choice = dialog.showMessageBoxSync(win || undefined, {
    type: 'info',
    title: 'فيه نسخة أحدث',
    message: 'فيه نسخة أحدث من البرنامج (' + info.version + ').',
    detail: (info.notes ? info.notes + '\n\n' : '') + 'التحديث بينزّل الملفات ويستبدلها ويعيد تشغيل البرنامج. بياناتك (الحساب والرصيد والرسايل والإعدادات) مش هتتأثر.',
    buttons: ['حدّث دلوقتي', 'بعدين'],
    defaultId: 0,
    cancelId: 1,
  });
  if (choice !== 0) return { ok: true, postponed: true };
  return applyUpdate(info);
}

ipcMain.handle('app:version', () => ({ version: app.getVersion(), latest: latestInfo ? latestInfo.version : null }));
ipcMain.handle('app:checkUpdate', () => checkForUpdate(true));
ipcMain.handle('app:applyUpdate', () => (latestInfo ? applyUpdate(latestInfo) : checkForUpdate(true)));

'''

anchor = "ipcMain.handle('collect:now', async () => collectAll());"
assert anchor in s
s = s.replace(anchor, anchor + '\n' + code, 1)

# لازم dialog
s = s.replace("const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, shell, net, session, ipcMain } = require('electron');",
              "const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, shell, net, session, ipcMain, dialog } = require('electron');", 1)

# فحص تلقائي بعد ١٢ ثانية + كل ٦ ساعات + عنصر في قائمة التراي
s = s.replace("  app.setLoginItemSettings({ openAtLogin: true });",
              "  app.setLoginItemSettings({ openAtLogin: true });\n  setTimeout(() => { checkForUpdate(false); }, 12000);\n  setInterval(() => { checkForUpdate(false); }, 6 * 3600 * 1000);", 1)

s = s.replace("      { type: 'separator' },\n      { label: 'خروج', click: () => { quitting = true; app.quit(); } },",
              "      { label: 'تحقق من وجود تحديث', click: () => checkForUpdate(true) },\n      { type: 'separator' },\n      { label: 'خروج', click: () => { quitting = true; app.quit(); } },", 1)

open(p, 'w', encoding='utf-8').write(s)
print('main.js update logic added')

# preload
p2 = 'desktop/preload.js'
j = open(p2, encoding='utf-8').read()
j = j.replace("  version: '1.3.0',", "  version: '1.0.1',", 1)
j = j.replace("""  onScrapeProgress: (cb) => {""",
"""  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  applyUpdate: () => ipcRenderer.invoke('app:applyUpdate'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  onUpdateStatus: (cb) => {
    const h = (_e, data) => { try { cb(data); } catch { /* ignore */ } };
    ipcRenderer.on('update:status', h);
    return () => ipcRenderer.removeListener('update:status', h);
  },
  onScrapeProgress: (cb) => {""", 1)
open(p2, 'w', encoding='utf-8').write(j)
print('preload patched')

# نسخة البرنامج
p3 = 'desktop/package.json'
import json
j3 = json.load(open(p3, encoding='utf-8'))
j3['version'] = '1.0.1'
json.dump(j3, open(p3, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('desktop version 1.0.1')
