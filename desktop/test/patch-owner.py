import re

# ---------- 1) worker ----------
p = 'src/worker.js'
s = open(p, encoding='utf-8').read()

s = s.replace("""    unlimited: !!u.unlimited,
    unlimitedExpiry: u.unlimited_expiry || null,""",
"""    unlimited: !!u.unlimited || !!u.owner,
    unlimitedExpiry: u.unlimited_expiry || null,
    owner: !!u.owner,""", 1)

# المالك: مفيش سقف يومي ولا بالساعة ولا انتهاء خطة
s = s.replace("""function effectiveDailyLimit(user) {
  const base = Number(user.daily_limit || 300);""",
"""function effectiveDailyLimit(user) {
  if (user && user.owner) return 1000000;
  const base = Number(user.daily_limit || 300);""", 1)

old_guard = """  if (path === '/api/campaigns' && method === 'POST') {
    if (user.plan_expires_at && new Date(user.plan_expires_at).getTime() < Date.now()) {"""
new_guard = """  if (path === '/api/campaigns' && method === 'POST') {
    if (!user.owner && user.plan_expires_at && new Date(user.plan_expires_at).getTime() < Date.now()) {"""
assert old_guard in s
s = s.replace(old_guard, new_guard, 1)

s = s.replace("""    const remaining = Number(user.remaining || 0);
    if (remaining <= 0) return fail('رصيد الرسائل خلص. اشتر باقة الأول');""",
"""    const remaining = Number(user.remaining || 0);
    if (!user.owner && remaining <= 0) return fail('رصيد الرسائل خلص. اشتر باقة الأول');""", 1)

s = s.replace("""    if (inCooldown(user)) return fail('الحساب في فترة تهدئة""",
"""    if (!user.owner && inCooldown(user)) return fail('الحساب في فترة تهدئة""", 1)

s = s.replace("""    const unlimited = !!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now();
    if (!unlimited && user.balance_expiry && new Date(user.balance_expiry).getTime() < Date.now()) {""",
"""    const unlimited = !!user.owner || (!!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now());
    if (!unlimited && user.balance_expiry && new Date(user.balance_expiry).getTime() < Date.now()) {""", 1)

# في قائمة الأدمن نعرض عمود owner
s = s.replace("balance_expiry, unlimited, unlimited_expiry FROM users ORDER BY created_at ASC",
              "balance_expiry, unlimited, unlimited_expiry, owner FROM users ORDER BY created_at ASC", 1)

open(p, 'w', encoding='utf-8').write(s)
print('worker patched')

# ---------- 2) الواجهة ----------
a = 'public/app.js'
j = open(a, encoding='utf-8').read()

old_bal = "    $('balance-line').textContent = (u.unlimited ? 'رصيد لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US') + ' رسالة متبقية');"
new_bal = "    $('balance-line').textContent = (u.owner ? 'رسائل غير محدودة مدى الحياة — حساب المالك' : (u.unlimited ? 'رصيد لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US') + ' رسالة متبقية'));"
assert old_bal in j
j = j.replace(old_bal, new_bal, 1)

old_chip = "    $('chip-remaining').textContent = u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US');"
new_chip = """    $('chip-remaining').textContent = u.owner ? 'غير محدود ∞' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'));
    if (u.owner) {
      const ex = $('chip-expiry'); if (ex) ex.textContent = 'مدى الحياة';
      const bl = $('chip-balance'); if (bl) bl.textContent = 'غير محدود';
      const bw = $('chip-balance-wrap'); if (bw) bw.classList.add('hidden');
      const banner = $('plan-banner'); if (banner) banner.classList.add('hidden');
      document.querySelectorAll('a[href="/buy"], a[href^="/buy?"]').forEach((el2) => el2.classList.add('hidden'));
      const nm = $('acct-name');
      if (nm && !document.getElementById('owner-badge')) {
        const b = document.createElement('span');
        b.id = 'owner-badge';
        b.className = 'pill gold';
        b.textContent = 'مالك';
        nm.appendChild(b);
      }
    }"""
assert old_chip in j
j = j.replace(old_chip, new_chip, 1)

old_cost = "    if (Number(state.user.remaining || 0) <= 0) return toast('رصيد الرسائل خلص. اشتر باقة', 'err');"
new_cost = "    if (!state.user.owner && Number(state.user.remaining || 0) <= 0) return toast('رصيد الرسائل خلص. اشتر باقة', 'err');"
assert old_cost in j
j = j.replace(old_cost, new_cost, 1)

old_admin_cell = "      tr.appendChild(el('td', null, u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US')));"
new_admin_cell = "      tr.appendChild(el('td', null, u.owner ? 'غير محدود ∞ (مالك)' : (u.unlimited ? 'لا نهائي' : Number(u.remaining || 0).toLocaleString('en-US'))));"
assert old_admin_cell in j
j = j.replace(old_admin_cell, new_admin_cell, 1)

open(a, 'w', encoding='utf-8').write(j)
print('app patched')

# ---------- 3) CSS للشارة ----------
c = 'public/styles.css'
css = open(c, encoding='utf-8').read()
css += "\n.pill.gold{background:linear-gradient(180deg,#ffe9a8,#f5c542);color:#5a3d00;font-weight:900;margin-inline-start:7px;border:1px solid #e0b02f}\n"
open(c, 'w', encoding='utf-8').write(css)
print('css patched')
