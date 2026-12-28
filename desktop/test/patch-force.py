# -*- coding: utf-8 -*-
# «تخطي» + تحديث إجباري لكل إصدار (force) + إدارة من لوحة المالك

# ---------- 1) worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

# قراءة الإصدار من الإعدادات
w = w.replace("const LATEST_VERSION = 'v1.0.2';",
"""const LATEST_VERSION = 'v1.0.2';
async function getRelease(env) {
  const def = { version: APP_VERSION, force: 0, notes: 'نسخة ' + APP_VERSION + ': تحديث من جوه البرنامج، شاشة تحديث منبثقة، زرار تحديث البيانات، سحب عملاء واتساب، اختيار القنوات.' };
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'app_release'").first();
    if (row && row.value) {
      const j = JSON.parse(row.value);
      if (j && j.version) return { version: String(j.version), force: j.force ? 1 : 0, notes: String(j.notes || '') };
    }
  } catch (e) { /* ignore */ }
  return def;
}""", 1)

# /api/version يستخدم الإعدادات
old_v = """    if (url.pathname === '/api/version') {
      const body = JSON.stringify({
        version: APP_VERSION,
        url: '/dl/AmirPP-Campaigns-Portable.zip',
        archive: '/dl/' + APP_VERSION + '/AmirPP-Campaigns-Portable.zip',
        notes: 'نسخة ' + APP_VERSION + ': تحديث من جوه البرنامج، زرار تحديث البيانات، سحب عملاء واتساب الكامل.',
        releasedAt: APP_RELEASED_AT,
      });"""
new_v = """    if (url.pathname === '/api/version') {
      const rel = await getRelease(env);
      const body = JSON.stringify({
        version: rel.version,
        force: !!rel.force,
        url: '/dl/AmirPP-Campaigns-Portable.zip',
        archive: '/dl/v' + rel.version + '/AmirPP-Campaigns-Portable.zip',
        notes: rel.notes,
        releasedAt: APP_RELEASED_AT,
      });"""
assert old_v in w
w = w.replace(old_v, new_v, 1)

# admin endpoints
old_adm = """  if (path === '/api/admin/receipts' && method === 'GET') {"""
new_adm = """  if (path === '/api/admin/app-release' && method === 'GET') {
    return json({ release: await getRelease(env), current: APP_VERSION });
  }

  if (path === '/api/admin/app-release' && method === 'POST') {
    const body = await readBody(request);
    const version = String((body && body.version) || '').trim();
    if (!/^\\d+\\.\\d+\\.\\d+$/.test(version)) return fail('رقم الإصدار لازم يكون زي 1.0.3');
    const payload = JSON.stringify({ version, force: body.force ? 1 : 0, notes: String((body && body.notes) || '').slice(0, 500) });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'app_release'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'app_release'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('app_release', ?)").bind(payload).run();
    await audit(env, user, 'app_release', 'إصدار البرنامج: ' + version + (body.force ? ' (إجباري)' : ''), request);
    return json({ ok: true, release: JSON.parse(payload) });
  }

  if (path === '/api/admin/receipts' && method === 'GET') {"""
assert old_adm in w
w = w.replace(old_adm, new_adm, 1)
open(p, 'w', encoding='utf-8').write(w)
print('worker release mgmt added')

# ---------- 2) HTML: قسم في لوحة المالك ----------
p2 = 'public/index.html'
s = open(p2, encoding='utf-8').read()
anchor = '<div class="card" id="admin-receipts-card">'
if anchor not in s:
    anchor = '      <div id="admin-receipts" class="receipts"></div>'
    idx = s.index(anchor)
    block = '''      <div class="card">
        <div class="card-head"><h2>إصدار البرنامج والتحديث</h2><span class="pill" id="rel-current">—</span></div>
        <p class="tiny muted">أي نسخة جديدة بتظهر لكل المستخدمين في المنبثقة أول ما يفتحوا البرنامج. لو «إجباري»، المنبثقة مش بتتقفل ومفيش زرار تخطي.</p>
        <div class="grid-2">
          <label class="field">رقم الإصدار<input id="rel-version" dir="ltr" placeholder="1.0.3"></label>
          <label class="field">ملاحظات التحديث (اختياري)<input id="rel-notes" placeholder="إيه الجديد في النسخة دي"></label>
        </div>
        <label class="check"><input type="checkbox" id="rel-force"> تحديث إجباري — لازم يحدّث قبل ما يستخدم البرنامج</label>
        <div class="row end"><button class="btn primary small" id="rel-save">حفظ الإصدار</button><span class="tiny muted" id="rel-status"></span></div>
      </div>
'''
    s = s[:idx] + block + s[idx:]
