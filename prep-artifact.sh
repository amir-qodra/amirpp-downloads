#!/bin/bash
# ينزّل أرتيفاكت البيلد ويفكّه من غير ما يرفع حاجة — للفحص قبل النشر
# الاستخدام: ./prep-artifact.sh <run_id> <version>
set -e
cd "$(dirname "$0")"
RUN_ID="$1"; VER="$2"
[ -z "$RUN_ID" ] || [ -z "$VER" ] && { echo "usage: ./prep-artifact.sh <run_id> <version>"; exit 1; }
TOKEN=$(cat .ghtoken)
OUT="/tmp/pub-$VER"
rm -rf "$OUT"; mkdir -p "$OUT"
ART_ID=$(curl -s -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/actions/runs/$RUN_ID/artifacts" | jq -r '.artifacts[0].id')
echo "artifact=$ART_ID"
curl -sL -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/amir-qodra/amirpp-downloads/actions/artifacts/$ART_ID/zip" -o "$OUT/art.zip"
cd "$OUT" && unzip -o -q art.zip && ls -la
