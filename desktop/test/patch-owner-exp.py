# -*- coding: utf-8 -*-
# تجربة المالك: شريط ذهبي + إحصائيات عامة + عدّاد أحمر + تنبيه تحويل جديد + ترتيب لوحة المالك

p = 'public/index.html'
s = open(p, encoding='utf-8').read()

# ---------- 1) نفك تداخل الكروت: نطلع كارت الإصدار وكارت الحدود برّه كارت التأكيدات ----------
rel_start = s.index('      <div class="card">\n        <div class="card-head"><h2>إصدار البرنامج والتحديث</h2>')
rel_end = s.index('      <div id="admin-receipts" class="receipts"></div>')
block = s[rel_start:rel_end]
s = s[:rel_start] + s[rel_end:]

# نحطهم بعد ما كارت التأكيدات يقفل
marker = '      <div id="admin-receipts" class="receipts"></div>\n    </div>\n'
assert marker in s
s = s.replace(marker, marker + '\n' + block.replace('      <div class="card">', '    <div class="card">', 1), 1)

# ---------- 2) إحصائيات عامة في أول لوحة المالك ----------
old_main = '  <main class="admin-main">\n'
new_main = '''  <main class="admin-main">
    <div class="owner-strip">👑 انت داخل كمالك — كل الأرقام دي بتاعة المنصة كلها مش حسابك.</div>
    <div class="owner-stats" id="owner-stats">
      <div class="ost"><div class="ost-l">الحسابات</div><div class="ost-v" id="os-users">—</div></div>
      <div class="ost"><div class="ost-l">رسايل مستهلكة</div><div class="ost-v" id="os-sent">—</div></div>
      <div class="ost"><div class="ost-l">إجمالي الإيراد</div><div class="ost-v" id="os-revenue">—</div></div>
      <div class="ost"><div class="ost-l">حملات نشطة</div><div class="ost-v" id="os-active">—</div></div>
      <div class="ost warn"><div class="ost-l">تحويلات مستنية</div><div class="ost-v" id="os-pending">—</div></div>
    </div>
'''
assert old_main in s
s = s.replace(old_main, new_main, 1)

# عنوان لوحة المالك
s = s.replace('<div class="brand-name">لوحة الأدمن</div>', '<div class="brand-name">لوحة المالك</div>', 1)
open(p, 'w', encoding='utf-8').write(s)
print('admin layout reordered')

