#!/bin/bash
set -e
cd /downloads
cp /workspace/mc/desktop/main.js /workspace/mc/desktop/preload.js /workspace/mc/desktop/wa-scan.js /tmp/appx/
python3 - <<'PY'
import json
p='/tmp/appx/package.json'
j=json.load(open(p))
j['version']='1.0.14'
json.dump(j,open(p,'w'),ensure_ascii=False,indent=2)
print('asar pkg version', j['version'])
PY
rm -f ex2/resources/app.asar
npx --yes @electron/asar pack /tmp/appx ex2/resources/app.asar
ls -l ex2/resources/app.asar
rm -f Amir-Sender-Portable.zip
cd ex2 && zip -r -1 -q /downloads/Amir-Sender-Portable.zip . && cd ..
ls -l Amir-Sender-Portable.zip
python3 - <<'PY'
import os, hashlib, json
path='/downloads/Amir-Sender-Portable.zip'
size=os.path.getsize(path); CH=24*1024*1024
n=(size+CH-1)//CH
h=hashlib.sha256()
with open(path,'rb') as f:
    for i in range(n):
        c=f.read(CH); h.update(c)
        open('/tmp/part-portable-%d.bin'%i,'wb').write(c)
man={'slug':'portable','name':'Amir-Sender-Portable.zip','size':size,'parts':n,'sha256':h.hexdigest()}
open('/tmp/man-portable.json','w').write(json.dumps(man))
open('/tmp/manifest-info.txt','w').write('%d %d %s' % (size, n, man['sha256']))
print(man)
PY
