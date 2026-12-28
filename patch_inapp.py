import re, sys
p='public/app.js'
s=open(p).read()
orig=s

# 1) helper + suppression inside showAppChoice
if 'function inAppMode' not in s:
    anchor = "  function showAppChoice(reason) {\n    const m = $('modal-app-choice');\n    if (!m) return;"
    new = """  function inAppMode() {
    try {
      if (window.amirppDesktop) return true;
      if (navigator.standalone === true) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches && /Android/i.test(navigator.userAgent || '') && !/Chrome\\//.test(navigator.userAgent || '')) return true;
      if (/AmirPP|Electron/i.test(navigator.userAgent || '')) return true;
    } catch (e) { /* ignore */ }
    return false;
  }
  if (inAppMode()) { try { document.documentElement.classList.add('in-app'); } catch (e) { /* ignore */ } }

  // بترجع true لو المنبثقة اتفتحت فعلًا، وfalse لو إحنا جوه البرنامج (مفيش داعي نطلب منه يفتحه)
  function showAppChoice(reason) {
    if (inAppMode()) return false;
    const m = $('modal-app-choice');
    if (!m) return false;"""
    assert anchor in s, 'anchor showAppChoice not found'
    s = s.replace(anchor, new, 1)

# close: add return true at end of showAppChoice
if "if (hint) hint.innerHTML = 'البرنامج مش مثبت" in s:
    tail_anchor = """      }, 1800);
    };
  }
"""
    tail_new = """      }, 1800);
    };
    return true;
  }
"""
    # only replace the first occurrence that belongs to showAppChoice (right after the openBtn block)
    idx = s.find("if (hint) hint.innerHTML = 'البرنامج مش مثبت")
    if idx != -1 and 'return true;\n  }\n' not in s[idx:idx+700]:
        j = s.find(tail_anchor, idx)
        assert j != -1, 'tail not found'
        s = s[:j] + tail_new + s[j+len(tail_anchor):]

# 2) connect call site: skip modal inside app, then do the real connect
if "          showAppChoice('connect');\n          return;\n" in s:
    s = s.replace("          showAppChoice('connect');\n          return;\n",
                  "          if (showAppChoice('connect')) return;\n", 1)

# 3) wizard start
if "if (wizStep >= 4) { showAppChoice('start'); return; }" in s:
    s = s.replace("if (wizStep >= 4) { showAppChoice('start'); return; }",
                  "if (wizStep >= 4) { if (showAppChoice('start')) return; startFromWizard(); return; }", 1)

# 4) download links: inside the app let them work normally
if "    e.preventDefault();\n    showAppChoice('download');" in s:
    s = s.replace("    e.preventDefault();\n    showAppChoice('download');",
                  "    if (showAppChoice('download')) e.preventDefault();", 1)

open(p,'w').write(s)
print('app.js changed:', s!=orig)

# CSS: hide download prompts inside the app
p2='public/index.html'
h=open(p2).read()
if 'in-app' not in h:
    css = """  .in-app #btn-download-top, .in-app .brand-dl, .in-app .top-actions .icon-btn[href="/download"] { display: none !important; }
</style>"""
    h = h.replace('</style>', css, 1)
    open(p2,'w').write(h)
    print('index.html css added')
else:
    print('css already')
