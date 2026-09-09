/* Service worker: ให้เพิ่มหน้าจอมือถือได้ (PWA) และเปิดหน้าเดิมได้ตอนเน็ตหลุด
 * - /api/* ไม่แคชเลย (ข้อมูลห้องต้องสดเสมอ)
 * - ไฟล์ build (/assets/*) และรูปแผนผัง: cache-first (ชื่อไฟล์มี hash / เปลี่ยนไม่บ่อย)
 * - การเปิดหน้า (navigation): network-first ถ้าออฟไลน์ใช้ index.html ที่แคชไว้
 */
const VERSION = 'v1';
const SHELL_CACHE = `ctn-shell-${VERSION}`;
const ASSET_CACHE = `ctn-assets-${VERSION}`;
const IMAGE_CACHE = `ctn-images-${VERSION}`;
const MAX_IMAGES = 120;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('ctn-') && ![SHELL_CACHE, ASSET_CACHE, IMAGE_CACHE].includes(k)).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

const trimCache = async (name, max) => {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return; // network only

  // การเปิดหน้า: network-first, fallback เป็น shell ที่แคชไว้
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put('/', copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('/', { cacheName: SHELL_CACHE }).then((r) => r || Response.error())),
    );
    return;
  }

  const isAsset = url.pathname.startsWith('/assets/');
  const isImage = /\.(png|jpe?g|svg|webp|gif|ico)$/i.test(url.pathname);
  if (!isAsset && !isImage) return;

  const cacheName = isAsset ? ASSET_CACHE : IMAGE_CACHE;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req, res.clone());
          if (isImage) trimCache(IMAGE_CACHE, MAX_IMAGES);
        }
        return res;
      } catch (e) {
        return cached || Response.error();
      }
    }),
  );
});
