import io

# ---------------- index.html ----------------
p = 'public/index.html'
s = io.open(p, encoding='utf-8').read()

old_av = '<span class="avatar" id="acct-avatar">؟</span>'
new_av = '<button type="button" class="avatar" id="acct-avatar" title="حسابي — اضغط لتعديل بياناتك">؟</button>'
assert old_av in s, 'avatar markup missing'
s = s.replace(old_av, new_av, 1)

# بوب أب حسابي بعد بوب أب كلمة السر
anchor = '<!-- ================= بوب أب صورة التحويل ================= -->'
assert anchor in s
prof = '''<!-- ================= بوب أب حسابي ================= -->
<div class="modal-backdrop hidden" id="modal-profile">
  <div class="modal">
    <div class="modal-head"><h3>حسابي</h3></div>
    <div class="prof-top">
      <div class="prof-avatar" id="prof-avatar">؟</div>
      <div class="prof-side">
        <button class="btn ghost small" id="prof-pick" type="button">تغيير الصورة</button>
        <button class="btn ghost small hidden" id="prof-remove" type="button">شيل الصورة</button>
        <input type="file" id="prof-file" accept="image/*" style="display:none">
        <div class="tiny muted" id="prof-user">—</div>
      </div>
    </div>
    <label class="field">الاسم<input id="prof-name" autocomplete="name"></label>
    <label class="field">رقم التواصل<input id="prof-phone" inputmode="tel" autocomplete="tel"></label>
    <label class="field">الإيميل<input id="prof-email" type="email" inputmode="email" autocomplete="email"></label>
    <div id="prof-error" class="error hidden"></div>
    <div id="prof-ok" class="ok hidden"></div>
    <div class="modal-actions">
      <button class="btn ghost" id="prof-close">إغلاق</button>
      <button class="btn primary" id="prof-save">حفظ البيانات</button>
    </div>
    <div class="prof-links">
      <button class="btn ghost small" id="prof-pass" type="button">تغيير كلمة السر</button>
      <button class="btn ghost small" id="prof-recovery" type="button">كود الاسترجاع</button>
    </div>
  </div>
</div>

'''
s = s.replace(anchor, prof + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('html ok')

# ---------------- styles.css ----------------
p = 'public/styles.css'
t = io.open(p, encoding='utf-8').read()
t = t.replace(".avatar{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;color:#fff;",
              ".avatar{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;color:#fff;cursor:pointer;border:0;padding:0;overflow:hidden;", 1)
if '.avatar img' not in t:
    t = t.replace(".avatar.sm{width:34px;height:34px}",
                  ".avatar.sm{width:34px;height:34px}\n.avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}", 1)
if '.prof-top' not in t:
    t = t.rstrip() + '''

/* ---------- حسابي ---------- */
.prof-top{display:flex;align-items:center;gap:14px;margin:4px 0 14px}
.prof-avatar{width:76px;height:76px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:26px;color:#fff;background:linear-gradient(135deg,#0866ff,#12a150);overflow:hidden;flex:0 0 auto}
.prof-avatar img{width:100%;height:100%;object-fit:cover;display:block}
.prof-side{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.prof-links{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
'''
io.open(p, 'w', encoding='utf-8').write(t)
print('css ok')

# ---------------- app.js ----------------
p = 'public/app.js'
s = io.open(p, encoding='utf-8').read()

# صورة الأفاتار في الهيدر
old = """    $('acct-avatar').textContent = name.trim().charAt(0) || '؟';"""
new = """    setAvatarInto($('acct-avatar'), u, name);"""
assert old in s
s = s.replace(old, new, 1)

# دالة عرض الصورة + منطق بوب أب حسابي
anchor2 = "  function askLogout() { $('modal-logout').classList.remove('hidden'); }"
assert anchor2 in s
prof_js = '''  function setAvatarInto(el, u, name) {
    if (!el) return;
    const nm = String(name || (u && u.username) || '').trim();
    if (u && u.avatar) el.innerHTML = '<img alt="" src="' + u.avatar + '">';
    else el.textContent = nm.charAt(0) || '؟';
  }

  function openProfile() {
    const u = state.user || {};
    const name = u.pageName || u.username || '';
    $('prof-name').value = u.fullName || '';
    $('prof-phone').value = u.phone || '';
    $('prof-email').value = u.email || '';
    $('prof-user').textContent = 'اسم المستخدم: ' + (u.username || '—');
    setAvatarInto($('prof-avatar'), u, name);
    $('prof-remove').classList.toggle('hidden', !u.avatar);
    $('prof-error').classList.add('hidden');
    $('prof-ok').classList.add('hidden');
    $('modal-profile').classList.remove('hidden');
  }

  function bindProfile() {
    const av = $('acct-avatar');
    if (av) av.addEventListener('click', openProfile);
    const close = $('prof-close');
    if (close) close.addEventListener('click', () => $('modal-profile').classList.add('hidden'));
    const save = $('prof-save');
    if (save) save.addEventListener('click', async () => {
      const err = $('prof-error'), ok = $('prof-ok');
      err.classList.add('hidden'); ok.classList.add('hidden');
      save.disabled = true;
      try {
        const res = await api('/profile', { method: 'POST', body: {
          fullName: $('prof-name').value,
          phone: $('prof-phone').value,
          email: $('prof-email').value,
        } });
        state.user = res.user;
        renderHeader();
        ok.textContent = 'تم حفظ البيانات ✅';
        ok.classList.remove('hidden');
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      } finally { save.disabled = false; }
    });
    const pick = $('prof-pick'), file = $('prof-file');
    if (pick && file) {
      pick.addEventListener('click', () => file.click());
      file.addEventListener('change', () => {
        const f = file.files && file.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          const img = new Image();
          img.onload = async () => {
            const max = 320;
            const r = Math.min(max / img.width, max / img.height, 1);
            const cv = document.createElement('canvas');
            cv.width = Math.round(img.width * r);
            cv.height = Math.round(img.height * r);
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            const data = cv.toDataURL('image/jpeg', 0.82);
            try {
              await api('/profile/avatar', { method: 'POST', body: { image: data } });
              state.user.avatar = data;
              setAvatarInto($('prof-avatar'), state.user, state.user.username);
              setAvatarInto($('acct-avatar'), state.user, state.user.pageName || state.user.username);
              $('prof-remove').classList.remove('hidden');
              const ok = $('prof-ok'); ok.textContent = 'الصورة اتغيرت ✅'; ok.classList.remove('hidden');
            } catch (e) {
              const err = $('prof-error'); err.textContent = e.message; err.classList.remove('hidden');
            }
          };
          img.src = rd.result;
        };
        rd.readAsDataURL(f);
      });
    }
    const rm = $('prof-remove');
    if (rm) rm.addEventListener('click', async () => {
      try {
        await api('/profile/avatar', { method: 'DELETE' });
        state.user.avatar = '';
        setAvatarInto($('prof-avatar'), state.user, state.user.username);
        setAvatarInto($('acct-avatar'), state.user, state.user.pageName || state.user.username);
        rm.classList.add('hidden');
      } catch (e) { /* ignore */ }
    });
    const pp = $('prof-pass');
    if (pp) pp.addEventListener('click', () => { $('modal-profile').classList.add('hidden'); $('btn-password').click(); });
    const pr = $('prof-recovery');
    if (pr) pr.addEventListener('click', () => { $('modal-profile').classList.add('hidden'); $('btn-recovery').click(); });
  }

'''
s = s.replace(anchor2, prof_js + anchor2, 1)

# نداء bindProfile مع باقي الـbind
anchor3 = "    $('forgot-link').addEventListener('click', (e) => { e.preventDefault(); $('modal-forgot').classList.remove('hidden'); });"
assert anchor3 in s
s = s.replace(anchor3, "    bindProfile();\n" + anchor3, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('app ok')
