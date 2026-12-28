# -*- coding: utf-8 -*-
# واجهة: تحذير واتساب + زرار الاستخدام الآمن + إعدادات المالك

# ---------- 1) HTML ----------
p = 'public/index.html'
s = open(p, encoding='utf-8').read()

old = '''        <div id="channel-list" class="channel-list"></div>'''
new = '''        <div id="channel-list" class="channel-list"></div>
        <div id="wa-warning" class="wa-warning hidden">
          <div class="wa-warn-title">⚠️ تحذير استخدام واتساب</div>
          <p class="wa-warn-text">في حال استخدام الرسايل في اعلان وتساب بشكل مبالغ فيه لليوم الواحد قد يتم حظر حسابك بالرجاء تفعيل زر الاستخدام الامن لتفادي الحظر</p>
          <div class="row wrap" style="align-items:center;gap:10px">
            <button class="btn small primary" id="btn-safe-mode">تفعيل الاستخدام الآمن</button>
            <span class="tiny muted" id="safe-state"></span>
          </div>
        </div>'''
assert old in s
s = s.replace(old, new, 1)

# إعدادات المالك للحدود
old2 = '''        <div class="row end"><button class="btn primary small" id="rel-save">حفظ الإصدار</button><span class="tiny muted" id="rel-status"></span></div>
      </div>'''
new2 = '''        <div class="row end"><button class="btn primary small" id="rel-save">حفظ الإصدار</button><span class="tiny muted" id="rel-status"></span></div>
      </div>

      <div class="card">
        <div class="card-head"><h2>حدود واتساب الآمنة</h2><span class="pill green" id="wa-safe-pill">—</span></div>
        <p class="tiny muted">دي الحدود اللي زرار «الاستخدام الآمن» بيطبّقها: أقصى عدد رسايل واتساب في اليوم، وأقل مدة بين كل رسالة واللي بعدها. السيرفر بيفرضها فعليًا على الحملة.</p>
        <div class="grid-2">
          <label class="field">أقصى رسايل واتساب في اليوم<input id="wa-safe-daily" type="number" min="5" max="1000" value="50"></label>
          <label class="field">المدة بين الرسايل (ثانية)<input id="wa-safe-interval" type="number" min="10" max="3600" value="60"></label>
        </div>
        <div class="row end"><button class="btn primary small" id="wa-safe-save">حفظ الحدود</button><span class="tiny muted" id="wa-safe-status"></span></div>
      </div>'''
assert old2 in s
s = s.replace(old2, new2, 1)
open(p, 'w', encoding='utf-8').write(s)
print('html added')

# ---------- 2) app.js ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

# عرض التحذير حسب اختيار واتساب
j = j.replace("    wrap.appendChild(sum);\n    renderChannelsPill();",
"""    wrap.appendChild(sum);
    renderChannelsPill();
    renderWaWarning();""", 1)

j = j.replace("  function renderChannelsPill() {",
"""  function safeSettings() {
    const st = (state.data && state.data.settings) || {};
    return (st.safe && typeof st.safe === 'object') ? st.safe : { enabled: false, dailyLimit: 50, intervalSec: 60 };
  }

  function renderWaWarning() {
    const box = $('wa-warning');
    if (!box) return;
    const list = selectedChannels();
    const hasWa = list.indexOf('whatsapp_browser') >= 0;
    box.classList.toggle('hidden', !hasWa);
    const safe = safeSettings();
    const st = $('safe-state');
    const btn = $('btn-safe-mode');
    if (st) {
      st.textContent = safe.enabled
        ? 'الاستخدام الآمن مفعّل: ' + (safe.dailyLimit || 50) + ' رسالة/يوم · ' + (safe.intervalSec || 60) + ' ثانية بين كل رسالة'
        : 'الاستخدام الآمن مش مفعّل — الحملة هتشتغل على مسؤوليتك';
      st.className = 'tiny ' + (safe.enabled ? '' : 'danger-text');
    }
    if (btn) btn.textContent = safe.enabled ? 'إلغاء الاستخدام الآمن' : 'تفعيل الاستخدام الآمن';
  }

  function toggleSafeMode() {
    if (!state.data.settings) state.data.settings = {};
    const cur = safeSettings();
    if (cur.enabled) {
      state.data.settings.safe = { enabled: false, dailyLimit: cur.dailyLimit || 50, intervalSec: cur.intervalSec || 60 };
      toast('الاستخدام الآمن اتلغى — الإرسال على مسؤوليتك', 'err');
    } else {
      state.data.settings.safe = { enabled: true, dailyLimit: 50, intervalSec: 60 };
      if ($('interval-min')) $('interval-min').value = '60';
      if ($('interval-max')) $('interval-max').value = '75';
      toast('الاستخدام الآمن اتفعّل: ٥٠ رسالة/يوم و٦٠ ثانية بين الرسايل', 'ok');
    }
    renderWaWarning();
    scheduleSave();
  }

  function renderChannelsPill() {""", 1)

