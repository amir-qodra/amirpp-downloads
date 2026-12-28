import io

p = 'public/index.html'
h = io.open(p, encoding='utf-8').read()

if 'modal-connect' not in h:
    modal = """
<div class="modal-backdrop hidden" id="modal-connect">
  <div class="modal app-choice connect-modal">
    <div class="ac-logo"><img src="/logo-badge.png" alt="++Amir"></div>
    <h3 class="ac-title" id="cn-title">ربط القناة</h3>
    <p class="ac-sub" id="cn-sub">فتحنا تاب فيه صفحة تسجيل الدخول.</p>
    <ol class="cn-steps">
      <li>سجّل دخولك في التاب اللي اتفتح</li>
      <li>وافق على الصلاحيات المطلوبة</li>
      <li>ارجع هنا — الحساب بيتسجل لوحده</li>
    </ol>
    <div class="cn-field" id="cn-field">
      <label class="tiny muted" id="cn-label">اسم الصفحة / الحساب</label>
      <input id="cn-name" class="input" type="text" placeholder="اكتب الاسم هنا">
    </div>
    <div class="ac-actions">
      <button class="btn primary lg" id="cn-confirm" type="button">أكد الربط</button>
      <button class="btn ghost lg" id="cn-reopen" type="button">افتح التاب تاني</button>
      <button class="btn ghost lg" id="cn-back" type="button">العودة</button>
    </div>
    <div class="ac-hint tiny muted" id="cn-hint">مستني الربط…</div>
  </div>
</div>
"""
    marker = '<div class="modal-backdrop hidden" id="modal-app-choice">'
    assert marker in h
    h = h.replace(marker, modal + '\n' + marker, 1)

if '.cn-steps' not in h:
    css = """  .connect-modal .cn-steps { margin: 6px 0 12px; padding-inline-start: 18px; color: #475569; font-size: 13px; line-height: 2; }
  .connect-modal .cn-field { text-align: start; margin: 6px 0 10px; }
  .connect-modal .cn-field label { display: block; margin-bottom: 6px; }
  .connect-modal .cn-field input { width: 100%; }
</style>"""
    h = h.replace('</style>', css, 1)

io.open(p, 'w', encoding='utf-8').write(h)
print('index.html ok')

p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

old_handler = """        b.addEventListener('click', async () => {
          if (showAppChoice('connect')) return;
          const pageInp = rowBox.querySelector('.acc-page');
          try {
            await api('/accounts/connect', { method: 'POST', body: { channel: ch, pageName: pageInp ? pageInp.value.trim() : '', accountName: (state.user && state.user.username) || '' } });
            toast('اتربط ' + meta.label + ' ✅', 'ok');
            renderAccounts();
          } catch (e) { toast(e.message || 'مش قادر أربط', 'err'); }
        });"""
new_handler = """        b.addEventListener('click', () => { openConnect(ch); });"""
assert old_handler in s, 'connect handler not found'
s = s.replace(old_handler, new_handler, 1)

old_inp = """        if (ch === 'facebook') {
          const inp = document.createElement('input');
          inp.placeholder = 'اسم الصفحة';
          inp.className = 'acc-page';
          rowBox.appendChild(inp);
        }
"""
if old_inp in s:
    s = s.replace(old_inp, '', 1)

