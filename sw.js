// Opens the app with no signal (source: tools/phone317/sw.js). The page always comes from the internet when there is some; the copy here is only
// replaced once a new page and all its files arrived, so an old page never meets new files. Projects, accounts, maps and the AI are never kept here.
// config.js and plans.js (settings and prices) come from the internet every time too, whatever their ?v= says.
const FRESH = /\/(?:config|plans)\.js$/;
const C = "app-shell-v1", LIBS = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com"], ROOT = new URL("./", self.location).href;
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(keep().catch(() => {})); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
async function keep(res){
  res = res || await fetch(ROOT, {cache:"no-store"}); if(!res.ok) return;
  const html = await res.clone().text(), head = html.replace(/<script(?![^>]*\ssrc=)[^>]*>[\s\S]*?<\/script>/g, ""), urls = new Set();
  for(const m of head.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"[^>]*>/g)) if(!/rel="(?:preconnect|dns-prefetch)"/.test(m[0]) && !m[1].startsWith("data:")) urls.add(new URL(m[1], ROOT).href);
  const c = await caches.open(C);
  for(const u of urls){ if(!mine(new URL(u))) continue; const fresh = FRESH.test(new URL(u).pathname); if(!fresh && /[?&]v=|cdnjs|jsdelivr|unpkg/.test(u) && await c.match(u)) continue; const r = await fetch(u, fresh ? {mode:"cors", cache:"no-store"} : {mode:"cors"}); if(!r.ok) throw new Error(u); await c.put(u, r); }
  await c.put(ROOT, res);
  for(const k of await c.keys()) if(k.url.startsWith(self.location.origin) && k.url!==ROOT && /[?&]v=/.test(k.url) && !urls.has(k.url) && !/sample-plan/.test(k.url)) await c.delete(k);
}
const mine = u => LIBS.includes(u.host) || (u.origin===self.location.origin && !/\/api\//.test(u.pathname) && /\.(?:js|css|png|svg|webmanifest|woff2)$/.test(u.pathname));
const slow = (p, ms) => new Promise((ok, no) => { p.then(ok, no); setTimeout(() => no(new Error("slow")), ms); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url); if(r.method!=="GET") return;
  if(r.mode==="navigate"){
    if(u.origin+u.pathname.replace(/index\.html$/, "")!==ROOT) return;   // older versions of the page and the rest of the website: as always
    const net = fetch(r); e.waitUntil(net.then(x => x.ok && !x.redirected ? keep(x.clone()) : 0).catch(() => {}));
    e.respondWith((async () => { const old = await caches.match(ROOT, {cacheName:C}); if(!old) return net; try{ return await slow(net, 6000); }catch{ return old; } })()); return;
  }
  if(!mine(u)) return;
  const fixed = LIBS.includes(u.host) || (u.searchParams.has("v") && !FRESH.test(u.pathname));
  e.respondWith((async () => {
    const old = await caches.match(r.url, {cacheName:C}); if(old && fixed) return old;
    try{ const x = await fetch(r); if(x.ok && x.type!=="opaque"){ const y = x.clone(); e.waitUntil(caches.open(C).then(c => c.put(r.url, y)).catch(() => {})); } return x; }catch(err){ if(old) return old; throw err; }
  })());
});
