#!/bin/bash
set -e
cd /downloads
TOKEN=$(cat /workspace/mc/.ghtoken)
REL=499844559
AID=$(curl -s -H "Authorization: token $TOKEN" "https://api.github.com/repos/amir-qodra/amirpp-downloads/releases/$REL/assets" | python3 -c "import sys,json;print([a['id'] for a in json.load(sys.stdin) if a['name']=='AmirPP-Campaigns-Portable.zip'][0])")
echo "old asset: $AID"
curl -s -X DELETE -H "Authorization: token $TOKEN" "https://api.github.com/repos/amir-qodra/amirpp-downloads/releases/assets/$AID" -o /dev/null -w "delete:%{http_code}\n"
curl -s -X POST -H "Authorization: token $TOKEN" -H "Content-Type: application/zip" --data-binary @AmirPP-Campaigns-Portable.zip "https://uploads.github.com/repos/amir-qodra/amirpp-downloads/releases/$REL/assets?name=AmirPP-Campaigns-Portable.zip" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('state'),d.get('size'),d.get('browser_download_url'))"
