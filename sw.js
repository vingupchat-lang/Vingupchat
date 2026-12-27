const V='vingup-v407',F=['./','index.html','manifest.webmanifest','config.js','vingup-api.js','vingup-admin.js','vingup-calls.js','icon-192.png','legal.html','delete-account.html','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// app files: always try the newest copy first; the saved copy is used only when there is no internet
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||r.headers.has('range'))return;const u=new URL(r.url);if(u.origin!==location.origin||u.pathname.endsWith('.mp3'))return;
  e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{if(res&&res.status===200){const copy=res.clone();caches.open(V).then(c=>c.put(r,copy))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(hit=>hit||caches.match('index.html'))))});

self.addEventListener('push',e=>{let d={title:'Vingup Chat',body:''};try{d=e.data.json()}catch(_){}e.waitUntil(self.registration.showNotification(d.title||'Vingup Chat',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.call?'vingup-call':undefined,requireInteraction:!!d.call,vibrate:d.call?[300,150,300,150,300]:undefined,data:{url:d.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./';e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{if(l.length){const c=l[0];return c.focus().then(()=>c.navigate?c.navigate(u):c)}return clients.openWindow(u)}))});