if 'function openConnect(' not in s:
    anchor = "  function showAppChoice(reason) {"
    block = """  let cnChannel = '';
  let cnPoll = null;
  let cnTabUrl = '';

  function openTab(url) {
    try {
      if (window.amirppDesktop && typeof window.amirppDesktop.openExternal === 'function') {
        window.amirppDesktop.openExternal(url);
        return;
      }
    } catch (e) { /* ignore */ }
    try { window.open(url, '_blank', 'noopener'); } catch (e) { /* ignore */ }
  }

  function stopCnPoll() { if (cnPoll) { clearInterval(cnPoll); cnPoll = null; } }

  async function cnCheckOnce() {
    if (!cnChannel) return false;
    try {
      const r = await api('/accounts');
      const row = (r.accounts || []).find((x) => x.channel === cnChannel && x.status === 'connected');
      if (row) {
        stopCnPoll();
        const m = $('modal-connect');
        if (m) m.classList.add('hidden');
        renderAccounts();
        toast('اتربط ' + ((CH_META[cnChannel] && CH_META[cnChannel].label) || '') + ' ✅ ' + (row.page_name || row.account_name || ''), 'ok');
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  async function openConnect(ch) {
    const meta = CH_META[ch] || { label: ch };
    let info = null;
    try { info = await api('/connect/start', { method: 'POST', body: { channel: ch } }); }
    catch (e) { toast(e.message || 'مش قادر أبدأ الربط', 'err'); return; }
    cnChannel = ch;
    cnTabUrl = info.url || '';
    openTab(cnTabUrl);
    const m = $('modal-connect');
    if (!m) return;
    if ($('cn-title')) $('cn-title').textContent = 'ربط ' + meta.label;
    if ($('cn-sub')) {
      $('cn-sub').textContent = ch === 'whatsapp'
        ? 'فتحنا تاب واتساب ويب — امسح الكود من موبايلك (واتساب ← الأجهزة المرتبطة ← ربط جهاز).'
        : info.mode === 'oauth'
          ? 'فتحنا تاب فيسبوك — سجّل دخولك ووافق على الصلاحيات، والحساب بيتسجل لوحده.'
          : 'فتحنا تاب ' + meta.label + ' — سجّل دخولك فيه، وبعدها اكتب اسم الصفحة/الحساب هنا واضغط «أكد الربط».';
    }
    const field = $('cn-field');
    if (field) field.classList.toggle('hidden', info.mode === 'oauth');
    if ($('cn-label')) $('cn-label').textContent = ch === 'facebook' ? 'اسم الصفحة' : 'اسم الحساب / الرقم';
    const nm = $('cn-name');
    if (nm) nm.value = '';
    if ($('cn-hint')) $('cn-hint').textContent = info.mode === 'oauth' ? 'مستني موافقة فيسبوك…' : 'مستني التأكيد…';
    m.classList.remove('hidden');
    stopCnPoll();
    cnPoll = setInterval(cnCheckOnce, 3000);
  }

  (function initConnectModal() {
    const m = $('modal-connect');
    if (!m) return;
    const back = $('cn-back');
    if (back) back.onclick = () => { stopCnPoll(); m.classList.add('hidden'); };
    const reopen = $('cn-reopen');
    if (reopen) reopen.onclick = () => { if (cnTabUrl) openTab(cnTabUrl); };
    const ok = $('cn-confirm');
    if (ok) ok.onclick = async () => {
      const nm = $('cn-name');
      const name = String((nm && nm.value) || '').trim();
      if (!name) { toast(cnChannel === 'facebook' ? 'اكتب اسم الصفحة الأول' : 'اكتب اسم الحساب أو الرقم الأول', 'err'); return; }
      ok.disabled = true;
      try {
        await api('/accounts/connect', { method: 'POST', body: { channel: cnChannel, pageName: name, accountName: name } });
        stopCnPoll();
        m.classList.add('hidden');
        renderAccounts();
        toast('اتربط ' + ((CH_META[cnChannel] && CH_META[cnChannel].label) || '') + ' ✅', 'ok');
      } catch (e) { toast(e.message || 'مش قادر أربط', 'err'); }
      finally { ok.disabled = false; }
    };
    window.addEventListener('focus', () => { if (cnChannel && cnPoll) cnCheckOnce(); });
  })();

"""
    assert anchor in s
    s = s.replace(anchor, block + anchor, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('app.js ok')

p = 'desktop/preload.js'
s = io.open(p, encoding='utf-8').read()
if 'openExternal' not in s:
    s = s.replace("  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),",
                  "  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),\n  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),", 1)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('preload ok')

p = 'desktop/main.js'
s = io.open(p, encoding='utf-8').read()
if "app:openExternal" not in s:
    anchor = "ipcMain.handle('wa:start', async (_e, payload) => {"
    block = """ipcMain.handle('app:openExternal', async (_e, url) => {
  try {
    const u = String(url || '');
    if (!/^https?:\\/\\//i.test(u)) return { ok: false };
    await shell.openExternal(u);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

"""
    assert anchor in s
    s = s.replace(anchor, block + anchor, 1)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('main ok')
