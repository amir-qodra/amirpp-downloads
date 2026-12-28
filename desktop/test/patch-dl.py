import io

p = 'src/worker.js'
s = open(p, encoding='utf-8').read()

old_start = s.index('async function handleProxyDownload(env, url, request) {')
old_end = s.index('async function handleDownload(env, url) {')

new_fn = r'''const LATEST_VERSION = 'v1.0.0';
const DL_FILES = {
  'AmirPP-Campaigns-Portable.zip': 'portable',
  'AmirPP-Campaigns-Setup.exe': 'setup',
  'AmirPP-Remote.apk': 'apk',
};

function ghUrl(ver, fileName) {
  return 'https://github.com/amir-qodra/amirpp-downloads/releases/download/' + ver + '/' + fileName;
}

async function proxyFromGithub(ver, fileName, request) {
  const upstream = await fetch(ghUrl(ver, fileName), { redirect: 'follow', headers: { 'user-agent': 'amirpp-download' } });
  if (!upstream.ok || !upstream.body) return new Response('الملف مش متاح دلوقتي', { status: 502 });
  const headers = new Headers();
  headers.set('content-type', 'application/octet-stream');
  headers.set('content-disposition', 'attachment; filename="' + fileName + '"');
  headers.set('cache-control', 'public, max-age=3600');
  const len = upstream.headers.get('content-length');
  if (len) headers.set('content-length', len);
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: 200, headers });
}

// /dl/<file>  |  /dl/latest/<file>  |  /dl/v1.0.0/<file>
// الملفات متخزنة في KV بتاعنا وبتتقدّم من الدومين ده مباشرة، من غير أي تحويل.
async function handleStableDownload(env, url, request) {
  const segs = url.pathname.replace(/^\/dl\//, '').split('/').filter(Boolean);
  let ver = LATEST_VERSION;
  const fileName = segs[segs.length - 1] || '';
  if (segs.length >= 2) {
    const head = segs[0];
    if (head === 'latest') ver = LATEST_VERSION;
    else if (/^v\d+\.\d+\.\d+$/.test(head)) ver = head;
  }
  if (!DL_FILES[fileName]) return new Response('الملف مش موجود', { status: 404 });
  const slug = DL_FILES[fileName];

  let manifest = null;
  try {
    manifest = await env.DL.get(ver + '/' + slug + '/manifest', 'json');
  } catch (e) {
    manifest = null;
  }
  if (!manifest || !manifest.parts) {
    return proxyFromGithub(ver, fileName, request);
  }

  const headers = new Headers();
  headers.set('content-type', 'application/octet-stream');
  headers.set('content-disposition', 'attachment; filename="' + (manifest.name || fileName) + '"');
  headers.set('content-length', String(manifest.size));
  headers.set('cache-control', 'public, max-age=86400');
  headers.set('accept-ranges', 'none');
  headers.set('x-amirpp-version', ver);
  if (manifest.sha256) headers.set('x-amirpp-sha256', manifest.sha256);
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });

  let i = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (i >= manifest.parts) {
        controller.close();
        return;
      }
      let buf = null;
      try {
        buf = await env.DL.get(ver + '/' + slug + '/' + i, 'arrayBuffer');
      } catch (e) {
        buf = null;
      }
      if (!buf) {
        controller.error(new Error('part ' + i + ' missing'));
        return;
      }
      i++;
      controller.enqueue(new Uint8Array(buf));
    },
  });
  return new Response(stream, { status: 200, headers });
}

'''

s = s[:old_start] + new_fn + s[old_end:]
s = s.replace("return handleProxyDownload(env, url, request);", "return handleStableDownload(env, url, request);")
open(p, 'w', encoding='utf-8').write(s)
print('ok: stable download route')
