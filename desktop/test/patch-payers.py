# -*- coding: utf-8 -*-
# ١) جدول المستخدمين اللي دفعوا  ٢) شريط إعلان من المالك

# ---------- worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

# إعلان عام
w = w.replace("    if (url.pathname === '/api/version') {",
"""    if (url.pathname === '/api/announce') {
      let ann = null;
      try {
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'announce'").first();
        if (row && row.value) ann = JSON.parse(row.value);
      } catch (e) { ann = null; }
      const live = ann && ann.text && (!ann.expiresAt || new Date(ann.expiresAt).getTime() > Date.now());
      return new Response(JSON.stringify(live ? { id: ann.id, text: ann.text, expiresAt: ann.expiresAt || null } : { text: '' }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (url.pathname === '/api/version') {""", 1)

# إدارة الإعلان + الدافعين
w = w.replace("  if (path === '/api/admin/overview' && method === 'GET') {",
"""  if (path === '/api/admin/announce' && method === 'POST') {
    const body = await readBody(request);
    const text = String((body && body.text) || '').slice(0, 300).trim();
    const expiresAt = body && body.expiresAt ? String(body.expiresAt).slice(0, 30) : null;
    const payload = JSON.stringify({ id: crypto.randomUUID(), text, expiresAt, updatedAt: new Date().toISOString() });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'announce'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'announce'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('announce', ?)").bind(payload).run();
    await audit(env, user, 'announce', text ? 'إعلان جديد للمستخدمين' : 'مسح الإعلان', request);
    return json({ ok: true, announce: JSON.parse(payload) });
  }

  if (path === '/api/admin/payers' && method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT r.user_id, r.username, MAX(r.created_at) AS last_at, SUM(r.price) AS total, COUNT(*) AS payments,
              GROUP_CONCAT(DISTINCT r.package_label) AS packages
       FROM receipts r WHERE r.status = 'approved' GROUP BY r.user_id ORDER BY last_at DESC LIMIT 500`,
    ).all();
    const list = rows.results || [];
    for (const it of list) {
      const u = await env.DB.prepare('SELECT phone, full_name, page_name FROM users WHERE id = ?').bind(it.user_id).first();
      it.phone = (u && u.phone) || '';
      it.fullName = (u && u.full_name) || '';
      it.pageName = (u && u.page_name) || '';
    }
    return json({ payers: list });
  }

  if (path === '/api/admin/overview' && method === 'GET') {""", 1)
open(p, 'w', encoding='utf-8').write(w)
print('worker announce + payers')

# ---------- HTML ----------
h = 'public/index.html'
s = open(h, encoding='utf-8').read()

# شريط الإعلان فوق الهيدر
old_hdr = '  <header class="topbar">'
new_hdr = '''  <div id="announce-bar" class="announce-bar hidden">
    <span class="an-ico">📢</span>
    <span id="announce-text" class="an-text"></span>
    <button id="announce-close" class="an-close" title="قفل الإعلان">×</button>
  </div>
  <header class="topbar">'''
assert old_hdr in s
s = s.replace(old_hdr, new_hdr, 1)

