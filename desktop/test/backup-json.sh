#!/bin/bash
set -e
cd /workspace/mc
export CLOUDFLARE_API_TOKEN=$(cat .cftoken)
mkdir -p /tmp/dump
for t in users campaigns campaign_log receipts settings notes senders wa_bridge audit blocklist user_data contact_touch; do
  npx wrangler d1 execute messenger-campaigns --remote --json --command "SELECT * FROM $t" > "/tmp/dump/$t.json" 2>&1 || true
done
python3 - <<'PY'
import json, os, datetime
out = {"takenAt": datetime.datetime.utcnow().isoformat()+"Z", "tables": {}}
for f in os.listdir('/tmp/dump'):
    name = f[:-5]
    s = open('/tmp/dump/'+f, encoding='utf-8').read()
    i = s.find('[')
    try:
        rows = json.loads(s[i:])[0].get('results', [])
    except Exception:
        rows = []
    out["tables"][name] = rows
    print(name, len(rows))
p = '/downloads/amirpp-backup-2026-12-27.json'
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
print('saved', p, os.path.getsize(p), 'bytes')
PY
