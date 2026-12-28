# -*- coding: utf-8 -*-
# زرار «تحديث» في الواجهة + بانر «فيه نسخة أحدث» + endpoint /api/version

# ---------- 1) HTML ----------
p = 'public/index.html'
s = open(p, encoding='utf-8').read()
old = '''    <div class="top-actions">
      <a class="btn ghost small" href="/download" target="_blank" rel="noopener">تحميل تطبيق ويندوز</a>'''
new = '''    <div class="top-actions">
      <button class="btn ghost small" id="btn-refresh" title="تحديث البيانات من السيرفر">⟳ تحديث</button>
      <a class="btn ghost small" href="/download" target="_blank" rel="noopener">تحميل تطبيق ويندوز</a>'''
assert old in s
s = s.replace(old, new, 1)

# بانر نسخة أحدث تحت الهيدر
old2 = '''  <div id="plan-banner" class="plan-banner hidden">'''
new2 = '''  <div id="update-banner" class="update-banner hidden">
    <div><b>فيه نسخة أحدث من البرنامج</b> <span id="update-ver" class="tiny"></span> — التحديث بيحافظ على بياناتك.</div>
    <button class="btn primary small" id="btn-do-update">حدّث دلوقتي</button>
  </div>
  <div id="plan-banner" class="plan-banner hidden">'''
assert old2 in s
s = s.replace(old2, new2, 1)
open(p, 'w', encoding='utf-8').write(s)
print('index.html patched')

# ---------- 2) app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

old_bind = """    setWaState();"""
new_bind = """    const refreshBtn = $('btn-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshAll);
    const doUpd = $('btn-do-update');
    if (doUpd) doUpd.addEventListener('click', async () => {
      if (!window.amirppDesktop || !window.amirppDesktop.applyUpdate) { toast('التحديث بيشتغل من نسخة الويندوز', 'err'); return; }
      doUpd.disabled = true;
      doUpd.textContent = 'بينزّل…';
      try {
        const r = await window.amirppDesktop.applyUpdate();
        if (!r || !r.ok) { toast((r && r.error) || 'التحديث ماقدرش يكمل', 'err'); doUpd.disabled = false; doUpd.textContent = 'حدّث دلوقتي'; }
        else toast('بينزّل ويستبدل — البرنامج هيفتح تاني لوحده', 'ok');
      } catch (e) { toast('مش قادر أحدّث: ' + e.message, 'err'); doUpd.disabled = false; doUpd.textContent = 'حدّث دلوقتي'; }
    });
    if (window.amirppDesktop && window.amirppDesktop.onUpdateStatus) {
      window.amirppDesktop.onUpdateStatus((st) => {
        const b = $('update-banner');
        if (!b || !st) return;
        if (st.phase === 'available') {
          $('update-ver').textContent = '(' + st.version + ')';
          b.classList.remove('hidden');
        }
      });
    }
    setWaState();"""
assert old_bind in j
j = j.replace(old_bind, new_bind, 1)

# دالة التحديث اليدوي
old_fn = "  async function enterApp() {"
new_fn = """  async function refreshAll() {
    const btn = $('btn-refresh');
    if (btn) { btn.disabled = true; btn.textContent = 'بيحدّث…'; }
    try {
      if (typeof saveNow === 'function') { try { await saveNow(); } catch { /* ignore */ } }
      await enterApp();
      toast('اتحدّث من السيرفر', 'ok');
    } catch (e) {
      toast('مش قادر أحدّث: ' + e.message, 'err');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '⟳ تحديث'; }
    }
  }

  async function enterApp() {"""
assert old_fn in j
j = j.replace(old_fn, new_fn, 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js patched')

# ---------- 3) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.update-banner{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:linear-gradient(180deg,#e8f7ee,#d9f2e3);border:1px solid #a8e0bf;color:#0b5f34;border-radius:14px;padding:12px 16px;margin:12px 0;font-size:14px}
.update-banner b{font-weight:900}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css patched')

# ---------- 4) worker /api/version ----------
p4 = 'src/worker.js'
w = open(p4, encoding='utf-8').read()
old_route = """    if (url.pathname.startsWith('/dl/')) {"""
new_route = """    if (url.pathname === '/api/version') {
      const body = JSON.stringify({
        version: APP_VERSION,
        url: '/dl/AmirPP-Campaigns-Portable.zip',
        archive: '/dl/' + APP_VERSION + '/AmirPP-Campaigns-Portable.zip',
        notes: 'نسخة ' + APP_VERSION + ': تحديث من جوه البرنامج، زرار تحديث البيانات، سحب عملاء واتساب الكامل.',
        releasedAt: APP_RELEASED_AT,
      });
      return new Response(body, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname.startsWith('/dl/')) {"""
assert old_route in w
w = w.replace(old_route, new_route, 1)

w = w.replace("const LATEST_VERSION = 'v1.0.0';",
              "const APP_VERSION = '1.0.1';\nconst APP_RELEASED_AT = '2026-12-27T22:50:00Z';\nconst LATEST_VERSION = 'v1.0.1';", 1)
open(p4, 'w', encoding='utf-8').write(w)
print('worker version endpoint added')
