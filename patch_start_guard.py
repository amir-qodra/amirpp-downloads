import io

# ---------- worker: كلمة السر قبل التشغيل ----------
p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()
old = """    if (cm[2] === '/start' && method === 'POST') {
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));"""
new = """    if (cm[2] === '/start' && method === 'POST') {
      const sLimit = await rateLimit(env, 'start:' + user.id, 6, 600, 600);
      if (!sLimit.allowed) return fail('محاولات كتير لكلمة السر. استنى ' + Math.ceil(sLimit.retryAfterSec / 60) + ' دقيقة', 429);
      const sBody = await readBody(request);
      const sPass = String((sBody && sBody.password) || '');
      if (!sPass) return fail('اكتب كلمة السر عشان تشغّل الحملة');
      const sHash = await pbkdf2(sPass, user.salt);
      if (!safeEqual(sHash, user.pass_hash)) {
        await audit(env, user, 'campaign_start_denied', 'كلمة سر غلط قبل تشغيل: ' + row.name, request);
        return fail('كلمة السر غلط', 401);
      }
      const stub = env.CAMPAIGN_RUNNER.get(env.CAMPAIGN_RUNNER.idFromName(id));"""
assert old in s
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('worker ok')

# ---------- index.html: بوب أب تشغيل (باسورد) + بوب أب إيقاف (تأكيد) ----------
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()
anchor = '<!-- ================= بوب أب حسابي ================= -->'
assert anchor in s
modals = '''<!-- ================= بوب أب تشغيل الحملة (كلمة سر) ================= -->
<div class="modal-backdrop hidden" id="modal-start">
  <div class="modal">
    <div class="modal-head"><h3>تشغيل الحملة</h3></div>
    <p class="tiny muted">اكتب كلمة سر حسابك عشان نأكد إنك إنت اللي بيشغّل الحملة.</p>
    <label class="field">كلمة السر<input id="start-pass" type="password" autocomplete="current-password"></label>
    <div id="start-error" class="error hidden"></div>
    <div class="modal-actions">
      <button class="btn ghost" id="start-cancel" type="button">إلغاء</button>
      <button class="btn primary" id="start-go" type="button">تشغيل الحملة ▶</button>
    </div>
  </div>
</div>

<!-- ================= بوب أب إيقاف الحملة (تأكيد) ================= -->
<div class="modal-backdrop hidden" id="modal-stop">
  <div class="modal">
    <div class="modal-head"><h3>إيقاف الحملة</h3></div>
    <p class="tiny">متأكد إنك عايز توقف الحملة دلوقتي؟ الرسايل اللي لسه ما اتبعتتش هتترجع لرصيدك.</p>
    <div class="modal-actions">
      <button class="btn ghost" id="stop-cancel" type="button">لا، كمّلها</button>
      <button class="btn danger-ghost" id="stop-go" type="button">أيوه، وقّفها</button>
    </div>
  </div>
</div>

'''
s = s.replace(anchor, modals + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('html ok')

# ---------- app.js ----------
p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

# زر الإيقاف يفتح تأكيد بدل ما يوقف على طول
s = s.replace("    $('btn-stop').addEventListener('click', stopCampaign);",
              "    $('btn-stop').addEventListener('click', () => { const m = $('modal-stop'); if (m) m.classList.remove('hidden'); else stopCampaign(); });", 1)

old_resume = """    const rs = $('btn-resume');
    if (rs) rs.addEventListener('click', async () => {
      if (!state.campaign || !state.campaign.id) return;
      rs.disabled = true;
      try {
        await api('/campaigns/' + state.campaign.id + '/start', { method: 'POST' });
        toast('الحملة اشتغلت ▶', 'ok');
        pollCampaign(state.campaign.id);
      } catch (e) { toast(e.message || 'مش قادر أشغّل الحملة', 'err'); }
      finally { rs.disabled = false; }
    });"""
new_resume = """    const rs = $('btn-resume');
    if (rs) rs.addEventListener('click', () => {
      if (!state.campaign || !state.campaign.id) return;
      const m = $('modal-start');
      if (!m) return;
      $('start-pass').value = '';
      $('start-error').classList.add('hidden');
      m.classList.remove('hidden');
      setTimeout(() => $('start-pass').focus(), 120);
    });
    const sc = $('start-cancel');
    if (sc) sc.addEventListener('click', () => $('modal-start').classList.add('hidden'));
    const sg = $('start-go');
    if (sg) sg.addEventListener('click', async () => {
      if (!state.campaign || !state.campaign.id) return;
      const pass = $('start-pass').value || '';
      const err = $('start-error');
      err.classList.add('hidden');
      if (!pass) { err.textContent = 'اكتب كلمة السر'; err.classList.remove('hidden'); return; }
      sg.disabled = true;
      try {
        await api('/campaigns/' + state.campaign.id + '/start', { method: 'POST', body: { password: pass } });
        $('modal-start').classList.add('hidden');
        toast('الحملة اشتغلت ▶', 'ok');
        pollCampaign(state.campaign.id);
      } catch (e) {
        err.textContent = e.message || 'مش قادر أشغّل الحملة';
        err.classList.remove('hidden');
      } finally { sg.disabled = false; }
    });
    const stc = $('stop-cancel');
    if (stc) stc.addEventListener('click', () => $('modal-stop').classList.add('hidden'));
    const stg = $('stop-go');
    if (stg) stg.addEventListener('click', async () => {
      $('modal-stop').classList.add('hidden');
      await stopCampaign();
    });"""
assert old_resume in s
s = s.replace(old_resume, new_resume, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('app ok')