# ---------- 3) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
body.owner-mode header.topbar{border-top:4px solid transparent;border-image:linear-gradient(90deg,#f5c542,#ffe9a8,#d4a017) 1;background:linear-gradient(180deg,#fffdf5,#fff)}
.owner-strip{background:linear-gradient(90deg,#f5c542,#ffe9a8);color:#5a3d00;font-weight:900;border-radius:12px;padding:9px 14px;margin-bottom:12px;font-size:13.5px}
.owner-stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:14px}
.ost{background:#fff;border:1px solid #e6ebf3;border-radius:14px;padding:12px 14px;box-shadow:0 4px 14px rgba(16,24,40,.05)}
.ost-l{font-size:11.5px;color:#64748b;font-weight:700}
.ost-v{font-size:20px;font-weight:900;color:#0f172a;margin-top:4px}
.ost.warn .ost-v{color:#b42318}
.owner-badge-red{background:#e11d48 !important;color:#fff !important}
@media(max-width:900px){.owner-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css added')

# ---------- 4) app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

# كلاس المالك على body + عدّاد أحمر
j = j.replace("""      const nm = $('acct-name');
      if (nm && !document.getElementById('owner-badge')) {""",
"""      document.body.classList.add('owner-mode');
      const nm = $('acct-name');
      if (nm && !document.getElementById('owner-badge')) {""", 1)

# تحميل إحصائيات المنصة
j = j.replace("      api('/admin/wa-safe').then((r) => {",
"""      api('/admin/overview').then((r) => {
        if (!r) return;
        if ($('os-users')) $('os-users').textContent = Number(r.users || 0).toLocaleString('en-US');
        if ($('os-sent')) $('os-sent').textContent = Number(r.messages || 0).toLocaleString('en-US');
        if ($('os-revenue')) $('os-revenue').textContent = Number(r.revenue || 0).toLocaleString('en-US') + ' ج.م';
        if ($('os-active')) $('os-active').textContent = Number(r.activeCampaigns || 0).toLocaleString('en-US');
        if ($('os-pending')) $('os-pending').textContent = Number(r.pending || 0).toLocaleString('en-US');
      }).catch(() => {});
      api('/admin/wa-safe').then((r) => {""", 1)

# عدّاد أحمر للتحويلات
j = j.replace("""        const badge = $('admin-badge');
        badge.textContent = pending;
        badge.classList.toggle('hidden', pending === 0);""",
"""        const badge = $('admin-badge');
        badge.textContent = pending;
        badge.classList.toggle('hidden', pending === 0);
        badge.classList.add('owner-badge-red');""", 1)

# تنبيه عند وصول تحويل جديد (كل ٦٠ ثانية)
j = j.replace("  async function refreshAll() {",
"""  let lastPendingSeen = null;
  function watchNewPayments() {
    if (!state.user || (state.user.role !== 'admin' && !state.user.owner)) return;
    setInterval(async () => {
      try {
        const r = await api('/admin/receipts');
        const pending = (r.receipts || []).filter((x) => x.status === 'pending').length;
        const badge = $('admin-badge');
        if (badge) { badge.textContent = pending; badge.classList.toggle('hidden', pending === 0); }
        if ($('os-pending')) $('os-pending').textContent = pending;
        if (lastPendingSeen !== null && pending > lastPendingSeen) {
          toast('وصلك تحويل جديد — ' + pending + ' قيد المراجعة', 'ok');
          if (window.amirppDesktop && window.amirppDesktop.notify) window.amirppDesktop.notify('تحويل جديد', 'عندك ' + pending + ' تحويل مستني مراجعة في لوحة المالك');
        }
        lastPendingSeen = pending;
      } catch { /* ignore */ }
    }, 60000);
  }

  async function refreshAll() {""", 1)

j = j.replace("    setWaState();", "    setWaState();\n    watchNewPayments();", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js owner experience')

# ---------- 5) worker: /api/admin/overview ----------
w = 'src/worker.js'
ws = open(w, encoding='utf-8').read()
ws = ws.replace("  if (path === '/api/admin/wa-safe' && method === 'GET') {",
"""  if (path === '/api/admin/overview' && method === 'GET') {
    const u = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    const sent = await env.DB.prepare("SELECT COUNT(*) AS n FROM campaign_log WHERE status IN ('sent','seen','reply')").first();
    const rev = await env.DB.prepare("SELECT COALESCE(SUM(price),0) AS s FROM receipts WHERE status = 'approved'").first();
    const act = await env.DB.prepare("SELECT COUNT(*) AS n FROM campaigns WHERE status = 'running'").first();
    const pen = await env.DB.prepare("SELECT COUNT(*) AS n FROM receipts WHERE status = 'pending'").first();
    return json({
      users: u ? Number(u.n) : 0,
      messages: sent ? Number(sent.n) : 0,
      revenue: rev ? Number(rev.s) : 0,
      activeCampaigns: act ? Number(act.n) : 0,
      pending: pen ? Number(pen.n) : 0,
    });
  }

  if (path === '/api/admin/wa-safe' && method === 'GET') {""", 1)
open(w, 'w', encoding='utf-8').write(ws)
print('worker overview')

# ---------- 6) نسخة 1.0.7 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.7'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.6',", "version: '1.0.7',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws2 = open('src/worker.js', encoding='utf-8').read()
ws2 = ws2.replace("const APP_VERSION = '1.0.6';", "const APP_VERSION = '1.0.7';", 1)
ws2 = ws2.replace("const LATEST_VERSION = 'v1.0.6';", "const LATEST_VERSION = 'v1.0.7';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws2)
print('versions -> 1.0.7')
