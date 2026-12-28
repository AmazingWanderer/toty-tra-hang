/* Giữ vỏ app trên máy để mở được khi mất mạng, và gắn 2 tiêu đề COOP/COEP để trình duyệt cho chạy nhiều luồng. */
const BAN = '2026-12-28.1', KHO = 'toty-nd-vo-' + BAN, THU = 'toty-nd-lib-1';      // THU: thư viện nặng, đổi số khi thay bản thư viện
const TEP = ['./', 'app.css', 'app.js', 'loi/nhan-dien.js', 'loi/tho-hinh.js', 'loi/tho-ma-vach.js', 'loi/doc-chu.js', 'loi/tra-chu.js', 'loi/ma-qr.mjs', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
// Tải kèm ?v=<bản> để máy chủ trung gian không đưa tệp của bản trước (GitHub giữ bản nhớ 10 phút)
/* Vỏ trước bản 28.1 không biết tự chuyển bản: máy còn giữ vỏ đó thì vào thay ngay rồi nạp lại trang giúp. Từ 28.1 trở đi app tự nhắn 'nhay' lúc rảnh tay. */
const VO = 'toty-nd-vo-', CU = VO + '2026-12-28';
self.addEventListener('install', e => e.waitUntil((async () => {
  const k = await caches.open(KHO); await Promise.all(TEP.map(async t => { const r = await fetch(t + '?v=' + BAN, { cache: 'reload' }); if (!r.ok) throw new Error(t + ' ' + r.status); await k.put(new URL(t, self.registration.scope).href, r); }));
  const vo = (await caches.keys()).filter(x => x.startsWith(VO) && x !== KHO); if (!vo.length || vo.some(x => x < CU)) await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const ds = await caches.keys(), cu = ds.some(x => x.startsWith(VO) && x < CU);
  await Promise.all(ds.filter(x => (x.startsWith(VO) && x !== KHO) || (x.startsWith('toty-nd-lib-') && x !== THU)).map(x => caches.delete(x))); await self.clients.claim();
  if (cu) for (const c of await self.clients.matchAll({ type: 'window' })) if (c.navigate) c.navigate(c.url.split('#')[0]).catch(() => {});      // không chờ: trang nạp lại phải đợi chính bước này xong
})()));
const NANG = ['font/bvp-400-latin.woff2', 'font/bvp-400-viet.woff2', 'font/bvp-600-latin.woff2', 'font/bvp-600-viet.woff2', 'font/bvp-800-latin.woff2', 'font/bvp-800-viet.woff2', 'ort/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.wasm', 'ort/ort.wasm.min.mjs', 'zxing/es/reader/index.js', 'zxing/es/share.js', 'zxing/zxing_reader.wasm'];
/* App mở xong thì nhắn 'giu': giữ đủ thư viện nặng trên máy, để lần sau mất mạng vẫn mở được */
self.addEventListener('message', e => { if (e.data === 'nhay') return self.skipWaiting(); if (e.data === 'giu') e.waitUntil((async () => { const k = await caches.open(THU); for (const t of NANG) { const u = new URL(t, self.registration.scope).href; if (!await k.match(u)) { const r = await fetch(u).catch(() => null); if (r && r.ok) await k.put(u, r); } } })()); });
const gan = r => {
  if (!r || r.type === 'opaque' || r.status === 0) return r;
  const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); h.set('Cache-Control', 'no-cache');      // đã có kho riêng ở đây rồi, đừng để trình duyệt giữ thêm một bản cũ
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
