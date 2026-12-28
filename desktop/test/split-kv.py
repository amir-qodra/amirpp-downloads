import os, hashlib
files = {
    'portable': '/downloads/AmirPP-Campaigns-Portable.zip',
    'setup': '/downloads/AmirPP-Campaigns-Setup.exe',
}
CH = 24 * 1024 * 1024
manifest = {}
for slug, path in files.items():
    size = os.path.getsize(path)
    n = (size + CH - 1) // CH
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for i in range(n):
            chunk = f.read(CH)
            h.update(chunk)
            out = '/tmp/part-%s-%d.bin' % (slug, i)
            with open(out, 'wb') as g:
                g.write(chunk)
            print(out, len(chunk))
    manifest[slug] = {'size': size, 'parts': n, 'sha256': h.hexdigest(),
                      'name': os.path.basename(path)}
print(manifest)
