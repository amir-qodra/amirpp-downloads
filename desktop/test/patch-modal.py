# -*- coding: utf-8 -*-
# التحديث: شاشة منبثقة في وسط الشاشة بدل البانر + إصدار 1.0.2

# ---------- 1) HTML: منبثقة ----------
p = 'public/index.html'
s = open(p, encoding='utf-8').read()

old_banner_start = s.index('  <div id="update-banner" class="update-banner hidden">')
old_banner_end = s.index('</div>\n  <div id="plan-banner"', old_banner_start) + len('</div>\n')
s = s[:old_banner_start] + s[old_banner_end:]

modal = '''
<div class="modal hidden" id="modal-update">
  <div class="modal-card upd-card">
    <div class="upd-icon">
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#12b76a"/><path d="M24 13v15m0 0l-6-6m6 6l6-6" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M14 33h20" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>
    </div>
    <h3 class="upd-title">فيه نسخة أحدث من البرنامج</h3>
    <p class="upd-sub">النسخة الجديدة: <b id="upd-ver">—</b> · النسخة اللي عندك: <b id="upd-local">—</b></p>
    <p class="upd-notes tiny muted" id="upd-notes"></p>
    <div class="upd-progress hidden" id="upd-progress">
      <div class="wa-bar"><span id="upd-bar"></span></div>
      <div class="tiny muted" id="upd-phase">بينزّل…</div>
    </div>
    <div class="upd-actions">
      <button class="btn primary" id="upd-now">حدّث دلوقتي</button>
      <button class="btn ghost" id="upd-later">لاحقًا</button>
    </div>
    <p class="tiny muted upd-safe">بياناتك (الحساب والرصيد والرسايل والإعدادات) مش هتتأثر — كلها محفوظة على السيرفر.</p>
  </div>
</div>
'''
anchor = '<div id="toast" class="toast hidden"></div>'
assert anchor in s
s = s.replace(anchor, modal + '\n' + anchor, 1)
open(p, 'w', encoding='utf-8').write(s)
print('index.html modal added')

# ---------- 2) app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

old_bind = """    if (window.amirppDesktop && window.amirppDesktop.onUpdateStatus) {
      window.amirppDesktop.onUpdateStatus((st) => {
        const b = $('update-banner');
        if (!b || !st) return;
        if (st.phase === 'available') {
          $('update-ver').textContent = '(' + st.version + ')';
          b.classList.remove('hidden');
        }
      });
    }"""
new_bind = """    if (window.amirppDesktop && window.amirppDesktop.onUpdateStatus) {
      window.amirppDesktop.onUpdateStatus((st) => {
        if (!st) return;
        if (st.phase === 'available') showUpdateModal(st);
        else if (st.phase === 'download') setUpdateProgress(20, 'بينزّل النسخة الجديدة…');
        else if (st.phase === 'extract') setUpdateProgress(60, 'بيفك الضغط…');
        else if (st.phase === 'apply') setUpdateProgress(85, 'بيستبدل الملفات…');
        else if (st.phase === 'restart') setUpdateProgress(100, 'البرنامج هيفتح تاني لوحده…');
        else if (st.phase === 'error') setUpdateProgress(0, 'التحديث ماقدرش يكمل: ' + (st.error || ''));
      });
    }
    if (window.amirppDesktop && window.amirppDesktop.appVersion) {
      window.amirppDesktop.appVersion().then((v) => {
        const elv = $('upd-local');
        if (elv && v) elv.textContent = v.version || '—';
      }).catch(() => {});
    }
    if (new URLSearchParams(location.search).get('update') === 'preview') {
      setTimeout(() => showUpdateModal({ version: '1.0.2', notes: 'تحديث من جوه البرنامج، شاشة تحديث منبثقة، زرار تحديث البيانات، سحب عملاء واتساب، اختيار القنوات.' }), 600);
    }"""
assert old_bind in j
j = j.replace(old_bind, new_bind, 1)

