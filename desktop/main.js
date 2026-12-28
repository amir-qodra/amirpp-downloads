// Amir++ Sender — تطبيق ويندوز (Electron)
// بيحمّل نفس واجهة الويب بتاعة السيرفر، بيقعد في التراي، بيراقب الحملة في الخلفية،
// وبيبعت إشعارات ويندوز لو الحملة خلصت/وقفت/النت قطع/الرصيد خلص.
// الإرسال نفسه بيتنفذ على السيرفر (CampaignRunner) — التطبيق ده واجهة + مراقب + تحكم.

const { app, BrowserWindow, Tray, Menu, Notification, nativeImage, shell, net, session, ipcMain, dialog, BrowserView } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// معرّف الجهاز (fingerprint بسيط) — بيتحفظ في مجلد بيانات البرنامج، ومفيش أي توكنات في ملفات نصية
function deviceId() {
  try {
    const file = path.join(app.getPath('userData'), 'device.json');
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).id;
    const id = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(file, JSON.stringify({ id, created: new Date().toISOString() }), { mode: 0o600 });
    return id;
  } catch {
    return 'unknown-device';
  }
}

const APP_URL = 'https://messenger-campaigns.ameer-71694.workers.dev';

// واتساب/فيسبوك بيرفضوا UA بتاع Electron — بنبعت UA بتاع كروم حديث على ويندوز
const MODERN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
try { app.userAgentFallback = MODERN_UA; } catch (e) { /* ignore */ }
function uaFor(partition) {
  try { session.fromPartition(partition).setUserAgent(MODERN_UA); } catch (e) { /* ignore */ }
  return MODERN_UA;
}
// واتساب بيرفض النسخ القديمة: لو ظهرت رسالة التحديث، نعيد التحميل مرة واحدة
const UA_REJECT_JS = `(() => { const t = (document.body && document.body.innerText || '').toLowerCase(); return /works with google chrome|update google chrome|update your browser|متصفحك غير مدعوم/.test(t); })()`;
async function reloadIfRejected(wc, tries) {
  try {
    const bad = await wc.executeJavaScript(UA_REJECT_JS, true);
    if (bad) {
      deskLog('whatsapp', 'main', 'ua-reject', 'الصفحة رفضت المتصفح — UA: ' + (wc.getUserAgent() || '').slice(0, 90));
      if (tries > 0) { await chan.sleep(1200); wc.reload(); }
      return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}
const PROTOCOL = 'amirpp';

// تسجيل بروتوكول amirpp:// عشان زرار «فتح البرنامج» في الموقع يفتح النسخة المثبتة
function registerProtocol() {
  try {
    if (process.defaultApp) {
      if (process.argv.length >= 2) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient(PROTOCOL);
    }
  } catch { /* ignore */ }
}

function handleProtocolArgv(argv) {
  try {
    const hit = (argv || []).find((a) => String(a).startsWith(PROTOCOL + '://'));
    if (hit) showWindow();
  } catch { /* ignore */ }
}

registerProtocol();
app.on('open-url', (e, url) => { e.preventDefault(); if (String(url).startsWith(PROTOCOL + '://')) showWindow(); });
let win = null;
let tray = null;
let pollTimer = null;
let quitting = false;
let lastKey = '';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (e, argv) => { showWindow(); handleProtocolArgv(argv); });
}

function showWindow() {
  // أي استدعاء على نافذة لازم يتأكد إنها موجودة ولسه حية
  try {
    if (win && win.isDestroyed()) win = null;
    if (!win) { createWindow(); return; }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } catch (e) {
    try { win = null; createWindow(); } catch (e2) { /* ignore */ }
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 880,
    title: 'Amir++ Sender',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'tray.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // كسر الكاش: البرنامج بيحمّل الموقع بنسخة مربوطة برقم إصدار البرنامج
  try { win.webContents.session.clearCache(); } catch (e) { /* ignore */ }
  win.loadURL(APP_URL + '/?v=' + app.getVersion());
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
      notify('Amir++ Sender', 'البرنامج لسه شغال في التراي — الحملة بتكمل في الخلفية.');
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function notify(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'tray.png') });
  n.on('click', showWindow);
  n.show();
}

// طلب للسيرفر بنفس كوكي الجلسة اللي في نافذة البرنامج
function apiGet(pathname) {
  return new Promise((resolve) => {
    try {
      const req = net.request({ url: APP_URL + pathname, method: 'GET', session: session.defaultSession });
      let body = '';
      req.on('response', (res) => {
        res.on('data', (c) => (body += c.toString()));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, data: JSON.parse(body) }); }
          catch { resolve({ status: res.statusCode, data: null }); }
        });
      });
      req.on('error', () => resolve({ status: 0, data: null }));
      req.end();
    } catch {
      resolve({ status: 0, data: null });
    }
  });
}

let authToken = '';
function setAuthToken(t) { authToken = String(t || ''); }
function apiPost(pathname, payload) {
  return new Promise((resolve) => {
    try {
      const req = net.request({ url: APP_URL + pathname, method: 'POST', session: session.defaultSession });
      req.setHeader('content-type', 'application/json');
      if (authToken) req.setHeader('authorization', 'Bearer ' + authToken);
      let body = '';
      req.on('response', (res) => {
        res.on('data', (c) => (body += c.toString()));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, data: JSON.parse(body) }); }
          catch { resolve({ status: res.statusCode, data: null }); }
        });
      });
      req.on('error', () => resolve({ status: 0, data: null }));
      req.write(JSON.stringify(payload || {}));
      req.end();
    } catch {
      resolve({ status: 0, data: null });
    }
  });
}

let currentCampaign = null;

async function poll() {
  const hb = await apiPost('/api/desktop/heartbeat', { deviceId: deviceId(), platform: process.platform });
  if (hb.status === 403 && hb.data && hb.data.licensed === false) {
    notify('الترخيص', hb.data.reason || 'الحساب مش مرخّص على الجهاز ده');
    setTray('غير مرخّص');
    return;
  }
  const me = await apiGet('/api/me');
  if (me.status === 401 || !me.data || !me.data.user) {
    setTray('مش مسجل دخول');
    return;
  }
  const user = me.data.user;
  const list = await apiGet('/api/campaigns');
  if (list.status === 0) {
    setTray('النت مقطوع');
    notify('النت اتقطع', 'البرنامج مش قادر يوصل للسيرفر. الحملة على السيرفر مكمّلة، وهنحدّث أول ما الاتصال يرجع.');
    return;
  }
  const campaigns = (list.data && list.data.campaigns) || [];
  const running = campaigns.find((c) => c.status === 'running');
  currentCampaign = running || campaigns[0] || null;
  if (running && !campLoopOn) campaignLoop(running.id);

  if (user.remaining <= 0) notify('الرصيد خلص', 'مفيش رسايل متبقية. اشتر باقة من صفحة الشراء.');

  if (running) {
    const done = (running.sent || 0) + (running.failed || 0);
    setTray('شغالة ' + done + '/' + running.total);
    const key = running.id + ':' + running.status;
    if (lastKey && lastKey !== key && lastKey.startsWith(running.id) && running.status === 'running') {
      // لسه شغالة — مفيش إشعار
    }
    lastKey = key;
  } else if (campaigns.length) {
    const last = campaigns[0];
    const key = last.id + ':' + last.status;
    if (lastKey && lastKey !== key) {
      if (last.status === 'done') notify('الحملة خلصت', 'اتبعت ' + last.sent + ' رسالة من ' + last.total + '.');
      else if (last.status === 'stopped') notify('الحملة اتوقفت', 'السبب: ' + (last.stopped_reason || 'إيقاف') + '. راجع سجل الحماية.');
      else if (last.status === 'failed') notify('حصل عطل', 'الحملة وقفت بخطأ: ' + (last.error || ''));
    }
    lastKey = key;
    setTray('آخر حملة: ' + (last.status === 'done' ? 'خلصت' : last.status));
  } else {
    setTray('جاهز — مفيش حملات');
  }
}

// سحب الحملة من السيرفر وإرسالها فعليًا من هنا (السيرفر مش بيحاكي)
let campLoopOn = false;
async function campaignLoop(id) {
  if (campLoopOn) return { ok: false, error: 'اللوب شغال بالفعل' };
  campLoopOn = true;
  try {
    for (;;) {
      const nx = await apiPost('/api/campaigns/' + id + '/next', {});
      if (!nx || nx.status === 0) { deskLog('campaign', 'main', 'fail', 'مش قادر أجيب الحملة'); break; }
      const d = nx.data || {};
      if (d.done) { deskLog('campaign', 'main', 'done', 'الحملة خلصت'); break; }
      const it = d.item || {};
      const ch = String(it.channel || 'facebook');
      const st = chanStore.get(chanKey(ch, 'main'));
      if (st && st.stopped) { deskLog('campaign', 'main', 'stop', 'الجلسة موقوفة — ' + (st.stopReason || '')); break; }
      const r = await sendOne(ch, 'main', String(it.handle || ''), String(it.text || ''));
      await apiPost('/api/campaigns/' + id + '/progress', { index: d.index, ok: !!(r && r.ok), error: (r && r.error) || '' });
      deskLog(ch, 'main', r && r.ok ? 'sent' : 'fail', (r && r.ok ? 'تم' : 'فشل') + ' — ' + (it.handle || '') + (r && r.error ? ' (' + r.error + ')' : ''));
      const wait = chan.nextDelayMs({ minSec: 45, maxSec: 180 });
      await chan.sleep(wait);
    }
  } catch (e) {
    deskLog('campaign', 'main', 'fail', String((e && e.message) || e));
  } finally {
    campLoopOn = false;
  }
  return { ok: true };
}

function setTray(text) {
  if (!tray) return;
  tray.setToolTip('Amir++ Sender — ' + text);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Amir++ Sender — ' + text, enabled: false },
      { type: 'separator' },
      { label: 'فتح البرنامج', click: showWindow },
      { label: 'فتح صفحة الشراء', click: () => shell.openExternal(APP_URL + '/#shop') },
      {
        label: 'إيقاف الحملة الجارية',
        enabled: !!currentCampaign && currentCampaign.status === 'running',
        click: async () => {
          if (!currentCampaign) return;
          const res = await apiPost('/api/campaigns/' + currentCampaign.id + '/stop');
          notify('إيقاف الحملة', res.status === 200 ? 'تم إيقاف الحملة ورجع باقي الرصيد.' : 'مش قادر أوقف الحملة.');
          poll();
        },
      },
      { label: 'تحقق من وجود تحديث', click: () => checkForUpdate(true) },
      { type: 'separator' },
      { label: 'خروج', click: () => { quitting = true; app.quit(); } },
    ]),
  );
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }));
  setTray('جاهز');
  tray.on('double-click', showWindow);
}


/* ---------- جسر واتساب من المتصفح (واتساب ويب) ---------- */
const WA_URL = 'https://web.whatsapp.com';
const WA_WARN = ['غير مسموح', 'تم حظر', 'لا يمكنك الإرسال', 'يمكنك المحاولة مرة أخرى بعد', 'temporarily blocked', 'account was restricted'];
let waWin = null;
let waTimer = null;
let waToken = null;
let waBusy = false;
let waPaused = false;
let lastBridgeState = '';
let lastSentId = '';
let repeatCount = 0;
let lastHeartbeatAt = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// نافذة واتساب واحدة بس: لو فيها نافذة موجودة بنستخدمها، ولو مخفية بنوريها
// (النوافذ المخفية بتتبطّأ ومش بترسم، فالقراءة منها بترجع فاضي)
function waEnsure(show) {
  if (waWin && !waWin.isDestroyed()) {
    try { if (!/web\.whatsapp\.com/i.test(String(waWin.webContents.getURL() || '')) && !waWin.webContents.isLoading()) waWin.loadURL(WA_URL).catch(() => {}); } catch (e) { /* ignore */ }
    if (show !== false) { try { if (!waWin.isVisible()) waWin.show(); } catch (e) { /* ignore */ } }
    return waWin;
  }
  const existing = chanWins.get(chanKey('whatsapp', 'main'));
  if (existing && !existing.isDestroyed()) {
    waWin = existing;
    if (show !== false) { try { if (!waWin.isVisible()) waWin.show(); } catch (e) { /* ignore */ } }
    return waWin;
  }
  waWin = waSingleWin(true);
  return waWin;
}

