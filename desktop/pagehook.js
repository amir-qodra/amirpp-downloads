// pagehook.js — preload for our own windows only.
// Watches Facebook's own GraphQL/XHR responses and collects anything that looks
// like a Page asset (numeric id + name), so we don't have to scrape fragile DOM.
// Result is exposed on window.__amirPages for the page-scan script to read.

const MAX = 120;

function collect(node, out, depth) {
  if (!node || depth > 9 || out.length >= MAX) return;
  if (Array.isArray(node)) {
    for (const item of node) collect(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const id = node.id || node.page_id || node.asset_id || node.profile_id;
  const name = node.name || node.page_name || node.title;
  const tn = String(node.__typename || node.__isEntity || '');
  const looksPage = /page/i.test(tn) || node.page_id || node.is_page || node.page_name;
  if (id && name && typeof name === 'string' && name.trim().length > 1 && /^\d{8,25}$/.test(String(id))) {
    if (looksPage || /page/i.test(tn) || node.page_id) {
      out.push({
        id: String(id),
        name: String(name).trim().slice(0, 80),
        picture: (node.profile_picture && (node.profile_picture.uri || node.profile_picture.url)) || node.picture || '',
        typename: tn,
      });
    }
  }
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (v && typeof v === 'object') collect(v, out, depth + 1);
    if (out.length >= MAX) return;
  }
}

function merge(list) {
  try {
    const cur = Array.isArray(window.__amirPages) ? window.__amirPages : [];
    const seen = new Set(cur.map((p) => p.id));
    for (const p of list) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      cur.push(p);
      if (cur.length >= MAX) break;
    }
    window.__amirPages = cur;
    window.__amirPagesAt = Date.now();
  } catch (e) { /* ignore */ }
}

function handle(text) {
  try {
    if (!text || text.length < 40 || text.length > 4_000_000) return;
    if (text.indexOf('"name"') < 0) return;
    const json = JSON.parse(text);
    const out = [];
    collect(json, out, 0);
    if (out.length) merge(out);
  } catch (e) { /* not json */ }
}

try {
  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function () {
      return origFetch.apply(this, arguments).then((res) => {
        try {
          const u = String((res && res.url) || '');
          if (/facebook\.com\/(api\/)?graphql/.test(u)) {
            res.clone().text().then(handle).catch(() => {});
          }
        } catch (e) { /* ignore */ }
        return res;
      });
    };
  }
  const OrigXHR = window.XMLHttpRequest;
  if (OrigXHR) {
    const open = OrigXHR.prototype.open;
    const send = OrigXHR.prototype.send;
    OrigXHR.prototype.open = function (m, u) {
      this.__amirUrl = String(u || '');
      return open.apply(this, arguments);
    };
    OrigXHR.prototype.send = function () {
      this.addEventListener('load', () => {
        try {
          if (/graphql/.test(this.__amirUrl || '')) handle(String(this.responseText || ''));
        } catch (e) { /* ignore */ }
      });
      return send.apply(this, arguments);
    };
  }
} catch (e) { /* ignore */ }