old_btn = """    const doUpd = $('btn-do-update');
    if (doUpd) doUpd.addEventListener('click', async () => {
      if (!window.amirppDesktop || !window.amirppDesktop.applyUpdate) { toast('التحديث بيشتغل من نسخة الويندوز', 'err'); return; }
      doUpd.disabled = true;
      doUpd.textContent = 'بينزّل…';
      try {
        const r = await window.amirppDesktop.applyUpdate();
        if (!r || !r.ok) { toast((r && r.error) || 'التحديث ماقدرش يكمل', 'err'); doUpd.disabled = false; doUpd.textContent = 'حدّث دلوقتي'; }
        else toast('بينزّل ويستبدل — البرنامج هيفتح تاني لوحده', 'ok');
      } catch (e) { toast('مش قادر أحدّث: ' + e.message, 'err'); doUpd.disabled = false; doUpd.textContent = 'حدّث دلوقتي'; }
    });"""
new_btn = """    const doUpd = $('upd-now');
    if (doUpd) doUpd.addEventListener('click', async () => {
      if (!window.amirppDesktop || !window.amirppDesktop.applyUpdate) {
        toast('التحديث بيشتغل من نسخة الويندوز — نزّل النسخة الجديدة من صفحة التحميل', 'err');
        return;
      }
      doUpd.disabled = true;
      doUpd.textContent = 'بينزّل…';
      $('upd-later').classList.add('hidden');
      setUpdateProgress(8, 'بيبدأ التحميل…');
      try {
        const r = await window.amirppDesktop.applyUpdate();
        if (!r || !r.ok) {
          setUpdateProgress(0, 'التحديث ماقدرش يكمل: ' + ((r && r.error) || 'خطأ غير معروف'));
          doUpd.disabled = false;
          doUpd.textContent = 'حدّث دلوقتي';
          $('upd-later').classList.remove('hidden');
        }
      } catch (e) {
        setUpdateProgress(0, 'مش قادر أحدّث: ' + e.message);
        doUpd.disabled = false;
        doUpd.textContent = 'حدّث دلوقتي';
        $('upd-later').classList.remove('hidden');
      }
    });
    const updLater = $('upd-later');
    if (updLater) updLater.addEventListener('click', () => $('modal-update').classList.add('hidden'));"""
assert old_btn in j
j = j.replace(old_btn, new_btn, 1)

old_fn = "  async function refreshAll() {"
new_fn = """  function showUpdateModal(info) {
    const m = $('modal-update');
    if (!m) return;
    $('upd-ver').textContent = (info && info.version) || '—';
    $('upd-notes').textContent = (info && info.notes) || '';
    $('upd-progress').classList.add('hidden');
    const now = $('upd-now');
    now.disabled = false;
    now.textContent = 'حدّث دلوقتي';
    $('upd-later').classList.remove('hidden');
    m.classList.remove('hidden');
  }

  function setUpdateProgress(pct, text) {
    const box = $('upd-progress');
    if (box) box.classList.remove('hidden');
    const bar = $('upd-bar');
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    const ph = $('upd-phase');
    if (ph) ph.textContent = text || '';
  }

  async function refreshAll() {"""
assert old_fn in j
j = j.replace(old_fn, new_fn, 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js modal logic added')

# ---------- 3) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.upd-card{max-width:430px;text-align:center;padding:26px 22px}
.upd-icon svg{width:62px;height:62px;display:block;margin:0 auto 12px}
.upd-title{font-size:20px;font-weight:900;color:#0f172a;margin:0 0 6px}
.upd-sub{font-size:13.5px;color:#475569;margin:0 0 8px}
.upd-notes{font-size:12.5px;line-height:1.8;margin:0 0 14px}
.upd-progress{margin:12px 0 4px;text-align:right}
.upd-actions{display:flex;gap:10px;justify-content:center;margin-top:14px;flex-wrap:wrap}
.upd-actions .btn{min-width:130px}
.upd-safe{margin-top:14px;font-size:11.5px}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css added')

# ---------- 4) نسخة 1.0.2 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.2'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

pp = 'desktop/preload.js'
pr = open(pp, encoding='utf-8').read().replace("version: '1.0.1',", "version: '1.0.2',", 1)
open(pp, 'w', encoding='utf-8').write(pr)

w = 'src/worker.js'
ws = open(w, encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.1';", "const APP_VERSION = '1.0.2';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.1';", "const LATEST_VERSION = 'v1.0.2';", 1)
open(w, 'w', encoding='utf-8').write(ws)
print('versions bumped to 1.0.2')
