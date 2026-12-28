# -*- coding: utf-8 -*-
# قائمة جانبية ثابتة: «مالكي» + «إعدادات البرنامج» + نسخة احتياطية

# ---------- 1) HTML ----------
p = 'public/index.html'
s = open(p, encoding='utf-8').read()

sidebar = '''
<aside id="sidebar" class="sidebar">
  <button id="sidebar-toggle" class="sb-toggle" title="طوي/فتح القائمة">☰</button>
  <div class="sb-body">
    <div class="sb-group" id="sb-owner-group">
      <div class="sb-head">👑 مالكي</div>
      <a class="sb-item" data-goto="تأكيدات الدفع" data-admin="1">تأكيدات الدفع <span class="sb-badge hidden" id="sb-pending">0</span></a>
      <a class="sb-item" data-goto="المستخدمين" data-admin="1">المستخدمين</a>
      <a class="sb-item" data-goto="إصدار البرنامج والتحديث" data-admin="1">الإصدار والتحديث</a>
      <a class="sb-item" data-goto="حدود واتساب الآمنة" data-admin="1">الاستخدام الآمن</a>
      <a class="sb-item" data-goto="سجل التدقيق" data-admin="1">سجل التدقيق</a>
      <a class="sb-item" data-goto="الأسعار والخصومات" data-admin="1">الأسعار والخصومات</a>
      <a class="sb-item" data-goto="النسخ الاحتياطي" data-admin="1">النسخ الاحتياطي</a>
    </div>
    <div class="sb-group">
      <div class="sb-head">⚙️ إعدادات البرنامج</div>
      <a class="sb-item" data-goto="الحساب">الحساب</a>
      <a class="sb-item" data-goto="قناة الإرسال">الأرقام والقنوات</a>
      <a class="sb-item" data-goto="إعدادات الإرسال">وتيرة الإرسال</a>
      <a class="sb-item" data-goto="سحب عملاء واتساب">سحب العملاء</a>
      <a class="sb-item" data-action="update">التحديث</a>
      <a class="sb-item" data-action="refresh">تحديث البيانات</a>
    </div>
  </div>
</aside>
'''
anchor = '<div id="toast" class="toast hidden"></div>'
assert anchor in s
s = s.replace(anchor, sidebar + '\n' + anchor, 1)

# كارت الأسعار والخصومات + النسخ الاحتياطي في لوحة المالك
old_prices = '<div class="card">\n      <div class="card-head"><h2>سجل التدقيق (Audit)</h2></div>'
if old_prices not in s:
    old_prices = '<div class="card">\n      <div class="card-head"><h2>سجل التدقيق (Audit)</h2></div>'
new_cards = '''<div class="card" id="card-prices">
      <div class="card-head"><h2>الأسعار والخصومات</h2><span class="pill" id="prices-pill">—</span></div>
      <p class="tiny muted">كل سطر: عدد الرسايل ثم السعر بالجنيه. السطر «0,4900» معناه الباقة اللانهائية (سنة). التغيير بيظهر فورًا في صفحة الأسعار والشراء.</p>
      <textarea id="prices-input" rows="6" dir="ltr" placeholder="1000,250&#10;2200,500&#10;10000,800&#10;20000,1200&#10;0,4900"></textarea>
      <div class="row end"><button class="btn primary small" id="prices-save">حفظ الأسعار</button><span class="tiny muted" id="prices-status"></span></div>
    </div>

    <div class="card" id="card-backup">
      <div class="card-head"><h2>النسخ الاحتياطي</h2><span class="pill green">D1</span></div>
      <p class="tiny muted">نسخة كاملة من بيانات المنصة (المستخدمين، الحملات، التحويلات، الإعدادات) في ملف JSON واحد. نزّلها واحفظها برّه السيرفر.</p>
      <div class="row end"><button class="btn primary small" id="backup-now">نزّل نسخة احتياطية الآن</button><span class="tiny muted" id="backup-status"></span></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>سجل التدقيق (Audit)</h2></div>'''
assert old_prices in s
s = s.replace(old_prices, new_cards, 1)
open(p, 'w', encoding='utf-8').write(s)
print('sidebar + cards')

