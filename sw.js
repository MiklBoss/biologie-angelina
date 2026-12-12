// Replace only this app's static cache. No reload of an active lesson or draft.
const PREFIX = 'biologie-pwa:' + new URL(self.registration.scope).pathname + ':';
const CACHE = PREFIX + 'device-e2a28fb92668';
const ASSETS = ["./", "./index.html", "./Biologie_Klasse5_Illustrationen.html", "./pwa.js", "./learning-sync.js", "./learning-assessments.js", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./learning-sync-device.js?v=8e48571ac7b6", "./vendor/jsQR-1.4.0.js"];
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  // Only application resources are replaced. IndexedDB and localStorage stay intact.
  for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    // Online scripts must respect version changes; the previous ignoreSearch
    // cache-first rule silently served v2 instead of the QR-capable v3 client.
    if(request.mode==='navigate'||url.pathname.endsWith('.js')){
      if(request.mode!=='navigate'){
        const hit=await cache.match(request);if(hit&&url.search)return hit;
      }
      const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4000);
      try{
        if(!self.navigator.onLine)throw Error('offline');
        const response=await fetch(request,{signal:abort.signal,cache:'no-cache'});
        if(response.ok)return response;
      }catch{}finally{clearTimeout(timer);}
      return await cache.match(request,{ignoreSearch:true})||(request.mode==='navigate'?cache.match('./index.html'):Response.error());
    }
    return await cache.match(request,{ignoreSearch:true})||fetch(request);
  })());
});
