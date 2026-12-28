#!/bin/bash
# usage: apply-logo.sh /path/icon-1024.png [/path/wordmark-transparent.png]
set -e
ICON="$1"; WORD="$2"
python3 - "$ICON" "$WORD" <<'PY'
import sys, io
from PIL import Image
icon=Image.open(sys.argv[1]).convert('RGBA')
# ico للويندوز (٦ أحجام)
icon.save('/workspace/mc/desktop/build/icon.ico', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
for s in (192,512):
    icon.resize((s,s), Image.LANCZOS).save(f'/workspace/mc/public/icon-{s}.png')
icon.resize((180,180), Image.LANCZOS).save('/workspace/mc/public/apple-touch-icon.png')
icon.resize((1024,1024), Image.LANCZOS).save('/workspace/mc/public/icon-amirpp-1024.png')
if len(sys.argv)>2 and sys.argv[2]:
    w=Image.open(sys.argv[2]).convert('RGBA')
    w.thumbnail((512,512), Image.LANCZOS)
    w.save('/workspace/mc/public/logo-badge.png')
print('logo applied')
PY
