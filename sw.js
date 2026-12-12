'use strict';

// The release script replaces this inventory with SHA-256 digests of the exact program files.
const inventory = /* release:start */ {
  "index.html": "841baaddd49f8b74ec5bce271a863cb3cbc3f511aa3d6b1af93a7f2b01f2848a",
  "styles.css": "659a11df583772f3ac35b5dcbc76534b6ebdd131ebe74d8f61406cdb750b7b3c",
  "model.js": "cb1c01b5d6e82cf452f2894824dbf892d1eca34b45238158db41a8fd980466cd",
  "insights.js": "5e209cf032c471d9c7f373c8a779a4eea73bf0060e69585154904fa54f2478bf",
  "charts.js": "4e1fe6344425547df1c7647b17693b6544c3aae3118884090ad4b2ee65e1cea9",
  "pwa.js": "92f97bd87491f5d80b47186009a143d9be0f702f827c21a0e81246a3b8de7cc0",
  "app.js": "1b077de7a113af83570e3a3b2a97012d7b7f0db744a7538ad0d939a7dc003895",
  "manifest.webmanifest": "0019275b0cc708ff5ae5e06d0b1169400dd97a39215989daa7c159a83fa25e13",
  "icons/brand-192.png": "acb32204e3e2b53456ce417eb1ef44885128f7a920bb68c42eab98327b8a9bec",
  "icons/brand-512.png": "d5509321c120fe3a90961de3ad8ffeeb1f94f3ed6e80b037cbca5afe6457ea71",
  "icons/brand-maskable-512.png": "aeaa0d68b555d8f346126c7dde21278a486ce92cfa15494fccd247562a0257d0",
  "icons/brand-apple-180.png": "e88a20dc4087a146143dd334b9a7ff76c42b934ce0a1455fb386a7e4ec7a1c8b",
  "icons/favicon.ico": "e16e127985453ea503e99a0f9a382a44095a8e8fce0192d32f8db3b4665212aa",
  "repair.html": "087c4babb214ebf1af1b8be966526547c83c52258d7a2e8ad3137fad55151313",
  "repair.js": "47d6711a4dc23b2638d69562a99e532b92418d199ade6caea05c497e0b88dcc2"
} /* release:end */;
const releaseId = /* id:start */ '5abf11ae368645e4a2d0178a' /* id:end */;
const entries = new Map(Object.entries(inventory).map(([path, hash]) => [new URL(path, self.registration.scope).href, hash]));
const prefix = `project650.shell:${self.registration.scope}:`;
const cacheName = prefix + releaseId;
const entryUrl = new URL('index.html', self.registration.scope).href;
const repairUrl = new URL('repair.html', self.registration.scope).href;
const scope = new URL(self.registration.scope);

function offlinePage() {
  return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Project 650 暂不可用</title><main><h1>程序文件暂不可用</h1><p>连接网络后可打开<a href="./repair.html?network=1">程序修复页</a>，或<a href="./">重试入口</a>。请勿清除网站数据。</p></main></html>', {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

async function fetchVerified(url, hash) {
  const response = await fetch(url, { cache: 'reload', redirect: 'error' });
  if (!response.ok || response.status !== 200 || response.url !== url) throw new Error('Program file unavailable');
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== hash) throw new Error('Program file differs from this release');
  return response;
}

async function fillCache() {
  if (!entries.size) throw new Error('Missing release inventory');
  // Verify all network responses before writing. Repair can only write identical release bytes.
  const responses = await Promise.all(Array.from(entries, async ([url, hash]) => [url, await fetchVerified(url, hash)]));
  const cache = await caches.open(cacheName);
  for (const [url, response] of responses) await cache.put(url, response);
}

async function cacheComplete() {
  return entries.size > 0 && (await Promise.all(Array.from(entries.keys(), url => caches.match(url, { cacheName })))).every(Boolean);
}

self.addEventListener('install', event => event.waitUntil(fillCache()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Retain the previous shell. Cache names are scoped to this project directory.
    const previous = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName);
    await Promise.all(previous.slice(0, -1).map(key => caches.delete(key))).catch(() => {});
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const requested = new URL(request.url);
  const knownEntry = requested.origin === scope.origin && (requested.pathname === scope.pathname || requested.pathname === new URL(entryUrl).pathname);
  const url = request.mode === 'navigate' && knownEntry ? entryUrl : request.url;
  const digest = entries.get(url);
  if (!digest) return;
  event.respondWith((async () => {
    const cached = await caches.match(url, { cacheName });
    if (cached) return cached;
    try {
      const response = await fetchVerified(url, digest);
      const cache = await caches.open(cacheName);
      await cache.put(url, response.clone()).catch(() => {});
      return response;
    } catch {
      if (request.mode === 'navigate' && (url === entryUrl || url === repairUrl)) return offlinePage();
      return new Response('Project 650 程序文件暂不可用，请联网后重试。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});

self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || !event.source?.url.startsWith(self.registration.scope)) return;
  event.waitUntil((async () => {
    try {
      if (event.data === 'status') return port.postMessage({ ok: await cacheComplete() });
      if (event.data === 'repair') { await fillCache(); return port.postMessage({ ok: true }); }
      if (event.data === 'activate') {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (windows.some(client => client.id !== event.source.id && client.url.startsWith(self.registration.scope))) {
          return port.postMessage({ ok: false, busy: true });
        }
        if (!await cacheComplete()) return port.postMessage({ ok: false });
        port.postMessage({ ok: true });
        await self.skipWaiting();
      }
    } catch { port.postMessage({ ok: false }); }
  })());
});
