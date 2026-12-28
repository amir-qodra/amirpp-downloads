#!/bin/bash
# نشر نسخة جديدة: ينزّل الأرتيفاكت من GitHub، يقسمه ويرفعه على KV، ويحدّث نسخة الوركر
# الاستخدام: ./publish.sh <run_id> <version>   مثال: ./publish.sh 52216551245 1.0.22
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
RUN_ID="$1"
VER="$2"
[ -z "$RUN_ID" ] || [ -z "$VER" ] && { echo "usage: ./publish.sh <run_id> <version>"; exit 1; }
TOKEN=$(cat .ghtoken)
NS=db86c2cb869b47fa9f7dd32f661d6bff
OUT="/tmp/pub-$VER"
rm -rf "$OUT"; mkdir -p "$OUT"

echo "== artifacts =="
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/actions/runs/$RUN_ID/artifacts" \
  | jq -r '.artifacts[] | "\(.id) \(.name) \(.size_in_bytes)"'

ART_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/actions/runs/$RUN_ID/artifacts" \
  | jq -r '.artifacts[0].id')
echo "artifact=$ART_ID"
curl -sL -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/actions/artifacts/$ART_ID/zip" -o "$OUT/art.zip"
cd "$OUT" && unzip -o -q art.zip && ls -la

EXE=$(find "$OUT" -maxdepth 2 -iname "*Setup*.exe" | head -1)
ZIP=$(find "$OUT" -maxdepth 1 -iname "*.zip" ! -name "art.zip" | head -1)
echo "exe=$EXE zip=$ZIP"

upload() { # $1=file $2=slug $3=name
  local f="$1" slug="$2" name="$3"
  local size parts sha i
  size=$(stat -c%s "$f")
  sha=$(sha256sum "$f" | cut -d' ' -f1)
  rm -rf "$OUT/parts-$slug"; mkdir -p "$OUT/parts-$slug"
  split -b 16777216 -d -a 3 "$f" "$OUT/parts-$slug/p"
  parts=$(ls "$OUT/parts-$slug" | wc -l)
  i=0
  for p in "$OUT/parts-$slug"/p*; do
    CLOUDFLARE_API_TOKEN=$(cat /workspace/mc/.cftoken) npx wrangler kv key put \
      "v$VER/$slug/$i" --path "$p" --namespace-id "$NS" --remote >/dev/null 2>&1 || { echo "upload fail $slug part $i"; exit 1; }
    i=$((i+1))
    echo "  $slug part $((i-1)) ok"
  done
  printf '{"parts":%s,"size":%s,"name":"%s","sha256":"%s"}' "$parts" "$size" "$name" "$sha" > "$OUT/m-$slug.json"
  CLOUDFLARE_API_TOKEN=$(cat /workspace/mc/.cftoken) npx wrangler kv key put \
    "v$VER/$slug/manifest" --path "$OUT/m-$slug.json" --namespace-id "$NS" --remote >/dev/null 2>&1
  echo "  $slug manifest: parts=$parts size=$size"
}

ASAR=$(find "$OUT" -maxdepth 3 -name "app.asar" | head -1)
if [ -n "$ASAR" ]; then
  ASHA=$(sha256sum "$ASAR" | cut -d' ' -f1)
  ASIZE=$(stat -c%s "$ASAR")
  CLOUDFLARE_API_TOKEN=$(cat /workspace/mc/.cftoken) npx wrangler kv key put \
    "v$VER/asar" --path "$ASAR" --namespace-id "$NS" --remote >/dev/null 2>&1
  printf '{"size":%s,"sha256":"%s"}' "$ASIZE" "$ASHA" > "$OUT/m-asar.json"
  CLOUDFLARE_API_TOKEN=$(cat /workspace/mc/.cftoken) npx wrangler kv key put \
    "v$VER/asar-manifest" --path "$OUT/m-asar.json" --namespace-id "$NS" --remote >/dev/null 2>&1
  echo "  asar uploaded: $ASIZE bytes sha $ASHA"
else
  echo "  no app.asar in artifact"
fi
BM=$(find "$OUT" -maxdepth 2 -iname "*.blockmap" | head -1)
if [ -n "$BM" ]; then
  CLOUDFLARE_API_TOKEN=$(cat /workspace/mc/.cftoken) npx wrangler kv key put \
    "v$VER/blockmap-setup" --path "$BM" --namespace-id "$NS" --remote >/dev/null 2>&1
  echo "  blockmap uploaded: $(stat -c%s "$BM") bytes"
else
  echo "  no blockmap in artifact"
fi
[ -n "$EXE" ] && upload "$EXE" setup "Amir-Sender-Setup-$VER.exe"
[ -n "$ZIP" ] && upload "$ZIP" portable "Amir-Sender-Portable.zip"
echo DONE
bash "$ROOT/kv-clean.sh" 2 || true
