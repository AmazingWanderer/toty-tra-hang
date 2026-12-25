/* Giữ vỏ app trên máy để mở được khi mất mạng, và gắn 2 tiêu đề COOP/COEP để trình duyệt cho chạy nhiều luồng. */
const BAN = '2026-12-25.5', KHO = 'toty-nd-vo-' + BAN, THU = 'toty-nd-lib-1';      // THU: thư viện nặng, đổi số khi thay bản thư viện
const TEP = ['./', 'app.css', 'app.js', 'loi/nhan-dien.js', 'loi/tho-hinh.js', 'loi/tho-ma-vach.js', 'loi/doc-chu.js', 'loi/tra-chu.js', 'loi/ma-qr.mjs', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
// Tải kèm ?v=<bản> để máy chủ trung gian không đưa tệp của bản trước (GitHub giữ bản nhớ 10 phút)
self.addEventListener('install', e => e.waitUntil(caches.open(KHO).then(k => Promise.all(TEP.map(async t => { const r = await fetch(t + '?v=' + BAN, { cache: 'reload' }); if (!r.ok) throw new Error(t + ' ' + r.status); await k.put(new URL(t, self.registration.scope).href, r); }))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ds => Promise.all(ds.filter(x => (x.startsWith('toty-nd-vo-') && x !== KHO) || (x.startsWith('toty-nd-lib-') && x !== THU)).map(x => caches.delete(x)))).then(() => self.clients.claim())));
const NANG = ['font/bvp-400-latin.woff2', 'font/bvp-400-viet.woff2', 'font/bvp-600-latin.woff2', 'font/bvp-600-viet.woff2', 'font/bvp-800-latin.woff2', 'font/bvp-800-viet.woff2', 'ort/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.wasm', 'ort/ort.wasm.min.mjs', 'zxing/es/reader/index.js', 'zxing/es/share.js', 'zxing/zxing_reader.wasm'];
/* App mở xong thì nhắn 'giu': giữ đủ thư viện nặng trên máy, để lần sau mất mạng vẫn mở được */
self.addEventListener('message', e => { if (e.data === 'giu') e.waitUntil((async () => { const k = await caches.open(THU); for (const t of NANG) { const u = new URL(t, self.registration.scope).href; if (!await k.match(u)) { const r = await fetch(u).catch(() => null); if (r && r.ok) await k.put(u, r); } } })()); });
const gan = r => {
  if (!r || r.type === 'opaque' || r.status === 0) return r;
  const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
};
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope) || u.pathname.includes('/du-lieu/')) return;
  const trang = e.request.mode === 'navigate', nang = /\/(ort|zxing|font)\//.test(u.pathname);
  e.respondWith((async () => {
    const k = await caches.open(nang ? THU : KHO), co = await k.match(trang ? './' : e.request, { ignoreSearch: true });
    if (co) return gan(co);
    const r = await fetch(e.request);
    if (r.ok && nang) e.waitUntil(k.put(u.href, r.clone()).catch(() => {}));       // thư viện nặng: nhớ lại ngay lần tải đầu
    return gan(r);
  })());
});
