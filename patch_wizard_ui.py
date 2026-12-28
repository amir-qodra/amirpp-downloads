import io

# ---------------- index.html ----------------
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()

anchor = '  <main class="layout">\n    <div class="col-form">'
assert anchor in s, 'layout anchor missing'

wiz = '''  <main class="layout">
    <div class="col-form">

      <div class="card wiz" id="wiz">
        <div class="wiz-steps" id="wiz-steps">
          <span class="wstep on" data-step="1"><b>١</b> نص الإعلان</span>
          <span class="wstep" data-step="2"><b>٢</b> القنوات</span>
          <span class="wstep" data-step="3"><b>٣</b> العملاء</span>
          <span class="wstep" data-step="4"><b>٤</b> مراجعة وابدأ</span>
        </div>

        <section class="wpane" data-pane="1">
          <h2>١) نص الإعلان</h2>
          <p class="wiz-hint">اكتب الرسالة اللي هتوصل للعميل، أو اختار قالب جاهز وعدّله. مثال: «أهلاً {الاسم} 👋 عندنا عرض جديد…»</p>
          <div class="tpl-row" id="tpl-row"></div>
          <div id="wiz-slot-1"></div>
        </section>

        <section class="wpane hidden" data-pane="2">
          <h2>٢) القنوات</h2>
          <p class="wiz-hint">اختار الإعلان يتبعت فين. تقدر تختار أكتر من قناة — <b>* لازم قناة واحدة على الأقل</b>.</p>
          <div id="wiz-slot-2"></div>
        </section>

        <section class="wpane hidden" data-pane="3">
          <h2>٣) العملاء</h2>
          <p class="wiz-hint">استورد قايمة (اسم في كل سطر) أو اختار من اللي دفعوا قبل كده — <b>* لازم عميل واحد على الأقل</b>.</p>
          <div class="row gap wrap" style="margin-bottom:10px">
            <button class="btn small" id="wiz-payers" type="button">اختار من الدافعين</button>
            <span class="tiny muted" id="wiz-payers-msg"></span>
          </div>
          <div id="wiz-slot-3"></div>
        </section>

        <section class="wpane hidden" data-pane="4">
          <h2>٤) مراجعة وابدأ</h2>
          <p class="wiz-hint">شوف الملخص ده وبعدين دوس «ابدأ الإعلان».</p>
          <div class="wiz-sum" id="wiz-summary"></div>
          <div id="wiz-slot-4"></div>
        </section>

        <details class="wiz-adv" id="wiz-adv">
          <summary>⚙️ إعدادات متقدمة (مقفولة)</summary>
          <p class="wiz-hint">مش محتاج تفتحها في أول حملة — كل حاجة ليها قيمة افتراضية شغالة.</p>
          <div id="wiz-slot-adv"></div>
        </details>

        <div class="wiz-foot">
          <button class="btn ghost" id="wiz-prev" type="button">السابق</button>
          <span class="tiny muted" id="wiz-pos">خطوة ١ من ٤</span>
          <button class="btn primary lg" id="wiz-next" type="button">التالي</button>
        </div>
      </div>
'''
s = s.replace(anchor, wiz, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('html ok')

# ---------------- styles.css ----------------
p = 'public/styles.css'
t = io.open(p, encoding='utf-8').read()
if '.wiz-steps' not in t:
    t = t.rstrip() + '''

/* ---------- معالج إنشاء الإعلان (٤ خطوات) ---------- */
.wiz{padding:16px}
.wiz-steps{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
.wstep{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:800;color:#6b7686;background:#f1f4f9;border:1px solid #e3e8f0;border-radius:999px;padding:6px 11px}
.wstep b{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#dbe3ee;color:#41506a;font-size:11px}
.wstep.on{background:#0b1220;border-color:#0b1220;color:#fff}
.wstep.on b{background:#25d366;color:#06240f}
.wstep.done{background:#e9f8ef;border-color:#bfe3cf;color:#0d7538}
.wstep.done b{background:#12a150;color:#fff}
.wiz-hint{font-size:12.5px;color:#5b6472;margin:0 0 12px;line-height:1.7}
.wpane h2{font-size:17px;margin:0 0 6px}
.wpane.hidden{display:none}
.wiz-adv{margin-top:16px;border:1px dashed #d5dde8;border-radius:12px;padding:10px 12px;background:#fafcff}
.wiz-adv summary{cursor:pointer;font-weight:800;font-size:13px;color:#334155}
.wiz-adv[open]{background:#fff}
.wiz-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.tpl-row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.tpl{background:#f4f8ff;border:1px solid #cfe0ff;color:#0b3b8c;border-radius:12px;padding:8px 11px;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-align:right}
.tpl:hover{background:#e7f0ff}
.wiz-sum{background:#f7faf9;border:1px solid #dbe9e1;border-radius:14px;padding:12px 14px;margin-bottom:12px}
.wiz-sum .srow{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:5px 0;border-bottom:1px dashed #e3ece7}
.wiz-sum .srow:last-child{border-bottom:0}
.wiz-sum .srow b{font-weight:900}
.wiz-sum .smsg{font-size:12.5px;color:#334155;background:#fff;border:1px solid #e3e8f0;border-radius:10px;padding:8px 10px;margin-top:8px;white-space:pre-wrap;max-height:110px;overflow:auto}
@media (max-width:600px){.wiz-foot{flex-wrap:wrap}.wstep{font-size:11.5px}}
'''
io.open(p, 'w', encoding='utf-8').write(t)
print('css ok')
