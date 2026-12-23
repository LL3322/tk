'use strict';
const prefix='tk-shell-'+self.registration.scope+'-',version=prefix+'recover-choice-review-20261223.2';
const assets=["personal.js", "exam.js", "personal.css", "practice-extra.css", "merge.css", "exam.css", "grading.js", "icon-192.png", "icon-512.png", "icons.js", "index.html", "katex.min.css", "katex.min.js", "library.js", "manifest.webmanifest", "mark.svg", "mobile.js", "offline.js", "practice.js", "reader.js", "scope.svg", "study.css", "study.js"];
assets.push('books.css','themes.css','scene-jade.svg','scene-orbit.svg','scene-desk.svg','scene-coast.svg');
assets.push('editor.js','editor.css');
assets.push('chapters.js','chapters.css');
const path=new URL(self.registration.scope).pathname;
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(version);
  await cache.addAll(assets.map(file=>new Request(new URL(file,self.registration.scope),{cache:'reload',credentials:'omit'})));
  await self.skipWaiting();
 })())
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key);
  await self.clients.claim()
 })())
});
self.addEventListener('fetch',event=>{
 const u=new URL(event.request.url);
 if(event.request.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(path))return;
 const name=u.pathname.slice(path.length)||'index.html';
 if(!assets.includes(name))return;
 event.respondWith((async()=>{
  const cache=await caches.open(version),url=new URL(name,self.registration.scope);
  return (await cache.match(url))||fetch(url,{credentials:'omit'})
 })())
});
