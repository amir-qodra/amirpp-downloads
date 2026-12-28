import io

# ================= index.html =================
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()

anchor = '  <div id="plan-banner" class="plan-banner hidden">'
assert anchor in s

panes = '''  <div class="app-tabs" id="app-tabs">
    <button class="atab on" id="tab-gate" type="button">🚀 الحملات</button>
    <button class="atab" id="tab-acc" type="button">🔗 حسابات الإعلانات</button>
    <button class="atab" id="tab-new" type="button">＋ حملة جديدة</button>
  </div>

  <section class="pane" id="pane-gateway">
    <div class="gate-wrap">
      <div class="card gate-main">
        <div class="card-head">
          <h2>حملاتي</h2>
          <button class="btn primary" id="gate-new" type="button">＋ حملة جديدة</button>
        </div>
        <p class="wiz-hint">دوس على أي حملة عشان تفتحها وتوقفها أو تشغّلها. الأيقونات تحت اسم الحملة بتوريك البرامج اللي شغالة عليها.</p>
        <div id="gate-list" class="gate-list"></div>
      </div>
      <div class="gate-phone">
        <div class="phone-mock">
          <div class="pm-top"><span class="pm-avatar" id="pm-avatar">A</span><span id="pm-name">++Amir</span></div>
          <div class="pm-body"><div class="pm-bubble" id="gate-phone-text">اكتب إعلانك وشوفه هنا…</div></div>
          <div class="pm-input">اكتب رسالة…</div>
        </div>
        <div class="tiny muted center">معاينة الإعلان</div>
      </div>
    </div>
  </section>

  <section class="pane hidden" id="pane-accounts">
    <div class="card">
      <div class="card-head"><h2>حسابات الإعلانات</h2><span class="pill" id="acc-count">0 متصل</span></div>
      <p class="wiz-hint">سجّل دخول الحسابات اللي هتعمل بيها إعلانات. الجلسة بتتحفظ، وبعد كده أي حملة على القناة دي تشتغل علطول من غير ما تدخل تاني.</p>
      <div class="acc-grid" id="acc-grid"></div>
    </div>
  </section>

'''
s = s.replace(anchor, panes + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('html ok')

# ================= styles.css =================
p = 'public/styles.css'
t = io.open(p, encoding='utf-8').read()
if '.app-tabs' not in t:
    t = t.rstrip() + '''

/* ---------- تبويبات + بوابة الحملات + حسابات الإعلانات ---------- */
.app-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.atab{font:inherit;font-weight:800;font-size:13px;padding:9px 14px;border-radius:12px;border:1px solid var(--line);background:#fff;color:#334155;cursor:pointer}
.atab.on{background:#0b1220;border-color:#0b1220;color:#fff}
.pane{margin-bottom:14px}
.pane.hidden{display:none}
.gate-wrap{display:grid;grid-template-columns:1fr 300px;gap:14px;align-items:start}
@media (max-width:900px){.gate-wrap{grid-template-columns:1fr}}
.gate-list{display:flex;flex-direction:column;gap:10px}
.gate-card{border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:#fff;cursor:pointer;transition:border-color .15s,box-shadow .15s}
.gate-card:hover{border-color:#a9c2ff;box-shadow:0 4px 14px rgba(8,102,255,.08)}
.gate-card .gc-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.gate-card .gc-name{font-weight:900;font-size:15px}
.gate-card .gc-meta{font-size:12px;color:#5b6472;margin-top:4px}
.gc-icons{display:flex;gap:6px;margin-top:8px}
.gc-ico{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-size:12px;font-weight:900;color:#fff}
.gc-ico.fb{background:#1877f2}
.gc-ico.ig{background:linear-gradient(135deg,#f9ce34,#ee2a7b 55%,#6228d7)}
.gc-ico.wa{background:#25d366}
.phone-mock{background:#0b1220;border-radius:26px;padding:10px;box-shadow:0 12px 30px rgba(11,18,32,.25)}
.pm-top{display:flex;align-items:center;gap:8px;color:#fff;font-weight:800;font-size:12.5px;padding:4px 6px 8px}
.pm-avatar{width:24px;height:24px;border-radius:50%;background:linear-gradient(135deg,#0866ff,#12a150);display:grid;place-items:center;font-size:11px}
.pm-body{background:#f1f4f9;border-radius:16px;padding:12px;min-height:190px;display:flex;align-items:flex-start}
.pm-bubble{background:#0b5cf0;color:#fff;border-radius:14px 14px 4px 14px;padding:9px 11px;font-size:12.5px;line-height:1.6;white-space:pre-wrap;max-height:230px;overflow:auto}
.pm-input{margin-top:8px;background:#fff;border-radius:999px;padding:7px 12px;font-size:11.5px;color:#94a3b8;text-align:center}
.acc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.acc-card{border:1px solid var(--line);border-radius:14px;padding:14px;background:#fff}
.acc-card .ac-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.acc-card .ac-ico{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#fff;font-weight:900}
.acc-card .ac-name{font-weight:900;font-size:14px}
.acc-card .ac-state{font-size:11.5px;font-weight:800;border-radius:999px;padding:3px 9px;display:inline-block;margin-top:6px}
.acc-card .ac-state.on{background:#e9f8ef;color:#0d7538;border:1px solid #bfe3cf}
.acc-card .ac-state.off{background:#fdecec;color:#a01818;border:1px solid #f4c7c7}
.acc-card .ac-row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
'''
io.open(p, 'w', encoding='utf-8').write(t)
print('css ok')
