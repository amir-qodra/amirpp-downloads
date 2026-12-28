# -*- coding: utf-8 -*-
# الحد اليومي لواتساب على مستوى الحساب: يبدأ ١٠٠ ويزيد ٥٠٪ بعد كل حملة

open('schema25.sql', 'w', encoding='utf-8').write(
    "ALTER TABLE users ADD COLUMN wa_daily_limit INTEGER;\n"
    "ALTER TABLE users ADD COLUMN wa_campaigns_done INTEGER NOT NULL DEFAULT 0;\n"
)

# ---------- worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

w = w.replace("const WA_SAFE_DEFAULT = { dailyLimit: 50, intervalSec: 60 };",
"""const WA_SAFE_DEFAULT = { dailyLimit: 100, intervalSec: 60 };
const WA_START_LIMIT = 100;
const WA_GROWTH = 1.5;
function waLimitFor(user) {
  const v = parseInt(user && user.wa_daily_limit, 10);
  return Number.isFinite(v) && v > 0 ? v : WA_START_LIMIT;
}""", 1)

w = w.replace("    owner: !!u.owner,",
              "    owner: !!u.owner,\n    waDailyLimit: waLimitFor(u),\n    waCampaignsDone: Number(u.wa_campaigns_done || 0),", 1)

# الوضع الآمن يستخدم حد الحساب
old = """        safe = {
          dailyLimit: Math.min(safeServer.dailyLimit, Math.max(5, parseInt(req.dailyLimit, 10) || safeServer.dailyLimit)),
          intervalSec: Math.max(safeServer.intervalSec, Math.max(10, parseInt(req.intervalSec, 10) || safeServer.intervalSec)),
        };"""
new = """        safe = {
          dailyLimit: Math.min(waLimitFor(user), safeServer.dailyLimit > 0 ? Math.max(waLimitFor(user), safeServer.dailyLimit) : waLimitFor(user)),
          intervalSec: Math.max(safeServer.intervalSec, Math.max(10, parseInt(req.intervalSec, 10) || safeServer.intervalSec)),
        };
        safe.dailyLimit = waLimitFor(user);"""
assert old in w
w = w.replace(old, new, 1)

# admin users list
w = w.replace("balance_expiry, unlimited, unlimited_expiry, owner FROM users ORDER BY created_at ASC",
              "balance_expiry, unlimited, unlimited_expiry, owner, wa_daily_limit, wa_campaigns_done FROM users ORDER BY created_at ASC", 1)

# admin PATCH: تعديل الحد
w = w.replace("""    if (body.role !== undefined) {
      sets.push('role = ?');""",
"""    if (body.waDailyLimit !== undefined) {
      sets.push('wa_daily_limit = ?');
      values.push(Math.max(10, Math.min(100000, parseInt(body.waDailyLimit, 10) || WA_START_LIMIT)));
    }
    if (body.role !== undefined) {
      sets.push('role = ?');""", 1)

# admin wa-safe defaults
w = w.replace("    return json({ safe: await getWaSafe(env), defaults: WA_SAFE_DEFAULT });",
              "    return json({ safe: await getWaSafe(env), defaults: WA_SAFE_DEFAULT, startLimit: WA_START_LIMIT, growth: WA_GROWTH });", 1)
open(p, 'w', encoding='utf-8').write(w)
print('worker per-account limit')

# ---------- runner: زيادة ٥٠٪ بعد كل حملة واتساب ----------
p2 = 'src/runner.js'
r = open(p2, encoding='utf-8').read()
old_fin = """  async finish(campaignId) {
    const now = new Date().toISOString();
    const c = await this.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(campaignId).first();
    if (!c || c.status !== 'running') return;
    await this.env.DB.prepare("UPDATE campaigns SET status='done', updated_at=? WHERE id=?").bind(now, campaignId).run();"""
new_fin = """  async finish(campaignId) {
    const now = new Date().toISOString();
    const c = await this.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(campaignId).first();
    if (!c || c.status !== 'running') return;
    await this.env.DB.prepare("UPDATE campaigns SET status='done', updated_at=? WHERE id=?").bind(now, campaignId).run();

    // حملة واتساب بالوضع الآمن: الحد اليومي بيزيد ٥٠٪ بعد ما تخلص
    try {
      const chans = String(c.channels || c.channel || '');
      if (chans.indexOf('whatsapp') >= 0 && Number(c.safe_mode || 0) === 1) {
        const u = await this.env.DB.prepare('SELECT wa_daily_limit, wa_campaigns_done FROM users WHERE id = ?').bind(c.user_id).first();
        const cur = parseInt(u && u.wa_daily_limit, 10) || 100;
        const next = Math.round(cur * 1.5);
        await this.env.DB.prepare('UPDATE users SET wa_daily_limit = ?, wa_campaigns_done = COALESCE(wa_campaigns_done, 0) + 1 WHERE id = ?')
          .bind(next, c.user_id)
          .run();
      }
    } catch (e) { /* ignore */ }"""
assert old_fin in r
r = r.replace(old_fin, new_fin, 1)
open(p2, 'w', encoding='utf-8').write(r)
print('runner growth added')
