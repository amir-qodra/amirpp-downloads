# -*- coding: utf-8 -*-
# واجهة: حد الحساب اليومي في التحذير + تعديله من لوحة المالك

p = 'public/app.js'
j = open(p, encoding='utf-8').read()

# ١) سطر الحد في التحذير
old = """    if (st) {
      st.textContent = safe.enabled
        ? 'الاستخدام الآمن مفعّل: ' + (safe.dailyLimit || 50) + ' رسالة/يوم · ' + (safe.intervalSec || 60) + ' ثانية بين كل رسالة'
        : 'الاستخدام الآمن مش مفعّل — الحملة هتشتغل على مسؤوليتك';
      st.className = 'tiny ' + (safe.enabled ? '' : 'danger-text');
    }"""
new = """    const limit = (state.user && state.user.waDailyLimit) || 100;
    const done = (state.user && state.user.waCampaignsDone) || 0;
    if (st) {
      st.textContent = (safe.enabled ? 'الاستخدام الآمن مفعّل: ' : 'الاستخدام الآمن مش مفعّل — ') +
        'حدك اليومي ' + limit + ' رسالة واتساب' +
        (safe.enabled ? ' · ' + (safe.intervalSec || 60) + ' ثانية بين كل رسالة' : ' — الحملة هتشتغل على مسؤوليتك') +
        (done ? ' · كمّلت ' + done + ' حملة (الحد بيزيد ٥٠٪ بعد كل حملة)' : ' · الحد بيزيد ٥٠٪ تلقائيًا بعد أول حملة تخلص');
      st.className = 'tiny ' + (safe.enabled ? '' : 'danger-text');
    }"""
assert old in j
j = j.replace(old, new, 1)

# ٢) عمود حد واتساب في جدول المستخدمين
old2 = "      tr.appendChild(el('td', null, u.owner ? 'غير محدود ∞ (مالك)' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'))));"
new2 = """      tr.appendChild(el('td', null, u.owner ? 'غير محدود ∞ (مالك)' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'))));
      const waCell = el('td');
      const waBtn = el('button', 'btn tiny-btn', (u.wa_daily_limit || 100) + ' / يوم');
      waBtn.title = 'اضغط لتعديل حد واتساب اليومي';
      waBtn.addEventListener('click', async () => {
        const v = prompt('حد رسايل واتساب اليومي لـ ' + u.username, String(u.wa_daily_limit || 100));
        if (v === null) return;
        try {
          await api('/admin/users', { method: 'PATCH', body: { id: u.id, waDailyLimit: Number(v) } });
          toast('اتحفظ الحد', 'ok');
          await loadAdmin();
        } catch (e) { toast(e.message, 'err'); }
      });
      waCell.appendChild(waBtn);
      tr.appendChild(waCell);"""
assert old2 in j
j = j.replace(old2, new2, 1)

# ٣) عنوان العمود
j = j.replace("      ['المستخدم', 'الاسم', 'الموبايل', 'القناة', 'الصفحة', 'الرسائل المتبقية', 'صلاحية الرصيد', 'آخر تحويل', 'انتهاء الترخيص', 'الحالة', 'إجراءات'].forEach",
              "      ['المستخدم', 'الاسم', 'الموبايل', 'القناة', 'الصفحة', 'الرسائل المتبقية', 'صلاحية الرصيد', 'آخر تحويل', 'انتهاء الترخيص', 'حد واتساب', 'الحالة', 'إجراءات'].forEach", 1)
open(p, 'w', encoding='utf-8').write(j)
print('app.js limit UI')

# ٤) نص افتراضي للحدود في لوحة المالك
h = 'public/index.html'
s = open(h, encoding='utf-8').read()
s = s.replace('value="50"></label>\n          <label class="field">المدة بين الرسايل (ثانية)',
              'value="100"></label>\n          <label class="field">المدة بين الرسايل (ثانية)', 1)
s = s.replace('أقصى رسايل واتساب في اليوم', 'أقصى رسايل واتساب في اليوم (بداية الحساب ١٠٠ وتزيد ٥٠٪ بعد كل حملة)', 1)
open(h, 'w', encoding='utf-8').write(s)
print('html default 100')

# ٥) نسخة 1.0.5
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.5'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.4',", "version: '1.0.5',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws = open('src/worker.js', encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.4';", "const APP_VERSION = '1.0.5';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.4';", "const LATEST_VERSION = 'v1.0.5';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws)
print('versions -> 1.0.5')
