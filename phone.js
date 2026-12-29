// TerraTakeoff / PLAN TAKEOFF on iPhone and Android (source: tools/phone317). Loaded last, in both apps. Nothing here runs a computer's version differently:
// every part first asks whether it's a phone, a finger, an iPhone or an Android.
(function(){
"use strict";
const $ = id => document.getElementById(id);
const IOS = /iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const AND = !IOS && /Android/.test(navigator.userAgent), PHONE = IOS || AND;
const APP = navigator.standalone===true || matchMedia("(display-mode: standalone)").matches, TT = !!window.TT_VERSION, NAME = TT ? "TerraTakeoff" : "PLAN TAKEOFF";
const es = () => { try{ return lang==="es"; }catch{ return false; } };
const T = (en, sp) => es() ? sp : en;
const el = (tag, html, cls) => { const e = document.createElement(tag); if(cls) e.className = cls; e.setAttribute("data-nt", ""); if(html) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;"}[c]));
function sheet(html, wire){
  const s = el("div", "<div role='dialog' aria-modal='true'>"+html+"</div>", "phSheet"), close = () => s.remove();
  s.addEventListener("click", e => { if(e.target===s || e.target.closest("[data-x]")) close(); }); document.body.appendChild(s); if(wire) wire(s, close); return close;
}

// ---- opens with no signal: sw.js keeps the last version that loaded completely
if("serviceWorker" in navigator && (location.protocol==="https:" || window.__phSW)) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

// ---- the menu: what doesn't fit in a phone's top bar
const press = id => setTimeout(() => $(id).click(), 60);   // after the menu has closed itself
const items = [["phRedo", "↷", "Redo", "Rehacer", () => press("redoBtn")], ["phShare", "📤", "Share or export…", "Compartir o exportar…", () => press("shareBtn")],
  ["phQuotes", "📑", "Supplier quotes", "Cotizaciones de proveedores", () => press("tbQuotes")], ["phSettings", "⚙️", "Settings", "Ajustes", () => press("settingsBtn")],
  ["phAdd", "📲", IOS ? "Put it on my iPhone" : "Put it on my phone", IOS ? "Ponerlo en mi iPhone" : "Ponerlo en mi teléfono", () => setTimeout(howTo, 60)]];
const before = $("pmHelp");
for(const [id, , , , go] of items){ const b = el("button", "", "mi phOnly"); b.id = id; b.onclick = go; if(id==="phAdd" && (!PHONE || APP)) continue; before.parentNode.insertBefore(b, before); }

// Android offers the app by itself: its question is kept for the Install button (and there is a "how to" when it isn't offered)
let asked = null;
if(AND){ addEventListener("beforeinstallprompt", e => { e.preventDefault(); asked = e; words(); }); addEventListener("appinstalled", () => { asked = null; card.classList.remove("show"); const m = $("phAdd"); if(m) m.remove(); }); }

// ---- the first screen
const start = el("div", "", "phOnly"); start.id = "phStart"; $("dropHint").prepend(start);
const card = el("div"); card.id = "phInstall";
(document.querySelector("#cloudBack .modal") || document.body).prepend(card);
function words(){
  for(const [id, ic, en, sp] of items) if($(id)) $(id).innerHTML = "<span>"+ic+"</span> "+T(en, sp);
  start.innerHTML = '<button class="main" data-g="fileInput"><i>📐</i>'+T("Open a PDF plan", "Abrir un plano PDF")+'</button><button data-g="modeMap"><i>🗺️</i>'+T("Measure on the map", "Medir en el mapa")+'</button><button data-g="hintProp"><i>✍️</i>'+T("Quick estimate, no plan", "Presupuesto rápido, sin plano")+'</button>';
  card.innerHTML = '<span><b>'+T("Put "+NAME+" on your "+(IOS ? "iPhone" : "phone"), "Pon "+NAME+" en tu "+(IOS ? "iPhone" : "teléfono"))+'</b>'+T("It opens like any app, full screen.", "Se abre como cualquier app, en pantalla completa.")+'</span><button class="main" data-how>'+(asked ? T("Install", "Instalar") : T("How", "Cómo"))+'</button><button data-no aria-label="'+T("Close", "Cerrar")+'">✕</button>';
}
// TerraTakeoff: the free trial's days and "choose a plan" don't fit in a phone's top bar, so they're on the Projects screen and in the menu
const pill = $("trialPill"), trial = el("button"), trialM = el("button", "", "mi phOnly"); trial.id = "phTrial"; trial.hidden = trialM.hidden = true;
if(pill){
  card.after(trial); before.parentNode.prepend(trialM); trial.onclick = () => pill.click(); trialM.onclick = () => press("trialPill");
  const same = () => { const x = pill.textContent.trim(), on = !!x && !pill.hidden; trial.hidden = trialM.hidden = !on; trialM.style.display = on ? "" : "none"; trial.innerHTML = "<span>"+esc(x)+"</span><span>"+T("See plans", "Ver planes")+" ›</span>"; trialM.innerHTML = "<span>⭐</span> "+esc(x); };
  new MutationObserver(same).observe(pill, {childList:true, characterData:true, subtree:true, attributes:true}); same();
}
words();
start.addEventListener("click", e => { const b = e.target.closest("[data-g]"); if(b){ e.stopPropagation(); $(b.dataset.g).click(); } });
document.addEventListener("click", e => { if(e.target.closest("#setLangEn, #setLangEs, #appMenuBtn, #mainNav")) setTimeout(words, 0); }, true);
const NO = "tt.phone.noinstall"; let no = false; try{ no = !!localStorage.getItem(NO); }catch{}
if(PHONE && !APP && !no) card.classList.add("show");
card.addEventListener("click", e => { if(e.target.closest("[data-how]")) howTo(); if(e.target.closest("[data-no]")){ card.classList.remove("show"); try{ localStorage.setItem(NO, "1"); }catch{} } });
async function howTo(){
  if(asked){ const a = asked; asked = null; try{ await a.prompt(); }catch{} words(); return; }
  if(AND){
    sheet("<h2>"+T("Put it on your phone", "Ponlo en tu teléfono")+"</h2><ol><li>"+T("Open this page in <b>Chrome</b>.", "Abre esta página en <b>Chrome</b>.")+"</li><li>"+T("Press the <b>⋮</b> menu, at the top right.", "Toca el menú <b>⋮</b>, arriba a la derecha.")+"</li><li>"+T("Choose <b>Add to Home screen</b> (or <b>Install app</b>), then <b>Install</b>.", "Elige <b>Agregar a la pantalla principal</b> (o <b>Instalar app</b>) y luego <b>Instalar</b>.")+"</li></ol><p>"+T("Save your work first.", "Guarda tu trabajo antes.")+"</p><button class='main' data-x>"+T("Got it", "Entendido")+"</button>");
    return;
  }
  sheet("<h2>"+T("Put it on your iPhone", "Ponlo en tu iPhone")+"</h2><ol><li>"+T("Open this page in <b>Safari</b>.", "Abre esta página en <b>Safari</b>.")+"</li><li>"+T("Press <b>Share</b> (the square with the arrow up). If you don't see it, press <b>···</b> first.", "Toca <b>Compartir</b> (el cuadrado con la flecha hacia arriba). Si no lo ves, toca primero <b>···</b>.")+"</li><li>"+T("Choose <b>Add to Home Screen</b>, then <b>Add</b>.", "Elige <b>Agregar a Inicio</b> y luego <b>Agregar</b>.")+"</li></ol><p>"+T("Save your work first. The app on your Home Screen asks you to sign in once, then your saved projects are there.", "Guarda tu trabajo antes. La app en tu pantalla de inicio te pide entrar una vez y ahí están tus proyectos guardados.")+"</p><button class='main' data-x>"+T("Got it", "Entendido")+"</button>");
}

// ---- files: an iPhone app has no downloads folder in sight, so a file it makes goes to the Share sheet (Mail, Messages, WhatsApp, Files).
// Android the same, plus a button to leave it in Downloads. A kind of file Android doesn't share is downloaded as always
if(PHONE && navigator.canShare){
  const made = new Map(), mk = URL.createObjectURL, clk = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = function(o){ const u = mk.call(URL, o); if(o instanceof Blob){ made.set(u, o); if(made.size > 6) made.delete(made.keys().next().value); } return u; };
  HTMLAnchorElement.prototype.click = function(){
    const b = this.download && made.get(this.href); if(!b) return clk.call(this);
    made.delete(this.href);
    const f = new File([b], this.download, {type: b.type || "application/octet-stream"});
    if(!navigator.canShare({files:[f]})) return clk.call(this);
    // sharing must come from a press, and making the file took a while: so one press here
    sheet("<h2>"+T("Your file is ready", "Tu archivo está listo")+"</h2><p>"+esc(f.name)+"</p><button class='main' data-share>"+(AND ? T("Send", "Enviar") : T("Send or save", "Enviar o guardar"))+"</button>"+(AND ? "<button data-dl>"+T("Save in Downloads", "Guardar en Descargas")+"</button>" : "")+"<button data-x>"+T("Close", "Cerrar")+"</button>", (s, close) => {
      if(AND) s.querySelector("[data-dl]").onclick = () => { const a = document.createElement("a"), u = mk.call(URL, b); a.href = u; a.download = f.name; document.body.appendChild(a); clk.call(a); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); close(); };
      s.querySelector("[data-share]").onclick = async () => { try{ await navigator.share({files:[f]}); close(); }catch(e){ if(e.name!=="AbortError") toast(T("Couldn't open the Share sheet. Try again.", "No se pudo abrir Compartir. Prueba otra vez.")); } };
    });
  };
}
// ---- print: a phone (Safari on the iPhone, Chrome on Android) can print the page around a frame instead of the frame. The document goes in this page, alone, and that is printed
window.phonePrint = function(w){
  if(!PHONE){ w.focus(); w.print(); return; }
  const d = w.document, was = document.title; let host = $("phPrint"); if(host) host.remove();
  host = document.createElement("div"); host.id = "phPrint"; document.body.appendChild(host);
  const css = [...d.querySelectorAll("style")].map(s => s.textContent).join("\n"), root = host.attachShadow({mode:"open"}), st = document.createElement("style"), box = document.createElement("div");
  st.textContent = css.replace(/@page[^{]*\{[^}]*\}/g, "").replace(/(^|[\s,{}>])(?:html|body)(?=[\s,{.:>#])/g, "$1.phDoc"); box.className = "phDoc "+d.body.className;
  for(const n of d.body.childNodes) if(n.nodeName!=="SCRIPT") box.appendChild(document.importNode(n, true));
  root.append(st, box);
  document.body.classList.add("phPrinting"); if(d.title) document.title = d.title;   // the PDF's name
  setTimeout(() => { window.print(); setTimeout(() => { document.title = was; }, 8000); }, 60);   // the copy stays (unseen on the screen) while the print window is open
};

// the page itself never zooms (the plan and the map do, on their own)
if(IOS) for(const t of ["gesturestart", "gesturechange"]) document.addEventListener(t, e => e.preventDefault(), {passive:false});

// ---- a finger covers what it points at: hold still and a magnifier shows it, move to aim, lift to place the point. Same while moving a corner
const over = $("overlay"), loupe = document.createElement("div"), lc = document.createElement("canvas"); loupe.id = "phLoupe"; loupe.appendChild(lc); document.body.appendChild(loupe);
const SIZE = 132, UP = 2.4; let aim = null, wait = null, liftT = 0;
function look(x, y){
  const k = Math.min(3, devicePixelRatio || 1), c = lc.getContext("2d"), px = SIZE*k; if(lc.width!==px){ lc.width = lc.height = px; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#fff"; c.fillRect(0, 0, px, px); const half = SIZE/2/UP;
  for(const cv of document.querySelectorAll("#stage canvas")){
    const r = cv.getBoundingClientRect(); if(!r.width || !cv.width || getComputedStyle(cv).display==="none") continue;
    const sx = cv.width/r.width, sy = cv.height/r.height;
    try{ c.drawImage(cv, (x-half-r.left)*sx, (y-half-r.top)*sy, 2*half*sx, 2*half*sy, 0, 0, px, px); }catch{}
  }
  c.strokeStyle = "rgba(220,30,30,.9)"; c.lineWidth = 1.5*k; c.beginPath(); const m = px/2, g = 5*k, a = 22*k; c.moveTo(m-a, m); c.lineTo(m-g, m); c.moveTo(m+g, m); c.lineTo(m+a, m); c.moveTo(m, m-a); c.lineTo(m, m-g); c.moveTo(m, m+g); c.lineTo(m, m+a); c.stroke();
  loupe.style.left = Math.max(6, Math.min(innerWidth-SIZE-6, x-SIZE/2))+"px"; loupe.style.top = (y-SIZE-46 > 50 ? y-SIZE-46 : y+56)+"px"; loupe.classList.add("show");
}
const hide = () => { loupe.classList.remove("show"); }, stop = () => { clearTimeout(wait); wait = null; aim = null; hide(); };
const fingers = new Set();
over.addEventListener("pointerdown", e => {
  if(e.pointerType!=="touch") return;
  fingers.add(e.pointerId); if(fingers.size > 1){ stop(); return; }
  if(mode!=="pdf" || !["line", "area", "count", "calibrate"].includes(tool)) return;
  const p = {id:e.pointerId, x:e.clientX, y:e.clientY}; clearTimeout(wait); aim = null;
  wait = setTimeout(() => { wait = null; if(editDrag || cornerArm || bendDrag || pinchActive || fingers.size!==1) return; if(typeof simArmed!=="undefined" && simArmed) return; touchPan = null; aim = p; look(p.x, p.y); }, 330);
  p.w = wait; over.__ph = p;
}, true);
over.addEventListener("pointermove", e => {
  if(e.pointerType!=="touch") return;
  if(aim && aim.id===e.pointerId){ aim.x = e.clientX; aim.y = e.clientY; e.stopImmediatePropagation(); look(aim.x, aim.y); return; }
  if(wait && over.__ph && Math.hypot(e.clientX-over.__ph.x, e.clientY-over.__ph.y) > 8){ clearTimeout(wait); wait = null; }
  if(editDrag && (editDrag.kind==="vertex" || editDrag.kind==="dot")) requestAnimationFrame(() => { if(editDrag) look(e.clientX, e.clientY); });
}, true);
const up = e => {
  if(e.pointerType!=="touch") return; fingers.delete(e.pointerId); clearTimeout(wait); wait = null;
  const a = aim; aim = null; hide();
  if(!a || a.id!==e.pointerId || e.type!=="pointerup") return;
  e.stopImmediatePropagation(); liftT = Date.now();
  suppressClick = false; window.__downAt = Date.now();
  const c = new MouseEvent("click", {bubbles:true, cancelable:true, clientX:a.x, clientY:a.y, detail:1, button:0}); c.__ph = true; over.dispatchEvent(c);
};
over.addEventListener("pointerup", up, true); over.addEventListener("pointercancel", up, true);
over.addEventListener("touchmove", e => { if(aim) e.preventDefault(); }, {passive:false, capture:true});
over.addEventListener("touchend", e => { if(Date.now()-liftT < 60 && e.cancelable) e.preventDefault(); }, {passive:false, capture:true});
over.addEventListener("click", e => { if(!e.__ph && Date.now()-liftT < 400){ e.stopImmediatePropagation(); e.preventDefault(); } }, true);   // the finger's own click: the point is already there
over.addEventListener("contextmenu", e => { if(aim || Date.now()-liftT < 400){ e.preventDefault(); e.stopImmediatePropagation(); } }, true);
over.style.webkitTouchCallout = over.style.webkitUserSelect = "none";
let told = false; try{ told = !!localStorage.getItem("tt.phone.aim"); }catch{}
if(!told) $("toolsPill").addEventListener("click", e => {
  const b = e.target.closest("[data-tool]"); if(told || !b || mode!=="pdf" || !["line", "area", "count"].includes(b.dataset.tool) || !matchMedia("(pointer:coarse)").matches || !pdfDoc) return;
  told = true; try{ localStorage.setItem("tt.phone.aim", "1"); }catch{}
  setTimeout(() => toast(T("Press to place a point. For more precision, hold your finger still and a magnifier appears.", "Toca para poner un punto. Para más precisión, deja el dedo quieto y sale una lupa."), 7000), 500);
});

// ---- phones close apps in the background without a word: the last second of work is written down when the app leaves the screen
const flush = () => { try{ if(window.__ttNoFlush || (TT && !entered) || !window.__isDirty || !(measurements.length || categories.length || docs.length || hasProp())) return;
  storeSet(AS_KEY, JSON.stringify(TT ? autosaveRecord() : Object.assign(serializeProject(), {_dirty:true}))); }catch{} };
addEventListener("pagehide", flush); document.addEventListener("visibilitychange", () => { if(document.visibilityState==="hidden") flush(); });
// PLAN TAKEOFF: the open plans stay on the phone too, so coming back shows them (TerraTakeoff already reopens the project from the account)
if(!TT && (PHONE || window.__phKeep) && window.indexedDB){
  const MAX = 150e6, db = () => new Promise((ok, no) => { const r = indexedDB.open("pt-phone", 1); r.onupgradeneeded = () => r.result.createObjectStore("plans"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = async (kind, f) => { const d = await db(); try{ return await new Promise((ok, no) => { const t = d.transaction("plans", kind), q = f(t.objectStore("plans")); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  let kept = null, busy = false;
  const keep = async () => {
    if(busy || kept===null) return; const now = docs.map(d => ({id:d.id, name:d.name, data:docStoreOf(d.id).data})), sig = now.map(d => d.id+"|"+d.name+"|"+(d.data ? d.data.byteLength : "?")).join();
    if(sig===kept || now.some(d => !d.data)) return;
    busy = true; try{ const big = now.reduce((n, d) => n+d.data.byteLength, 0) > MAX; await run("readwrite", s => now.length && !big ? s.put(now, "open") : s.delete("open")); kept = sig; }catch{ kept = sig; } busy = false;
  };
  window.__phStay = true;   // coming back stays on the job instead of starting at the list (see startupList)
  window.__phPlans = (async () => {
    try{
      const was = await run("readonly", s => s.get("open"));
      if(was && docs.length && docs.every(d => was.some(w => w.id===d.id && w.name===d.name))){
        let first = null; for(const d of docs){ const st = docStoreOf(d.id); if(!st.data){ st.data = was.find(w => w.id===d.id).data; first = first || d.id; } }
        if(first && !pdfDoc) await showDoc(docs.some(d => d.id===curDocId) ? curDocId : first, pageNum || 1, {focus:mode==="pdf"});
      }
    }catch{}
    kept = ""; setInterval(keep, 4000); document.addEventListener("visibilitychange", keep);
  })();
}

// ---- Android's Back: closes what is open on top, one thing at a time. With nothing open, the first press only warns, so the app never closes by surprise
if(AND){
  let armed = false; const arm = () => { if(!armed){ armed = true; history.pushState({ph:1}, ""); } }, shown = x => !!x && x.getClientRects().length > 0 && getComputedStyle(x).visibility!=="hidden";
  const last = q => [...document.querySelectorAll(q)].filter(shown).pop();
  const back = () => {
    let x;
    if(x = last(".phSheet")){ x.remove(); return true; }
    if(x = last(".pop.open")){ x.classList.remove("open"); return true; }
    if(x = last(".eBack.open")){ x.classList.remove("open"); return true; }
    if(x = last(".modalBack.open")){ if(x.id==="calibBack") $("calCancel").click(); else closeModal(x.id); return true; }
    if(TT && (x = $("payGate")) && x.classList.contains("show") && x.classList.contains("dismiss")){ closePay(); return true; }
    if((x = $("side")) && x.classList.contains("open")){ x.classList.remove("open"); return true; }
    if((x = document.querySelector("#qPanel.open [data-act=close]")) && shown(x)){ x.click(); return true; }
    if((x = $("estPanel")) && x.classList.contains("open")){ $(mode==="map" ? "modeMap" : "modePdf").click(); return true; }
    if((x = $("findBar")) && x.classList.contains("show")){ findClose(); return true; }
    return false;
  };
  document.addEventListener("click", arm, true);   // only a press may add a step to the phone's history
  addEventListener("popstate", () => { armed = false; if(back()) arm(); else { flush(); toast(T("Press Back again to leave", "Toca Atrás otra vez para salir")); } });
}
})();
