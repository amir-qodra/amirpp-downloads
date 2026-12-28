#!/bin/bash
# تنظيف تخزين KV: بيسيب آخر إصدارين بس (وبيشيل أي إصدار أقدم) — بيتشغل تلقائي بعد كل نشر.
set -u
cd "$(dirname "$0")"
TOKEN=$(cat .cftoken)
ACCT=9f2fb4697d1446650f0d445d84189a16
NS=db86c2cb869b47fa9f7dd32f661d6bff
KEEP_N=${1:-2}

export CLOUDFLARE_API_TOKEN=$TOKEN
LIST=$(npx wrangler kv key list --namespace-id=$NS --remote 2>/dev/null)
echo "$LIST" > /tmp/kv-now.json
if ! echo "$LIST" | jq -e 'type=="array"' >/dev/null 2>&1; then
  echo "kv-clean: مش قادر أقرا مفاتيح KV — تخطيت التنظيف"
  exit 0
fi

# آخر KEEP_N إصدارات بالترتيب الرقمي
KEEP=$(echo "$LIST" | jq -r '.[].name' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+/' | cut -d/ -f1 | sort -u | sort -V | tail -n "$KEEP_N")
echo "kv-clean: هسيب: $(echo $KEEP | tr '\n' ' ')"

echo "$LIST" | jq -r '.[].name' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+/' | while read -r k; do
  v=$(echo "$k" | cut -d/ -f1)
  keep=0
  for kp in $KEEP; do [ "$v" = "$kp" ] && keep=1; done
  [ "$keep" = "0" ] && echo "$k"
done > /tmp/kv-old.txt

N=$(wc -l < /tmp/kv-old.txt)
if [ "$N" = "0" ]; then echo "kv-clean: مفيش حاجة تتحذف"; exit 0; fi

rm -f /tmp/kvck_*
split -l 200 /tmp/kv-old.txt /tmp/kvck_
for f in /tmp/kvck_*; do
  jq -R -s 'split("\n") | map(select(length>0))' "$f" > /tmp/kvpay.json
  curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    --data-binary @/tmp/kvpay.json \
    "https://api.cloudflare.com/client/v4/accounts/$ACCT/storage/kv/namespaces/$NS/bulk/delete" \
    | jq -r '"kv-clean: deleted " + ((.result.successful_key_count // 0) | tostring)'
done
rm -f /tmp/kvck_*
echo "kv-clean: خلص — اتحذف $N مفتاح من إصدارات قديمة"