// تنفيذ في الـ MAIN world بتاع الصفحة عن طريق Chrome DevTools Protocol
async function waCdpEval(js, ms) {
  const w = waEnsure(true);
  if (!w || w.isDestroyed()) return { ok: false, error: 'no-window' };
  if (!/web\.whatsapp\.com/i.test(String(w.webContents.getURL() || ''))) {
    const ok = await waLoadAndWait(w, 45000);
    if (!ok) return { ok: false, error: 'page-not-loaded' };
  }
  const dbg = w.webContents.debugger;
  try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch (e) { /* متصل بالفعل */ }
  try {
    const r = await Promise.race([
      dbg.sendCommand('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }),
      sleep(ms || 25000).then(() => ({ __timeout: true })),
    ]);
    if (r && r.__timeout) return { ok: false, error: 'timeout' };
    if (r && r.exceptionDetails) return { ok: false, error: String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || 'exception') };
    return { ok: true, value: (r && r.result && r.result.value) || null };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// تنفيذ بحقن <script> في الصفحة نفسها — بيلف في الـ main world زي content script
async function waScriptTagEval(js, ms) {
  const w = waEnsure(true);
  if (!w || w.isDestroyed()) return { ok: false, error: 'no-window' };
  const key = '__amirpp_res_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
  const body = 'window[' + JSON.stringify(key) + '] = (async () => { try { return await (' + js + '); } catch (e) { return { ok: false, reason: "script-error", error: String((e && e.message) || e) }; } })();';
  const boot = '(function(){try{var s=document.createElement("script");s.textContent=' + JSON.stringify(body) + ';(document.head||document.documentElement).appendChild(s);s.remove();return true;}catch(e){return false;}})()';
  const ok = await waExec(boot);
  if (!ok) return { ok: false, error: 'inject-failed' };
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 25000)) {
    await sleep(600);
    const v = await waExec('(async () => { const p = window[' + JSON.stringify(key) + ']; if (!p) return null; const r = await p; window[' + JSON.stringify(key) + '] = null; return r; })()');
    if (v) return { ok: true, value: v };
  }
  return { ok: false, error: 'timeout' };
}

// نحمّل web.whatsapp.com فعلًا ونستنى did-finish-load قبل أي تنفيذ
async function waLoadAndWait(w, ms) {
  if (!w || w.isDestroyed()) return false;
  const hasWa = () => /web\.whatsapp\.com/i.test(String((() => { try { return w.webContents.getURL(); } catch (e) { return ''; } })()));
  if (hasWa() && !w.webContents.isLoading()) return true;
  const loaded = new Promise((res) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; res(v); } };
    try { w.webContents.once('did-finish-load', () => fin(true)); } catch (e) { fin(false); }
    setTimeout(() => fin(false), ms || 45000);
  });
  if (!hasWa()) {
    try { await w.loadURL(WA_URL); } catch (e) { /* ignore */ }
  }
  await loaded;
  return hasWa();
}

function waWinInfo() {
  try {
    const w = waWin && !waWin.isDestroyed() ? waWin : null;
    return w ? ('visible=' + (w.isVisible() ? 1 : 0) + ' id=' + w.id + ' url=' + String(w.webContents.getURL() || '').slice(0, 40)) : 'no-window';
  } catch (e) { return 'no-window'; }
}

