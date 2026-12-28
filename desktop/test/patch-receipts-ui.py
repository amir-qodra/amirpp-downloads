# -*- coding: utf-8 -*-
# صفحة «تأكيدات الدفع» في لوحة المالك: جدول بكل البيانات + عدّاد للجديد + أزرار تأكيد/رفض

# ---------- 1) العنوان + العدّاد ----------
p = 'public/index.html'
s = open(p, encoding='utf-8').read()
old_head = '''        <h2>طلبات الشراء</h2>'''
new_head = '''        <h2>تأكيدات الدفع <span class="pill warn hidden" id="receipts-new">0 جديد</span></h2>'''
assert old_head in s
s = s.replace(old_head, new_head, 1)
open(p, 'w', encoding='utf-8').write(s)
print('index.html patched')

# ---------- 2) الجدول ----------
p2 = 'public/app.js'
j = open(p2, encoding='utf-8').read()
start = j.index('  function renderReceipts() {')
end = j.index('  async function decideReceipt(r, action) {')
new_fn = '''  function renderReceipts() {
    const wrap = $('admin-receipts');
    wrap.innerHTML = '';
    const list = state.receipts || [];
    const pending = list.filter((r) => r.status === 'pending').length;
    const chip = $('receipts-new');
    if (chip) {
      chip.textContent = pending + ' جديد';
      chip.classList.toggle('hidden', !pending);
    }
    if (!list.length) return wrap.appendChild(el('p', 'tiny muted', 'مفيش تحويلات لسه.'));

    const methodTxt = { instapay: 'إنستا باي', vodafone: 'فودافون كاش' };
    const table = el('table', 'table receipts-table');
    const thead = el('thead');
    const hr = el('tr');
    ['المستخدم', 'الباقة', 'المبلغ', 'الوسيلة', 'حوّل من', 'رقم العملية', 'الوقت', 'الحالة', 'الإجراءات'].forEach((h) => hr.appendChild(el('th', null, h)));
    thead.appendChild(hr);
    const tbody = el('tbody');
    const order = { pending: 0, approved: 1, rejected: 2 };
    list.slice().sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || String(b.created_at).localeCompare(String(a.created_at))).forEach((r) => {
      const tr = el('tr', r.status === 'pending' ? 'row-pending' : '');
      tr.appendChild(el('td', 'cell-user', r.username || '—'));
      tr.appendChild(el('td', null, r.package_label || ('— ' + Number(r.count || 0).toLocaleString('en-US') + ' رسالة')));
      tr.appendChild(el('td', 'cell-money', Number(r.price || 0).toLocaleString('en-US') + ' ج.م'));
      tr.appendChild(el('td', null, methodTxt[r.method] || '—'));
      tr.appendChild(el('td', 'cell-ltr', r.payer || '—'));
      tr.appendChild(el('td', 'cell-ltr', r.txn_ref || '—'));
      tr.appendChild(el('td', 'cell-time', timeStr(r.created_at)));
      const stCls = r.status === 'approved' ? 'sent' : r.status === 'rejected' ? 'failed' : 'test';
      tr.appendChild(el('td', null, '')).appendChild(el('span', 'status st-' + stCls, orderLabel[r.status] || r.status));
      const acts = el('td', 'cell-acts');
      if (r.status === 'pending') {
        const ok = el('button', 'btn small primary', 'أكّد');
        ok.addEventListener('click', () => decideReceipt(r, 'approve'));
        const no = el('button', 'btn small danger-ghost', 'ارفض');
        no.addEventListener('click', () => decideReceipt(r, 'reject'));
        acts.append(ok, no);
      }
      const img = el('button', 'btn small ghost', 'الصورة');
      img.addEventListener('click', () => {
        $('modal-image-src').src = '/api/admin/receipts/' + r.id + '/image';
        $('modal-image').classList.remove('hidden');
      });
      acts.appendChild(img);
      tr.appendChild(acts);
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);
  }

'''
j = j[:start] + new_fn + j[end:]
open(p2, 'w', encoding='utf-8').write(j)
print('app.js receipts table patched')

# ---------- 3) CSS ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += '''
.receipts-table{width:100%;border-collapse:collapse;font-size:12.5px}
.receipts-table th{text-align:right;padding:8px 7px;background:#f4f7fb;color:#475569;font-weight:800;white-space:nowrap}
.receipts-table td{padding:9px 7px;border-top:1px solid #eef2f7;vertical-align:middle}
.receipts-table tr.row-pending{background:#fffdf3}
.receipts-table .cell-user{font-weight:800;color:#0f172a}
.receipts-table .cell-money{font-weight:800;color:#0b7a3e;white-space:nowrap}
.receipts-table .cell-ltr{direction:ltr;text-align:left;font-family:ui-monospace,monospace;font-size:12px}
.receipts-table .cell-time{white-space:nowrap;color:#64748b}
.receipts-table .cell-acts{white-space:nowrap}
.receipts-table .cell-acts .btn{margin-inline-end:4px}
@media(max-width:760px){.receipts-table{display:block;overflow-x:auto;white-space:nowrap}}
'''
open(c, 'w', encoding='utf-8').write(css)
print('css patched')