open(p2, 'w', encoding='utf-8').write(s)
print('admin release card added')

# ---------- 3) app.js ----------
p3 = 'public/app.js'
j = open(p3, encoding='utf-8').read()

# مزامنة القيم مع لوحة المالك
j = j.replace("      state.receipts = receipts.receipts;",
"""      state.receipts = receipts.receipts;
      api('/admin/app-release').then((r) => {
        if (!r) return;
        const rel = r.release || {};
        if ($('rel-version')) $('rel-version').value = rel.version || '';
        if ($('rel-notes')) $('rel-notes').value = rel.notes || '';
        if ($('rel-force')) $('rel-force').checked = !!rel.force;
        if ($('rel-current')) $('rel-current').textContent = 'الحالي: ' + (r.current || '—');
      }).catch(() => {});""", 1)

# حفظ الإصدار
j = j.replace("    const refreshBtn = $('btn-refresh');",
"""    const relSave = $('rel-save');
    if (relSave) relSave.addEventListener('click', async () => {
      const version = ($('rel-version').value || '').trim();
      if (!/^\\d+\\.\\d+\\.\\d+$/.test(version)) { toast('اكتب رقم إصدار زي 1.0.3', 'err'); return; }
      relSave.disabled = true;
      try {
        await api('/admin/app-release', { method: 'POST', body: { version, force: $('rel-force').checked, notes: $('rel-notes').value } });
        $('rel-status').textContent = 'اتحفظ — النسخة ' + version + ($('rel-force').checked ? ' (إجباري)' : '');
        toast('اتحفظ الإصدار', 'ok');
      } catch (e) { toast(e.message, 'err'); }
      relSave.disabled = false;
    });
    const refreshBtn = $('btn-refresh');""", 1)

# المنبثقة: تخطي + إجباري
j = j.replace("""    $('upd-progress').classList.add('hidden');
    const now = $('upd-now');
    now.disabled = false;
    now.textContent = 'حدّث دلوقتي';
    $('upd-later').classList.remove('hidden');
    m.classList.remove('hidden');""",
"""    $('upd-progress').classList.add('hidden');
    const now = $('upd-now');
    now.disabled = false;
    now.textContent = 'حدّث دلوقتي';
    const later = $('upd-later');
    const forced = !!(info && info.force);
    later.classList.toggle('hidden', forced);
    later.textContent = forced ? 'تخطي' : 'تخطي';
    const safe = m.querySelector('.upd-safe');
    if (safe) safe.textContent = forced
      ? 'التحديث ده إجباري — لازم تحدّث الأول قبل ما تستخدم البرنامج. بياناتك محفوظة على السيرفر.'
      : 'بياناتك (الحساب والرصيد والرسايل والإعدادات) مش هتتأثر — كلها محفوظة على السيرفر.';
    m.dataset.forced = forced ? '1' : '';
    m.classList.remove('hidden');""", 1)

j = j.replace("    if (updLater) updLater.addEventListener('click', () => $('modal-update').classList.add('hidden'));",
"""    if (updLater) updLater.addEventListener('click', () => {
      const m = $('modal-update');
      if (m && m.dataset.forced === '1') { toast('التحديث إجباري — لازم تحدّث الأول', 'err'); return; }
      if (m) m.classList.add('hidden');
    });""", 1)
open(p3, 'w', encoding='utf-8').write(j)
print('app.js updated')

# ---------- 4) زر «تخطي» في HTML ----------
p4 = 'public/index.html'
s = open(p4, encoding='utf-8').read().replace('<button class="btn ghost" id="upd-later">لاحقًا</button>',
                                              '<button class="btn ghost" id="upd-later">تخطي</button>', 1)
open(p4, 'w', encoding='utf-8').write(s)
print('skip label')

# ---------- 5) نسخة 1.0.3 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.3'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.2',", "version: '1.0.3',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws = open('src/worker.js', encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.2';", "const APP_VERSION = '1.0.3';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.2';", "const LATEST_VERSION = 'v1.0.3';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws)
print('versions -> 1.0.3')
