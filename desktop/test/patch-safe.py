# -*- coding: utf-8 -*-
# تحذير واتساب + زر «الاستخدام الآمن» + حد يومي ومدة بين الرسايل على السيرفر

open('schema24.sql', 'w', encoding='utf-8').write(
    "ALTER TABLE campaigns ADD COLUMN safe_mode INTEGER NOT NULL DEFAULT 0;\n"
    "ALTER TABLE campaigns ADD COLUMN safe_refused INTEGER NOT NULL DEFAULT 0;\n"
)

# ---------- worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

w = w.replace("const creditsFor = (channel) => {",
"""const WA_SAFE_DEFAULT = { dailyLimit: 50, intervalSec: 60 };
async function getWaSafe(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'wa_safe'").first();
    if (row && row.value) {
      const j = JSON.parse(row.value);
      return {
        dailyLimit: Math.max(5, Math.min(1000, parseInt(j.dailyLimit, 10) || WA_SAFE_DEFAULT.dailyLimit)),
        intervalSec: Math.max(10, Math.min(3600, parseInt(j.intervalSec, 10) || WA_SAFE_DEFAULT.intervalSec)),
      };
    }
  } catch (e) { /* ignore */ }
  return { ...WA_SAFE_DEFAULT };
}
const creditsFor = (channel) => {""", 1)

# admin endpoints
w = w.replace("  if (path === '/api/admin/app-release' && method === 'GET') {",
"""  if (path === '/api/admin/wa-safe' && method === 'GET') {
    return json({ safe: await getWaSafe(env), defaults: WA_SAFE_DEFAULT });
  }

  if (path === '/api/admin/wa-safe' && method === 'POST') {
    const body = await readBody(request);
    const dailyLimit = Math.max(5, Math.min(1000, parseInt(body && body.dailyLimit, 10) || WA_SAFE_DEFAULT.dailyLimit));
    const intervalSec = Math.max(10, Math.min(3600, parseInt(body && body.intervalSec, 10) || WA_SAFE_DEFAULT.intervalSec));
    const payload = JSON.stringify({ dailyLimit, intervalSec });
    const exists = await env.DB.prepare("SELECT key FROM settings WHERE key = 'wa_safe'").first();
    if (exists) await env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'wa_safe'").bind(payload).run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('wa_safe', ?)").bind(payload).run();
    await audit(env, user, 'wa_safe', 'حدود واتساب الآمنة: ' + dailyLimit + '/يوم · ' + intervalSec + 'ث', request);
    return json({ ok: true, safe: { dailyLimit, intervalSec } });
  }

  if (path === '/api/admin/app-release' && method === 'GET') {""", 1)

# في إنشاء الحملة: تطبيق الوضع الآمن
old = """    const mult = channels.reduce((a, ch) => a + creditsFor(ch), 0);"""
new = """    // الوضع الآمن لواتساب: حد يومي + مدة بين الرسايل
    const hasWa = channels.some((ch) => String(ch).startsWith('whatsapp'));
    const safeServer = await getWaSafe(env);
    let safe = null;
    let safeRefused = 0;
    if (hasWa) {
      const req = body.safe || {};
      if (req.enabled) {
        safe = {
          dailyLimit: Math.min(safeServer.dailyLimit, Math.max(5, parseInt(req.dailyLimit, 10) || safeServer.dailyLimit)),
          intervalSec: Math.max(safeServer.intervalSec, Math.max(10, parseInt(req.intervalSec, 10) || safeServer.intervalSec)),
        };
      } else {
        safeRefused = 1;
      }
    }
    let waSentToday = 0;
    if (hasWa) {
      const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const r = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM campaign_log l JOIN campaigns c ON c.id = l.campaign_id WHERE c.user_id = ? AND l.ts >= ? AND l.channel LIKE 'whatsapp%' AND l.status IN ('sent','seen','reply')",
      ).bind(user.id, dayAgo).first();
      waSentToday = r ? Number(r.n) : 0;
    }
    const mult = channels.reduce((a, ch) => a + creditsFor(ch), 0);"""
assert old in w
w = w.replace(old, new, 1)

old2 = """    const plan = buildPlan(targets, texts, user.page_name || user.username, channels);"""
new2 = """    let plan = buildPlan(targets, texts, user.page_name || user.username, channels);
    if (hasWa && safe) {
      const room = Math.max(0, safe.dailyLimit - waSentToday);
      let kept = 0;
      plan = plan.filter((it) => {
        if (!String(it.channel || '').startsWith('whatsapp')) return true;
        if (kept >= room) return false;
        kept++;
        return true;
      });
      if (!plan.length) return fail('حد واتساب الآمن اليومي (' + safe.dailyLimit + ' رسالة) خلص النهاردة — كمّل بكره أو زوّد الحد من لوحة المالك');
      // الوتيرة الآمنة: مدة بين الرسايل مش أقل من الحد
      if (intervalMin < safe.intervalSec) intervalMin = safe.intervalSec;
      if (intervalMax < intervalMin + 10) intervalMax = intervalMin + 10;
    }"""
assert old2 in w
w = w.replace(old2, new2, 1)

# نحتاج تعديل intervalMin/Max قبل الفحص (كانت const) — نغيرها لـ let
w = w.replace("    const intervalMin = parseInt(body.intervalMin, 10);\n    const intervalMax = parseInt(body.intervalMax, 10);",
              "    let intervalMin = parseInt(body.intervalMin, 10);\n    let intervalMax = parseInt(body.intervalMax, 10);", 1)

# حفظ العلم على الحملة
old3 = """      env.DB.prepare('UPDATE campaigns SET channel = ?, channels = ?, senders = ? WHERE id = ?').bind(channel, JSON.stringify(channels), JSON.stringify(senderIds), id),"""
new3 = """      env.DB.prepare('UPDATE campaigns SET channel = ?, channels = ?, senders = ?, safe_mode = ?, safe_refused = ? WHERE id = ?').bind(channel, JSON.stringify(channels), JSON.stringify(senderIds), safe ? 1 : 0, safeRefused, id),"""
assert old3 in w
w = w.replace(old3, new3, 1)

# رفض الوضع الآمن يتسجل في الـaudit
w = w.replace("    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();",
"""    if (safeRefused) await audit(env, user, 'wa_safe_refused', 'حملة واتساب بدون الاستخدام الآمن (' + plan.length + ' رسالة)', request);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();""", 1)

open(p, 'w', encoding='utf-8').write(w)
print('worker safe-mode added')