# كروت في لوحة المالك: الإعلان + الدافعين
old_audit = '    <div class="card">\n      <div class="card-head"><h2>سجل التدقيق (Audit)</h2></div>'
new_cards = '''    <div class="card" id="card-announce">
      <div class="card-head"><h2>شريط الإعلان</h2><span class="pill" id="announce-state">مقفول</span></div>
      <p class="tiny muted">اكتب إعلان يظهر لكل المستخدمين في البرنامج وفي المتصفح — شريط مميز فوق الشاشة، والمستخدم يقدر يقفله. سيب النص فاضي و«حفظ» عشان تمسحه.</p>
      <textarea id="announce-input" rows="2" placeholder="مثال: خصم ٢٠٪ على باقة ١٠٠٠٠ رسالة لحد آخر الشهر"></textarea>
      <div class="grid-2">
        <label class="field">ينتهي في (اختياري)<input id="announce-expiry" type="date" dir="ltr"></label>
        <label class="field">معاينة<span class="tiny muted" id="announce-preview">—</span></label>
      </div>
      <div class="row end"><button class="btn primary small" id="announce-save">حفظ الإعلان</button><span class="tiny muted" id="announce-status"></span></div>
    </div>

    <div class="card" id="card-payers">
      <div class="card-head"><h2>المستخدمين اللي دفعوا</h2><span class="pill green" id="payers-count">—</span></div>
      <p class="tiny muted">كل حساب دفع فعلًا (تحويل مؤكد) — باسمه ورقمه والباقة والمبلغ. زرار «استخدمهم في حملة» بيحمّل أرقامهم كقايمة عملاء جاهزة.</p>
      <div class="row end" style="margin-bottom:10px"><button class="btn primary small" id="payers-use">استخدمهم في حملة</button><span class="tiny muted" id="payers-status"></span></div>
      <div id="payers-table"></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>سجل التدقيق (Audit)</h2></div>'''
assert old_audit in s
s = s.replace(old_audit, new_cards, 1)
open(h, 'w', encoding='utf-8').write(s)
print('html')