# ---------- 2) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.sidebar{position:fixed;top:0;right:0;bottom:0;width:210px;background:#0b1220;color:#cfe0ff;z-index:60;padding:12px 10px;overflow-y:auto;transition:width .18s ease;box-shadow:-6px 0 24px rgba(2,6,23,.18)}
.sidebar.collapsed{width:52px}
.sidebar.collapsed .sb-body{display:none}
.sb-toggle{background:#12a150;color:#fff;border:0;border-radius:9px;width:32px;height:32px;font-size:15px;cursor:pointer;margin-bottom:10px}
.sb-head{font-size:11.5px;font-weight:900;color:#8fa6c9;margin:12px 6px 6px}
.sb-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;border-radius:9px;font-size:13px;color:#dbe6f7;text-decoration:none;cursor:pointer}
.sb-item:hover{background:#16233a}
.sb-item.active{background:#12301f;color:#7ef0b0;font-weight:800}
.sb-badge{background:#e11d48;color:#fff;border-radius:999px;font-size:11px;padding:1px 7px;font-weight:900}
body{padding-right:210px}
body.sb-collapsed{padding-right:52px}
@media(max-width:900px){.sidebar{width:52px}.sidebar .sb-body{display:none}body{padding-right:52px}}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css')

# ---------- 3) app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

j = j.replace("    setWaState();\n    watchNewPayments();",
"""    initSidebar();
    setWaState();
    watchNewPayments();""", 1)

j = j.replace("  let lastPendingSeen = null;",
"""  function findCardByTitle(title) {
    const cards = [...document.querySelectorAll('.card, section')];
    for (const c of cards) {
      const h = c.querySelector('h2, h3');
      if (h && (h.textContent || '').indexOf(title) === 0) return c;
    }
    for (const c of cards) {
      const h = c.querySelector('h2, h3');
      if (h && (h.textContent || '').indexOf(title) >= 0) return c;
    }
    return null;
  }

  function goToSection(title, needAdmin) {
    if (needAdmin) {
      if (state.user && (state.user.role === 'admin' || state.user.owner)) {
        showAdmin();
        setTimeout(() => {
          const card = findCardByTitle(title);
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 350);
      } else {
        toast('القسم ده للمالك بس', 'err');
      }
      return;
    }
    showApp();
    setTimeout(() => {
      const card = findCardByTitle(title);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else toast('مش لاقي القسم ده', 'err');
    }, 250);
  }

  function initSidebar() {
    const sb = $('sidebar');
    if (!sb) return;
    const collapsed = localStorage.getItem('mc_sb') === '1';
    if (collapsed) { sb.classList.add('collapsed'); document.body.classList.add('sb-collapsed'); }
    const tg = $('sidebar-toggle');
    if (tg) tg.addEventListener('click', () => {
      const now = sb.classList.toggle('collapsed');
      document.body.classList.toggle('sb-collapsed', now);
      localStorage.setItem('mc_sb', now ? '1' : '0');
    });
    const isOwner = !!(state.user && (state.user.owner || state.user.role === 'admin'));
    const ownerGroup = $('sb-owner-group');
    if (ownerGroup) ownerGroup.classList.toggle('hidden', !isOwner);
    sb.querySelectorAll('.sb-item').forEach((item) => {
      item.addEventListener('click', () => {
        const act = item.getAttribute('data-action');
        if (act === 'refresh') { refreshAll(); return; }
        if (act === 'update') {
          if (window.amirppDesktop && window.amirppDesktop.checkUpdate) window.amirppDesktop.checkUpdate();
          else toast('التحديث بيشتغل من نسخة الويندوز', 'err');
          return;
        }
        goToSection(item.getAttribute('data-goto'), item.getAttribute('data-admin') === '1');
      });
    });
  }

  let lastPendingSeen = null;""", 1)

# عدّاد الشريط الجانبي
j = j.replace("        if ($('os-pending')) $('os-pending').textContent = pending;",
"""        if ($('os-pending')) $('os-pending').textContent = pending;
        const sbadge = $('sb-pending');
        if (sbadge) { sbadge.textContent = pending; sbadge.classList.toggle('hidden', pending === 0); }""", 1)

# أزرار الأسعار والنسخة الاحتياطية
j = j.replace("    const myWaSave = $('my-wa-save');",
"""    const pricesSave = $('prices-save');
    if (pricesSave) pricesSave.addEventListener('click', async () => {
      try {
        await api('/admin/settings', { method: 'POST', body: { packages: $('prices-input').value } });
        $('prices-status').textContent = 'اتحفظت الأسعار';
        toast('اتحفظت الأسعار — بتظهر في صفحة الأسعار', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });
    const backupNow = $('backup-now');
    if (backupNow) backupNow.addEventListener('click', () => {
      $('backup-status').textContent = 'بينزّل…';
      window.location.href = '/api/admin/backup';
    });
    const myWaSave = $('my-wa-save');""", 1)

# تعبئة الأسعار عند فتح اللوحة
j = j.replace("      api('/admin/overview').then((r) => {",
"""      api('/admin/settings').then((r) => {
        if (!r) return;
        const list = (r.packages || []).map((pk) => pk.count + ',' + pk.price).join('\\n');
        if ($('prices-input')) $('prices-input').value = list;
        if ($('prices-pill')) $('prices-pill').textContent = (r.packages || []).length + ' باقة';
      }).catch(() => {});
      api('/admin/overview').then((r) => {""", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js sidebar')

# ---------- 4) worker: نسخة احتياطية ----------
w = 'src/worker.js'
ws = open(w, encoding='utf-8').read()
ws = ws.replace("  if (path === '/api/admin/overview' && method === 'GET') {",
"""  if (path === '/api/admin/backup' && method === 'GET') {
    const tables = ['users', 'campaigns', 'campaign_log', 'receipts', 'settings', 'notes', 'senders', 'wa_bridge', 'audit', 'blocklist'];
    const dump = { takenAt: new Date().toISOString(), version: APP_VERSION, tables: {} };
    for (const t of tables) {
      try {
        const rows = await env.DB.prepare('SELECT * FROM ' + t + ' LIMIT 5000').all();
        dump.tables[t] = rows.results || [];
      } catch (e) {
        dump.tables[t] = [];
      }
    }
    await audit(env, user, 'backup', 'تنزيل نسخة احتياطية', request);
    return new Response(JSON.stringify(dump), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="amirpp-backup-' + new Date().toISOString().slice(0, 10) + '.json"',
        'cache-control': 'no-store',
      },
    });
  }

  if (path === '/api/admin/overview' && method === 'GET') {""", 1)
open(w, 'w', encoding='utf-8').write(ws)
print('worker backup')

# ---------- 5) نسخة 1.0.8 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.8'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.7',", "version: '1.0.8',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws2 = open('src/worker.js', encoding='utf-8').read()
ws2 = ws2.replace("const APP_VERSION = '1.0.7';", "const APP_VERSION = '1.0.8';", 1)
ws2 = ws2.replace("const LATEST_VERSION = 'v1.0.7';", "const LATEST_VERSION = 'v1.0.8';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws2)
print('versions -> 1.0.8')
