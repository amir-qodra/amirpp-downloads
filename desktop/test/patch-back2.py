p = 'src/worker.js'
s = open(p, encoding='utf-8').read()

# 1) شريط صفحة التحميل
old = '<body><div class="topbar"><a class="back" href="/">→ رجوع للرئيسية</a><span class="brandmini">حملات إعلانية Amir++</span></div>'
new = '<body><div class="topbar"><a class="back" href="/" style="background:#12a150;color:#fff;padding:7px 13px;border-radius:9px">← رجوع للبرنامج</a><a class="brandmini" href="/" style="color:#98a2b3;text-decoration:none">حملات إعلانية Amir++</a></div>'
assert old in s
s = s.replace(old, new, 1)

# 2) اللوجو في صفحة التحميل يبقى لينك
old2 = '<div class="card" style="margin-top:56px"><div class="logo">A++</div><h2>حملات إعلانية Amir++ — ويندوز</h2>'
new2 = '<div class="card" style="margin-top:56px"><a href="/" title="رجوع للبرنامج" style="text-decoration:none"><div class="logo">A++</div></a><h2>حملات إعلانية Amir++ — ويندوز</h2>'
assert old2 in s
s = s.replace(old2, new2, 1)

# 3) صفحة الاتفاقية
old3 = '<body><div class="wrap"><h1>اتفاقية الاستخدام وإخلاء المسؤولية</h1>'
new3 = ('<body><div class="wrap"><p style="margin:0 0 12px"><a href="/" style="background:#12a150;color:#fff;text-decoration:none;'
        'font-weight:800;font-size:13px;padding:8px 14px;border-radius:9px;display:inline-block">← رجوع للبرنامج</a></p>'
        '<h1>اتفاقية الاستخدام وإخلاء المسؤولية</h1>')
assert old3 in s
s = s.replace(old3, new3, 1)
open(p, 'w', encoding='utf-8').write(s)
print('worker pages patched')
