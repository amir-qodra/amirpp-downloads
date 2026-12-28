p = '/workspace/mc/src/worker.js'
s = open(p).read()

def rep(a, b):
    global s
    assert a in s, 'MISSING: ' + a[:90]
    s = s.replace(a, b, 1)

# channels with credit multipliers
rep("""const CHANNELS = [
  { id: 'facebook', label: 'ماسنجر (صفحة فيسبوك)', costPerMessage: 0, note: 'الأساس — من غير تكلفة لكل رسالة' },
  { id: 'instagram', label: 'انستجرام (DM لحساب بيزنس)', costPerMessage: 0, note: 'لنفس اللي كلّموا الحساب' },
  { id: 'whatsapp_cloud', label: 'واتساب رسمي (Cloud API)', costPerMessage: 3.45, note: '3.45 ج.م للرسالة التسويقية لمصر · 0.20 ج.م للخدمية' },
  { id: 'whatsapp_browser', label: 'واتساب من المتصفح', costPerMessage: 0, note: 'مجاني بس فيه خطر قفل الرقم' },
];""",
"""const CHANNELS = [
  { id: 'facebook', label: 'ماسنجر (صفحة فيسبوك)', costPerMessage: 0, credits: 1, note: 'الأساس — كل رسالة = ١ من الرصيد' },
  { id: 'instagram', label: 'انستجرام (DM لحساب بيزنس)', costPerMessage: 0, credits: 1, note: 'كل رسالة = ١ من الرصيد' },
  { id: 'whatsapp_cloud', label: 'واتساب رسمي (Cloud API)', costPerMessage: 3.45, credits: 2, note: 'كل رسالة = ٢ من الرصيد · 3.45 ج.م للرسالة التسويقية لمصر' },
  { id: 'whatsapp_browser', label: 'واتساب من المتصفح', costPerMessage: 0, credits: 2, note: 'كل رسالة = ٢ من الرصيد · مجاني بس فيه خطر قفل الرقم' },
];
const creditsFor = (channel) => {
  const c = CHANNELS.find((x) => x.id === channel);
  return c ? c.credits : 1;
};
const BALANCE_DAYS = 365;""")

# packages: add unlimited
rep("""  packages: [
    { id: 'p2000', count: 2000, price: 250, label: '٢٠٠٠ رسالة' },""",
"""  packages: [
    { id: 'punlimited', count: 0, price: 4900, label: 'لا نهائي — سنة', unlimited: true },
    { id: 'p2000', count: 2000, price: 250, label: '٢٠٠٠ رسالة' },""")

# publicUser: balance expiry + unlimited
rep("""    status: u.status || 'safe',""",
"""    status: u.status || 'safe',
    balanceExpiry: u.balance_expiry || null,
    unlimited: !!u.unlimited,
    unlimitedExpiry: u.unlimited_expiry || null,""")

# campaign creation: credits + expiry checks
rep("""    const cap = Math.min(remaining, leftToday, leftHour);
    const targets = clean.slice(0, cap);""",
"""    const unlimited = !!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now();
    if (!unlimited && user.balance_expiry && new Date(user.balance_expiry).getTime() < Date.now()) {
      return fail('رصيدك انتهت صلاحيته يوم ' + String(user.balance_expiry).slice(0, 10) + '. اشتر باقة جديدة', 402);
    }
    const mult = creditsFor(channel);
    const cap = Math.min(unlimited ? 100000 : Math.floor(remaining / mult), leftToday, leftHour);
    const targets = clean.slice(0, cap);""")

rep("""      env.DB.prepare('UPDATE users SET remaining = MAX(0, remaining - ?) WHERE id = ?').bind(plan.length, user.id),""",
"""      env.DB.prepare('UPDATE users SET remaining = MAX(0, remaining - ?) WHERE id = ?').bind(unlimited ? 0 : plan.length * mult, user.id),""")

# stop refund uses credits
rep("""      const unsent = Math.max(0, c.total - c.sent - c.failed);
      if (unsent > 0) {
        await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(unsent, user.id).run();
      }""",
"""      const unsent = Math.max(0, c.total - c.sent - c.failed);
      const refundMult = creditsFor(c.channel || 'facebook');
      const unlimitedNow = !!user.unlimited && user.unlimited_expiry && new Date(user.unlimited_expiry).getTime() > Date.now();
      if (unsent > 0 && !unlimitedNow) {
        await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(unsent * refundMult, user.id).run();
      }""")

# purchase approve: unlimited or credits + expiry
rep("""    if (action === 'approved') {
      await env.DB.prepare('UPDATE users SET remaining = remaining + ? WHERE id = ?').bind(row.count, row.user_id).run();
    }""",
"""    if (action === 'approved') {
      const expiry = new Date(Date.now() + BALANCE_DAYS * 86400000).toISOString();
      if (row.count === 0) {
        await env.DB.prepare('UPDATE users SET unlimited = 1, unlimited_expiry = ?, balance_expiry = ? WHERE id = ?')
          .bind(expiry, expiry, row.user_id)
          .run();
      } else {
        await env.DB.prepare(
          `UPDATE users SET remaining = remaining + ?,
             balance_expiry = CASE WHEN balance_expiry IS NULL OR balance_expiry < ? THEN ? ELSE balance_expiry END
           WHERE id = ?`,
        ).bind(row.count, expiry, expiry, row.user_id).run();
      }
    }""")

# admin settings packages: keep unlimited flag
rep("""        .map((p, i) => ({
          id: String(p.id || 'p' + (i + 1)),
          count: Math.max(1, parseInt(p.count, 10) || 0),
          price: Math.max(0, parseInt(p.price, 10) || 0),
          label: String(p.label || p.count + ' رسالة').slice(0, 40),
        }))
        .filter((p) => p.count > 0);""",
"""        .map((p, i) => ({
          id: String(p.id || 'p' + (i + 1)),
          count: Math.max(0, parseInt(p.count, 10) || 0),
          price: Math.max(0, parseInt(p.price, 10) || 0),
          label: String(p.label || (p.count ? p.count + ' رسالة' : 'لا نهائي')).slice(0, 40),
          unlimited: p.count === 0 || p.count === '0' || !!p.unlimited,
        }))
        .filter((p) => p.count > 0 || p.unlimited);""")

# admin users list: balance expiry columns
rep("""      'SELECT id, username, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, page_ref, blocked_reason, status FROM users ORDER BY created_at ASC',""",
"""      'SELECT id, username, role, page_name, remaining, license_expiry, active, created_at, full_name, phone, channel, page_ref, blocked_reason, status, balance_expiry, unlimited, unlimited_expiry FROM users ORDER BY created_at ASC',""")

open(p, 'w').write(s)
print('pricing patch ok')
