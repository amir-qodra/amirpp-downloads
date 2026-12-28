# -*- coding: utf-8 -*-
import io

# ---------- 1) schema ----------
open('schema22.sql', 'w', encoding='utf-8').write(
    "ALTER TABLE receipts ADD COLUMN method TEXT;\n"
    "ALTER TABLE receipts ADD COLUMN payer TEXT;\n"
    "ALTER TABLE receipts ADD COLUMN txn_ref TEXT;\n"
)

# ---------- 2) checkout page: بيانات التحويل ----------
p = 'public/checkout.html'
s = open(p, encoding='utf-8').read()
old = '''    <h2>٢) ارفع صورة التحويل</h2>
    <div class="card">
      <div class="drop" id="drop">اسحب صورة التحويل هنا أو دوس تختار صورة</div>'''
new = '''    <h2>٢) ارفع صورة التحويل</h2>
    <div class="card">
      <div class="grid-2" style="margin-bottom:12px">
        <label class="field">الرقم / الحساب اللي حوّلت منه
          <input id="payer" inputmode="tel" placeholder="01012345678 أو اسم حساب إنستا باي" dir="ltr">
        </label>
        <label class="field">رقم العملية (من رسالة التحويل)
          <input id="txn-ref" placeholder="مثال: 456123789" dir="ltr">
        </label>
      </div>
      <div class="drop" id="drop">اسحب صورة التحويل هنا أو دوس تختار صورة</div>'''
assert old in s
s = s.replace(old, new, 1)
open(p, 'w', encoding='utf-8').write(s)
print('checkout.html patched')

# ---------- 3) pub-checkout.js: ابعت البيانات ----------
p2 = 'public/pub-checkout.js'
j = open(p2, encoding='utf-8').read()
old_send = """    if (!state.image) { show('err','ارفع صورة التحويل الأول.'); return; }
    var btn = el('send'); btn.disabled = true;
    fetch('/api/purchase', { method:'POST', headers:{'content-type':'application/json'},
      body: JSON.stringify({ packageId: state.pkg ? state.pkg.id : PKG_ID, image: state.image }) })"""
new_send = """    if (!state.image) { show('err','ارفع صورة التحويل الأول.'); return; }
    var payerEl = el('payer'), txnEl = el('txn-ref');
    var payer = payerEl ? String(payerEl.value || '').trim() : '';
    var txnRef = txnEl ? String(txnEl.value || '').trim() : '';
    if (payer.length < 5) { show('err','اكتب الرقم أو حساب إنستا باي اللي حوّلت منه.'); if (payerEl) payerEl.focus(); return; }
    if (txnRef.length < 3) { show('err','اكتب رقم العملية اللي في رسالة التحويل.'); if (txnEl) txnEl.focus(); return; }
    var btn = el('send'); btn.disabled = true;
    fetch('/api/purchase', { method:'POST', headers:{'content-type':'application/json'},
      body: JSON.stringify({ packageId: state.pkg ? state.pkg.id : PKG_ID, image: state.image, method: state.method, payer: payer, txnRef: txnRef }) })"""
assert old_send in j
j = j.replace(old_send, new_send, 1)
open(p2, 'w', encoding='utf-8').write(j)
print('pub-checkout.js patched')

# ---------- 4) worker: /api/purchase يستقبل البيانات ----------
p3 = 'src/worker.js'
w = open(p3, encoding='utf-8').read()
old_ins = """    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO receipts (id, user_id, username, package_id, package_label, count, price, image, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
      .bind(id, user.id, user.username, pkg.id, (pkg.label || pkg.count + ' رسالة') + (useDiscount ? ' (خصم ٥٠٪)' : ''), pkg.count, finalPrice, image, new Date().toISOString())
      .run();"""
new_ins = """    const method = body.method === 'vodafone' ? 'vodafone' : body.method === 'instapay' ? 'instapay' : null;
    const payer = String(body.payer || '').replace(/[<>]/g, '').trim().slice(0, 60);
    const txnRef = String(body.txnRef || '').replace(/[<>]/g, '').trim().slice(0, 40);
    if (payer.length < 5) return fail('اكتب الرقم أو الحساب اللي حوّلت منه');
    if (txnRef.length < 3) return fail('اكتب رقم العملية اللي في رسالة التحويل');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO receipts (id, user_id, username, package_id, package_label, count, price, image, status, created_at, method, payer, txn_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    )
      .bind(id, user.id, user.username, pkg.id, (pkg.label || pkg.count + ' رسالة') + (useDiscount ? ' (خصم ٥٠٪)' : ''), pkg.count, finalPrice, image, new Date().toISOString(), method, payer, txnRef)
      .run();"""
assert old_ins in w
w = w.replace(old_ins, new_ins, 1)
open(p3, 'w', encoding='utf-8').write(w)
print('worker purchase patched')
