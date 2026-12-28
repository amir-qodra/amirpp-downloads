import io

p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

start = "  if (path === '/api/recovery/use' && method === 'POST') {"
i = s.index(start)
# نهاية البلوك: أول سطر بعده بيقفل الدالة
j = s.index("\n  }\n", i) + len("\n  }\n")
block = s[i:j]
s = s[:i] + s[j:]

anchor = "  if (path === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });"
assert anchor in s
s = s.replace(anchor, block + "\n" + anchor, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('moved recovery/use to public area')
