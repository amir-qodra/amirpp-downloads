import io

# ---------------- index.html ----------------
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()

# زرار كود الاسترجاع في شريط الأزرار
old_btn = '<button class="btn ghost small" id="btn-password">كلمة السر</button>'
if 'btn-recovery' not in s:
    s = s.replace(old_btn, old_btn + '\n      <button class="btn ghost small" id="btn-recovery">كود الاسترجاع</button>', 1)

# استبدال بوب أب «نسيت كلمة السر» بنموذج استرجاع بالكود
start = s.index('<div class="modal-backdrop hidden" id="modal-forgot">')
end = s.index('<div class="modal-backdrop hidden" id="modal-resetlink">')
forgot = '''<div class="modal-backdrop hidden" id="modal-forgot">
  <div class="modal">
    <div class="modal-head"><h3>استرجاع الحساب</h3></div>
    <p class="tiny muted">اكتب اسم المستخدم + كود الاسترجاع اللي حددته، واختار باسورد جديدة.</p>
    <label class="field">اسم المستخدم أو رقم التليفون<input id="rec-user" autocomplete="username"></label>
    <label class="field">كود الاسترجاع<input id="rec-code" autocomplete="off" placeholder="مثال: 482913"></label>
    <label class="field">كلمة السر الجديدة<input id="rec-pass" type="password" autocomplete="new-password"></label>
    <label class="field">تأكيد كلمة السر<input id="rec-pass2" type="password" autocomplete="new-password"></label>
    <div id="rec-error" class="error hidden"></div>
    <div id="rec-ok" class="ok hidden"></div>
    <div class="modal-actions">
      <button class="btn ghost" id="forgot-close">إغلاق</button>
      <button class="btn primary" id="rec-save">غيّر كلمة السر</button>
    </div>
    <p class="tiny muted center">مفيش كود استرجاع؟ <a href="https://wa.me/201027755536" target="_blank" rel="noopener">كلّم المطور AMIR++</a> وهو يبعتلك لينك إعادة تعيين.</p>
  </div>
</div>

<div class="modal-backdrop hidden" id="modal-recovery">
  <div class="modal">
    <div class="modal-head"><h3>كود الاسترجاع</h3></div>
    <p class="tiny muted">حدد كود من ٦ لـ١٢ رقم/حرف. لو نسيت كلمة السر، هتكتب اسم المستخدم + الكود وتحدد باسورد جديدة — من غير ما تحتاج حد.</p>
    <p class="tiny" id="rc-status">—</p>
    <label class="field">الكود الجديد<input id="rc-code" autocomplete="off" placeholder="مثال: 482913"></label>
    <div id="rc-error" class="error hidden"></div>
    <div class="modal-actions">
      <button class="btn ghost" id="rc-cancel">إلغاء</button>
      <button class="btn primary" id="rc-save">حفظ الكود</button>
    </div>
  </div>
</div>

'''
s = s[:start] + forgot + s[end:]
io.open(p, 'w', encoding='utf-8').write(s)
print('html ok')

# ---------------- app.js ----------------
p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

anchor = "    $('forgot-close').addEventListener('click', () => $('modal-forgot').classList.add('hidden'));"
assert anchor in s, 'forgot anchor missing'

js = anchor + '''

    /* ----- استرجاع الحساب بكود ----- */
    const recSave = $('rec-save');
    if (recSave) recSave.addEventListener('click', async () => {
      const err = $('rec-error'), ok = $('rec-ok');
      err.classList.add('hidden'); ok.classList.add('hidden');
      const username = ($('rec-user').value || '').trim();
      const code = ($('rec-code').value || '').trim();
      const p1 = $('rec-pass').value || '';
      const p2 = $('rec-pass2').value || '';
      if (!username || !code) { err.textContent = 'اكتب اسم المستخدم وكود الاسترجاع'; err.classList.remove('hidden'); return; }
      if (p1.length < 6) { err.textContent = 'كلمة السر الجديدة لازم ٦ حروف على الأقل'; err.classList.remove('hidden'); return; }
      if (p1 !== p2) { err.textContent = 'كلمتين السر مش متطابقين'; err.classList.remove('hidden'); return; }
      recSave.disabled = true;
      try {
        const res = await api('/recovery/use', { method: 'POST', body: { username, code, password: p1 } });
        ok.textContent = 'تم ✅ كلمة السر اتغيرت — سجّل دخول بالباسورد الجديدة.';
        ok.classList.remove('hidden');
        if ($('login-user')) $('login-user').value = res.username || username;
        if ($('login-pass')) $('login-pass').value = '';
        $('rec-pass').value = ''; $('rec-pass2').value = ''; $('rec-code').value = '';
        setTimeout(() => {
          $('modal-forgot').classList.add('hidden');
          $('login-form').classList.remove('hidden');
          $('signup-form').classList.add('hidden');
          if ($('login-switch')) $('login-switch').classList.remove('hidden');
          if ($('login-pass')) $('login-pass').focus();
        }, 1600);
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { recSave.disabled = false; }
    });

    /* ----- تحديد كود الاسترجاع من داخل الحساب ----- */
    const recBtn = $('btn-recovery');
    if (recBtn) recBtn.addEventListener('click', async () => {
      $('rc-error').classList.add('hidden');
      $('rc-code').value = '';
      $('modal-recovery').classList.remove('hidden');
      const st = $('rc-status');
      st.textContent = 'جاري التحقق…';
      try {
        const r = await api('/recovery/status');
        st.textContent = r.has ? ('عندك كود استرجاع متسجل' + (r.setAt ? ' من ' + timeStr(r.setAt) : '') + ' — تقدر تغيّره.') : 'مفيش كود استرجاع متسجل لحد الآن.';
      } catch { st.textContent = 'مش قادر أجيب الحالة دلوقتي.'; }
    });
    const rcCancel = $('rc-cancel');
    if (rcCancel) rcCancel.addEventListener('click', () => $('modal-recovery').classList.add('hidden'));
    const rcSave = $('rc-save');
    if (rcSave) rcSave.addEventListener('click', async () => {
      const err = $('rc-error');
      err.classList.add('hidden');
      const code = ($('rc-code').value || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6,12}$/.test(code)) { err.textContent = 'الكود لازم من ٦ لـ١٢ حرف/رقم إنجليزي'; err.classList.remove('hidden'); return; }
      rcSave.disabled = true;
      try {
        await api('/recovery/set', { method: 'POST', body: { code } });
        $('modal-recovery').classList.add('hidden');
        toast('تم حفظ كود الاسترجاع ✅', 'ok');
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { rcSave.disabled = false; }
    });
'''

s = s.replace(anchor, js, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('app ok')
