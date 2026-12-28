#!/bin/bash
set -e
cd /downloads
TOKEN=$(cat /workspace/mc/.ghtoken)
REL=$(curl -s -X POST -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" \
  -d '{"tag_name":"v1.0.12","name":"v1.0.3","body":"تحديث من جوه البرنامج + زرار تحديث البيانات + سحب عملاء واتساب + اختيار القنوات"}' \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/releases" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('id',''))")
echo "release id: $REL"
if [ -n "$REL" ]; then
  curl -s -X POST -H "Authorization: token $TOKEN" -H "Content-Type: application/zip" --data-binary @AmirPP-Campaigns-Portable.zip \
    "https://uploads.github.com/repos/amir-qodra/amirpp-downloads/releases/$REL/assets?name=AmirPP-Campaigns-Portable.zip" \
    | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('state'),d.get('size'),d.get('browser_download_url'))"
fi
