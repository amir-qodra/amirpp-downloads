#!/bin/bash
# نشر مع cache-busting: اسم الملف بيتغير مع بصمة المحتوى
set -e
cd "$(dirname "$0")"
python3 - <<'PY'
import hashlib, io, re, os
assets = ['app.js','styles.css','pub-plans.js','pub-buy.js','pub-checkout.js','sw.js']
h = {}
for a in assets:
    p = os.path.join('public', a)
    if os.path.exists(p):
        h[a] = hashlib.sha1(open(p,'rb').read()).hexdigest()[:10]
pages = ['public/index.html','public/plans.html','public/buy.html','public/checkout.html']
for pg in pages:
    s = io.open(pg, encoding='utf-8').read()
    for a, ver in h.items():
        s = re.sub(r'/%s\?v=[^"\']*' % re.escape(a), '/%s?v=%s' % (a, ver), s)
        s = re.sub(r'(?<![/\w])%s\?v=[^"\']*' % re.escape(a), '%s?v=%s' % (a, ver), s)
    io.open(pg,'w',encoding='utf-8').write(s)
print('versions:', h)
PY
# تصغير الواجهة قبل النشر (من غير source maps ومن غير تعليقات داخلية)
for f in app src/app; do :; done
if [ -f public/app.src.js ]; then
  node_modules/.bin/esbuild public/app.src.js --minify-whitespace --minify-syntax --legal-comments=none --outfile=public/app.js --log-level=error
  echo "app.js: $(wc -c < public/app.js) bytes (minified from $(wc -c < public/app.src.js))"
fi
CLOUDFLARE_API_TOKEN=$(cat .cftoken) npx wrangler deploy
