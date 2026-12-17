export function buildServiceWorkerJs(assetVer) {
  const cacheName = "anime-tracker-" + assetVer;
  return `const CACHE_NAME = ${JSON.stringify(cacheName)};
const OFFLINE_HTML = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>离线模式 - 云中TV</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#0d111a;color:#e5e7eb;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h2 style="margin:0 0 8px">当前处于离线状态</h2><p style="margin:0 0 18px;color:#9ca3af;font-size:14px">请检查网络连接后刷新恢复同步</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:none;background:#5b6cf9;color:#fff;font-size:14px;cursor:pointer">重新加载</button></div></body></html>';

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("anime-tracker-") && k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!req || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => new Response(OFFLINE_HTML, {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }))
    );
  }
});
`;
}
