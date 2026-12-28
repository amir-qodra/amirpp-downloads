#!/bin/bash
set -e
cd /workspace/mc
export CLOUDFLARE_API_TOKEN=$(cat .cftoken)
NS=db86c2cb869b47fa9f7dd32f661d6bff
for i in 0 1 2 3 4; do
  npx wrangler kv key put --namespace-id "$NS" --remote "v1.0.14/portable/$i" --path "/tmp/part-portable-$i.bin" >/dev/null 2>&1 && echo "v1.0.1 part $i ok"
done
npx wrangler kv key put --namespace-id "$NS" --remote "v1.0.14/portable/manifest" --path /tmp/man-portable.json >/dev/null 2>&1 && echo "v1.0.1 manifest ok"
