#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Login app-choice modal (تحميل / فتح البرنامج) + amirpp:// protocol registration. Idempotent."""
import io, os

ROOT = '/workspace/mc'
def rd(p): return io.open(os.path.join(ROOT, p), encoding='utf-8').read()
def wr(p, s): io.open(os.path.join(ROOT, p), 'w', encoding='utf-8').write(s)
changed = []

# ---------------- index.html: modal ----------------
h = rd('public/index.html')
if 'modal-app-choice' not in h:
    modal = '''
<div class="modal-backdrop hidden" id="modal-app-choice">
  <div class="modal app-choice">
    <div class="ac-logo"><img src="/logo-badge.png" alt="++Amir"></div>
    <h3 class="ac-title">افتح البرنامج على جهازك</h3>
    <p class="ac-sub">تقدر تفتح نسخة الويندوز المثبتة عندك على طول، أو تنزّلها لو لسه مفيش.</p>
    <div class="ac-actions">
      <button class="btn primary lg" id="ac-open" type="button">فتح البرنامج</button>
      <a class="btn ghost lg" id="ac-dl" href="/download">تحميل البرنامج</a>
    </div>
    <div class="ac-hint tiny muted" id="ac-hint"></div>
    <button class="ac-skip tiny muted" id="ac-skip" type="button">كمّل على المتصفح</button>
  </div>
</div>
'''
    marker = '<section id="view-login" class="view login-view">'
    h = h.replace(marker, modal + marker, 1)
    changed.append('app-choice-modal')
wr('public/index.html', h)

# ---------------- styles ----------------
c = rd('public/styles.css')
if '.app-choice' not in c:
    c += '''

/* ---------- منبثقة فتح/تحميل البرنامج ---------- */
.app-choice{max-width:430px;text-align:center;padding:26px 22px 18px}
.ac-logo img{width:74px;height:74px;border-radius:20px;box-shadow:0 10px 26px rgba(15,23,42,.18)}
.ac-title{font-size:21px;font-weight:900;margin:14px 0 6px}
.ac-sub{font-size:13.5px;color:#64748b;font-weight:700;margin:0 0 18px;line-height:1.7}
.ac-actions{display:flex;flex-direction:column;gap:9px}
.ac-actions .btn{width:100%;justify-content:center}
.ac-hint{margin-top:11px;min-height:18px;line-height:1.6}
.ac-skip{margin-top:10px;background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit}
'''
    wr('public/styles.css', c); changed.append('css')

# ---------------- app.js: modal logic ----------------
a = rd('public/app.js')
if 'modal-app-choice' not in a:
    block = '''
  // ---------- منبثقة فتح/تحميل البرنامج على شاشة الدخول ----------
  function showAppChoice() {
    const m = $('modal-app-choice');
    if (!m) return;
    try { if (sessionStorage.getItem('mc_app_choice_done') === '1') return; } catch { /* ignore */ }
    m.classList.remove('hidden');
    const hint = $('ac-hint');
    const openBtn = $('ac-open');
    const skip = $('ac-skip');
    const done = () => {
      try { sessionStorage.setItem('mc_app_choice_done', '1'); } catch { /* ignore */ }
      m.classList.add('hidden');
    };
    if (skip) skip.onclick = done;
    m.querySelectorAll('.modal-backdrop, .modal').forEach((el) => el.addEventListener('click', (e) => e.stopPropagation()));
    if (openBtn) openBtn.onclick = () => {
      if (hint) hint.textContent = 'بنجهز البرنامج…';
      let opened = false;
      const onBlur = () => { opened = true; };
      window.addEventListener('blur', onBlur, { once: true });
      try { window.location.href = 'amirpp://open'; } catch { /* ignore */ }
      setTimeout(() => {
        window.removeEventListener('blur', onBlur);
        if (opened) { if (hint) hint.textContent = 'اتفتح البرنامج على جهازك ✅'; setTimeout(done, 900); return; }
        if (hint) {
          hint.innerHTML = 'البرنامج مش مثبت على الجهاز ده — <a href="/download">نزّله من هنا</a> وبعدين اضغط «فتح البرنامج».';
        }
      }, 1800);
    };
    const dl = $('ac-dl');
    if (dl) dl.onclick = () => { try { sessionStorage.setItem('mc_app_choice_done', '1'); } catch { /* ignore */ } };
  }
'''
    a = a.replace('  async function boot() {', block + '\n  async function boot() {', 1)
    # call it when the login view is shown
    old = "  function showLogin() {"
    if old in a:
        a = a.replace(old, old + "\n    setTimeout(showAppChoice, 350);", 1)
        changed.append('app-choice-js')
    else:
        changed.append('APP_CHOICE_NO_SHOWLOGIN')
    wr('public/app.js', a)

# ---------------- main.js: protocol ----------------
m = rd('desktop/main.js')
if 'amirpp://' not in m:
    m = m.replace("const APP_URL = 'https://messenger-campaigns.ameer-71694.workers.dev';",
"""const APP_URL = 'https://messenger-campaigns.ameer-71694.workers.dev';
const PROTOCOL = 'amirpp';

// تسجيل بروتوكول amirpp:// عشان زرار «فتح البرنامج» في الموقع يفتح النسخة المثبتة
function registerProtocol() {
  try {
    if (process.defaultApp) {
      if (process.argv.length >= 2) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient(PROTOCOL);
    }
  } catch { /* ignore */ }
}

function handleProtocolArgv(argv) {
  try {
    const hit = (argv || []).find((a) => String(a).startsWith(PROTOCOL + '://'));
    if (hit) showWindow();
  } catch { /* ignore */ }
}

registerProtocol();
app.on('open-url', (e, url) => { e.preventDefault(); if (String(url).startsWith(PROTOCOL + '://')) showWindow(); });""", 1)
    m = m.replace("  app.on('second-instance', () => showWindow());",
                  "  app.on('second-instance', (e, argv) => { showWindow(); handleProtocolArgv(argv); });", 1)
    wr('desktop/main.js', m); changed.append('protocol')

print('changed:', changed)
