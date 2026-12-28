import io

p = 'src/worker.js'
s = io.open(p, encoding='utf-8').read()

start_marker = "  /* ----- كود الاسترجاع الذاتي ----- */"
end_marker = "  if (path === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearCookie() });"
i = s.index(start_marker)
j = s.index(end_marker)
block = s[i:j]
s = s[:i] + s[j:]

target = "  /* ----- حسابي: البيانات + الصورة ----- */"
assert target in s, 'profile marker missing'
s = s.replace(target, block + target, 1)

io.open(p, 'w', encoding='utf-8').write(s)
print('moved recovery block after auth guard')
