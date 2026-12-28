# -*- coding: utf-8 -*-
# المستخدم يعدّل حدّه اليومي والمدة بين الرسايل بنفسه + تحذير لو قلّل المدة عن الآمن

open('schema26.sql', 'w', encoding='utf-8').write(
    "ALTER TABLE users ADD COLUMN wa_interval_sec INTEGER;\n"
)

# ---------- worker ----------
p = 'src/worker.js'
w = open(p, encoding='utf-8').read()

w = w.replace("""function waLimitFor(user) {
  const v = parseInt(user && user.wa_daily_limit, 10);
  return Number.isFinite(v) && v > 0 ? v : WA_START_LIMIT;
}""",
"""function waLimitFor(user) {
  const v = parseInt(user && user.wa_daily_limit, 10);
  return Number.isFinite(v) && v > 0 ? v : WA_START_LIMIT;
}
function waIntervalFor(user, serverInterval) {
  const v = parseInt(user && user.wa_interval_sec, 10);
  if (Number.isFinite(v) && v >= 10) return v;
  return serverInterval || WA_SAFE_DEFAULT.intervalSec;
}""", 1)

w = w.replace("    waCampaignsDone: Number(u.wa_campaigns_done || 0),",
              "    waCampaignsDone: Number(u.wa_campaigns_done || 0),\n    waIntervalSec: Number(u.wa_interval_sec || 0) || null,", 1)

# endpoint للمستخدم
w = w.replace("  if (path === '/api/notes' && method === 'GET') {",
"""  if (path === '/api/wa-settings' && method === 'POST') {
    const body = await readBody(request);
    const safeSrv = await getWaSafe(env);
    const dailyLimit = Math.max(10, Math.min(5000, parseInt(body && body.dailyLimit, 10) || waLimitFor(user)));
    const intervalSec = Math.max(10, Math.min(3600, parseInt(body && body.intervalSec, 10) || waIntervalFor(user, safeSrv.intervalSec)));
    const risky = intervalSec < safeSrv.intervalSec;
    if (risky && !body.ack) {
      return json({ ok: false, needsAck: true, risky: true, safeInterval: safeSrv.intervalSec, message: 'المدة اللي اخترتها أقل من المدة الآمنة (' + safeSrv.intervalSec + ' ثانية). الإرسال السريع بيزوّد خطر حظر رقم الواتساب. لو مصمم، أكّد إنك مكمّل على مسؤوليتك.' });
    }
    await env.DB.prepare('UPDATE users SET wa_daily_limit = ?, wa_interval_sec = ? WHERE id = ?').bind(dailyLimit, intervalSec, user.id).run();
    if (risky) await audit(env, user, 'wa_risky_interval', 'مدة ' + intervalSec + 'ث أقل من الآمن ' + safeSrv.intervalSec + 'ث', request);
    return json({ ok: true, dailyLimit, intervalSec, risky, safeInterval: safeSrv.intervalSec });
  }

  if (path === '/api/notes' && method === 'GET') {""", 1)

# الوضع الآمن يستخدم مدة المستخدم
w = w.replace("""        safe = {
          dailyLimit: Math.min(waLimitFor(user), safeServer.dailyLimit > 0 ? Math.max(waLimitFor(user), safeServer.dailyLimit) : waLimitFor(user)),
          intervalSec: Math.max(safeServer.intervalSec, Math.max(10, parseInt(req.intervalSec, 10) || safeServer.intervalSec)),
        };
        safe.dailyLimit = waLimitFor(user);""",
"""        safe = {
          dailyLimit: waLimitFor(user),
          intervalSec: waIntervalFor(user, safeServer.intervalSec),
        };""", 1)
open(p, 'w', encoding='utf-8').write(w)
print('worker user wa settings')

# ---------- UI ----------
h = 'public/index.html'
s = open(h, encoding='utf-8').read()
old = '''          <div class="row wrap" style="align-items:center;gap:10px">
            <button class="btn small primary" id="btn-safe-mode">تفعيل الاستخدام الآمن</button>
            <span class="tiny muted" id="safe-state"></span>
          </div>'''
new = '''          <div class="row wrap" style="align-items:center;gap:10px">
            <button class="btn small primary" id="btn-safe-mode">تفعيل الاستخدام الآمن</button>
            <span class="tiny muted" id="safe-state"></span>
          </div>
          <div class="grid-2" style="margin-top:12px">
            <label class="field">حدّك اليومي لرسايل واتساب<input id="my-wa-limit" type="number" min="10" max="5000" dir="ltr"></label>
            <label class="field">المدة بين الرسايل (ثانية)<input id="my-wa-interval" type="number" min="10" max="3600" dir="ltr"></label>
          </div>
          <div class="row end"><button class="btn small ghost" id="my-wa-save">حفظ إعداداتي</button><span class="tiny muted" id="my-wa-status"></span></div>'''
assert old in s
s = s.replace(old, new, 1)
open(h, 'w', encoding='utf-8').write(s)
print('html user wa inputs')

a = 'public/app.js'
j = open(a, encoding='utf-8').read()
j = j.replace("    const safeBtn = $('btn-safe-mode');",
"""    const myWaSave = $('my-wa-save');
    if (myWaSave) myWaSave.addEventListener('click', async () => {
      const dailyLimit = Number($('my-wa-limit').value) || 100;
      const intervalSec = Number($('my-wa-interval').value) || 60;
      try {
        let r = await api('/wa-settings', { method: 'POST', body: { dailyLimit, intervalSec } });
        if (r && r.needsAck) {
          if (!confirm(r.message)) { toast('اتلغى — الإعدادات زي ما هي', 'ok'); return; }
          r = await api('/wa-settings', { method: 'POST', body: { dailyLimit, intervalSec, ack: true } });
        }
        state.user.waDailyLimit = r.dailyLimit;
        state.user.waIntervalSec = r.intervalSec;
        $('my-wa-status').textContent = 'اتحفظ: ' + r.dailyLimit + '/يوم · ' + r.intervalSec + 'ث' + (r.risky ? ' ⚠️ أقل من الآمن' : '');
        renderWaWarning();
        toast('اتحفظت إعدادات واتساب', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });
    const safeBtn = $('btn-safe-mode');""", 1)

j = j.replace("""    const limit = (state.user && state.user.waDailyLimit) || 100;""",
"""    const limit = (state.user && state.user.waDailyLimit) || 100;
    if ($('my-wa-limit') && document.activeElement !== $('my-wa-limit')) $('my-wa-limit').value = limit;
    if ($('my-wa-interval') && document.activeElement !== $('my-wa-interval')) $('my-wa-interval').value = (state.user && state.user.waIntervalSec) || 60;""", 1)
open(a, 'w', encoding='utf-8').write(j)
print('app.js user wa settings')

# ---------- نسخة 1.0.6 ----------
import json
pk = 'desktop/package.json'
d = json.load(open(pk, encoding='utf-8'))
d['version'] = '1.0.6'
json.dump(d, open(pk, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
pr = open('desktop/preload.js', encoding='utf-8').read().replace("version: '1.0.5',", "version: '1.0.6',", 1)
open('desktop/preload.js', 'w', encoding='utf-8').write(pr)
ws = open('src/worker.js', encoding='utf-8').read()
ws = ws.replace("const APP_VERSION = '1.0.5';", "const APP_VERSION = '1.0.6';", 1)
ws = ws.replace("const LATEST_VERSION = 'v1.0.5';", "const LATEST_VERSION = 'v1.0.6';", 1)
open('src/worker.js', 'w', encoding='utf-8').write(ws)
print('versions -> 1.0.6')
