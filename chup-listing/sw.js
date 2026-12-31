// Giữ app trên máy để mất mạng vẫn mở được. Có mạng thì luôn lấy bản mới.
const C='chup-listing-26',T=['./','loi.js','leaflet.js','leaflet.css','ds.bin','logo-toty.png','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(T.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('chup-listing-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith((async()=>{const c=await caches.open(C),cu=()=>c.match(e.request,{ignoreSearch:true});
    const mang=fetch(new Request(e.request.url,{cache:'no-cache'})).then(r=>{if(r.ok)c.put(e.request,r.clone());return r});
    mang.catch(()=>{});
    try{return await Promise.race([mang,new Promise((_,n)=>setTimeout(n,4000))])}catch{return(await cu())||mang}})());
});
