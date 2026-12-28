#!/bin/bash
# نسخة احتياطية كاملة للمشروع (D1 + KV + الكود) — تُنفّذ قبل أي نقل هوست.
# الاستخدام: ./backup.sh [مجلد الحفظ]
set -u
cd "$(dirname "$0")"
OUT=${1:-./backups/$(date +%Y-%m-%d-%H%M)}
mkdir -p "$OUT"
export CLOUDFLARE_API_TOKEN=$(cat .cftoken)
ACCT=9f2fb4697d1446650f0d445d84189a16
NS=db86c2cb869b47fa9f7dd32f661d6bff
DB=messenger-campaigns

echo "== 1) D1 schema + data"
npx wrangler d1 export $DB --remote --output "$OUT/d1-full.sql" 2>&1 | tail -2
ls -la "$OUT/d1-full.sql" 2>/dev/null | awk '{print "   d1-full.sql:", $5, "bytes"}'

echo "== 2) KV keys list"
npx wrangler kv key list --namespace-id=$NS --remote > "$OUT/kv-keys.json" 2>/dev/null
echo "   keys: $(jq 'length' "$OUT/kv-keys.json" 2>/dev/null)"

echo "== 3) manifests (sizes)"
jq -r '.[].name' "$OUT/kv-keys.json" | grep -E '/manifest$' > "$OUT/manifest-keys.txt"
while read -r k; do
  curl -s -H "Authorization: Bearer $(cat .cftoken)" \
    "https://api.cloudflare.com/client/v4/accounts/$ACCT/storage/kv/namespaces/$NS/values/$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=''))" "$k")" \
    > "$OUT/$(echo "$k" | tr '/' '_').json"
done < "$OUT/manifest-keys.txt"

echo "== 4) settings + config (JSON)"
npx wrangler d1 execute $DB --remote --json --command "SELECT * FROM settings" > "$OUT/settings.json" 2>/dev/null
npx wrangler d1 execute $DB --remote --json --command "SELECT * FROM config" > "$OUT/config.json" 2>/dev/null

echo "== 5) الكود"
git bundle create "$OUT/repo.bundle" --all 2>&1 | tail -1

echo "== 6) ملخص"
du -sh "$OUT" | awk '{print "   الحجم الكلي:", $1}'
echo "خلص — النسخة في: $OUT"
