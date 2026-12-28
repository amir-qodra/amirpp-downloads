#!/bin/bash
cd /workspace/mc
export CLOUDFLARE_API_TOKEN=$(cat .cftoken)
NS=db86c2cb869b47fa9f7dd32f661d6bff
for i in 0 1 2 3 4; do
  npx wrangler kv key put --namespace-id "$NS" --remote "v1.0.0/portable/$i" --path "/tmp/part-portable-$i.bin" >/dev/null 2>&1 && echo "part $i uploaded"
done
npx wrangler kv key put --namespace-id "$NS" --remote "v1.0.0/portable/manifest" --path /tmp/man-portable.json >/dev/null 2>&1 && echo "manifest updated"
