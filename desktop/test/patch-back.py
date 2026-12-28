import re
files = ['public/plans.html', 'public/buy.html', 'public/checkout.html']
old_brand = '<div class="brand"><img src="/logo-badge.png" alt="Amir++" class="logo-img"><div><div class="bn">Amir++</div><div class="bs">حملات إعلانية</div></div></div>'
new_brand = '<a class="brand" href="/" title="رجوع للبرنامج"><img src="/logo-badge.png" alt="Amir++" class="logo-img"><div><div class="bn">Amir++</div><div class="bs">حملات إعلانية</div></div></a>'
css_add = '.brand{text-decoration:none;color:inherit;display:flex;align-items:center;gap:9px;cursor:pointer}\n  .back-btn{background:#12a150;color:#fff;text-decoration:none;font-weight:800;font-size:13px;padding:8px 14px;border-radius:10px;white-space:nowrap}\n  .back-btn:hover{background:#0b7a3e}\n'
for f in files:
    s = open(f, encoding='utf-8').read()
    assert old_brand in s, f
    s = s.replace(old_brand, new_brand, 1)
    # زرار رجوع للبرنامج أول عنصر في القائمة
    s = s.replace('    <nav>\n', '    <nav>\n      <a class="back-btn" href="/">← رجوع للبرنامج</a>\n', 1)
    s = s.replace('.logo-img{', css_add + '  .logo-img{', 1)
    open(f, 'w', encoding='utf-8').write(s)
    print('patched', f)
