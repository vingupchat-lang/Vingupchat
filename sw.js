const V='vingup-v406',F=['./','index.html','manifest.webmanifest','config.js','vingup-api.js','vingup-admin.js','vingup-calls.js','icons/icon-192.png','legal.html','delete-account.html','icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// app files: show the saved copy instantly, refresh it in the background. Audio and range requests go straight to the network (the browser caches them).
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||r.headers.has('range'))return;const u=new URL(r.url);if(u.origin!==location.origin||u.pathname.includes('/music/'))return;
  e.respondWith(caches.match(r).then(hit=>{const net=fetch(r).then(res=>{if(res&&res.status===200)caches.open(V).then(c=>c.put(r,res.clone()));return res}).catch(()=>hit||caches.match('index.html'));return hit||net}))});

self.addEventListener('push',e=>{let d={title:'Vingup Chat',body:''};try{d=e.data.json()}catch(_){}e.waitUntil(self.registration.showNotification(d.title||'Vingup Chat',{body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:d.call?'vingup-call':undefined,requireInteraction:!!d.call,vibrate:d.call?[300,150,300,150,300]:undefined,data:{url:d.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./';e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{if(l.length){const c=l[0];return c.focus().then(()=>c.navigate?c.navigate(u):c)}return clients.openWindow(u)}))});