function waExec(js) {
  try {
    const w = waEnsure(true);
    if (!w || w.isDestroyed()) return Promise.resolve(null);
    return w.webContents.executeJavaScript(js, true).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

// متابعة حالة واتساب من الـ main (تايمر الـ main مش بيتبطّأ زي النوافذ المخفية)
let waWatch = null;
function stopWaWatch() {
  if (waWatch) { clearInterval(waWatch); waWatch = null; }
}
function startWaWatch() {
  stopWaWatch();
  let ticks = 0;
  waWatch = setInterval(async () => {
    ticks++;
    if (ticks > 120) { stopWaWatch(); return; } // ٥ دقايق بحد أقصى
    try {
      const st = await probeChannel('whatsapp', 'main', { show: false, load: false });
      const sg = (st && st.signals) || {};
      deskLog('whatsapp', 'main', 'wa-state', 'connected=' + (st && st.status === 'connected') +
        ' | source=' + ((st && st.via) || (sg.pane ? 'dom' : (sg.wid ? 'wid' : 'cookies'))) +
        ' | pane=' + (sg.pane ? 1 : 0) + ' wid=' + (sg.wid ? 1 : 0) + ' qr=' + (sg.qr ? 1 : 0) +
        ' | name=' + String((st && st.name) || ''));
      if (st && st.status === 'connected') {
        stopWaWatch();
        try {
          if (win && !win.isDestroyed()) {
            win.webContents.send('channel:connected', { channel: 'whatsapp', name: st.name || '', handle: st.handle || '' });
            win.show(); win.focus();
          }
        } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  }, 2500);
}

// نافذة واتساب واحدة: الربط والسحب والإرسال كلهم من هنا (نفس الجلسة persist:whatsapp-main)
function waSingleWin(show) {
  const w = getChanWin('whatsapp', 'main', !!show);
  try { if (!w.webContents.getURL()) w.loadURL(WA_URL).catch(() => {}); } catch (e) { /* ignore */ }
  if (show) { try { if (!w.isVisible()) w.show(); w.focus(); } catch (e) { /* ignore */ } }
  return w;
}

function bridgeCall(pathname, payload, method) {
  return new Promise((resolve) => {
    try {
      const req = net.request({ url: APP_URL + pathname, method: method || 'POST' });
      req.setHeader('authorization', 'Bearer ' + waToken);
      if (method !== 'GET') req.setHeader('content-type', 'application/json');
      let body = '';
      req.on('response', (res) => {
        res.on('data', (c) => (body += c.toString()));
        res.on('end', () => {
          try { resolve(JSON.parse(body)); } catch { resolve(null); }
        });
      });
      req.on('error', () => resolve(null));
      if (method !== 'GET') req.write(JSON.stringify(payload || {}));
      req.end();
    } catch {
      resolve(null);
    }
  });
}

// إرسال من داخل الصفحة نفسها — مفيش تنقّل ولا فتح/قفل نوافذ
async function waSend(phone, text) {
  const w = waEnsure(true);
  if (!w || w.isDestroyed()) return { ok: false, note: 'نافذة واتساب اتقفلت', via: 'none' };
  // (١) دالة الإرسال الداخلية بتاعة واتساب (store) — أسرع وأثبت، ومن غير أي تنقّل
  const chatId = phone + '@c.us';
  const snippet = waStore.STORE_SEND_SNIPPET(chatId, text);
  for (const m of [['cdp', waCdpEval], ['script-tag', waScriptTagEval]]) {
    let r = null;
    try { r = await m[1](snippet, 20000); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    const v = r && r.ok ? r.value : null;
    if (v && v.ok) return { ok: true, note: '', via: 'store-' + m[0] };
    if (v && v.reason && v.reason !== 'no-chunk' && v.reason !== 'no-req') {
      // الصفحة شغالة بس الإرسال الداخلي رفض — بنكمل للكتابة
    }
  }
  // (٢) الكتابة والضغط من غير تنقّل: بحث في القايمة → افتح المحادثة → اكتب → Enter
  const typeSend = `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const num = ${JSON.stringify(phone)};
    const txt = ${JSON.stringify(text)};
    const box = document.querySelector('#side div[contenteditable="true"], #side [role="textbox"], header div[contenteditable="true"]');
    if (!box) return { ok: false, reason: 'no-search-box' };
    box.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    document.execCommand('insertText', false, num);
    await sleep(2200);
    const rows = Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"], #pane-side div[role="button"]')).filter((x) => (x.innerText || '').replace(/\D/g, '').includes(num));
    const row = rows[0] || document.querySelector('#pane-side [role="listitem"], #pane-side [role="row"]');
    if (!row) return { ok: false, reason: 'no-chat-row' };
    row.click();
    await sleep(2000);
    const foot = document.querySelector('footer div[contenteditable="true"], div[contenteditable="true"][data-tab="10"], div[contenteditable="true"][data-tab="6"]');
    if (!foot) return { ok: false, reason: 'no-compose-box' };
    foot.focus();
    document.execCommand('insertText', false, txt);
    await sleep(600);
    const shown = (document.body.innerText || '').includes(txt.slice(0, 14));
    const ev = (k) => new KeyboardEvent(k, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true });
    foot.dispatchEvent(ev('keydown'));
    foot.dispatchEvent(ev('keypress'));
    foot.dispatchEvent(ev('keyup'));
    await sleep(1800);
    return { ok: true, typed: shown };
  })()`;
  for (const m of [['cdp', waCdpEval], ['script-tag', waScriptTagEval]]) {
    let r = null;
    try { r = await m[1](typeSend, 30000); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    const v = r && r.ok ? r.value : null;
    if (v && v.ok) return { ok: true, note: '', via: 'type-' + m[0] };
    if (v && v.reason) return { ok: false, note: String(v.reason), via: 'type-' + m[0] };
  }
  const v0 = await waExec(typeSend);
  if (v0 && v0.ok) return { ok: true, note: '', via: 'type-exec' };
  return { ok: false, note: String((v0 && v0.reason) || 'فشل الإرسال'), via: 'type-exec' };
}

async function waLoop() {
  if (waPaused) return;
  if (waBusy || !waWin || waWin.isDestroyed() || !waToken) return;
  waBusy = true;
  try {
    const st = await waExec(`(() => { const pane = document.querySelector('#pane-side, [data-testid="chat-list"]'); return { logged: !!pane, loading: !document.querySelector('#app') || document.readyState !== 'complete', body: (document.body.innerText || '').slice(0, 100000) }; })()`);
    if (!st) return;
    const warn = WA_WARN.find((w) => st.body.includes(w));
    if (warn) {
      await bridgeCall('/api/bridge/state', { status: 'blocked', info: warn });
      notify('واتساب وقف', 'ظهر تحذير من واتساب — كل الحملات اتوقفت فورًا.');
      stopBridge();
      return;
    }
    // لو الصفحة لسه بتحمّل، الحالة loading مش off — ومفيش فشل
    const loading = !!(st && st.loading);
    const bState = st.logged ? 'connected' : (loading ? 'loading' : 'off');
    if (bState !== lastBridgeState) {
      lastBridgeState = bState;
      deskLog('whatsapp', 'main', 'bridge', 'token=' + (waToken ? 'ok' : 'fail') + ' | state=' + bState + ' | campaign-check=' + (st.logged ? 'pass' : 'fail'));
    }
    if (!st.logged) {
      await bridgeCall('/api/bridge/state', { status: 'pairing', info: 'مستني مسح الكود' });
      return;
    }
    const hb = await bridgeCall('/api/bridge/state', { status: 'ready', info: '' });
    const nowMs = Date.now();
    if (!lastHeartbeatAt || nowMs - lastHeartbeatAt > 60000) {
      lastHeartbeatAt = nowMs;
      deskLog('whatsapp', 'main', 'heartbeat', 'state=ready | result=' + (hb ? 'ok' : 'fail') + ' | campaign-check=pass | token=' + (waToken ? 'ok' : 'fail'));
    }
    const nx = await bridgeCall('/api/bridge/next', null, 'GET');
    if (!nx || !nx.item) return;
    const phone = String(nx.item.handle || '').replace(/[^0-9]/g, '');
    if (phone.length < 8) {
      await bridgeCall('/api/bridge/report', { id: nx.item.id, status: 'failed', note: 'رقم غير صالح' });
      return;
    }
    const res = await waSend(phone, nx.item.text);
    deskLog('whatsapp', 'main', 'bridge-send', 'to=' + phone + ' | result=' + (res.ok ? 'ok' : 'fail') + ' | reason=' + String(res.note || ('via:' + (res.via || '?'))) + ' | via=' + String(res.via || '?'));
    await bridgeCall('/api/bridge/report', { id: nx.item.id, status: res.ok ? 'sent' : 'failed', note: res.note || '' });
    // حماية: لو السيرفر بيرجع نفس العنصر كل مرة، منلفّش بلا نهاية
    if (lastSentId === nx.item.id) {
      repeatCount++;
      if (repeatCount >= 3) {
        deskLog('whatsapp', 'main', 'bridge-send', 'وقف: نفس العنصر ' + nx.item.id + ' رجع ' + repeatCount + ' مرات');
        stopBridge();
        notify('الجسر وقف', 'السيرفر بيرجع نفس الرسالة كل مرة — اتوقفنا عشان منلفّش.');
      }
    } else { lastSentId = nx.item.id; repeatCount = 0; }
  } finally {
    waBusy = false;
  }
}

function stopBridge() {
  if (waTimer) clearInterval(waTimer);
  waTimer = null;
  waToken = null;
  // النافذة واحدة ومش بتتقفل مع إيقاف الجسر — بتفضل مفتوحة للربط والسحب
  waWin = null;
}

ipcMain.handle('app:openExternal', async (_e, url) => {
  try {
    const u = String(url || '');
    if (!/^https?:\/\//i.test(u)) return { ok: false };
    await shell.openExternal(u);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('wa:start', async (_e, payload) => {
  const senderId = String((payload && payload.senderId) || '');
  const token = String((payload && payload.token) || '');
  if (!senderId || !token) return { ok: false, error: 'بيانات ناقصة' };
  stopBridge();
  waToken = token;
  // نفس النافذة الواحدة بتاعة الربط والسحب (مفيش نافذة تانية ولا جلسة تانية)
  waWin = waSingleWin(true);
  waWin.on('closed', () => { waWin = null; });
  waTimer = setInterval(waLoop, 6000);
  setTimeout(waLoop, 3000);
  // بعد ما الجسر يبدأ، نتابع الحالة من الـ main عشان الربط يتسجل على السيرفر (accounts/connect + bridge ready)
  startWaWatch();
  deskLog('whatsapp', 'main', 'bridge', 'token=' + (waToken ? 'ok' : 'fail') + ' | state=off | campaign-check=fail | بدأ الجسر');
  return { ok: true };
});

ipcMain.handle('wa:stop', () => {
  stopBridge();
  return { ok: true };
});


/* ---------- سحب كامل: كل محادثات واتساب من الأول للآخر (قراءة فقط) ---------- */

const waScan = require('./wa-scan');
const waStore = require('./wa-store');
let scraping = false;

function scrapeProgress(payload) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('wa:scrape-progress', payload);
  } catch { /* ignore */ }
}

async function ensureWaWindow(senderId) {
  // السحب من نفس نافذة الربط الواحدة (مش نافذة ولا جلسة منفصلة) — ولازم تكون مرسومة
  waWin = waEnsure(true);
  try {
    if (!waWin.isVisible()) waWin.show();
    waWin.focus();
  } catch (e) { /* ignore */ }
  deskLog('whatsapp', String(senderId || 'default'), 'wa-win', 'قبل التحميل: ' + waWinInfo());
  // نحمّل الصفحة الأول ونستنى did-finish-load، وبعد كده نستنى الواجهة
  let okLoad = false;
  try { okLoad = await waLoadAndWait(waWin, 45000); } catch (e) { okLoad = false; }
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    ready = await waExec(`!!(document.querySelector('#app') || document.querySelector('#pane-side'))`);
    if (!ready) await sleep(1000);
  }
  deskLog('whatsapp', String(senderId || 'default'), 'wa-win', 'بعد التحميل: loaded=' + (okLoad ? 1 : 0) + ' ready=' + (ready ? 1 : 0) + ' | ' + waWinInfo());
  return waWin;
}

ipcMain.handle('wa:scrape', async (_e, payload) => {
  if (scraping) return { ok: false, error: 'فيه سحب شغال بالفعل' };
  // لو جسر الإرسال شغال، بنوقفه مؤقتًا وقت السحب بدل ما نرفض (نفس النافذة)
  const wasPaused = waPaused;
  waPaused = true;
  const opts = payload || {};
  const deep = !!opts.deep;
  const mode = String(opts.mode || 'all');
  const wantGroups = Array.isArray(opts.groupIds) ? opts.groupIds.map(String) : [];
  const maxChats = Math.max(1, Math.min(Number(opts.maxChats) || 3000, 5000));
  scraping = true;
  try {
    await ensureWaWindow(String(opts.senderId || 'default'));
    let logged = false;
    for (let i = 0; i < 45; i++) {
      const st = await waExec(`!!document.querySelector('#pane-side')`);
      if (st) { logged = true; break; }
      scrapeProgress({ phase: 'wait-login', waited: i });
      await sleep(1000);
    }
    if (!logged) return { ok: false, error: 'واتساب مش مسجل دخول — امسح كود QR من نافذة واتساب الأول' };
    await sleep(2500);

    // (١) نقرا من داخل واتساب نفسه — بنجرب CDP (main world) ثم script tag ثم executeJavaScript
    //     ولو كله فشل: IndexedDB مباشرة. وكل محاولة بتتسجل في اللوج.
    const storeMap = new Map();
    let storeGroups = null;
    let storeContacts = null;
    let storeSrc = 'dom';
    const methods = [
      ['cdp', waCdpEval],
      ['script-tag', waScriptTagEval],
      ['executeJavaScript', async (code, ms) => ({ ok: true, value: await waExec(code) })],
    ];
    const tryAll = async (snippet, label) => {
      for (const m of methods) {
        let r = null;
        try { r = await m[1](snippet, 25000); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
        const v = r && r.ok ? r.value : null;
        const good = !!(v && v.ok && Array.isArray(v.chats) && v.chats.length);
        deskLog('whatsapp', 'main', label + '-try', m[0] + ' → ' + (good
          ? ('نجح chats=' + v.chats.length)
          : ('فشل ' + String((v && (v.reason || v.error)) || (r && r.error) || 'no-result'))));
        if (good) return { res: v, via: m[0] };
      }
      return null;
    };
    try {
      let hit = await tryAll(waStore.STORE_LIST_SNIPPET, 'store');
      let usedSnippet = 'store';
      if (!hit) {
        hit = await tryAll(waStore.IDB_LIST_SNIPPET, 'idb');
        usedSnippet = 'idb';
      }
      if (hit) {
        const v = hit.res;
        storeSrc = hit.via + ':' + usedSnippet;
        storeGroups = v.groups || null;
        storeContacts = v.contacts || null;
        for (const c of v.chats) {
          const isGroup = !!c.isGroup;
          const phone = String(c.phone || '').replace(/[^0-9]/g, '');
          storeMap.set(c.id, {
            convId: c.id,
            kind: isGroup ? 'group' : (phone ? 'phone' : 'hidden'),
            name: c.name || '',
            phone: isGroup ? '' : phone,
            handle: phone || ('wa:' + String(c.id).split('@')[0]),
            snippet: '',
            time: c.t ? new Date(c.t * 1000).toISOString() : '',
            unread: Number(c.unread || 0),
            hiddenNumber: !isGroup && !phone,
            saved: c.isSaved,
            msgCount: Number(c.msgCount || 0),
          });
        }
        deskLog('whatsapp', String(opts.senderId || 'default'), 'store-scan',
          'نجح (' + storeSrc + ') — chats=' + storeMap.size + ' contacts=' + (v.contactCount || 0) + ' groups=' + (v.groupCount || 0));
        scrapeProgress({ phase: 'list', rounds: 0, conversations: storeMap.size, people: storeMap.size, withPhone: [...storeMap.values()].filter((x) => x.phone).length, src: storeSrc });
      } else {
        deskLog('whatsapp', String(opts.senderId || 'default'), 'store-scan', 'فشل (كل الطرق: cdp + script-tag + executeJavaScript + idb) — رجعنا للشاشة');
      }
    } catch (e) {
      deskLog('whatsapp', String(opts.senderId || 'default'), 'store-scan', 'خطأ: ' + String((e && e.message) || e));
    }

    const map = new Map();
    let rounds = 0;
    let idle = 0;
    let stuck = 0;
    let atTop = false;
    let stop = '';
    while (!stop && !storeMap.size) {
      const r = await waExec(waScan.ROUND_SNIPPET);
      rounds++;
      if (!r || !r.ok) { stop = r && r.reason === 'no-pane' ? 'no-pane' : 'error'; break; }
      const added = waScan.mergeRound(map, r);
      atTop = !!r.atTop;
      idle = added ? 0 : idle + 1;
      stuck = r.stuck ? stuck + 1 : 0;
      stop = waScan.shouldStop({ rounds, idleRounds: idle, stuckRounds: stuck, atTop, maxRounds: 400 });
      if (rounds % 3 === 0 || stop) scrapeProgress(Object.assign({ phase: 'list', rounds }, waScan.summarize(map)));
      if (!stop) await sleep(500 + Math.random() * 400);
    }

    if (storeMap.size) {
      for (const [k, v] of storeMap) map.set(k, v);
    }

    const peopleAll = [...map.values()].filter((x) => x.kind !== 'group' && x.kind !== 'broadcast');
    const isSavedEntry = (x) => (typeof x.saved === 'boolean' ? x.saved : waScan.isSavedName(x.name, x.phone));
    const pickedList = mode === 'saved'
      ? peopleAll.filter(isSavedEntry)
      : mode === 'unsaved'
        ? peopleAll.filter((x) => !isSavedEntry(x))
        : peopleAll;

    if (mode === 'list-groups') {
      const groups = [...map.values()].filter((x) => x.kind === 'group').map((g) => ({ id: g.convId, name: g.name || '(بدون اسم)' }));
      return { ok: true, groups, stats: waScan.summarize(map) };
    }

    if (mode === 'groups') {
      const groups = [...map.values()].filter((x) => x.kind === 'group' && (!wantGroups.length || wantGroups.includes(x.convId)));
      const members = [];
      let gi = 0;
      if (storeGroups) {
        for (const g of groups) {
          gi++;
          const meta = storeGroups[g.convId] || null;
          const parts = (meta && meta.participants) || [];
          for (const pid of parts) {
            const id = String(pid || '');
            const isGrp = /@g\.us$/.test(id);
            const phone = isGrp ? '' : String(id.split('@')[0]).replace(/[^0-9]/g, '');
            const ct = (storeContacts && storeContacts[id]) || null;
            members.push({ name: (ct && ct.name) || '', phone: phone || (ct && ct.phone) || '', group: g.name || (meta && meta.name) || '' });
          }
          scrapeProgress({
            phase: 'deep', done: gi, total: groups.length,
            conversations: map.size, groups: groups.length,
            people: members.length, withPhone: members.filter((x) => x.phone).length,
          });
        }
        deskLog('whatsapp', String(opts.senderId || 'default'), 'group-store',
          'جروبات=' + groups.length + ' أعضاء=' + members.length + ' بأرقام=' + members.filter((x) => x.phone).length);
        gi = groups.length;
      }
      for (const g of (storeGroups ? [] : groups)) {
        gi++;
        const op = await waExec(waScan.OPEN_CHAT_SNIPPET(g.convId));
        if (!op || !op.ok) continue;
        await sleep(1200 + Math.random() * 600);
        const info = await waExec(waScan.GROUP_INFO_SNIPPET);
        if (!info || !info.ok) continue;
        await sleep(1200);
        const seen = new Set();
        for (let r2 = 0; r2 < 15; r2++) {
          const got = await waExec(waScan.READ_MEMBERS_SNIPPET);
          if (!got || !got.ok) break;
          for (const mm of (got.rows || [])) {
            const key = (mm.phone || '') + '|' + (mm.name || '');
            if (seen.has(key)) continue;
            seen.add(key);
            members.push({ name: mm.name, phone: mm.phone, group: g.name || '' });
          }
          if (got.atEnd) break;
          await sleep(600 + Math.random() * 400);
        }
        await waExec(waScan.CLOSE_PANEL_SNIPPET);
        await sleep(500);
        scrapeProgress({
          phase: 'deep', done: gi, total: groups.length,
          conversations: map.size, groups: groups.length,
          people: members.length, withPhone: members.filter((x) => x.phone).length,
        });
      }
      const gNotes = waScan.membersToNotes(members);
      const gStats = {
        conversations: map.size,
        groups: groups.length,
        people: members.length,
        withPhone: members.filter((x) => x.phone).length,
        hidden: members.filter((x) => !x.phone).length,
        phoneRatio: members.length ? Math.round((members.filter((x) => x.phone).length / members.length) * 100) : 0,
        rounds,
      };
      let gAdded = 0;
      for (let i = 0; i < gNotes.length; i += 150) {
        const chunk = gNotes.slice(i, i + 150);
        const res = await apiPost('/api/notes/import', { notes: chunk });
        if (res && res.data) gAdded += Number(res.data.added || 0);
        scrapeProgress(Object.assign({ phase: 'import', done: Math.min(i + 150, gNotes.length), total: gNotes.length }, gStats));
      }
      scrapeProgress(Object.assign({ phase: 'done', added: gAdded }, gStats));
      notify('سحب أرقام الجروبات خلص', 'قريت ' + groups.length + ' جروب — ' + gStats.withPhone + ' رقم من ' + members.length + ' عضو');
      return { ok: true, stats: gStats, added: gAdded, notes: gNotes };
    }

    const deepData = {};
    if (deep) {
      const targets = pickedList.slice(0, maxChats);
      let i = 0;
      for (const t of targets) {
        i++;
        const op = await waExec(waScan.OPEN_CHAT_SNIPPET(t.convId));
        if (!op || !op.ok) {
          scrapeProgress(Object.assign({ phase: 'deep', done: i, total: targets.length }, waScan.summarize(map)));
          continue;
        }
        await sleep(1200 + Math.random() * 700);
        const info = await waExec(waScan.READ_CHAT_SNIPPET);
        const d = { msgCount: (info && info.msgCount) || 0, phone: '' };
        if (!t.phone) {
          const open = await waExec(waScan.CONTACT_PANEL_SNIPPET);
          if (open && open.ok) {
            await sleep(900);
            const ph = await waExec(waScan.READ_PANEL_PHONE_SNIPPET);
            if (ph && ph.ok) d.phone = ph.phone;
            await waExec(waScan.CLOSE_PANEL_SNIPPET);
            await sleep(450);
          }
        }
        deepData[t.convId] = d;
        if (!t.phone && d.phone) { t.phone = d.phone; t.handle = d.phone; }
        if (i % 5 === 0 || i === targets.length) {
          scrapeProgress(Object.assign({ phase: 'deep', done: i, total: targets.length }, waScan.summarize(map)));
        }
        await sleep(300 + Math.random() * 400);
      }
    }

    const pickedMap = (mode === 'saved' || mode === 'unsaved') ? new Map(pickedList.map((x) => [x.convId, x])) : map;
    const notes = waScan.toNotes(pickedMap, { deep: deepData, includeHidden: false });
    const stats = waScan.summarize(map, { rounds, stop });
    let added = 0;
    for (let i = 0; i < notes.length; i += 150) {
      const chunk = notes.slice(i, i + 150);
      const res = await apiPost('/api/notes/import', { notes: chunk });
      if (res && res.data) added += Number(res.data.added || 0);
      scrapeProgress(Object.assign({ phase: 'import', done: Math.min(i + 150, notes.length), total: notes.length }, stats));
    }
    scrapeProgress(Object.assign({ phase: 'done', added }, stats));
    const groupsCount = [...map.values()].filter((x) => x.kind === 'group').length;
    deskLog('whatsapp', 'main', 'wa-scrape', 'chats=' + Number(stats.conversations || 0) + ' phones=' + Number(stats.withPhone || 0) +
      ' groups=' + groupsCount + ' people=' + Number(stats.people || 0) +
      ' | source=' + storeSrc + ' | added=' + added + ' | rounds=' + rounds + ' | ' + waWinInfo());
    notify('سحب واتساب خلص', 'قريت ' + stats.conversations + ' محادثة — ' + stats.withPhone + ' رقم ظاهر من ' + stats.people);
    return { ok: true, stats, added, notes };
  } catch (e) {
    deskLog('whatsapp', 'main', 'wa-scrape', 'فشل السحب: ' + String((e && e.message) || e).slice(0, 160));
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    scraping = false;
    waPaused = wasPaused;
  }
});


/* ---------- سحب العملاء من المحادثات المستنية رد ---------- */

const TIME_RE = /^(اليوم|أمس|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|الأحد|\d{1,2}\s+(يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر)|\d{1,2}:\d{2}\s*[صم])$/;

function parseThreads(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim());
  const out = [];
  for (let i = 0; i < lines.length - 2; i++) {
    const name = lines[i];
    const snip = lines[i + 1];
    if (!name || !snip) continue;
    if (name.length > 60 || TIME_RE.test(name) || name.startsWith('أنت:')) continue;
    if (/نقل إلى|تمييز|غير مقروء|الأولوية|الردود على|محوّلة/.test(name)) continue;
    if (!TIME_RE.test(lines[i + 2])) continue;
    if (snip.startsWith('أنت:')) continue;
    const phone = (snip.match(/(?:\+?20|0)?1[0-9]{9}/) || [''])[0];
    out.push({ name, lastMessage: snip.slice(0, 300), lastAt: lines[i + 2], phone });
    i += 2;
  }
  return out;
}

async function collectFacebook() {
  const me = await apiGet('/api/me');
  const user = me.data && me.data.user;
  if (!user) return { ok: false, note: 'مش مسجل دخول' };
  const ref = String(user.pageRef || '').replace(/[^0-9]/g, '');
  const url = 'https://business.facebook.com/latest/inbox/messenger' + (ref.length >= 6 ? '?asset_id=' + ref : '');
  const w = new BrowserWindow({ show: false, webPreferences: { partition: 'persist:fb-collect', contextIsolation: true, nodeIntegration: false } });
  try {
    await w.loadURL(url);
    await sleep(7000);
    const text = await w.webContents.executeJavaScript('document.body.innerText');
    const threads = parseThreads(text);
    if (!threads.length) return { ok: true, added: 0 };
    const notes = threads.map((t) => ({
      name: t.name,
      handle: t.phone || ('fb:' + t.name.toLowerCase().replace(/\s+/g, '-')),
      phone: t.phone || '',
      channel: 'facebook',
      lastMessage: t.lastMessage,
      lastAt: t.lastAt,
      source: 'page_inbox',
    }));
    const res = await apiPost('/api/notes/import', { notes });
    return { ok: res.status === 200, added: (res.data && res.data.added) || 0 };
  } catch {
    return { ok: false, note: 'تعذر فتح صندوق الصفحة' };
  } finally {
    try { w.destroy(); } catch { /* ignore */ }
  }
}

async function collectWhatsApp() {
  if (!waWin || waWin.isDestroyed() || !waToken) return { ok: false, note: 'واتساب مش مفتوح' };
  const rows = await waExec(`(() => {
    const items = [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side div[data-id]')];
    return items.slice(0, 60).map((el) => {
      const holder = el.closest('[data-id]') || el.querySelector('[data-id]');
      const id = holder ? holder.getAttribute('data-id') : '';
      const lines = (el.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const unread = (el.querySelector('[aria-label*="غير مقروء"], span[data-icon="unread-count"]') ? 1 : 0);
      return { id, name: lines[0] || '', snippet: lines[1] || '', unread };
    }).filter((x) => x.id && x.id.includes('@c.us'));
  })()`);
  if (!rows || !rows.length) return { ok: false, note: 'مفيش محادثات' };
  const notes = [];
  for (const r of rows) {
    if (!r.unread) continue;
    const phone = String(r.id).split('@')[0].replace(/[^0-9]/g, '');
    if (phone.length < 8) continue;
    notes.push({ name: r.name, handle: phone, phone, channel: 'whatsapp', lastMessage: r.snippet, lastAt: new Date().toISOString(), source: 'whatsapp_web' });
  }
  if (!notes.length) return { ok: true, added: 0 };
  const res = await apiPost('/api/notes/import', { notes });
  return { ok: res.status === 200, added: (res.data && res.data.added) || 0 };
}

async function collectAll() {
  const fb = await collectFacebook().catch(() => null);
  const wa = await collectWhatsApp().catch(() => null);
  const added = ((fb && fb.added) || 0) + ((wa && wa.added) || 0);
  if (added > 0) notify('عملاء جدد', 'اتضاف ' + added + ' عميل مستني رد في الملاحظات.');
  return { fb, wa, added };
}

ipcMain.handle('collect:now', async () => collectAll());

/* ---------- جلسات القنوات: فيسبوك / إنستجرام / واتساب ---------- */
const chan = require('./channels');
const chanStore = new chan.Store(path.join(app.getPath('userData'), 'channels.json'));
// تشخيص: مكان حفظ الجلسات على القرص + البارتيشنات المستخدمة
try {
  deskLog('whatsapp', 'main', 'boot', 'userData=' + app.getPath('userData') + ' | partitions: persist:whatsapp-main , persist:facebook-main , persist:instagram-main');
} catch (e) { /* ignore */ }
const chanWins = new Map();
let chanSending = false;

const CH_TITLE = { facebook: 'فيسبوك', instagram: 'إنستجرام', whatsapp: 'واتساب' };
const COMPOSER = {
  whatsapp: '#main footer div[contenteditable="true"], #main div[contenteditable="true"][data-tab]',
  facebook: 'div[contenteditable="true"][role="textbox"], div[aria-label][contenteditable="true"]',
  instagram: 'div[contenteditable="true"][role="textbox"], textarea[placeholder]',
};
const SEARCH_BOX = {
  facebook: 'input[aria-label], input[placeholder]',
  instagram: 'input[placeholder], input[name="query"]',
};

function chanKey(ch, senderId) { return ch + ':' + (senderId || 'main'); }


/* ---------- شاشة التشخيص: آخر سطور اللوج + حالة الصفحات والجلسات ---------- */
function diagLogTail(lines) {
  const n = Math.max(10, Math.min(Number(lines) || 50, 300));
  try {
    const p = path.join(app.getPath('userData'), 'desk.log');
    if (!fs.existsSync(p)) return { ok: false, error: 'ملف desk.log لسه مش موجود', path: p, text: '' };
    const raw = fs.readFileSync(p, 'utf8');
    const all = raw.split('\n').filter(Boolean);
    return { ok: true, path: p, text: all.slice(-n).join('\n'), total: all.length };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e), text: '' };
  }
}

function diagPickLine(text, tag) {
  const lines = String(text || '').split('\n').filter((l) => l.includes(tag));
  return lines.length ? lines[lines.length - 1] : '';
}

async function diagStatus() {
  const out = { at: new Date().toISOString(), userData: app.getPath('userData'), version: app.getVersion(), facebook: {}, whatsapp: {} };
  const tail = diagLogTail(300);
  const text = tail.text || '';
  // فيسبوك: آخر سطر pages-debug
  const fb = diagPickLine(text, 'pages-debug');
  out.facebook.lastLine = fb || 'مفيش سطر pages-debug لسه — افتح حسابات الإعلانات وجرّب «حاول تاني» مرة واحدة';
  try {
    const m = fb.match(/count=(\d+)/) || fb.match(/(\d+)\s*صفحة/);
    out.facebook.pagesFound = m ? Number(m[1]) : null;
  } catch { out.facebook.pagesFound = null; }
  out.facebook.ok = /count=[1-9]/.test(fb);
  // واتساب: آخر سطر probe + فحص حي دلوقتي
  out.whatsapp.lastProbe = diagPickLine(text, 'probe') || 'مفيش سطر probe لسه';
  try {
    if (waWin && !waWin.isDestroyed()) {
      const live = await waExec(`(() => ({ pane: !!document.querySelector('#pane-side'), app: !!document.querySelector('#app'), url: location.href, title: document.title, wid: (localStorage.getItem('last-wid-md') || localStorage.getItem('last-wid') || '') }))()`);
      out.whatsapp.live = live || null;
      out.whatsapp.loggedIn = !!(live && (live.pane || live.app));
    } else {
      out.whatsapp.live = null;
      out.whatsapp.loggedIn = false;
      out.whatsapp.note = 'نافذة واتساب مش مفتوحة دلوقتي — افتح «ربط واتساب» الأول';
    }
  } catch (e) {
    out.whatsapp.error = String((e && e.message) || e);
  }
  out.ok = true;
  return out;
}

function diagReport() {
  const tail = diagLogTail(50);
  const status = { userData: app.getPath('userData'), version: app.getVersion(), at: new Date().toISOString() };
  const head = '=== Amir++ Sender — تقرير تشخيص ===\n' +
    'النسخة: ' + status.version + '\n' +
    'الوقت: ' + status.at + '\n' +
    'مجلد البيانات: ' + status.userData + '\n' +
    'عدد سطور اللوج: ' + (tail.total || 0) + '\n\n';
  return head + (tail.text || tail.error || '');
}

ipcMain.handle('diag:log', async () => {
  try {
    const st = await diagStatus();
    const tail = diagLogTail(50);
    return { ok: true, text: diagReport(), status: st, logPath: tail.path || '', lines: tail.total || 0 };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('diag:save', async () => {
  try {
    const r = await dialog.showSaveDialog({ title: 'حفظ تقرير التشخيص', defaultPath: 'amirpp-diagnostic.txt', filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(r.filePath, diagReport(), 'utf8');
    return { ok: true, path: r.filePath };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

function deskLog(channel, senderId, action, detail) {
  const row = { channel: channel, senderId: senderId || '', action: action, detail: String(detail || '').slice(0, 300), at: new Date().toISOString() };
  // نسخة محلية دايمًا (بتشتغل حتى لو الجلسة مش متصلة)
  try {
    const line = row.at + ' | ' + row.channel + ' | ' + row.action + ' | ' + row.detail + '\n';
    fs.appendFileSync(path.join(app.getPath('userData'), 'desk.log'), line);
  } catch (e) { /* ignore */ }
  try { apiPost('/api/desk/log', row).catch(() => {}); } catch { /* ignore */ }
  try { if (win && !win.isDestroyed()) win.webContents.send('channel:log', row); } catch { /* ignore */ }
  return row;
}

// بروتوكول amirpp:// — بيسمح للموقع يفتح البرنامج على صفحة حسابات الإعلانات
function handleProtocolLink(raw) {
  const s = String(raw || '');
  if (!s.startsWith('amirpp://')) return;
  showWindow();
  const ch = (s.split('/')[2] || 'facebook').replace(/[^a-z]/g, '') || 'facebook';
  setTimeout(() => openGateway(ch), 600);
}

function brandIcon() {
  try { return nativeImage.createFromPath(path.join(__dirname, 'logo-badge.png')); } catch (e) { return null; }
}

function getChanWin(ch, senderId, show) {
  const key = chanKey(ch, senderId);
  let w = chanWins.get(key);
  if (w && !w.isDestroyed()) {
    if (show && !w.isVisible()) w.show();
    return w;
  }
  const part2 = 'persist:' + ch + '-' + (senderId || 'main');
  uaFor(part2);
  w = new BrowserWindow({
    width: 540,
    height: 840,
    title: (CH_TITLE[ch] || ch) + ' — Amir++ Sender',
    autoHideMenuBar: true,
    show: show !== false,
    webPreferences: { partition: part2, contextIsolation: true, nodeIntegration: false },
  });
  try { w.webContents.setUserAgent(MODERN_UA); } catch (e) { /* ignore */ }
  if (ch === 'whatsapp') {
    // أي بوب أب من واتساب يتفتح برة النافذة، مش كنافذة فوقها
    try {
      w.webContents.setWindowOpenHandler(({ url }) => {
        try { if (/^https?:\/\//i.test(url)) shell.openExternal(url); } catch (e) { /* ignore */ }
        return { action: 'deny' };
      });
    } catch (e) { /* ignore */ }
  }
  w.on('closed', () => {
    chanWins.delete(key);
    // نافذة واتساب واحدة: لما تتقفل نرجّع نافذة البرنامج
    if (ch === 'whatsapp') {
      try { if (w.webContents.debugger.isAttached()) w.webContents.debugger.detach(); } catch (e) { /* ignore */ }
      stopWaWatch();
      try { if (win && !win.isDestroyed()) { win.show(); win.focus(); } } catch (e) { /* ignore */ }
      try { if (win && !win.isDestroyed()) win.webContents.send('gateway:closed'); } catch (e) { /* ignore */ }
    }
  });
  chanWins.set(key, w);
  return w;
}

function chanExec(w, code) {
  return w.webContents.executeJavaScript(code, true).catch(() => null);
}

// كشف الجلسة من الكوكيز: أدق من فحص الـDOM، وبيشتغل قبل ما الصفحة تخلص تحميل
const SESSION_COOKIE_RE = {
  whatsapp: /^(wa_web_|WABrowserId|WAWebSite|wa_biz|wajs|wa_|WA_)/i,
  facebook: /^(c_user|xs|datr)$/i,
  instagram: /^(sessionid|ds_user_id|csrftoken)$/i,
};
async function sessionState(ch, senderId) {
  const part = 'persist:' + ch + '-' + (senderId || 'main');
  let cookies = [];
  try { cookies = await session.fromPartition(part).cookies.get({}); } catch (e) { cookies = []; }
  const names = cookies.map((c) => c.name);
  const re = SESSION_COOKIE_RE[ch];
  let connected = false;
  if (ch === 'facebook') connected = names.includes('c_user') && names.includes('xs');
  else if (re) connected = names.some((n) => re.test(n));
  const hit = names.filter((n) => (re ? re.test(n) : false)).slice(0, 6);
  let account = '';
  if (ch === 'facebook') { const c = cookies.find((x) => x.name === 'c_user'); account = c ? c.value : ''; }
  return { connected: connected, cookieNames: hit, total: cookies.length, account: account };
}

async function probeChannel(ch, senderId, opts) {
  const w = getChanWin(ch, senderId, !!(opts && opts.show));
  const o = opts || {};
  const ss = await sessionState(ch, senderId);
  if (ss.connected && o.load !== true) {
    const patch0 = { status: 'connected', lastCheck: new Date().toISOString(), name: ss.account || '', source: 'cookies' };
    chanStore.set(chanKey(ch, senderId), patch0);
    deskLog(ch, senderId, 'session', 'متصل من الكوكيز (' + ss.cookieNames.join(',') + ') من ' + ss.total);
    return { ok: true, status: 'connected', name: ss.account || '', pages: [], adAccounts: [], via: 'cookies' };
  }
  try {
    if (o.load !== false) {
      await w.loadURL(o.url || chan.LOGIN_URL[ch]).catch(() => {});
      await chan.sleep(o.wait || 7000);
    }
    const res = (await chanExec(w, chan.PROBE[ch])) || {};
    const key = chanKey(ch, senderId);
    let status = 'off';
    if (ch === 'whatsapp') status = res.loggedIn ? 'connected' : (res.needsQr ? 'needs_qr' : 'off');
    else status = res.loggedIn ? 'connected' : 'off';
    if (!res.loggedIn && ss.connected) { status = 'connected'; }
    const patch = { status: status, lastCheck: new Date().toISOString() };
    if (res.title) patch.name = res.title;
    if (ch === 'whatsapp') {
      // اسم الحساب ورقمه من الجلسة نفسها
      if (res.name) patch.name = String(res.name).slice(0, 60);
      if (res.phone) patch.handle = '+' + String(res.phone);
      if (!patch.name && res.phone) patch.name = '+' + String(res.phone);
    }
    if (res.handles && res.handles.length) patch.handle = '@' + res.handles[0];
    if (res.pages && res.pages.length) patch.pages = res.pages.slice(0, 20);
    if (res.adAccounts && res.adAccounts.length) patch.adAccounts = res.adAccounts.slice(0, 20);
    chanStore.set(key, patch);
    deskLog(ch, senderId, 'probe', status + (patch.name ? ' — ' + patch.name : '') + (patch.handle ? ' ' + patch.handle : ''));
    return { ok: true, status: status, name: patch.name || '', handle: patch.handle || '', pages: patch.pages || [], adAccounts: patch.adAccounts || [], signals: res.signals || null };
  } catch (e) {
    return { ok: false, status: 'off', error: 'تعذر فحص الجلسة' };
  }
}

async function typeAndSend(w, ch, text) {
  const sel = COMPOSER[ch];
  const focused = await chanExec(w, `(() => { const el = document.querySelector('${sel}'); if (!el) return false; el.focus(); return true; })()`);
  if (!focused) return { ok: false, error: 'مش لاقي مربع الكتابة' };
  await chan.sleep(800);
  w.webContents.insertText(String(text || ''));
  await chan.sleep(900);
  w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
  w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
  await chan.sleep(2500);
  return { ok: true };
}

async function sendOne(ch, senderId, to, text) {
  const w = getChanWin(ch, senderId, false);
  const digits = String(to || '').replace(/[^0-9]/g, '');
  if (ch === 'whatsapp') {
    if (digits.length < 8) return { ok: false, error: 'رقم غير صالح' };
    await w.loadURL('https://web.whatsapp.com/send?phone=' + digits + '&text=' + encodeURIComponent(text)).catch(() => {});
    await chan.sleep(9000);
    const clicked = await chanExec(w, `(() => { const b = document.querySelector('[data-testid="send"], span[data-icon="send"], [aria-label="Send"], [aria-label="إرسال"]'); if (b) { b.click(); return true; } return false; })()`);
    if (clicked) return { ok: true, how: 'button' };
    const typed = await typeAndSend(w, ch, '');
    return typed.ok ? { ok: true, how: 'enter' } : typed;
  }
  // فيسبوك / إنستجرام: افتح المحادثة بالبحث عن الاسم
  await w.loadURL(chan.HOME_URL[ch]).catch(() => {});
  await chan.sleep(8000);
  const searchSel = SEARCH_BOX[ch];
  const ok = await chanExec(w, `(() => { const el = document.querySelector('${searchSel}'); if (!el) return false; el.focus(); return true; })()`);
  if (!ok) return { ok: false, error: 'مش لاقي مربع البحث' };
  w.webContents.insertText(String(to || ''));
  await chan.sleep(3500);
  const opened = await chanExec(w, `(() => { const items = [...document.querySelectorAll('[role="listitem"], [role="option"], li a, a[role="link"]')]; const first = items.find((e) => e.offsetParent !== null); if (first) { first.click(); return true; } return false; })()`);
  if (!opened) return { ok: false, error: 'مش لاقي المحادثة' };
  await chan.sleep(4500);
  return typeAndSend(w, ch, text);
}

// بوابة الربط المدمجة: نافذة صغيرة فيها تابات للتلات قنوات، والجلسة بتتحفظ لكل قناة
const GW_URL = {
  facebook: chan.LOGIN_URL.facebook,
  instagram: chan.LOGIN_URL.instagram,
  whatsapp: chan.LOGIN_URL.whatsapp,
};
const probeWins = {};
const probeLoaded = {};
function probeWin(ch) {
  const cur = probeWins[ch];
  if (cur && !cur.isDestroyed()) return cur;
  const w = new BrowserWindow({
    show: false,
    width: 1024,
    height: 780,
    webPreferences: {
      partition: 'persist:' + ch + '-main',
      preload: path.join(__dirname, 'pagehook.js'),
      contextIsolation: false,
      nodeIntegration: false,
    },
  });
  try { w.webContents.setUserAgent(MODERN_UA); } catch (e) { /* ignore */ }
  probeWins[ch] = w;
  w.on('closed', () => { delete probeWins[ch]; delete probeLoaded[ch]; });
  return w;
}

async function probeWinReady(ch, url, waitMs) {
  const w = probeWin(ch);
  try {
    if (!probeLoaded[ch] || w.webContents.getURL() !== url) {
      await Promise.race([w.loadURL(url).catch(() => null), chan.sleep(20000)]);
      probeLoaded[ch] = true;
      await chan.sleep(waitMs || 6000);
    }
  } catch (e) { /* ignore */ }
  return w;
}

let gatewayWin = null;
let gatewayView = null;
let gatewayCh = 'facebook';

function gwAttach(ch) {
  if (!gatewayWin || gatewayWin.isDestroyed()) return;
  const c = GW_URL[ch] ? ch : 'facebook';
  gatewayCh = c;
  if (gatewayView) {
    try { gatewayWin.removeBrowserView(gatewayView); gatewayView.webContents.destroy(); } catch (e) { /* ignore */ }
    gatewayView = null;
  }
  const part = 'persist:' + c + '-main';
  const ua = uaFor(part);
  gatewayView = new BrowserView({ webPreferences: { partition: part, preload: path.join(__dirname, 'pagehook.js'), contextIsolation: false, nodeIntegration: false } });
  gatewayWin.addBrowserView(gatewayView);
  const size = gatewayWin.getContentSize();
  gatewayView.setBounds({ x: 0, y: 64, width: size[0], height: Math.max(120, size[1] - 64) });
  gatewayView.setAutoResize({ width: true, height: true });
  try { gatewayView.webContents.setUserAgent(ua); } catch (e) { /* ignore */ }
  gatewayView.webContents.loadURL(GW_URL[c]).catch(() => {});
  gatewayView.webContents.on('did-navigate', () => { setTimeout(() => { recheckAllSessions('تنقل في البوابة'); }, 4000); });
  gatewayView.webContents.once('did-finish-load', () => {
    deskLog(c, 'main', 'ua', 'UA المرسل: ' + ua.slice(0, 100));
    reloadIfRejected(gatewayView.webContents, 1).then((bad) => { if (!bad) deskLog(c, 'main', 'ua-ok', 'الصفحة قبلت المتصفح'); });
  });
  deskLog(c, 'main', 'connect', 'بوابة الربط: فتحنا ' + GW_URL[c]);
}

function openGateway(ch) {
  if (!gatewayWin || gatewayWin.isDestroyed()) {
    gatewayWin = new BrowserWindow({
      width: 620,
      height: 840,
      title: 'بوابة الربط — Amir++ Sender',
      icon: brandIcon() || undefined,
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
    });
    gatewayWin.loadFile(path.join(__dirname, 'gateway.html'));
    gatewayWin.on('closed', () => {
      gatewayWin = null;
      gatewayView = null;
      try { if (win && !win.isDestroyed()) { win.webContents.send('gateway:closed'); win.show(); win.focus(); } } catch (e) { /* ignore */ }
      recheckAllSessions('قفل البوابة');
    });
    gatewayWin.webContents.on('did-finish-load', () => gwAttach(ch || gatewayCh));
  } else {
    gatewayWin.show();
    gwAttach(ch || gatewayCh);
  }
}

ipcMain.handle('gateway:open', async (_e, payload) => {
  const ch = String((payload && payload.channel) || 'facebook');
  try {
    if (ch === 'whatsapp') {
      // واتساب: نافذة واحدة بس للربط والسحب (مفيش بوابة منفصلة فوقها)
      const w1 = waSingleWin(true);
      // البرنامج الرئيسي يفضل ظاهر — نافذة واتساب جنبه
      try {
        if (win && !win.isDestroyed()) {
          const b = win.getBounds();
          const wb = w1.getBounds();
          w1.setBounds({ x: b.x + b.width + 8, y: b.y, width: wb.width, height: wb.height });
          win.show(); win.focus();
          w1.show(); w1.focus();
        }
      } catch (e) { /* ignore */ }
      startWaWatch();
      const cnt = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible()).length;
      deskLog(ch, 'main', 'gateway', 'فتحنا نافذة واتساب واحدة — نوافذ ظاهرة: ' + cnt);
      return { ok: true, channel: 'whatsapp', single: true, windows: cnt };
    }
    openGateway(ch);
    deskLog(ch, 'main', 'gateway', 'فتح البوابة على ' + (GW_URL[ch] || '?'));
    return { ok: true, channel: gatewayCh };
  } catch (err) {
    deskLog(ch, 'main', 'fail', 'بوابة الربط فشلت: ' + String((err && err.message) || err) + ' | ' + String((err && err.stack) || '').slice(0, 300));
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('gateway:close', async () => {
  try {
    if (gatewayWin && !gatewayWin.isDestroyed()) gatewayWin.close();
    if (win && !win.isDestroyed()) { win.show(); win.focus(); }
  } catch (e) { /* ignore */ }
  return { ok: true };
});

ipcMain.handle('gateway:tab', async (_e, payload) => {
  const tch = String((payload && payload.channel) || 'facebook');
  if (tch === 'whatsapp') {
    waSingleWin(true);
    return { ok: true, channel: 'whatsapp', single: true };
  }
  gwAttach(tch);
  return { ok: true, channel: gatewayCh };
});

async function domStatus(ch, opts) {
  // 1) البوابة لو مفتوحة  2) نافذة مخفية بنفس الجلسة  3) الكوكيز
  const cs = await sessionState(ch, 'main');
  let wc = null;
  let via = 'cookies';
  try {
    if (gatewayView && !gatewayView.webContents.isDestroyed() && gatewayCh === ch) {
      wc = gatewayView.webContents;
      via = 'gateway';
    } else if (ch === 'whatsapp' && waWin && !waWin.isDestroyed() && String(waWin.webContents.getURL() || '').indexOf('whatsapp.com') > -1) {
      // نافذة واتساب الحقيقية هي المرجع — مش نافذة مخفية
      wc = waWin.webContents;
      via = 'wa-win';
    } else if ((opts && opts.allowHidden) || cs.connected) {
      const w = await probeWinReady(ch, GW_URL[ch] || chan.HOME_URL[ch], 5000);
      wc = w.webContents;
      via = 'hidden';
    }
  } catch (e) { /* ignore */ }
  let res = null;
  if (wc) {
    const tries = ch === 'whatsapp' ? 6 : 1;
    for (let i = 0; i < tries; i++) {
      try { res = (await wc.executeJavaScript(chan.PROBE[ch], true)) || null; } catch (e) { res = null; }
      if (ch !== 'whatsapp') break;
      if (res && res.loggedIn) break;
      await chan.sleep(2500);
    }
  }
  let status = 'off';
  if (res) {
    if (ch === 'whatsapp') status = res.loggedIn ? 'connected' : (res.needsQr ? 'needs_qr' : 'off');
    else status = res.loggedIn ? 'connected' : 'off';
  }
  if (status !== 'connected' && cs.connected) status = 'connected';
  const sig = (res && res.signals) ? (' signals=' + JSON.stringify(res.signals).slice(0, 160)) : '';
  deskLog(ch, 'main', 'probe-tab', 'البوابة الحالية=' + gatewayCh + ' | بنقرا من=' + via + ' | ' + String((res && res.url) || ''));
  deskLog(ch, 'main', 'session', 'فحص(' + via + '): dom=' + (res && res.loggedIn ? 'داخل' : (res ? 'خارج' : 'مفيش قراءة')) + ' كوكيز=' + (cs.connected ? 'موجودة' : 'مفيش') + ' (' + cs.cookieNames.join(',') + ') إجمالي ' + cs.total + sig + ' → ' + status);
  return { status: status, res: res, cs: cs, via: via };
}

ipcMain.handle('gateway:status', async (_e, payload) => {
  const ch = String((payload && payload.channel) || gatewayCh);
  try {
    const st = await domStatus(ch, { allowHidden: true });
    const res = st.res || {};
    return { ok: true, status: st.status, name: res.title || '', pages: res.pages || [], adAccounts: res.adAccounts || [], handles: res.handles || [], via: st.via };
  } catch (e) {
    deskLog(ch, 'main', 'pages-fail', 'قراءة حالة البوابة فشلت: ' + String((e && e.message) || e).slice(0, 200));
    return { ok: false, status: 'off', error: String((e && e.message) || e).slice(0, 200) };
  }
});

// فحص الجلسات لما نافذة البرنامج ترجع للتركيز أو بعد أي تنقل في البوابة
async function recheckAllSessions(why) {
  for (const ch of ['facebook', 'instagram', 'whatsapp']) {
    try {
      const st = await domStatus(ch, { allowHidden: ch === 'whatsapp' });
      const connected = st.status === 'connected';
      chanStore.set(chanKey(ch, 'main'), { status: connected ? 'connected' : 'off', lastCheck: new Date().toISOString() });
      deskLog(ch, 'main', 'recheck', why + ' → ' + (connected ? 'متصل' : 'غير متصل') + ' via ' + st.via);
      try { if (win && !win.isDestroyed()) win.webContents.send('channel:session', { channel: ch, connected: connected }); } catch (e) { /* ignore */ }
    } catch (e) { /* ignore */ }
  }
}

ipcMain.handle('pages:scan', async (_e, payload) => {
  const ch = String((payload && payload.channel) || 'facebook');
  const script = chan.PAGES_SCRIPT[ch];
  if (!script) return { ok: false, reason: 'read_failed', error: 'قناة مش مدعومة' };
  // المصدر الأول: صفحة «الصفحات» بتاعة الحساب (فيها الاسم + الـ ID من لينك الصفحة)
  // أكتر من مصدر — وكل مصدر بيتسجل بعدده، والدمج بيمنع التكرار
  const sources = [
    { name: 'your_pages', url: 'https://www.facebook.com/pages/?category=your_pages', wait: 7000 },
    { name: 'business', url: 'https://business.facebook.com/latest/settings/pages', wait: 5000 },
    { name: 'switcher', url: 'https://business.facebook.com/latest/home', wait: 5000 },
  ];
  let last = { ok: false, reason: 'read_failed', error: 'مش لاقي صفحات' };
  const merged = [];
  const seen = {};
  const counts = {};
  const mkScanWin = () => {
    const w = new BrowserWindow({
      show: false,
      width: 1200,
      height: 900,
      webPreferences: {
        partition: 'persist:' + ch + '-main',
        preload: path.join(__dirname, 'pagehook.js'),
        contextIsolation: false,
        nodeIntegration: false,
      },
    });
    try { w.webContents.setUserAgent(MODERN_UA); } catch (e) { /* ignore */ }
    return w;
  };
  const safeExec = async (wc, code, ms) => {
    if (!wc || wc.isDestroyed()) return { ok: false, reason: 'destroyed', error: 'النافذة اتقفلت' };
    return await Promise.race([
      wc.executeJavaScript(code, true).catch((e) => ({ ok: false, reason: 'destroyed', error: String((e && e.message) || e) })),
      chan.sleep(ms).then(() => ({ ok: false, reason: 'timeout', error: 'القراءة خدت وقت طويل' })),
    ]);
  };
  for (const src of sources) {
    let w = null;
    try {
      w = mkScanWin();
      await Promise.race([w.loadURL(src.url).catch(() => null), chan.sleep(12000)]);
      await chan.sleep(src.wait);
      let r = await safeExec(w.webContents, script, 15000);
      if (r && r.reason === 'destroyed') {
        try { if (w && !w.isDestroyed()) w.destroy(); } catch (e) { /* ignore */ }
        w = mkScanWin();
        await Promise.race([w.loadURL(src.url).catch(() => null), chan.sleep(12000)]);
        await chan.sleep(src.wait);
        r = await safeExec(w.webContents, script, 15000);
      }
      const list = (r && r.ok && Array.isArray(r.pages)) ? r.pages : [];
      counts[src.name] = list.length;
      for (const pg of list) {
        const id = String((pg && pg.id) || '').trim();
        const nm = String((pg && pg.name) || '').trim();
        if (!nm) continue;
        const key = id || ('name:' + nm);
        if (seen[key]) continue;
        seen[key] = 1;
        merged.push({ id: id, name: nm, picture: String((pg && pg.picture) || ''), source: src.name });
      }
      if (!r || !r.ok) {
        last = r || { ok: false, reason: 'read_failed', error: 'رد فاضي' };
        deskLog(ch, 'main', 'pages-fail', src.name + ' → ' + (last.reason || '؟') + ': ' + String(last.error || '').slice(0, 120));
      }
    } catch (e) {
      counts[src.name] = counts[src.name] || 0;
      deskLog(ch, 'main', 'pages-fail', 'استثناء في ' + src.name + ': ' + String((e && e.message) || e).slice(0, 140));
    } finally {
      try { if (w && !w.isDestroyed()) w.destroy(); } catch (e) { /* ignore */ }
    }
  }
  deskLog(ch, 'main', 'pages-source', sources.map((x) => 'name=' + x.name + ' count=' + (counts[x.name] || 0)).join(' / ') + ' / merged=' + merged.length);
  if (merged.length) {
    return { ok: true, pages: merged, url: sources[0].url, via: 'merged', sources: sources.map((x) => ({ name: x.name, count: counts[x.name] || 0 })) };
  }
  return last;
});

ipcMain.handle('desk:log', async (_e, payload) => {
  try {
    deskLog(String((payload && payload.channel) || 'app'), 'main', String((payload && payload.action) || 'log'), String((payload && payload.detail) || '').slice(0, 300));
    return { ok: true };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});

ipcMain.handle('channel:connect', async (_e, payload) => {
  const ch = String((payload && payload.channel) || '');
  if (!CH_TITLE[ch]) return { ok: false, error: 'قناة غير معروفة' };
  const senderId = String((payload && payload.senderId) || 'main');
  const w = getChanWin(ch, senderId, true);
  await w.loadURL(chan.LOGIN_URL[ch]).catch(() => {});
  if (ch === 'whatsapp') startWaWatch();
  deskLog(ch, senderId, 'connect', 'فتحنا نافذة تسجيل الدخول بجلسة محفوظة');
  return { ok: true, partition: 'persist:' + ch + '-' + senderId };
});

ipcMain.handle('channel:status', async (_e, payload) => {
  const ch = String((payload && payload.channel) || '');
  if (!CH_TITLE[ch]) return { ok: false, error: 'قناة غير معروفة' };
  return probeChannel(ch, String((payload && payload.senderId) || 'main'), { show: false, load: !!(payload && payload.reload) });
});

ipcMain.handle('channel:test-send', async (_e, payload) => {
  const ch = String((payload && payload.channel) || 'whatsapp');
  const to = String((payload && payload.to) || '').replace(/[^0-9]/g, '');
  const text = String((payload && payload.text) || 'رسالة تجريبية من Amir++ Sender ✅');
  deskLog(ch, 'main', 'test-step', 'اختبار إرسال → ' + (to || 'بدون رقم') + ' | نص: ' + text.slice(0, 40));
  const st = await domStatus(ch, { allowHidden: true });
  deskLog(ch, 'main', 'test-step', 'حالة الجلسة قبل الإرسال: ' + st.status + ' (via ' + st.via + ')');
  if (st.status !== 'connected') return { ok: false, error: 'الجلسة مش متصلة (' + st.status + ')' };
  if (ch === 'whatsapp') {
    if (to.length < 8) return { ok: false, error: 'اكتب رقم صحيح' };
    const r = await sendOne(ch, 'main', to, text);
    deskLog(ch, 'main', 'test-step', 'الإرسال: ' + (r.ok ? 'تم الضغط على إرسال (' + (r.how || '') + ')' : 'فشل — ' + (r.error || '')));
    await chan.sleep(4000);
    const w = getChanWin(ch, 'main', false);
    const info = await chanExec(w, `(() => {
      try {
        const out = [...document.querySelectorAll('#main div.message-out, #main .message-out')];
        const last = out[out.length - 1];
        const txt = last ? (last.innerText || '').slice(0, 120) : '';
        let state = 'none';
        if (last) {
          if (last.querySelector('[data-icon="msg-dblcheck"], [data-icon="msg-dblcheck-ack"]')) state = 'delivered';
          else if (last.querySelector('[data-icon="msg-check"]')) state = 'sent';
          else if (last.querySelector('[data-icon="msg-time"], [data-icon="msg-time-ack"]')) state = 'pending';
          else state = 'no-tick';
        }
        return { txt: txt, state: state, count: out.length, url: location.href };
      } catch (e) { return { txt: '', state: 'err', count: 0 }; }
    })()`) || {};
    const matched = !!(info && info.txt && text.slice(0, 10) && info.txt.indexOf(text.slice(0, 10)) >= 0);
    deskLog(ch, 'main', 'test-verify', 'الفقاعة الأخيرة: ' + String(info.state || '?') + ' | ظهر النص: ' + (matched ? 'أيوه' : 'لأ') + ' | عدد الفقاعات: ' + String(info.count || 0));
    const okAll = !!r.ok && matched && (info.state === 'sent' || info.state === 'delivered' || info.state === 'pending' || info.state === 'no-tick');
    return { ok: okAll, sent: !!r.ok, appeared: matched, tick: String(info.state || ''), error: okAll ? '' : (r.error || 'الرسالة مش ظاهرة في المحادثة') };
  }
  // فيسبوك: نتأكد إن صفحته شغالة ومربوطة وقادر يفتح محادثة عليها
  const w = getChanWin(ch, 'main', false);
  await w.loadURL('https://business.facebook.com/latest/inbox').catch(() => {});
  await chan.sleep(9000);
  const info = await chanExec(w, `(() => {
    try {
      const body = (document.body.innerText || '');
      const composer = !!document.querySelector('div[contenteditable="true"][role="textbox"], div[aria-label][contenteditable="true"]');
      const pageName = (document.querySelector('h1, [data-testid="page-name"]') || {}).innerText || '';
      const needsLogin = !!document.querySelector('input[name="pass"], input#email');
      return { composer: composer, page: String(pageName).slice(0, 60), needsLogin: needsLogin, url: location.href, hasInbox: /inbox|صندوق|الرسائل/i.test(body) };
    } catch (e) { return {}; }
  })()`) || {};
  deskLog(ch, 'main', 'test-verify', 'فيسبوك: صفحة=' + String(info.page || '؟') + ' | مربع الكتابة=' + (info.composer ? 'موجود' : 'مفيش') + ' | محتاج دخول=' + (info.needsLogin ? 'أيوه' : 'لأ'));
  const okFb = !!info.composer && !info.needsLogin;
  return { ok: okFb, page: info.page || '', composer: !!info.composer, error: okFb ? '' : 'مش قادر أفتح محادثة الصفحة' };
});

ipcMain.handle('channel:send', async (_e, payload) => {
  if (chanSending) return { ok: false, error: 'فيه إرسال شغال بالفعل' };
  const ch = String((payload && payload.channel) || '');
  const senderId = String((payload && payload.senderId) || 'main');
  const list = Array.isArray(payload && payload.recipients) ? payload.recipients : [];
  const text = String((payload && payload.text) || '').trim();
  if (!CH_TITLE[ch] || !list.length || !text) return { ok: false, error: 'بيانات ناقصة' };
  chanSending = true;
  const key = chanKey(ch, senderId);
  const st = chanStore.get(key);
  const dailyLimit = Math.max(10, Number((payload && payload.dailyLimit) || st.dailyLimit || 100));
  const pacing = { minSec: Number((payload && payload.minSec) || 45), maxSec: Number((payload && payload.maxSec) || 180) };
  const results = [];
  try {
    for (let i = 0; i < list.length; i++) {
      const cur = chanStore.get(key);
      if (cur.stopped) { results.push({ to: list[i], ok: false, error: 'متوقف: ' + (cur.stopReason || '') }); break; }
      if (Number(cur.sentToday || 0) >= dailyLimit) {
        chanStore.set(key, { stopped: true, stopReason: 'وصلنا الحد اليومي (' + dailyLimit + ')' });
        deskLog(ch, senderId, 'stop', 'الحد اليومي ' + dailyLimit);
        break;
      }
      const to = String(list[i] || '');
      const r = await sendOne(ch, senderId, to, text);
      results.push({ to: to, ok: r.ok, error: r.error || '' });
      if (r.ok) {
        const upd = chanStore.get(key);
        chanStore.set(key, { sentToday: Number(upd.sentToday || 0) + 1, lastSentAt: new Date().toISOString() });
        deskLog(ch, senderId, 'sent', 'تم الإرسال لـ ' + to);
      } else {
        deskLog(ch, senderId, 'fail', (r.error || 'فشل') + ' — ' + to);
        if (ch === 'whatsapp') {
          const probe = await probeChannel(ch, senderId, { show: false, load: false });
          if (probe.status !== 'connected') {
            chanStore.set(key, { stopped: true, stopReason: 'الجلسة اتقطعت' });
            deskLog(ch, senderId, 'stop', 'الجلسة اتقطعت — وقفنا');
            break;
          }
        }
      }
      if (i < list.length - 1) {
        const wait = chan.nextDelayMs(pacing);
        deskLog(ch, senderId, 'wait', 'تهدئة ' + Math.round(wait / 1000) + ' ثانية');
        await chan.sleep(wait);
      }
    }
    return { ok: true, results: results };
  } finally {
    chanSending = false;
  }
});

ipcMain.handle('campaign:kick', async (_e, payload) => {
  const id = String((payload && payload.id) || '');
  if (!id) return { ok: false, error: 'مفيش حملة' };
  campaignLoop(id);
  return { ok: true };
});

ipcMain.handle('channel:stop', () => {
  const all = Object.keys(chanStore.data || {});
  for (const k of all) chanStore.set(k, { stopped: true, stopReason: 'إيقاف يدوي' });
  return { ok: true };
});

ipcMain.handle('channel:list', async () => {
  const out = [];
  const data = chanStore.data || {};
  for (const k of Object.keys(data)) {
    const parts = k.split(':');
    out.push(Object.assign({ channel: parts[0], senderId: parts.slice(1).join(':') }, data[k]));
  }
  return { ok: true, sessions: out };
});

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

let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch {
  autoUpdater = null;
}

if (autoUpdater) {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  try { autoUpdater.setFeedURL({ provider: 'generic', url: APP_URL + '/updates' }); } catch { /* ignore */ }
  autoUpdater.on('update-available', (info) => updateStatus({ phase: 'available', version: (info && info.version) || '' }));
  autoUpdater.on('download-progress', (pr) => {
    const pct = Math.round((pr && pr.percent) || 0);
    const transferred = Math.round((pr && pr.transferred) || 0);
    const total = Math.round((pr && pr.total) || 0);
    updateStatus({ phase: 'download', pct: pct, transferred: transferred, total: total });
    // نسجل الحجم الحقيقي اللي اتنزل عشان نقيس التحديث التفاضلي
    if (!global.__updLogged || pct >= 100) {
      global.__updLogged = true;
      deskLog('update', 'main', 'progress', 'نزّل ' + (transferred / 1048576).toFixed(1) + ' ميجا من ' + (total / 1048576).toFixed(1) + ' ميجا (' + pct + '%)');
    }
  });
  autoUpdater.on('update-downloaded', () => {
    updateStatus({ phase: 'restart', pct: 100 });
    setTimeout(() => { try { autoUpdater.quitAndInstall(true, true); } catch { /* ignore */ } }, 900);
  });
  autoUpdater.on('error', (err) => updateStatus({ phase: 'error', error: String((err && err.message) || err) }));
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

function downloadTo(url, dest, onProgress, expectedTotal) {
  return new Promise((resolve, reject) => {
    const req = net.request(url);
    let stall = null;
    let done = false;
    const clearStall = () => { if (stall) { clearTimeout(stall); stall = null; } };
    const armStall = () => {
      clearStall();
      stall = setTimeout(() => {
        if (done) return;
        done = true;
        try { req.abort(); } catch (e) { /* ignore */ }
        reject(new Error('التحميل وقف — مفيش بيانات من ٢٥ ثانية'));
      }, 25000);
    };
    armStall();
    req.on('response', (res) => {
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        done = true; clearStall();
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      // لو السيرفر مبعش حجم، نستخدم الحجم المتوقع من معلومات التحديث
      const total = Number(res.headers['content-length'] || 0) || Number(expectedTotal || 0);
      let got = 0;
      let last = 0;
      const ws = fs.createWriteStream(dest);
      ws.on('error', (err) => { done = true; clearStall(); try { res.destroy(); } catch (e) { /* ignore */ } reject(err); });
      if (onProgress) { try { onProgress({ transferred: 0, total: total }); } catch (e) { /* ignore */ } }
      res.on('data', (chunk) => {
        armStall();
        ws.write(chunk);
        got += chunk.length;
        const now = Date.now();
        if (onProgress && (now - last > 150)) {
          last = now;
          try { onProgress({ transferred: got, total: total }); } catch (e) { /* ignore */ }
        }
      });
      res.on('end', () => ws.end(() => {
        done = true; clearStall();
        if (onProgress) { try { onProgress({ transferred: got, total: total || got }); } catch (e) { /* ignore */ } }
        resolve(dest);
      }));
      res.on('error', (err) => { done = true; clearStall(); reject(err); });
    });
    req.on('error', (err) => { done = true; clearStall(); reject(err); });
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

// تحديث الكود بس: ينزّل app.asar الجديد (ميجا قليلة) ويستبدله بأمان عند إعادة التشغيل
async function applyAsarUpdate(info) {
  if (!info || !info.asar || !info.asar.url) return { ok: false, noAsar: true };
  const tmpRoot = path.join(app.getPath('temp'), 'amirpp-asar-' + Date.now());
  // مش بنكتب على مسار .asar: Electron بيحقن fs ويعتبر أي مسار .asar أرشيف → «Invalid package»
  const asarPath = path.join(tmpRoot, 'update-asar.bin');
  try {
    // ننضف أي مجلدات تحديث قديمة الأول
    try {
      const base = app.getPath('temp');
      for (const d of fs.readdirSync(base)) {
        if (d.indexOf('amirpp-asar-') === 0 || d.indexOf('amirpp-update-') === 0) {
          try { fs.rmSync(path.join(base, d), { recursive: true, force: true }); } catch (e) { /* ignore */ }
        }
      }
    } catch (e) { /* ignore */ }
    fs.mkdirSync(tmpRoot, { recursive: true });
    const expectAsar = Number(info.asar.size || 0);
    updateStatus({ phase: 'download', pct: 0, transferred: 0, total: expectAsar });
    let asarLastT = 0;
    let asarLastB = 0;
    let asarBps = 0;
    await downloadTo(APP_URL + info.asar.url, asarPath, (pr) => {
      const total = pr.total || expectAsar;
      const now = Date.now();
      if (asarLastT && now > asarLastT) {
        const dt = (now - asarLastT) / 1000;
        const db = pr.transferred - asarLastB;
        if (dt > 0.2 && db >= 0) asarBps = db / dt;
      }
      asarLastT = now;
      asarLastB = pr.transferred;
      const pct = total ? Math.min(99, Math.floor((pr.transferred / total) * 100)) : 0;
      const eta = (asarBps > 0 && total > pr.transferred) ? Math.round((total - pr.transferred) / asarBps) : null;
      updateStatus({ phase: 'download', pct: pct, transferred: pr.transferred, total: total, bps: Math.round(asarBps), eta: eta });
    }, expectAsar);
    const buf = fs.readFileSync(asarPath);
    if (expectAsar && buf.length !== expectAsar) {
      deskLog('update', 'main', 'asar-fail', 'حجم app.asar مش مطابق: ' + buf.length + ' بدل ' + expectAsar);
      updateStatus({ phase: 'error', error: 'ملف التحديث ناقص — هنجرب التحديث الكامل' });
      return { ok: false, error: 'size' };
    }
    const h = crypto.createHash('sha256').update(buf).digest('hex');
    updateStatus({ phase: 'verify', pct: 100 });
    if (info.asar.sha256 && h !== String(info.asar.sha256).toLowerCase()) {
      deskLog('update', 'main', 'asar-fail', 'هاش app.asar مش مطابق (' + buf.length + ' بايت)');
      updateStatus({ phase: 'error', error: 'هاش ملف التحديث مش مطابق — هنجرب التحديث الكامل' });
      return { ok: false, error: 'hash' };
    }
    deskLog('update', 'main', 'asar-ok', 'نزّل app.asar ' + (buf.length / 1048576).toFixed(2) + ' ميجا والهاش سليم');
    const resDir = path.join(path.dirname(app.getPath('exe')), 'resources');
    const target = path.join(resDir, 'app.asar');
    const bak = path.join(resDir, 'app.asar.bak');
    const bat = path.join(tmpRoot, 'apply-asar.cmd');
    const exe = process.execPath;
    const lines = [
      '@echo off',
      'timeout /t 3 /nobreak >nul',
      'copy /y "' + target + '" "' + bak + '" >nul',
      'copy /y "' + asarPath + '" "' + target + '" >nul',
      'if errorlevel 1 goto restore',
      'start "" "' + exe + '"',
      'goto end',
      ':restore',
      'copy /y "' + bak + '" "' + target + '" >nul',
      'start "" "' + exe + '"',
      ':end',
      'rmdir /s /q "' + tmpRoot + '"',
      'del "%~f0"',
    ];
    fs.writeFileSync(bat, lines.join('\r\n'), 'utf8');
    updateStatus({ phase: 'install', pct: 100 });
    notify('تحديث Amir++ Sender', 'البرنامج هيتقفل ويشتغل تاني على النسخة ' + (info.version || '') + ' — التحديث 2 ميجا بس وبياناتك زي ما هي.');
    const child = spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    setTimeout(() => { quitting = true; app.quit(); }, 1200);
    return { ok: true, mode: 'asar' };
  } catch (e) {
    deskLog('update', 'main', 'asar-fail', String((e && e.message) || e).slice(0, 160));
    updateStatus({ phase: 'error', error: String((e && e.message) || e) });
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// قفل واحد للتحديث: أي نداء تاني بيjoin على نفس العملية بدل ما يبدأ واحدة جديدة
let updateJob = null;
function applyUpdate(info) {
  if (updateJob) return updateJob;
  updateJob = (async () => {
    try { return await applyUpdateNow(info); }
    catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
    finally { updateJob = null; }
  })();
  return updateJob;
}

async function applyUpdateNow(info) {
  if (updateBusy) return { ok: true, joined: true };
  if (!app.isPackaged) return { ok: false, error: 'التحديث بيشتغل من النسخة المثبتة بس' };
  // المسار الأساسي: app.asar بس (2 ميجا) — والكامل fallback
  if (info && info.asar && info.asar.url && !(info && info.forceFull)) {
    updateBusy = true;
    const r = await applyAsarUpdate(info);
    updateBusy = false;
    if (r && r.ok) return r;
    deskLog('update', 'main', 'asar-fallback', 'التحديث الجزئي فشل — بنكمل بالملف الكامل');
  }
  if (autoUpdater) {
    updateBusy = true;
    try {
      updateStatus({ phase: 'download', pct: 0 });
      const res = await autoUpdater.checkForUpdates();
      if (!res || !res.updateInfo) throw new Error('مفيش معلومات تحديث');
      await autoUpdater.downloadUpdate();
      updateBusy = false;
      return { ok: true, mode: 'auto' };
    } catch (e) {
      updateBusy = false;
      updateStatus({ phase: 'error', error: String((e && e.message) || e) });
      return { ok: false, error: String((e && e.message) || e) };
    }
  }
  updateBusy = true;
  const appDir = path.dirname(app.getPath('exe'));
  const tmpRoot = path.join(app.getPath('temp'), 'amirpp-update-' + Date.now());
  const zipPath = path.join(tmpRoot, 'update.zip');
  const outDir = path.join(tmpRoot, 'files');
  try {
    fs.mkdirSync(outDir, { recursive: true });
    updateStatus({ phase: 'download', pct: 0, transferred: 0, total: 0 });
    let fullLastT = 0;
    let fullLastB = 0;
    let fullBps = 0;
    await downloadTo(APP_URL + (info.url || '/dl/AmirPP-Campaigns-Portable.zip'), zipPath, (pr) => {
      const total = pr.total || 0;
      const now = Date.now();
      if (fullLastT && now > fullLastT) {
        const dt = (now - fullLastT) / 1000;
        const db = pr.transferred - fullLastB;
        if (dt > 0.2 && db >= 0) fullBps = db / dt;
      }
      fullLastT = now;
      fullLastB = pr.transferred;
      const pct = total ? Math.min(95, Math.floor((pr.transferred / total) * 100)) : 0;
      const eta = (fullBps > 0 && total > pr.transferred) ? Math.round((total - pr.transferred) / fullBps) : null;
      updateStatus({ phase: 'download', pct: pct, transferred: pr.transferred, total: total, bps: Math.round(fullBps), eta: eta });
    });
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
    notify('تحديث Amir++ Sender', 'البرنامج هيتقفل ويشتغل تاني على النسخة ' + info.version + ' — بياناتك زي ما هي.');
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



app.whenReady().then(() => {
  createWindow();
  try {
    if (win && !win.isDestroyed()) {
      win.on('focus', () => { recheckAllSessions('رجوع التركيز للبرنامج'); });
    }
  } catch (e) { /* ignore */ }
  createTray();
  poll();
  pollTimer = setInterval(poll, 20000);
  setTimeout(() => { collectAll(); }, 15000);
  setInterval(() => { collectAll(); }, 5 * 60 * 1000);
  app.setLoginItemSettings({ openAtLogin: true });
  setTimeout(() => { checkForUpdate(false); }, 12000);
  setInterval(() => { checkForUpdate(false); }, 6 * 3600 * 1000);
});

app.on('before-quit', () => {
  quitting = true;
  if (pollTimer) clearInterval(pollTimer);
  stopBridge();
});

app.on('window-all-closed', () => {
  // البرنامج بيفضل في التراي
});
