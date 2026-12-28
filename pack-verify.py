#!/usr/bin/env python3
"""يتأكد إن الـ app.asar فيه كل الملفات اللي الكود بينادي عليها.
الاستخدام: python3 pack-verify.py <app.asar>
بيرجع exit 1 لو فيه require لملف مش موجود جوه الباكدج.
"""
import json
import re
import struct
import sys
import os

try:
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
except Exception:
    pass

REQUIRED = [
    'main.js', 'preload.js', 'wa-scan.js', 'wa-store.js', 'channels.js',
    'pagehook.js', 'gateway.html', 'tray.png', 'logo-badge.png', 'package.json',
]


def read_asar(path):
    data = open(path, 'rb').read()
    size = struct.unpack('<I', data[4:8])[0]
    hdr = data[8:8 + size]
    text = hdr[8:].decode('utf-8', 'replace').rstrip('\x00').rstrip()
    header, _ = json.JSONDecoder().raw_decode(text)
    base = 8 + size
    return data, header, base


def walk(node, prefix=''):
    out = {}
    for name, meta in (node.get('files') or {}).items():
        p = prefix + name
        if 'files' in meta:
            out.update(walk(meta, p + '/'))
        else:
            out[p] = meta
    return out


def main():
    if len(sys.argv) < 2:
        print('usage: pack-verify.py <app.asar>')
        return 2
    path = sys.argv[1]
    data, header, base = read_asar(path)
    files = walk(header)
    print('asar: %s (%d bytes, %d files)' % (path, len(data), len(files)))

    problems = []

    for f in REQUIRED:
        if f not in files:
            problems.append('missing from package: ' + f)

    for name in sorted(files):
        if not name.endswith('.js') or name.startswith('node_modules/'):
            continue
        meta = files[name]
        off = int(meta.get('offset', 0))
        sz = int(meta.get('size', 0))
        src = data[base + off: base + off + sz].decode('utf-8', 'replace')
        for m in re.finditer(r"require\(\s*['\"]\./([^'\"]+)['\"]\s*\)", src):
            target = m.group(1)
            cands = [target, target + '.js', target + '.json', target + '/index.js']
            if not any(c in files for c in cands):
                problems.append('%s requires ./%s but it is not in the package' % (name, target))

    if problems:
        print('\nFAIL:')
        for p in problems:
            print('  - ' + p)
        return 1
    print('OK: all local requires resolve and every required file is packaged')
    return 0


if __name__ == '__main__':
    sys.exit(main())
