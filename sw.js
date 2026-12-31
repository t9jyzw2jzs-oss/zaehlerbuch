/* Zählerbuch: macht die App offline nutzbar.
   Bei jeder Änderung an einer Datei VERSION erhöhen, sonst sehen Geräte weiter die alte Fassung. */
const VERSION='zaehlerbuch-2';
const SHELL=['./','app.js','style.css','manifest.webmanifest','lib/jspdf.umd.min.js','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png',
  ...[400,500,600,700,800].map(w=>'fonts/barlow-'+w+'.woff2')];
const load=async(c,u)=>{const r=await fetch(u,{cache:'reload'});if(!r.ok)throw new Error(u);await c.put(u,r)};
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>Promise.all(SHELL.map(u=>load(c,u)))).then(()=>self.skipWaiting())));
/* Nur eigene alte Fassungen löschen: andere Apps unter derselben Adresse haben eigene Zwischenspeicher */
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('zaehlerbuch-')&&x!==VERSION).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
/* Eine andere App unter derselben Adresse kann unseren Zwischenspeicher leeren: bei jedem Start Fehlendes nachladen */
self.addEventListener('message',e=>{if(e.data==='fill')e.waitUntil(caches.open(VERSION).then(c=>Promise.all(SHELL.map(async u=>{if(!await c.match(u))await load(c,u)}))).catch(()=>{}))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const key=e.request.mode==='navigate'?'./':e.request;
  e.respondWith(caches.open(VERSION).then(c=>c.match(key,{ignoreSearch:true})).then(hit=>hit||fetch(e.request)));
});
