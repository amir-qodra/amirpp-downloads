#!/usr/bin/env python3
"""يفك app.asar على مجلد. الاستخدام: asar-extract.py <app.asar> <outdir>"""
import json
import os
import struct
import sys


def read_asar(path):
    data = open(path, 'rb').read()
    size = struct.unpack('<I', data[4:8])[0]
    hdr = data[8:8 + size]
    text = hdr[8:].decode('utf-8', 'replace').rstrip('\x00').rstrip()
    header, _ = json.JSONDecoder().raw_decode(text)
    return data, header, 8 + size


def walk(node, prefix, out):
    for name, meta in (node.get('files') or {}).items():
        p = prefix + name
        if 'files' in meta:
            walk(meta, p + '/', out)
        else:
            out[p] = meta
    return out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    data, header, base = read_asar(src)
    files = walk(header, '', {})
    for name, meta in files.items():
        target = os.path.join(dst, name)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        off = int(meta.get('offset', 0))
        sz = int(meta.get('size', 0))
        with open(target, 'wb') as f:
            f.write(data[base + off: base + off + sz])
    print('extracted %d files to %s' % (len(files), dst))


if __name__ == '__main__':
    main()