# ---------- CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.announce-bar{position:sticky;top:0;z-index:70;display:flex;align-items:center;gap:10px;padding:11px 16px;font-weight:900;font-size:14px;color:#3b1d00;background:linear-gradient(90deg,#ffd76e,#ffb340,#ffd76e);background-size:200% 100%;animation:anSlide 6s linear infinite;box-shadow:0 4px 18px rgba(255,150,0,.28)}
@keyframes anSlide{0%{background-position:0% 50%}100%{background-position:200% 50%}}
.announce-bar .an-ico{font-size:18px;animation:anPulse 1.8s ease-in-out infinite}
@keyframes anPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
.an-text{flex:1;line-height:1.6}
.an-close{background:rgba(0,0,0,.12);border:0;color:#3b1d00;width:26px;height:26px;border-radius:50%;font-size:16px;font-weight:900;cursor:pointer}
.payers-table{width:100%;border-collapse:collapse;font-size:12.5px}
.payers-table th{text-align:right;padding:8px 7px;background:#f4f7fb;color:#475569;font-weight:800}
.payers-table td{padding:9px 7px;border-top:1px solid #eef2f7}
.payers-table .cell-ltr{direction:ltr;text-align:left;font-family:ui-monospace,monospace}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css')

# ---------- app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

# تحميل الإعلان
j = j.replace("    initSidebar();\n    setWaState();",
"""    initSidebar();
    loadAnnounce();
    setWaState();""", 1)

j = j.replace("  function findCardByTitle(title) {",
"""  async function loadAnnounce() {
    try {
      const r = await api('/announce');
      const bar = $('announce-bar');
      if (!bar) return;
      const seen = localStorage.getItem('mc_ann_seen') || '';
      if (!r || !r.text || seen === String(r.id)) { bar.classList.add('hidden'); return; }
      $('announce-text').textContent = r.text;
      bar.classList.remove('hidden');
      $('announce-close').onclick = () => {
        bar.classList.add('hidden');
        localStorage.setItem('mc_ann_seen', String(r.id));
      };
    } catch { /* ignore */ }
  }

  async function loadPayers() {
    try {
      const r = await api('/admin/payers');
      state.payers = r.payers || [];
      const wrap = $('payers-table');
      if (!wrap) return;
      wrap.innerHTML = '';
      if ($('payers-count')) $('payers-count').textContent = state.payers.length + ' حساب دافع';
      if (!state.payers.length) { wrap.appendChild(el('p', 'tiny muted', 'مفيش مدفوعات مؤكدة لسه.')); return; }
      const table = el('table', 'payers-table');
      const thead = el('thead');
      const hr = el('tr');
      ['المستخدم', 'رقم التواصل', 'الباقات', 'إجمالي المدفوع', 'عدد الدفعات', 'آخر دفعة'].forEach((h) => hr.appendChild(el('th', null, h)));
      thead.appendChild(hr);
      const tbody = el('tbody');
      state.payers.forEach((p) => {
        const tr = el('tr');
        tr.appendChild(el('td', 'cell-user', p.username + (p.fullName ? ' — ' + p.fullName : '')));
        tr.appendChild(el('td', 'cell-ltr', p.phone || '—'));
        tr.appendChild(el('td', null, (p.packages || '').split(',').slice(0, 2).join(' · ')));
        tr.appendChild(el('td', null, Number(p.total || 0).toLocaleString('en-US') + ' ج.م'));
        tr.appendChild(el('td', null, String(p.payments || 0)));
        tr.appendChild(el('td', 'tiny muted', String(p.last_at || '').slice(0, 16)));
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      wrap.appendChild(table);
    } catch { /* ignore */ }
  }

  function usePayersInCampaign() {
    const list = (state.payers || []).filter((p) => String(p.phone || '').replace(/[^0-9]/g, '').length >= 8);
    if (!list.length) { toast('مفيش أرقام تواصل محفوظة للدافعين', 'err'); return; }
    const cur = state.data.contacts || [];
    const have = new Set(cur.map((c) => String(c.handle || '').replace(/[^0-9]/g, '')));
    let added = 0;
    list.forEach((p) => {
      const phone = String(p.phone).replace(/[^0-9]/g, '');
      if (!phone || have.has(phone)) return;
      have.add(phone);
      cur.push({ name: p.fullName || p.username, handle: phone });
      added++;
    });
    state.data.contacts = cur;
    renderContacts();
    scheduleSave();
    showApp();
    toast(added ? 'اتضاف ' + added + ' دافع لقايمة الحملة' : 'كلهم موجودين في القايمة خلاص', added ? 'ok' : 'err');
    setTimeout(() => { const c = findCardByTitle('العملاء'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);
  }

  function findCardByTitle(title) {""", 1)

# تحميل الدافعين + ربط الأزرار + إعلان المالك
j = j.replace("      api('/admin/settings').then((r) => {",
"""      loadPayers();
      api('/admin/announce').then(() => {}).catch(() => {});
      api('/announce').then((r) => {
        if (!r) return;
        if ($('announce-input')) $('announce-input').value = r.text || '';
        if ($('announce-expiry') && r.expiresAt) $('announce-expiry').value = String(r.expiresAt).slice(0, 10);
        if ($('announce-state')) $('announce-state').textContent = r.text ? 'شغال' : 'مقفول';
      }).catch(() => {});
      api('/admin/settings').then((r) => {""", 1)

j = j.replace("    const pricesSave = $('prices-save');",
"""    const anSave = $('announce-save');
    if (anSave) anSave.addEventListener('click', async () => {
      const text = ($('announce-input').value || '').trim();
      const ex = $('announce-expiry').value;
      try {
        await api('/admin/announce', { method: 'POST', body: { text, expiresAt: ex ? ex + 'T23:59:59.000Z' : null } });
        $('announce-status').textContent = text ? 'الإعلان اتنشر' : 'الإعلان اتمسح';
        if ($('announce-state')) $('announce-state').textContent = text ? 'شغال' : 'مقفول';
        toast(text ? 'الإعلان ظهر لكل المستخدمين' : 'الإعلان اتمسح', 'ok');
        localStorage.removeItem('mc_ann_seen');
        loadAnnounce();
      } catch (e) { toast(e.message, 'err'); }
    });
    const payersUse = $('payers-use');
    if (payersUse) payersUse.addEventListener('click', usePayersInCampaign);
    const pricesSave = $('prices-save');""", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js')

# ---------- نسخة 1.0.9 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.9'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.8',", "version: '1.0.9',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws2 = open('src/worker.js', encoding='utf-8').read()
ws2 = ws2.replace("const APP_VERSION = '1.0.8';", "const APP_VERSION = '1.0.9';", 1)
ws2 = ws2.replace("const LATEST_VERSION = 'v1.0.8';", "const LATEST_VERSION = 'v1.0.9';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws2)
print('versions -> 1.0.9')