# ربط الزرار
j = j.replace("    const refreshBtn = $('btn-refresh');",
"""    const safeBtn = $('btn-safe-mode');
    if (safeBtn) safeBtn.addEventListener('click', toggleSafeMode);
    const waSafeSave = $('wa-safe-save');
    if (waSafeSave) waSafeSave.addEventListener('click', async () => {
      waSafeSave.disabled = true;
      try {
        const r = await api('/admin/wa-safe', { method: 'POST', body: { dailyLimit: Number($('wa-safe-daily').value), intervalSec: Number($('wa-safe-interval').value) } });
        $('wa-safe-status').textContent = 'اتحفظ: ' + r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
        $('wa-safe-pill').textContent = r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
        toast('اتحفظت حدود واتساب', 'ok');
      } catch (e) { toast(e.message, 'err'); }
      waSafeSave.disabled = false;
    });
    const refreshBtn = $('btn-refresh');""", 1)

# تحميل حدود المالك عند فتح اللوحة
j = j.replace("      api('/admin/app-release').then((r) => {",
"""      api('/admin/wa-safe').then((r) => {
        if (!r || !r.safe) return;
        if ($('wa-safe-daily')) $('wa-safe-daily').value = r.safe.dailyLimit;
        if ($('wa-safe-interval')) $('wa-safe-interval').value = r.safe.intervalSec;
        if ($('wa-safe-pill')) $('wa-safe-pill').textContent = r.safe.dailyLimit + '/يوم · ' + r.safe.intervalSec + 'ث';
      }).catch(() => {});
      api('/admin/app-release').then((r) => {""", 1)

# عند بدء الحملة: تأكيد المسؤولية لو واتساب بدون وضع آمن + إرسال الإعدادات
j = j.replace("""  async function startCampaign() {
    $('modal-warning').classList.add('hidden');
    const s = currentScenario();""",
"""  async function startCampaign() {
    $('modal-warning').classList.add('hidden');
    const chans = (state.data.settings && state.data.settings.channels) || ['facebook'];
    const hasWa = chans.indexOf('whatsapp_browser') >= 0;
    const safe = safeSettings();
    if (hasWa && !safe.enabled) {
      const ok = confirm('الاستخدام الآمن مش مفعّل.\\n\\nفي حال استخدام الرسايل في اعلان وتساب بشكل مبالغ فيه لليوم الواحد قد يتم حظر حسابك.\\n\\nلو كملت من غير ما تفعّله، انت المسؤول عن أي حظر.\\n\\nعايز تكمل على مسؤوليتك؟');
      if (!ok) { toast('تمام — فعّل «الاستخدام الآمن» الأول', 'ok'); return; }
    }
    const s = currentScenario();""", 1)

j = j.replace("          channels: (state.data.settings && state.data.settings.channels) || ['facebook'],",
"""          channels: (state.data.settings && state.data.settings.channels) || ['facebook'],
          safe: hasWa ? { enabled: !!safe.enabled, dailyLimit: safe.dailyLimit || 50, intervalSec: safe.intervalSec || 60 } : null,""", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js added')

# ---------- 3) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.wa-warning{margin-top:12px;border:1px solid #ffd28a;background:#fff8ec;border-radius:14px;padding:13px 15px}
.wa-warn-title{font-weight:900;color:#8a5a00;font-size:14px;margin-bottom:6px}
.wa-warn-text{font-size:13px;color:#7a5200;line-height:1.9;margin:0 0 10px}
.danger-text{color:#b42318;font-weight:700}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css added')

# ---------- 4) نسخة 1.0.4 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.4'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.3',", "version: '1.0.4',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws = open('src/worker.js', encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.3';", "const APP_VERSION = '1.0.4';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.3';", "const LATEST_VERSION = 'v1.0.4';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws)
print('versions -> 1.0.4')
