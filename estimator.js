// PLAN TAKEOFF 3.13 — ✨ AI takeoff, 💲 Estimate, 🏷️ local prices, 🏛️ permits and 📄 proposals, with the AI built in.
//
// ✨ AI takeoff: the sheet on screen is drawn as a picture (plus close-ups on "High detail") and sent to the built-in AI together
//   with the words printed on the sheet and where they sit. The AI names what's on the sheet (categories, specs, the scale) and
//   points at each space, run and symbol. Nothing is added until you tick it: then spaces are traced with Smart area from the
//   point the AI gave or the label printed inside the space (falling back to the AI's outline), runs become lines and symbols
//   become counts — all normal, editable measurements in their own categories.
// 💲 Estimate: a separate section built from the takeoff — every line takes its quantity from a category (SF, SY, LF, EA, CY,
//   perimeter) or a number you type, with material, labor hours, equipment and subcontract per unit; tax, contingency,
//   overhead and markup give the price, the profit and the margin. ✨ AI can draft the lines; your price book remembers yours.
// 🏷️ Local prices: typical prices at the stores you pick near the job's zip code (AI estimates), each with a link that opens
//   the store's own search for that product so you can check today's price. 🏛️ Permits: the permits the job likely needs in
//   that city, with links to find the building department, its permit portal and the property's permit records.
// 📄 Proposal: your company, the client, scope of work (✨ AI can write it), pricing (lump sum, by section or itemized),
//   exclusions, payment terms and a signature block — printed or saved as a PDF, ready to send.
//
// The AI is built in: it runs on the Terra Takeoff server (Cloudflare Workers AI), so there's no key and nothing to set up.
// All numbers in the estimate are worked out here — never by the AI.
(function(){
"use strict";
const VER = "3.15.2";
const LS = {rates:"pt.est.rates", trade:"pt.ai.trade", simple:"pt.est.simple", book:"pt.pricebook", company:"pt.company", job:"pt.lastjob", works:"pt.workprices", last:"pt.docnumbers"};
const $ = id => document.getElementById(id);
const esc = s => String(s==null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = v => { const n = parseFloat(String(v==null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : 0; };
const r2 = v => Math.round(v*100)/100;
const money = v => (v < 0 ? "−$" : "$")+Math.abs(v).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
const nfmt = (v, d) => (+(+v).toFixed(d==null ? 2 : d)).toLocaleString("en-US");
const lsGet = (k, d) => { try{ const v = localStorage.getItem(k); return v==null ? d : JSON.parse(v); }catch{ return d; } };
const lsSet = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch{} };
const say = (m, ms) => { if(typeof toast==="function") toast(m, ms || 4000); };
const uid = () => "l"+Date.now().toString(36)+Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2, "0")+"-"+String(d.getDate()).padStart(2, "0"); };   // the date here, not in London

// ======================= ✨ the built-in AI (runs on the Terra Takeoff server — nothing to set up, no key) =======================
// the address of the plantakeoff-ai worker; empty until it's switched on (a browser can also be pointed at one with localStorage pt.ai.url)
// The same file runs in PLAN TAKEOFF and in TerraTakeoff (window.TT_VERSION). TerraTakeoff doesn't offer the AI yet.
const IS_TT = typeof window.TT_VERSION === "string";
const AI_WORKER_URL = IS_TT ? "" : "https://plantakeoff-ai.stephanbluitt10.workers.dev/run";
let aiLive = false;   // the worker answered "ok, AI connected" — checked once when the app opens
const aiUrl = () => String(lsGet("pt.ai.url", "") || "") || (aiLive ? AI_WORKER_URL : "");
const aiOn = () => !!aiUrl();
const aiOffered = () => !IS_TT || aiOn();   // show AI buttons and AI notes at all
if(AI_WORKER_URL && !lsGet("pt.ai.url", "")){
  fetch(AI_WORKER_URL.replace(/\/run$/, "/"), {method:"GET"}).then(r => r.ok ? r.json() : null).then(j => {
    if(j && j.ok && j.ai){ aiLive = true; showAiButtons(); if(typeof renderTab==="function" && $("estPanel") && $("estPanel").classList.contains("open")) renderTab(); }
  }).catch(() => {});
}
const AI_OFF = "The AI isn't switched on yet — everything else works: measure by hand, and the estimate and proposal are built from your takeoff.";
function friendlyError(e){
  if(e && (e.aiStatus===404 || e.aiStatus===403 || e.aiStatus===-1)) return AI_OFF;
  if(e && e.aiStatus===429) return "The AI has been used a lot in the last hour — wait a few minutes and try again.";
  if(e && e.aiStatus===413) return "This sheet's picture is too large for the AI — use Standard detail.";
  if(e && e.name==="TypeError") return "Couldn't reach the AI — check your internet connection.";
  return (e && e.message) || String(e);
}
// one request to the built-in AI: text + pictures in, text (JSON when a schema is given) out. Web search isn't available, so
// prices and permits come back as estimates with links to check them.
async function askAI({system, content, schema, maxTokens}){
  const body = {system, schema: schema || null, max_tokens: Math.min(maxTokens || 8000, 16000),
    content: content.map(c => c.type==="image" ? {type:"image", media_type:(c.source && c.source.media_type) || c.media_type || "image/jpeg", data:(c.source && c.source.data) || c.data} : {type:"text", text:String(c.text||"")})};
  if(!aiOn()){ const e = new Error(AI_OFF); e.aiStatus = -1; throw e; }
  let lastErr = null;
  for(let attempt = 0; attempt < 2; attempt++){
    const r = await fetch(aiUrl(), {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});
    let j = null; try{ j = await r.json(); }catch{}
    if(r.ok && j && typeof j.text==="string") return {text:j.text, sources:[], model:j.model || ""};
    const e = new Error((j && j.error && j.error.message) || ("The AI had a problem ("+r.status+") — try again."));
    e.aiStatus = r.status; lastErr = e;
    if(r.status!==502 && r.status!==503) break;   // only a failed answer is worth one more try
  }
  throw lastErr;
}
// a JSON answer: the whole text, or a ```json block inside it
function parseJSON(text){
  try{ return JSON.parse(text); }catch{}
  const f = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if(f){ try{ return JSON.parse(f[1]); }catch{} }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if(a >= 0 && b > a){ try{ return JSON.parse(text.slice(a, b+1)); }catch{} }
  throw new Error("The AI's answer couldn't be read — try again.");
}
// ---- languages: TerraTakeoff has a Spanish side (its page translator swaps the words in SCREEN_ES, at the end of this file, as they appear).
// Template items are always kept in English inside the estimate, so prices, templates and proposals match in both languages.
const es = () => typeof lang!=="undefined" && lang==="es";
const tr = x => es() && (SCREEN_ES[x] || (typeof ES!=="undefined" && ES[x])) || x;
const tn = T => es() && NAME_ES[T.name] || T.name;                       // the name of a kind of work
const dShow = d => es() && DESC_ES[d] || d;                                // an item's words on the screen
const dKey = v => es() && Object.keys(DESC_ES).find(k => DESC_ES[k]===v) || v;   // …and back to how it's kept
const propEs = () => EST.proposal.lang ? EST.proposal.lang==="es" : es();  // the proposal's own language: it's the customer's, not the app's
const px = x => propEs() && PROP_ES[x] || x;
function gName(g){   // a work named by a template reads in the proposal's language; names people typed stay as they are
  const m = String(g).match(/^(.*?)( \d+)?$/), n = m[1], k = NAME_ES[n] ? n : Object.keys(NAME_ES).find(x => NAME_ES[x]===n);
  return k ? (propEs() ? NAME_ES[k] : k)+(m[2] || "") : g;
}
const S = {   // JSON schema helpers (every object closed, every field required)
  obj: props => ({type:"object", properties:props, required:Object.keys(props), additionalProperties:false}),
  str: {type:"string"}, num: {type:"number"}, int: {type:"integer"},
  arr: items => ({type:"array", items}), en: (...v) => ({type:"string", enum:v}),
};
// a busy line with a running clock
function busy(el, label){ label = tr(label);
  const t0 = Date.now(); el.classList.add("on");
  const draw = () => { el.innerHTML = '<span class="eSpin"></span><span>'+esc(label)+' · '+Math.round((Date.now()-t0)/1000)+' s</span>'; };
  draw(); const iv = setInterval(draw, 1000);
  return () => { clearInterval(iv); el.classList.remove("on"); el.innerHTML = ""; };
}

// ======================= the estimate, kept with the project =======================
function freshEst(){
  const last = lsGet(LS.job, {}) || {};
  return {v:1, job:{zip:"", city:"", state:last.state||"", address:"", client:{name:"", email:"", phone:"", address:""}},
    lines:[], works:[], skip:[], rates:Object.assign({labor:65, tax:8.875, taxOn:true, contingency:5, overhead:10, markup:25, crew:3, hrsDay:8}, lsGet(LS.rates, {}) || {}),
    prices:{retailers:["Home Depot", "Lowe's"], results:[], sources:[], at:""}, permits:null,
    proposal:{number:"", date:"", valid:30, show:"sections", intro:"", scope:"", exclusions:"", schedule:"", terms:"", deposit:30, progress:40, final:30, warranty:"", notes:"", autoScope:"", lang:"", ask:"", own:"", doc:"", easy:"", addTax:0, dep:0, due:0, paid:0, invNo:"", invDate:""}, co:null};
}
let EST = freshEst();
const LOGO_RX = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const CO_KEYS = ["name", "address", "phone", "email", "web", "license", "color", "pay"];   // up here: the last session is read before the rest of this file runs
function cleanEst(e){
  const f = freshEst();
  if(!e || typeof e!=="object") return f;
  const str = (v, n) => String(v==null ? "" : v).slice(0, n || 400);
  const o = f;
  if(e.job && typeof e.job==="object"){
    for(const k of ["zip", "city", "state", "address"]) o.job[k] = str(e.job[k], 300);
    if(e.job.client) for(const k of ["name", "email", "phone", "address"]) o.job.client[k] = str(e.job.client[k], 300);
  }
  if(Array.isArray(e.lines)) o.lines = e.lines.filter(l => l && typeof l==="object").slice(0, 2000).map(l => ({
    id: /^[\w-]{1,40}$/.test(String(l.id)) ? String(l.id) : uid(), group:str(l.group, 120), desc:str(l.desc, 300),
    cat: typeof l.cat==="string" ? l.cat.slice(0, 64) : "", meas: ["sf","sy","lf","ea","cy","perim","acre"].includes(l.meas) ? l.meas : "",
    factor: l.factor==null || l.factor==="" ? 1 : num(l.factor), qty:num(l.qty), unit:str(l.unit, 20), waste:num(l.waste),
    mat:num(l.mat), hrs:num(l.hrs), equip:num(l.equip), sub:num(l.sub), note:str(l.note, 1000), src:str(l.src, 600), say:str(l.say, 300), ask:Math.max(0, num(l.ask)), tax: l.tax===false ? false : true}));
  if(Array.isArray(e.works)) o.works = e.works.filter(w => w && typeof w==="object").slice(0, 500).map(w => ({g:str(w.g, 120), key:/^(sod|seed|mulch|shrubs|trees|pavers|concrete|wall|edging|fence|topsoil|cleanup|mobilize|custom)$/.test(String(w.key)) ? String(w.key) : "", cat:str(w.cat, 64),
    qty:Math.max(0, num(w.qty)), unit:str(w.unit, 20), price:w.price==null ? null : Math.max(0, num(w.price)), by:w.by==="total" ? "total" : "unit", text:str(w.text, 2000), real:w.real==null || w.real==="" ? null : Math.max(0, num(w.real))}));
  if(Array.isArray(e.skip)) o.skip = e.skip.map(x => str(x, 64)).slice(0, 500);
  if(e.rates && typeof e.rates==="object") for(const k in o.rates) if(k in e.rates) o.rates[k] = k==="taxOn" ? !!e.rates[k] : num(e.rates[k]);
  if(e.prices && typeof e.prices==="object"){
    if(Array.isArray(e.prices.retailers)) o.prices.retailers = e.prices.retailers.map(x => str(x, 60)).slice(0, 12);
    if(Array.isArray(e.prices.results)) o.prices.results = e.prices.results.slice(0, 300).map(cleanPrice);
    if(Array.isArray(e.prices.sources)) o.prices.sources = e.prices.sources.slice(0, 100).map(s => ({url:safeUrl(s && s.url), title:str(s && s.title, 200)})).filter(s => s.url);
    o.prices.at = str(e.prices.at, 40);
  }
  o.co = cleanCo(e.co);
  if(e.permits && typeof e.permits==="object") o.permits = cleanPermits(e.permits);
  if(e.proposal && typeof e.proposal==="object") for(const k in o.proposal) if(k in e.proposal) o.proposal[k] = typeof o.proposal[k]==="number" ? num(e.proposal[k]) : str(e.proposal[k], 20000);
  return o;
}
// only http(s) links are ever shown
function safeUrl(u){ try{ const x = new URL(String(u||"")); return /^https?:$/.test(x.protocol) ? x.href : ""; }catch{ return ""; } }
const link = (u, t) => { const s = safeUrl(u); return s ? '<a href="'+esc(s)+'" target="_blank" rel="noopener noreferrer">'+esc(t || hostOf(s))+'</a>' : esc(t || ""); };
function hostOf(u){ try{ return new URL(u).hostname.replace(/^www\./, ""); }catch{ return u; } }
function cleanPrice(p){
  p = p || {};
  const s = (v, n) => String(v==null ? "" : v).slice(0, n||300);
  return {line_id:s(p.line_id, 40), retailer:s(p.retailer, 80), product:s(p.product, 300), url:safeUrl(p.url), price:num(p.price), price_unit:s(p.price_unit, 60),
    pack_size:Math.max(0, num(p.pack_size)), pack_unit:s(p.pack_unit, 20), store:s(p.store, 200), checked:s(p.checked, 40), note:s(p.note, 400)};
}
function cleanPermits(p){
  const s = (v, n) => String(v==null ? "" : v).slice(0, n||1500);
  const arr = (a, f) => Array.isArray(a) ? a.slice(0, 60).map(f) : [];
  const d = p.department || {};
  return {jurisdiction:s(p.jurisdiction, 300), at:s(p.at, 40),
    department:{name:s(d.name, 200), phone:s(d.phone, 60), address:s(d.address, 300), url:safeUrl(d.url), portal:safeUrl(d.portal)},
    permits:arr(p.permits, x => ({name:s(x && x.name, 200), needed:["required","likely","maybe","not needed"].includes(x && x.needed) ? x.needed : "maybe", why:s(x && x.why), fee:s(x && x.fee, 300), url:safeUrl(x && x.url), notes:s(x && x.notes)})),
    licensing:arr(p.licensing, x => ({name:s(x && x.name, 200), notes:s(x && x.notes), url:safeUrl(x && x.url)})),
    records:{how:s(p.records && p.records.how), url:safeUrl(p.records && p.records.url),
      found:arr(p.records && p.records.found, x => ({number:s(x && x.number, 60), type:s(x && x.type, 120), status:s(x && x.status, 60), date:s(x && x.date, 40), desc:s(x && x.desc, 400)}))},
    inspections:arr(p.inspections, x => s(x, 400)), timeline:s(p.timeline, 600), notes:arr(p.notes, x => s(x, 600)),
    sources:arr(p.sources, x => ({url:safeUrl(x && x.url), title:s(x && x.title, 200)})).filter(x => x.url)};
}
function saveRates(){ lsSet(LS.rates, EST.rates); }
function changed(){
  usedNos();
  window.__changeSoon = true;   // the cloud copy follows within seconds
  if(typeof scheduleAutosave==="function") scheduleAutosave(); else window.__isDirty = true;
}
// the project file carries the estimate; opening or starting a project brings its own
if(typeof serializeProject==="function"){
  const orig = serializeProject;
  serializeProject = function(){ const p = orig.apply(this, arguments); p.estimate = EST; return p; };
}
if(typeof applyProject==="function"){
  const orig = applyProject;
  applyProject = function(data){ const e = data && data.estimate; const r = orig.apply(this, arguments); EST = cleanEst(e); adoptCo(); if(alone() && hasWork()) openPanel("prop"); else if(panelOpen()) renderTab(); return r; };
}
if(typeof resetProject==="function"){
  const orig = resetProject;
  resetProject = function(){ const r = orig.apply(this, arguments); EST = freshEst(); if(panelOpen()) renderTab(); if(pendingStart){ const f = pendingStart; pendingStart = null; f(); } return r; };
}
// the last session restored from this browser also carries it
try{
  const AS = typeof AS_KEY!=="undefined" ? AS_KEY : null;
  if(AS && typeof storeGet==="function"){ const s = storeGet(AS); if(s){ const d = JSON.parse(s); if(d && d.estimate){ EST = cleanEst(d.estimate); adoptCo(); } } }
}catch{}

// ======================= quantities from the takeoff =======================
const MEAS = {sf:["SF", "Area (SF)"], sy:["SY", "Area (SY)"], acre:["AC", "Area (acres)"], lf:["LF", "Length (LF)"], perim:["LF", "Perimeter (LF)"], ea:["EA", "Count (EA)"], cy:["CY", "Volume (CY)"]};
function catFamily(id){ const ids = new Set([id]); for(const c of categories) if(c.parent===id) ids.add(c.id); return ids; }
function catSums(id){
  const ids = catFamily(id), s = {area:0, line:0, count:0, perim:0};
  for(const m of measurements){
    if(!ids.has(m.cat)) continue;
    const v = measureValue(m); if(v==null) continue;
    s[m.type] += v;
    if(m.type==="area"){ const p = measurePerim(m); if(p!=null) s.perim += m.sub ? 0 : p; }
  }
  return s;
}
function takeoffQty(catId, meas){
  const c = catOf(catId); if(!c) return null;
  const s = catSums(catId);
  if(meas==="sf") return s.area;
  if(meas==="sy") return s.area/9;
  if(meas==="acre") return s.area/43560;
  if(meas==="lf") return s.line;
  if(meas==="perim") return s.perim;
  if(meas==="ea") return s.count;
  if(meas==="cy"){ const cy = typeof catCY==="function" ? catCY(c, s.area) : null; return cy ? cy.base : (c.depth>0 ? s.area*c.depth/12/27 : 0); }
  return null;
}
function bestMeas(catId){
  const s = catSums(catId), c = catOf(catId);
  if(c && c.depth>0 && s.area) return "cy";
  if(s.area) return "sf"; if(s.line) return "lf"; if(s.count) return "ea"; return "sf";
}
function lineQty(l){
  const base = l.cat && l.meas ? takeoffQty(l.cat, l.meas) : null;
  const q = base==null ? l.qty : base*(l.factor==null ? 1 : l.factor);
  return q*(1 + (l.waste||0)/100);
}
function lineUnit(l){ return l.unit || (l.meas && MEAS[l.meas] ? MEAS[l.meas][0] : "EA"); }
function lineCost(l, R){
  const q = lineQty(l), rate = (R || EST.rates).labor;
  const mat = q*l.mat, lab = q*l.hrs*rate, eq = q*l.equip, sub = q*l.sub;
  return {q, mat, lab, eq, sub, hrs:q*l.hrs, total:mat+lab+eq+sub};
}
function totals(){
  const R = EST.rates, t = {mat:0, taxable:0, lab:0, eq:0, sub:0, hrs:0, groups:new Map()};
  for(const l of EST.lines){
    const c = lineCost(l, R);
    t.mat += c.mat; if(l.tax!==false) t.taxable += c.mat; t.lab += c.lab; t.eq += c.eq; t.sub += c.sub; t.hrs += c.hrs;
    const g = l.group || "General"; t.groups.set(g, (t.groups.get(g)||0) + c.total + (R.taxOn && l.tax!==false ? c.mat*R.tax/100 : 0));
  }
  t.tax = R.taxOn ? t.taxable*R.tax/100 : 0;
  t.direct = t.mat + t.tax + t.lab + t.eq + t.sub;
  t.cont = t.direct*R.contingency/100;
  t.oh = (t.direct + t.cont)*R.overhead/100;
  t.cost = t.direct + t.cont + t.oh;
  t.calc = t.direct ? t.cost*(1+R.markup/100)/t.direct : 0;   // what one dollar of direct cost sells for
  t.gprice = new Map(); t.price = 0;
  for(const [g, v] of t.groups){ const w = workOf(g), p = w && w.price!=null ? (w.by==="total" ? w.price : w.price*workQty(g).q) : v*t.calc, c = Math.round((p+1e-9)*100)/100; t.gprice.set(g, c); t.price = Math.round((t.price+c)*100)/100; }
  t.profit = t.price - t.cost;
  t.margin = t.price ? t.profit/t.price*100 : 0;
  t.days = R.crew>0 && R.hrsDay>0 ? t.hrs/(R.crew*R.hrsDay) : 0;
  return t;
}
// ---- works: the rows of the Price screen (a work = the estimate lines that share a group) ----
function workOf(g){ return EST.works.find(w => w.g===g) || null; }
function needWork(g){ let w = workOf(g); if(!w){ const l = EST.lines.find(x => (x.group || "General")===g && x.cat); w = {g, key:"", cat:l ? l.cat : "", qty:0, unit:"", price:null, by:"unit"}; EST.works.push(w); } return w; }
const linesOf = g => EST.lines.filter(l => (l.group || "General")===g);
// how much of it there is, in the unit people price it by: SF of an area, LF of a line, each — or one job
function workQty(g){
  const w = workOf(g), ls = linesOf(g), l = ls.find(x => x.cat && catOf(x.cat));
  if(l){
    const T = w && w.key ? TEMPLATES[w.key] : null, s = catSums(l.cat);
    const meas = T && FROM_MEAS[T.from] ? FROM_MEAS[T.from] : s.area ? "sf" : s.line ? "lf" : s.count ? "ea" : (l.meas==="lf" || l.meas==="perim" ? "lf" : l.meas==="ea" ? "ea" : "sf");
    return {q:takeoffQty(l.cat, meas) || 0, unit:MEAS[meas][0], linked:true, cat:l.cat};
  }
  if(w && w.cat && !catOf(w.cat)){ const T = w.key ? TEMPLATES[w.key] : null; return {q:0, unit:MEAS[T && FROM_MEAS[T.from] || "sf"][0], linked:true, gone:true, cat:""}; }   // its category was deleted from the plan
  if(w && w.unit && w.unit!=="job") return {q:w.qty, unit:w.unit, linked:false};
  return {q:1, unit:"job", linked:false};
}
function takeoffSummary(){
  return orderedCats().map(c => {
    const s = catSums(c.id), parts = [];
    if(s.area) parts.push(nfmt(s.area, 0)+" SF (perimeter "+nfmt(s.perim, 0)+" LF)");
    if(s.line) parts.push(nfmt(s.line, 1)+" LF");
    if(s.count) parts.push(s.count+" EA");
    if(c.depth>0) parts.push("depth "+c.depth+" in");
    const ex = typeof estText==="function" ? estText(c, {area:s.area, line:s.line, count:s.count}) : "";
    return {id:c.id, name:catLabel(c), qty:parts.join(", ") || "no measurements yet", notes:(c.notes||"").slice(0, 300), materials:ex};
  });
}

// ======================= ✨ AI takeoff =======================
const FIT = {edge:1600, tokens:4784};   // big enough to read labels, small enough to send quickly
function fitScale(w, h){
  const fits = (W, H) => Math.ceil(W/28)*28 <= FIT.edge && Math.ceil(H/28)*28 <= FIT.edge && Math.ceil(W/28)*Math.ceil(H/28) <= FIT.tokens;
  let s = Math.min(FIT.edge/w, FIT.edge/h, Math.sqrt(FIT.tokens*784/(w*h)));
  while(s > 0.01 && !fits(Math.round(w*s), Math.round(h*s))) s *= 0.99;
  return s;
}
async function renderRegion(page, docId, x0, y0, w, h){
  const s = fitScale(w, h), W = Math.round(w*s), H = Math.round(h*s);
  const vp = page.getViewport({scale:s, offsetX:-x0*s, offsetY:-y0*s});
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H);
  const opt = {canvasContext:cx, viewport:vp};
  if(typeof ocFor==="function") opt.optionalContentConfigPromise = ocFor(docId);
  await page.render(opt).promise;
  return {s, x0, y0, W, H, data:c.toDataURL("image/jpeg", 0.86).split(",")[1]};
}
async function sheetForAI(detail){
  const st = await ensureDoc(curDocId), page = await st.pdf.getPage(pageNum);
  const vp1 = page.getViewport({scale:1}), PW = vp1.width, PH = vp1.height;
  const imgs = [await renderRegion(page, curDocId, 0, 0, PW, PH)];
  if(detail==="high"){   // four overlapping close-ups
    const ow = PW*0.55, oh = PH*0.55;
    for(const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) imgs.push(await renderRegion(page, curDocId, fx*(PW-ow), fy*(PH-oh), ow, oh));
  }
  // the words printed on the sheet, with where they sit on image 1 (so names, dimensions and notes are read exactly)
  let words = "";
  const wordsPdf = [];
  try{
    const tc = await page.getTextContent(), out = [];
    for(const it of tc.items){
      const str = (typeof unspace==="function" ? unspace(it.str) : it.str).trim(); if(!str) continue;
      const [x, y] = vp1.convertToViewportPoint(it.transform[4], it.transform[5]);
      out.push(Math.round(x*imgs[0].s)+","+Math.round(y*imgs[0].s)+" "+str);
      const h = Math.abs(it.height || it.transform[3] || 0);
      wordsPdf.push({t:str.toLowerCase(), x:x + (it.width || 0)/2, y:y - h/2});
      if(out.length >= 2500) break;
    }
    words = out.join("\n").slice(0, 90000);
  }catch{}
  return {imgs, words, wordsPdf, PW, PH, doc:curDocId, page:pageNum};
}
const TRADES = {
  landscape: "Landscaping and hardscape: lawn/sod/seed areas, planting beds and mulch, trees, shrubs and perennials by size, edging, pavers, walls, steps, fences, irrigation, lighting, drainage, site furnishings.",
  site: "Site work and paving: asphalt and concrete paving, curbs, sidewalks, striping, parking stalls, signs, catch basins and drainage pipe, utilities, fences, grading and erosion control.",
  building: "General construction (building plans): rooms/floor areas by finish, walls by type, doors, windows, plumbing fixtures, electrical devices and light fixtures, ceilings.",
  roofing: "Roofing and exterior: roof areas by type, ridges, valleys, eaves and rakes, gutters and downspouts, flashing, skylights and penetrations, siding areas.",
  all: "Everything an estimator would price on this sheet.",
};
const TAKEOFF_SYSTEM = `You are a senior construction estimator doing a quantity takeoff from one plan sheet. You are given the sheet as image 1, sometimes close-ups as further images, and the words printed on the sheet with their pixel position on image 1.

Find what must be measured and priced, grouped the way an estimator would set up takeoff categories (one item per category, e.g. "Sod", "Mulch beds 3in", "Concrete walk 4in", "Shrubs - 3 gal", "Trees - 2.5in cal", "Aluminum edging"). Use the plan's legend, schedules, keynotes and labels for names and specs. Only include things this sheet shows; skip title blocks, notes-only items and things labelled existing-to-remain unless asked.

Answer with plain lines only, fields separated by " | ", nothing before or after:
SHEET | title | discipline | drawing scale exactly as written (e.g. 1" = 20' or 1/8" = 1'-0"), empty if none is written
SUMMARY | one sentence
NOTE | an assumption (at most 3 of these lines)
ITEM | kind | category | description of at most 10 words | spec | quantity written on the plan (0 if none) | its unit | high, medium or low | places | paths

One ITEM line per category, at most 14, never the same category twice. Points are x,y in whole pixels of image 1.
- kind area: in places, one point per separate space, on open paper well inside it (not on a line, hatch, text or symbol), followed by the words of the label printed inside that space in quotes, copied from the word list; separate places with ;. In paths, the corners of each space in order (at most 12 corners), separated by spaces, one path per space in the same order, separated by ;.
- kind line: places stays empty. In paths, the points along each run (fence, edging, curb, wall, pipe), separate runs with ;.
- kind count: in places, one point at the centre of each symbol, separated by ;. paths stays empty.
If a close-up shows a spot much more clearly, write 2:x,y for a point in the pixels of image 2, 3:x,y for image 3 and so on.
Confidence is high when the item is clearly drawn and labelled.

Example:
SHEET | Planting plan | landscape | 1" = 10'
SUMMARY | Front yard with a new lawn and a planting bed.
ITEM | area | Sod | New lawn in the front yard | | 0 | | high | 420,310 "LAWN"; 700,520 | 300,200 560,200 560,420 300,420; 640,480 760,480 760,560 640,560
ITEM | line | Steel edging | Edge of the bed | 4 in | 0 | | medium | | 300,420 560,420 560,500
ITEM | count | Shrubs - 3 gal | Boxwood along the front | 3 gal | 12 | EA | high | 310,440; 330,440; 350,440 |`;
// the AI's lines → {sheet, summary, assumptions, items}
function readTakeoffLines(text){
  const D = {sheet:{title:"", discipline:"", scale_text:""}, summary:"", assumptions:[], items:[]};
  const pts = t => [...String(t||"").matchAll(/(?:(\d+)\s*:\s*)?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/g)].map(m => ({image:+(m[1]||1), x:+m[2], y:+m[3], near_text:""}));
  for(const raw of String(text||"").split(/\r?\n/)){
    const f = raw.replace(/^[\s\-*`]+/, "").split("|").map(x => x.trim()), k = f[0].toUpperCase();
    if(k==="SHEET") D.sheet = {title:f[1]||"", discipline:f[2]||"", scale_text:f[3]||""};
    else if(k==="SUMMARY") D.summary = f[1]||"";
    else if(k==="NOTE"){ if(f[1]) D.assumptions.push(f[1]); }
    else if(k==="ITEM"){
      const kind = (f[1]||"").toLowerCase(); if(!/^(area|line|count)$/.test(kind) || !f[2]) continue;
      const places = (f[8]||"").split(";").map(t => { const q = t.match(/["“](.*)["”]/), p = pts(t.replace(/["“].*$/, ""))[0]; return p && Object.assign(p, {near_text:kind==="area" && q ? q[1].replace(/\\/g, "") : ""}); }).filter(Boolean);
      const paths = (f[9]||"").split(";").map(t => ({points:pts(t)})).filter(x => x.points.length > 1);
      const it = {category:f[2], kind, description:f[3]||"", spec:f[4]||"", written_qty:parseFloat((f[5]||"").replace(/,/g, ""))||0, written_unit:f[6]||"", confidence:/^(high|medium|low)$/i.test(f[7]||"") ? f[7].toLowerCase() : "medium", locations:kind==="line" ? [] : places, paths:kind==="count" ? [] : paths};
      if(it.locations.length || it.paths.length || it.written_qty) D.items.push(it);
    }
  }
  if(!D.items.length && !D.sheet.title && !D.summary) throw new Error("The AI's answer couldn't be read — try again.");
  return D;
}
let aiLast = null;
function aiModalHTML(){
  return `<div class="eModal" role="dialog" aria-label="AI takeoff">
  <h3>✨ AI takeoff <span class="eChip">beta</span></h3>
  <p class="eD">The built-in AI reads the sheet on screen — its drawing, legend, schedules and labels — and starts the takeoff: categories with specs, every space, run and symbol it finds, and the scale. You check the list before anything is added; added items are normal measurements you can edit.</p>
  <div id="aiForm">
    <div class="frow2"><label>Trade</label><select id="aiTrade">
      <option value="landscape">Landscaping & hardscape</option><option value="site">Site work & paving</option>
      <option value="building">General construction (building)</option><option value="roofing">Roofing & exterior</option><option value="all">Everything on the sheet</option></select></div>
    <div class="frow2"><label>Focus (optional)</label><input id="aiFocus" placeholder="e.g. only new planting and pavers; skip existing trees"></div>
    <div class="frow2"><label>Detail</label><select id="aiDetail"><option value="std">Standard — whole sheet (faster)</option><option value="high">High — whole sheet + 4 close-ups (small text, busy sheets)</option></select></div>
    <div class="eNote" id="aiWhere"></div>
    <p class="eD" id="aiStatus" style="margin:6px 0 0"></p>
  </div>
  <div class="eBusy" id="aiBusy"></div>
  <div class="eErr" id="aiErr" hidden></div>
  <div id="aiResult"></div>
  <div class="actions" id="aiActs">
    <button class="btn" id="aiClose">Close</button>
    <button class="btn" id="aiAll" title="Takeoff, estimate and proposal in one go">✨ Do it all (estimate + proposal too)</button>
    <button class="btn primary" id="aiGo">✨ Read this sheet</button>
  </div></div>`;
}
function ensureAiModal(){
  let b = $("aiBack"); if(b) return b;
  b = document.createElement("div"); b.className = "eBack"; b.id = "aiBack"; b.innerHTML = aiModalHTML();
  document.body.appendChild(b);
  b.addEventListener("mousedown", e => { if(e.target===b) closeAi(); });
  $("aiClose").onclick = closeAi;
  $("aiGo").onclick = runAiTakeoff;
  $("aiAll").onclick = () => { closeAi(); openPanel("tk"); };
  return b;
}
function closeAi(){ const b = $("aiBack"); if(b) b.classList.remove("open"); }
function openAi(){
  const b = ensureAiModal();
  syncAiStatus();
  $("aiTrade").value = lsGet(LS.trade, "landscape");
  const ok = !!pdfDoc && mode==="pdf";
  $("aiWhere").innerHTML = ok ? "Sheet: <b>"+esc(docMeta(curDocId) ? docMeta(curDocId).name : pdfName)+"</b> · page "+pageNum+" of "+pageCount+
    (getFPU()==null ? " · <b>scale not set</b> — the AI will read it from the sheet if it's written there" : "") : "Open a plan (Plan view) to read a sheet with AI.";
  $("aiGo").disabled = !ok || !aiOn();
  if(!aiOn()) $("aiWhere").innerHTML = "ℹ️ The AI that reads plans isn't switched on yet. Measure by hand for now — 💲 Estimate builds the estimate and the proposal from your takeoff.";
  if(aiLast && aiLast.doc===curDocId && aiLast.page===pageNum) showAiResult(aiLast); else { $("aiResult").innerHTML = ""; $("aiGo").textContent = "✨ Read this sheet"; }
  $("aiErr").hidden = true;
  b.classList.add("open");
}
// the sheet on screen → what the AI found on it (nothing is added yet)
async function readSheet(trade, focus, detail){
  const sh = await sheetForAI(detail);
  const content = [];
  sh.imgs.forEach((im, i) => {
    content.push({type:"text", text: i===0 ? "Image 1: the whole sheet, "+im.W+"×"+im.H+" px." :
      "Image "+(i+1)+": close-up, "+im.W+"×"+im.H+" px, covering image-1 pixels x "+Math.round(im.x0*sh.imgs[0].s)+"–"+Math.round((im.x0+im.W/im.s)*sh.imgs[0].s)+
      ", y "+Math.round(im.y0*sh.imgs[0].s)+"–"+Math.round((im.y0+im.H/im.s)*sh.imgs[0].s)+"."});
    content.push({type:"image", media_type:"image/jpeg", data:im.data});
  });
  content.push({type:"text", text:"Words printed on the sheet (x,y on image 1, then the text):\n"+(sh.words || "(none — this may be a scanned sheet)")});
  content.push({type:"text", text:"Trade: "+TRADES[trade]+(focus ? "\nFocus from the estimator: "+focus : "")+"\nDo the takeoff for this sheet."});
  const r = await askAI({system:TAKEOFF_SYSTEM, content, maxTokens:5000});
  const data = readTakeoffLines(r.text);
  return {doc:sh.doc, page:sh.page, imgs:sh.imgs.map(im => ({s:im.s, x0:im.x0, y0:im.y0, W:im.W, H:im.H})), data, trade, words:sh.wordsPdf || []};
}
async function runAiTakeoff(){
  const err = $("aiErr"); err.hidden = true;
  if(!pdfDoc || mode!=="pdf"){ err.textContent = "Open a plan first."; err.hidden = false; return; }
  const go = $("aiGo"); go.disabled = true;
  const stop = busy($("aiBusy"), "Reading the sheet — usually under 2 minutes");
  try{
    aiLast = await readSheet($("aiTrade").value, $("aiFocus").value.trim(), $("aiDetail").value);
    lsSet(LS.trade, $("aiTrade").value);
    showAiResult(aiLast);
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; }
  finally{ stop(); go.disabled = false; }
}
function aiScaleFound(d){
  if(typeof scalesInText!=="function") return null;
  const s = scalesInText(String(d.sheet && d.sheet.scale_text || ""));
  return s.length ? s[0] : null;
}
// the number of items the plan's own words or schedule give for a count (0 = none written, or it's not a number of items)
const planCountOf = it => it.kind==="count" && it.written_qty > 0 && (!String(it.written_unit||"").trim() || unitCode(it.written_unit)==="EA") ? Math.round(it.written_qty) : 0;
const countOff = it => { const n = planCountOf(it); return n > 0 && (it.locations||[]).length !== n; };
// counts whose marks don't add up to the plan's number, for each sheet the AI read. It's kept on the category, so counting again by hand settles it.
function countMismatches(){
  const out = [];
  for(const c of categories){
    if(!c.planCount || typeof c.planCount!=="object") continue;
    for(const k of Object.keys(c.planCount)){
      const plan = Math.round(num(c.planCount[k])), i = k.lastIndexOf(":"), doc = k.slice(0, i), page = parseInt(k.slice(i+1), 10);
      if(!(plan > 0) || !(page > 0) || !docMeta(doc)) continue;
      const marked = measurements.reduce((n, m) => n + (m.type==="count" && m.src==="pdf" && !m.sub && m.cat===c.id && m.doc===doc && m.page===page ? m.pts.length : 0), 0);
      if(marked!==plan) out.push({c, k, doc, page, plan, marked});
    }
  }
  return out;
}
function mismatchNote(){
  const off = countMismatches(); if(!off.length) return "";
  return '<div class="pNote warn" id="pCounts"><b>'+(off.length===1 ? "This count doesn't match the plan" : off.length+" counts don't match the plan")+'</b> — the price uses the items marked, so fix the marks first.'+
    off.slice(0, 8).map((x, i) => '<div class="pCount"><span><b data-nt>'+esc(x.c.name)+'</b>: '+x.marked+' marked, the plan says <b>'+x.plan+'</b> <small data-nt>'+esc((docMeta(x.doc).name||"").replace(/\.pdf$/i, ""))+" · page "+x.page+'</small></span><button class="btn" data-cshow="'+i+'">Show on the plan</button><button class="btn" data-cok="'+i+'">'+x.marked+' is right</button></div>').join("")+
    (off.length > 8 ? '<small>…and '+(off.length-8)+' more</small>' : "")+'</div>';
}
function wireMismatch(){
  const off = countMismatches(), box = $("pCounts"); if(!box) return;
  box.onclick = async e => {
    const b = e.target.closest("button"); if(!b) return;
    const x = off[+(b.dataset.cshow || b.dataset.cok || 0)]; if(!x) return;
    if(b.dataset.cok!=null){ delete x.c.planCount[x.k]; changed(); renderTab(); return; }
    closePanel(); await showDoc(x.doc, x.page, {focus:true});
    if(typeof setActiveCat==="function"){ setActiveCat(x.c.id); refreshCatSelect(); refreshAll(); }
    say(x.c.name+": "+x.marked+" marked, the plan says "+x.plan+" — add or delete marks until they match", 9000);
  };
}
function showAiResult(L){
  const d = L.data, items = Array.isArray(d.items) ? d.items : [], sc = aiScaleFound(d);
  const icon = {area:"▰", line:"╱", count:"●"};
  const geom = it => it.kind==="line" ? (it.paths||[]).length+" run"+((it.paths||[]).length===1?"":"s")
    : (it.locations||[]).length+" "+(it.kind==="area" ? "space" : "item")+((it.locations||[]).length===1?"":"s");
  let h = '<div class="eCard" style="margin-top:10px"><h3>'+esc((d.sheet && d.sheet.title) || "Sheet")+(d.sheet && d.sheet.discipline ? ' <span class="eChip">'+esc(d.sheet.discipline)+'</span>' : '')+'</h3>'+
    (d.summary ? '<p class="eD">'+esc(d.summary)+'</p>' : '');
  if(sc && getFPU()==null) h += '<label class="eRow" style="margin-bottom:8px"><input type="checkbox" id="aiScale" checked> Set the scale to <b>'+esc(sc.label)+'</b> (written on the sheet)</label>';
  else if(sc) h += '<p class="eD">Scale written on the sheet: <b>'+esc(sc.label)+'</b> (yours is already set).</p>';
  else if(getFPU()==null) h += '<p class="eErr">No scale found on the sheet — set the scale before adding, or areas and lengths will show no size.</p>';
  const off = items.filter(countOff).length;
  if(off) h += '<div class="pNote warn" id="aiOff"><b>'+(off===1 ? "1 count doesn't match the plan" : off+" counts don't match the plan")+'</b> — look for the red words below. After you add them, fix the marks on the plan: the price uses the items marked.</div>';
  h += '<div class="eRow" style="margin-bottom:6px"><button class="btn" id="aiAllOn">All</button><button class="btn" id="aiAllOff">None</button><span class="eD" style="margin:0">'+items.length+' categories found</span></div><div class="eList">';
  items.forEach((it, i) => {
    h += '<div class="eItem"><input type="checkbox" data-ai="'+i+'" checked style="margin-top:6px">'+
      '<div><input class="cat" data-ainame="'+i+'" value="'+esc(it.category)+'"><div class="meta">'+icon[it.kind]+' '+esc(it.kind)+' · '+esc(geom(it))+
      (it.written_qty ? ' · on plan: <b>'+esc(nfmt(it.written_qty, 2)+" "+(it.written_unit||""))+'</b>' : '')+
      (countOff(it) ? '<div class="aiBad">⚠️ The AI marked '+(it.locations||[]).length+', the plan says '+planCountOf(it)+'</div>' : '')+
      (it.description ? '<br>'+esc(it.description) : '')+(it.spec ? '<br><i>'+esc(it.spec)+'</i>' : '')+'</div></div>'+
      (countOff(it) ? '<span class="eChip req">check the count</span></div>' : '<span class="eChip '+(it.confidence==="high" ? "hi" : it.confidence==="low" ? "lo" : "")+'">'+esc(it.confidence)+'</span></div>');
  });
  h += '</div>';
  if(Array.isArray(d.assumptions) && d.assumptions.length) h += '<div class="eNote"><b>Assumptions</b><br>'+d.assumptions.map(esc).join("<br>")+'</div>';
  h += '<p class="eD">Spaces are traced with Smart area from the point the AI gave (or its outline when that fails). Check each one — AI can miss or misplace things.</p></div>';
  $("aiResult").innerHTML = h;
  $("aiAllOn").onclick = () => document.querySelectorAll("[data-ai]").forEach(c => c.checked = true);
  $("aiAllOff").onclick = () => document.querySelectorAll("[data-ai]").forEach(c => c.checked = false);
  const go = $("aiGo"); go.textContent = "➕ Add selected to takeoff"; go.onclick = () => applyAi(L);
  const again = $("aiAgain") || Object.assign(document.createElement("button"), {className:"btn", id:"aiAgain", textContent:"↻ Read again"});
  again.onclick = () => { aiLast = null; $("aiResult").innerHTML = ""; go.textContent = "✨ Read this sheet"; go.onclick = runAiTakeoff; again.remove(); };
  if(!$("aiAgain")) $("aiActs").insertBefore(again, go);
}
// a point the AI gave → the plan's own units
function toPlan(L, p){
  const im = L.imgs[(p.image|0)-1] || L.imgs[0];
  const x = Math.max(0, Math.min(im.W, +p.x||0)), y = Math.max(0, Math.min(im.H, +p.y||0));
  return {x: im.x0 + x/im.s, y: im.y0 + y/im.s};
}
function findOrMakeCat(name, spec){
  const n = String(name||"AI item").trim().slice(0, 120) || "AI item";
  let c = categories.find(x => x.name.toLowerCase()===n.toLowerCase());
  if(!c){
    c = {id:"c"+(nextCatId++), name:n, color:PALETTE[categories.length % PALETTE.length], ai:true};
    if(spec) c.notes = String(spec).slice(0, 2000);
    categories.push(c);
  }
  return c;
}
async function applyAi(L){
  const items = L.data.items || [], picked = [];
  document.querySelectorAll("[data-ai]").forEach(cb => { if(cb.checked){ const i = +cb.dataset.ai, it = items[i]; if(it){ const nm = document.querySelector('[data-ainame="'+i+'"]'); picked.push(Object.assign({}, it, {category: nm && nm.value.trim() ? nm.value.trim() : it.category})); } } });
  if(!picked.length && !$("aiScale")){ say("Tick at least one item"); return; }
  const go = $("aiGo"); go.disabled = true;
  const stop = busy($("aiBusy"), "Adding to the takeoff");
  try{
    const n = await addAiItems(L, picked, !!($("aiScale") && $("aiScale").checked));
    if(!n) return;
    closeAi();
    say(addedText(n)+(n.off ? " · ⚠️ "+(n.off===1 ? "1 count doesn't" : n.off+" counts don't")+" match the plan" : "")+" — check them; ⌘Z takes it all back", 9000);
  }finally{ stop(); go.disabled = false; }
}
function addedText(n){
  return "✨ Added "+([n.area && n.area+" area"+(n.area>1?"s":"")+(n.traced ? " ("+n.traced+" traced on the plan)" : ""), n.line && n.line+" line"+(n.line>1?"s":""), n.count && n.count+" count"+(n.count>1?"s":"")].filter(Boolean).join(", ") || "nothing")+
    (n.fail ? " · "+n.fail+" space"+(n.fail>1?"s":"")+" couldn't be traced" : "");
}
// the items the AI found → normal measurements on the sheet it read
// where a label the AI named is printed on the sheet (pdf units), so a space can be traced from its own label
function labelAt(L, text){
  const t = String(text||"").trim().toLowerCase(); if(!t || !L.words || !L.words.length) return null;
  const w = L.words.find(w => w.t===t) || L.words.find(w => w.t.includes(t) || (w.t.length > 2 && t.includes(w.t)));
  return w ? {x:w.x, y:w.y} : null;
}
async function addAiItems(L, picked, setScale){
  if(!pdfDoc || mode!=="pdf"){ say("Open the plan first"); return null; }
  if(curDocId!==L.doc || pageNum!==L.page){
    if(typeof showDoc==="function"){ await showDoc(L.doc, L.page, {focus:true}); await new Promise(r => setTimeout(r, 900)); }
    if(curDocId!==L.doc || pageNum!==L.page){ say("Go back to the sheet the AI read (page "+L.page+") to add its items"); return null; }
  }
  await new Promise(r => setTimeout(r, 30));
  const keepCat = activeCatId, keepCut = typeof smartCut!=="undefined" ? smartCut : false;
  const planned = new Map(), pageKey = L.doc+":"+L.page;   // what the plan's own words say, per category
  let nArea = 0, nTraced = 0, nLine = 0, nCount = 0, nFail = 0;
  try{
    pushHistory();
    const sc = setScale && getFPU()==null ? aiScaleFound(L.data) : null;
    if(sc){ ftPerUnit[PK()] = sc.ratio/12/72; scaleLabels[PK()] = sc.label; docScale[curDocId] = {fpu:sc.ratio/12/72, label:sc.label}; scaleLabel = sc.label; }
    try{ smartCut = false; }catch{}
    const add = (c, type, pts) => {
      const m = {id:nextId++, src:"pdf", type, pts, color:c.color, cat:c.id, name:c.name+" "+(measurements.filter(x => x.cat===c.id).length+1), page:pageNum, doc:curDocId, ai:true};
      measurements.push(m); return m;
    };
    for(const it of picked){
      const c = findOrMakeCat(it.category, [it.description, it.spec].filter(Boolean).join(" — "));
      activeCatId = c.id;
      if(it.kind==="count"){
        const pts = (it.locations||[]).map(p => toPlan(L, p));
        if(pts.length){ add(c, "count", pts); nCount += pts.length; }
        const n = planCountOf(it); if(n) planned.set(c, (planned.get(c)||0) + n);
      } else if(it.kind==="line"){
        for(const path of it.paths||[]){
          const pts = (path.points||[]).map(p => toPlan(L, p));
          if(pts.length >= 2){ const m = add(c, "line", pts); m.arcs = pts.slice(1).map(() => 0); nLine++; }
        }
      } else {   // areas: Smart area from the AI's point inside each space, its outline otherwise
        const locs = it.locations||[], paths = it.paths||[], n = Math.max(locs.length, paths.length);
        for(let i=0; i<n; i++){
          let ok = false;
          if(locs[i] && typeof smartArea==="function"){
            const before = measurements.length, seeds = [toPlan(L, locs[i])], lab = labelAt(L, locs[i].near_text);
            if(lab) seeds.push(lab);
            const ring = (p, rr) => Array.from({length:10}, (_, k) => ({x:p.x + rr*Math.cos(k*Math.PI/5), y:p.y + rr*Math.sin(k*Math.PI/5)}));
            seed: for(const p of seeds) for(const stroke of [[p, {x:p.x+0.5, y:p.y+0.5}], ring(p, 3), ring(p, 7), ring(p, 14)]){
              try{ smartArea(stroke, true); }catch(e){ console.warn("AI smart area", e); }
              if(measurements.length > before){ ok = true; nTraced++; break seed; }
            }
            if(ok){ const m = measurements[measurements.length-1]; m.ai = true; m.cat = c.id; m.color = c.color; }
          }
          if(!ok && paths[i]){
            const pts = (paths[i].points||[]).map(q => toPlan(L, q));
            if(pts.length >= 3 && !(typeof outlineCrosses==="function" && outlineCrosses(pts, null, true))){ const m = add(c, "area", pts); m.arcs = pts.map(() => 0); ok = true; }
          }
          if(ok) nArea++; else nFail++;
        }
      }
    }
    for(const [c, n] of planned) c.planCount = Object.assign({}, c.planCount, {[pageKey]:n});
  }finally{
    try{ smartCut = keepCut; }catch{}
    activeCatId = !keepCat || categories.some(c => c.id===keepCat) ? keepCat : "";
    if(typeof scaleHintCheck==="function") try{ scaleHintCheck(); }catch{}
    refreshCatSelect(); refreshAll(); changed();
  }
  return {area:nArea, traced:nTraced, line:nLine, count:nCount, fail:nFail, off:countMismatches().filter(x => x.k===pageKey && planned.has(x.c)).length};
}

// ======================= 💲 Estimate panel =======================
let tab = "";
const panelOpen = () => !!($("estPanel") && $("estPanel").classList.contains("open"));
function ensurePanel(){
  let p = $("estPanel"); if(p) return p;
  p = document.createElement("div"); p.id = "estPanel";
  p.innerHTML = '<div class="eBody"><div class="eWrap" id="eMain"></div></div>';
  document.body.appendChild(p);
  document.addEventListener("keydown", e => { if(e.key==="Escape" && panelOpen() && !document.querySelector(".eBack.open, .modalBack.open") && !e.target.closest("input, textarea, select")) closePanel(); });
  return p;
}
function openPanel(t){ ensurePanel().classList.add("open"); tab = (t==="tk" ? "est" : t) || tab || "est"; renderTab(); }
function closePanel(){ const p = $("estPanel"); if(p) p.classList.remove("open"); syncShell(); if(typeof refreshAll==="function") refreshAll(); }
function syncShell(){   // which main tab is lit
  const cur = panelOpen() ? (tab==="prop" ? "prop" : "est") : "";
  if(cur) document.body.dataset.screen = cur; else delete document.body.dataset.screen;
  for(const [id, k] of [["tbEst", "est"], ["tbProp", "prop"]]) if($(id)) $(id).classList.toggle("on", cur===k);
}
function renderTab(){
  if(!$("estPanel")) return;
  syncShell();
  const old = $("eMain"), box = old.cloneNode(false); old.replaceWith(box);   // a fresh box each time, so buttons never answer twice
  ({est:renderEst, prices:renderPrices, permits:renderPermits, prop:renderProp}[tab] || renderEst)();
  if(tab==="prices" || tab==="permits") $("eMain").insertAdjacentHTML("afterbegin", '<div class="eRow" style="margin-bottom:12px"><button class="btn" data-go="est">← Back to the price</button></div>');
  $("eMain").querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
}
function go(t){ tab = t; renderTab(); $("estPanel").querySelector(".eBody").scrollTop = 0; }
// draw again after a change, keeping the place on the page and the box being typed in
let drawT = 0, pressing = false, drawAfter = false;
for(const [ev, on] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]]) window.addEventListener(ev, () => { pressing = on; if(!on && drawAfter){ drawAfter = false; setTimeout(redraw, 30); } }, true);
function redraw(){
  clearTimeout(drawT); if(pressing){ drawAfter = true; return; }
  drawT = setTimeout(() => {
    if(!panelOpen()) return;
    const b = $("estPanel").querySelector(".eBody"), y = b.scrollTop, a = document.activeElement, k = a && a.closest && a.closest("#eMain") && a.dataset ? a.dataset.k : "";
    renderTab(); b.scrollTop = y;
    if(k){ const n = $("eMain").querySelector('[data-k="'+CSS.escape(k)+'"]'); if(n){ n.focus({preventScroll:true}); if(n.select) n.select(); } }
  }, 0);
}
function updHdr(){}
const TRADE_NAMES = {landscape:"Landscaping & hardscape", site:"Site work & paving", building:"General construction (building)", roofing:"Roofing & exterior", all:"Everything on the sheet"};
function syncAiStatus(){
  const s = $("aiStatus"); if(s) s.textContent = aiOn() ? "✅ Built-in AI — nothing to set up" : "";
}
function jobCard(extra){
  const j = EST.job;
  return `<div class="eCard"><h3>📍 Job location</h3><div class="eGrid">
    <label>Property address<input data-job="address" value="${esc(j.address)}" placeholder="123 Main St"></label>
    <label>City<input data-job="city" value="${esc(j.city)}"></label>
    <label>State<input data-job="state" value="${esc(j.state)}" placeholder="NY" maxlength="20"></label>
    <label>Zip code<input data-job="zip" value="${esc(j.zip)}" inputmode="numeric" maxlength="10"></label></div>${extra||""}</div>`;
}
function wireJob(root){
  root.querySelectorAll("[data-job]").forEach(i => i.onchange = () => {
    EST.job[i.dataset.job] = i.value.trim(); lsSet(LS.job, {zip:EST.job.zip, city:EST.job.city, state:EST.job.state}); changed();
  });
}
function catOptions(sel){
  return '<option value="">Typed quantity</option>'+orderedCats().map(c => '<option value="'+esc(c.id)+'"'+(c.id===sel ? " selected" : "")+' data-nt>'+esc((isChildCat(c) ? "· " : "")+c.name)+'</option>').join("");
}
function measOptions(cat, sel){
  if(!cat) return "";
  return Object.entries(MEAS).map(([k, v]) => '<option value="'+k+'"'+(k===sel ? " selected" : "")+'>'+esc(v[1])+'</option>').join("");
}
// ======================= 💲 the simple estimate: work areas built from ready-made work templates =======================
// One template = one kind of work with everything it needs (materials, labor hours, equipment), with quantities that follow
// a takeoff category and starting prices you change once — your prices are remembered for every next estimate.
// from: area (SF) · perim (LF around areas) · line (LF) · count (EA) · job (1 per job). factor turns it into the item's unit.
const CY = inches => inches/12/27;   // SF × depth → CY
const TEMPLATES = {
  sod:    {icon:"🌱", name:"Sod lawn", from:"area", keys:["sod", "lawn", "turf", "grass", "cesped", "grama"], items:[
    {desc:"Sod", unit:"SF", waste:5, mat:0.55}, {desc:"Topsoil 2in", unit:"CY", factor:CY(2), waste:10, mat:40},
    {desc:"Prep, grade and lay sod (labor)", unit:"SF", hrs:0.015}, {desc:"Sod roller / skid steer", unit:"SF", equip:0.04}]},
  seed:   {icon:"🌾", name:"Seed lawn", from:"area", keys:["seed", "seeding", "hydroseed", "semilla"], items:[
    {desc:"Grass seed", unit:"LB", factor:0.005, mat:4}, {desc:"Starter fertilizer and straw", unit:"SF", mat:0.03},
    {desc:"Prep, seed and cover (labor)", unit:"SF", hrs:0.005}]},
  mulch:  {icon:"🪵", name:"Mulch beds", from:"area", keys:["mulch", "bed", "planting bed", "cama"], items:[
    {desc:"Mulch 3in", unit:"CY", factor:CY(3), waste:10, mat:40}, {desc:"Weed control / pre-emergent", unit:"SF", mat:0.02},
    {desc:"Spread mulch (labor)", unit:"CY", factor:CY(3), hrs:1}]},
  shrubs: {icon:"🌳", name:"Plant shrubs", from:"count", keys:["shrub", "perennial", "plant", "planting", "gal", "bush", "boxwood", "hydrangea", "arbusto", "planta"], items:[
    {desc:"Shrub 3 gal", unit:"EA", mat:35}, {desc:"Soil amendment", unit:"EA", mat:3}, {desc:"Dig and plant (labor)", unit:"EA", hrs:0.5}]},
  trees:  {icon:"🌲", name:"Plant trees", from:"count", keys:["tree", "cal", "caliper", "evergreen", "arborvitae", "arbol", "palma", "pino"], items:[
    {desc:"Tree 2.5in caliper", unit:"EA", mat:250}, {desc:"Stakes, ties and mulch ring", unit:"EA", mat:20}, {desc:"Dig and plant tree (labor)", unit:"EA", hrs:2.5},
    {desc:"Delivery / machine", unit:"EA", equip:40}]},
  pavers: {icon:"🧱", name:"Paver patio or walk", from:"area", keys:["paver", "patio", "walkway", "brick", "bluestone", "adoquin"], items:[
    {desc:"Pavers", unit:"SF", waste:5, mat:4.5}, {desc:"Base gravel 6in", unit:"CY", factor:CY(6), waste:10, mat:45},
    {desc:"Bedding sand 1in", unit:"CY", factor:CY(1), waste:10, mat:50}, {desc:"Polymeric sand", unit:"SF", mat:0.3},
    {desc:"Edge restraint", unit:"LF", from:"perim", mat:1.5}, {desc:"Excavate, base and lay pavers (labor)", unit:"SF", hrs:0.15},
    {desc:"Excavator, compactor and saw", unit:"SF", equip:0.5}]},
  concrete:{icon:"⬜", name:"Concrete walk or pad 4in", from:"area", keys:["concrete", "sidewalk", "slab", "pad", "walk", "concreto", "acera"], items:[
    {desc:"Concrete 4in", unit:"CY", factor:CY(4), waste:5, mat:165}, {desc:"Base gravel 4in", unit:"CY", factor:CY(4), waste:10, mat:45},
    {desc:"Wire mesh / rebar", unit:"SF", mat:0.45}, {desc:"Forms", unit:"LF", from:"perim", mat:1},
    {desc:"Form, pour and finish (labor)", unit:"SF", hrs:0.08}, {desc:"Equipment / pump", unit:"SF", equip:0.3}]},
  wall:   {icon:"🪨", name:"Retaining wall (about 3 ft)", from:"line", keys:["wall", "retaining", "block", "muro", "pared"], items:[
    {desc:"Wall block and caps (3 ft high)", unit:"LF", mat:45}, {desc:"Drain gravel", unit:"CY", factor:0.1, mat:45},
    {desc:"Drain pipe", unit:"LF", mat:2}, {desc:"Dig, base and build wall (labor)", unit:"LF", hrs:1.2}, {desc:"Excavator and compactor", unit:"LF", equip:5}]},
  edging: {icon:"〰️", name:"Bed edging", from:"line", keys:["edging", "edge", "border", "borde"], items:[
    {desc:"Edging", unit:"LF", waste:5, mat:3}, {desc:"Install edging (labor)", unit:"LF", hrs:0.05}]},
  fence:  {icon:"🚧", name:"Fence", from:"line", keys:["fence", "fencing", "rail", "railing", "gate", "cerca"], items:[
    {desc:"Fence panels, posts and hardware", unit:"LF", mat:22}, {desc:"Concrete for posts", unit:"LF", mat:1.5},
    {desc:"Set posts and build fence (labor)", unit:"LF", hrs:0.3}, {desc:"Auger", unit:"LF", equip:1}]},
  topsoil:{icon:"🟫", name:"Topsoil and grading", from:"area", keys:["topsoil", "grading", "grade", "soil", "fill", "tierra"], items:[
    {desc:"Topsoil 4in", unit:"CY", factor:CY(4), waste:10, mat:40}, {desc:"Spread and grade (labor)", unit:"SF", hrs:0.004}, {desc:"Skid steer", unit:"SF", equip:0.05}]},
  cleanup:{icon:"🧹", name:"Cleanup and disposal", from:"job", keys:["cleanup", "disposal", "dumpster", "removal", "demo", "debris", "haul away", "escombro", "limpieza"], items:[
    {desc:"Dumpster / disposal", unit:"EA", sub:550}, {desc:"Final cleanup (labor)", unit:"LS", hrs:4}]},
  mobilize:{icon:"🚚", name:"Mobilization", from:"job", keys:["mobilization", "mobilize"], items:[
    {desc:"Equipment delivery", unit:"LS", equip:250}, {desc:"Load, travel and set up (labor)", unit:"LS", hrs:3}]},
  custom: {icon:"✏️", name:"Something else", from:"job", keys:[], items:[{desc:"", unit:"EA"}]},
};
const FROM_MEAS = {area:"sf", perim:"perim", line:"lf", count:"ea"};
const FROM_NAME = {area:"area (SF)", perim:"perimeter (LF)", line:"length (LF)", count:"count (EA)", job:"one per job"};
function tplFor(cat){   // the template that fits a category: by its name, and only if what's measured can feed it (a wall needs a line)
  const n = (cat.name+" "+(cat.notes||"")).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), s = catSums(cat.id);
  const fits = T => T.from==="area" ? s.area > 0 : T.from==="line" ? s.line > 0 : T.from==="count" ? s.count > 0 : false;
  let best = null, score = 0;
  for(const [k, T] of Object.entries(TEMPLATES)) if(fits(T)) for(const w of T.keys) if(w.length > score && new RegExp("\\b"+w+"(s|es)?\\b").test(n)){ best = k; score = w.length; }
  return best;
}
// what the customer reads for the items of the templates ("" = not worth a line of its own: tools, labor already said)
const SAY = {"sod":"Supply and install sod", "topsoil 2in":"Supply and spread 2 in. of topsoil", "prep, grade and lay sod (labor)":"Prepare and grade the ground", "sod roller / skid steer":"",
  "grass seed":"Supply and spread grass seed", "starter fertilizer and straw":"Starter fertilizer and straw cover", "prep, seed and cover (labor)":"Prepare the ground and seed",
  "mulch 3in":"Supply and spread mulch, 3 in. deep", "weed control / pre-emergent":"Weed control under the mulch", "spread mulch (labor)":"",
  "shrub 3 gal":"Supply and plant shrubs (3 gal.)", "soil amendment":"Soil amendment for each plant", "dig and plant (labor)":"",
  "tree 2.5in caliper":"Supply and plant trees (2.5 in. caliper)", "stakes, ties and mulch ring":"Stakes, ties and a mulch ring for each tree", "dig and plant tree (labor)":"", "delivery / machine":"",
  "pavers":"Supply and lay pavers", "base gravel 6in":"6 in. compacted gravel base", "bedding sand 1in":"1 in. bedding sand", "polymeric sand":"Polymeric sand in the joints", "edge restraint":"Edge restraint around the pavers", "excavate, base and lay pavers (labor)":"Excavate and prepare the area", "excavator, compactor and saw":"",
  "concrete 4in":"Pour and finish concrete, 4 in. thick", "base gravel 4in":"4 in. compacted gravel base", "wire mesh / rebar":"Wire mesh reinforcement", "forms":"", "form, pour and finish (labor)":"", "equipment / pump":"",
  "wall block and caps (3 ft high)":"Build retaining wall with block and caps, about 3 ft high", "drain gravel":"Drainage gravel behind the wall", "drain pipe":"Drain pipe behind the wall", "dig, base and build wall (labor)":"Excavate and prepare the wall base", "excavator and compactor":"",
  "edging":"Supply and install edging", "install edging (labor)":"", "fence panels, posts and hardware":"Supply and install fence panels, posts and hardware", "concrete for posts":"Set the posts in concrete", "set posts and build fence (labor)":"", "auger":"",
  "topsoil 4in":"Supply and spread 4 in. of topsoil", "spread and grade (labor)":"Grade the area", "skid steer":"", "dumpster / disposal":"Remove and dispose of debris", "final cleanup (labor)":"Final cleanup of the work area", "equipment delivery":"", "load, travel and set up (labor)":"Mobilization and set-up"};
// add one template as a work area; cat = the takeoff category its quantity follows ("" = type a quantity)
function freeName(n){ let g = n, k = 2; while(EST.lines.some(l => (l.group || "General")===g)) g = n+" "+(k++); return g; }
const aroundOf = sf => Math.round(4*Math.sqrt(Math.max(0, sf)));   // a typed area has no outline: take a square's
function tplLines(key, cat, qty, group){
  const T = TEMPLATES[key], book = lsGet(LS.book, []) || [], out = [];
  for(const it of T.items){
    const from = it.from || T.from, meas = cat && FROM_MEAS[from] ? FROM_MEAS[from] : "";
    const b = it.desc && book.find(x => x.desc.toLowerCase()===it.desc.toLowerCase());
    out.push({id:uid(), group, desc:it.desc, cat:meas ? cat.id : "", meas, factor:it.factor || 1,
      qty: meas ? 0 : from==="job" ? 1 : from==="perim" && T.from!=="perim" ? aroundOf(qty) : num(qty)*(it.factor || 1), unit:it.unit, waste:it.waste || 0,
      mat:b ? b.mat : (it.mat||0), hrs:b ? b.hrs : (it.hrs||0), equip:b ? b.equip : (it.equip||0), sub:b ? b.sub : (it.sub||0),
      note:"", src:b ? "Your price" : (it.desc ? "Starting price — change it to yours" : ""), tax:!(it.hrs && !it.mat)});
  }
  return out;
}
const priceKey = w => w.key && w.key!=="custom" ? w.key : "n:"+w.g.toLowerCase();
function yourWorkPrice(w, unit){ const p = (lsGet(LS.works, {}) || {})[priceKey(w)]; return p && p.unit===unit && p.price > 0 ? p.price : null; }
function addTemplate(key, catId, qty, areaName){
  const T = TEMPLATES[key]; if(!T) return "";
  const cat = catId ? catOf(catId) : null, g = freeName(areaName || (cat ? cat.name : tn(T)));
  EST.lines.push(...tplLines(key, cat, qty, g));
  const w = {g, key, cat:cat ? cat.id : "", qty:cat || T.from==="job" ? 0 : num(qty), unit:cat ? "" : T.from==="job" ? "job" : MEAS[FROM_MEAS[T.from]][0], price:null, by:"unit"};
  EST.works.push(w); if(cat) EST.skip = EST.skip.filter(x => x!==cat.id);
  const u = workQty(g).unit; if(u!=="job") w.price = yourWorkPrice(w, u);
  return g;
}
function addPlain(c){   // a category no template fits: one row, waiting for its price
  const meas = bestMeas(c.id), b = (lsGet(LS.book, []) || []).find(x => x.desc.toLowerCase()===c.name.toLowerCase()), g = freeName(c.name);
  EST.lines.push({id:uid(), group:g, desc:c.name, cat:c.id, meas, factor:1, qty:0, unit:MEAS[meas][0], waste:0,
    mat:b ? b.mat : 0, hrs:b ? b.hrs : 0, equip:b ? b.equip : 0, sub:b ? b.sub : 0, note:"", src:b ? "Your price" : "", tax:true});
  const w = {g, key:"", cat:c.id, qty:0, unit:"", price:null, by:"unit"}; EST.works.push(w); w.price = yourWorkPrice(w, workQty(g).unit);
}
function dropWork(g){ EST.lines = EST.lines.filter(l => (l.group || "General")!==g); EST.works = EST.works.filter(w => w.g!==g); }
// measured categories that aren't in the price yet (the ones he took out don't come back by themselves)
function notInPrice(){
  const have = new Set(EST.lines.map(l => l.cat).filter(Boolean));
  return orderedCats().filter(c => { if(isChildCat(c) || have.has(c.id) || [...catFamily(c.id)].some(x => have.has(x)) || EST.skip.includes(c.id)) return false; const s = catSums(c.id); return s.area || s.line || s.count; });
}
// one click: a work area for every takeoff category, with the template that fits it
function buildFromTakeoff(){
  const list = notInPrice();
  for(const c of list){ const key = tplFor(c); if(key) addTemplate(key, c.id); else addPlain(c); }
  return list.length;
}
function remember(l){   // your prices follow you to the next estimate
  if(!l.desc) return;
  const book = (lsGet(LS.book, []) || []).filter(x => x.desc.toLowerCase()!==l.desc.toLowerCase());
  book.push({desc:l.desc, unit:lineUnit(l), mat:l.mat, hrs:l.hrs, equip:l.equip, sub:l.sub});
  lsSet(LS.book, book.slice(-500));
}
function kindOf(l){ const k = [l.mat && "mat", l.hrs && "hrs", l.equip && "equip", l.sub && "sub"].filter(Boolean); return k.length===1 ? k[0] : k.length ? "mix" : "mat"; }
const KIND = {mat:"Material", hrs:"Labor", equip:"Equipment", sub:"Subcontract", mix:"Mixed"};
const tplOf = k => k && Object.prototype.hasOwnProperty.call(TEMPLATES, k) ? TEMPLATES[k] : null;
let openWork = "", lastGone = null;
const kindOptions = (from, sel, first) => '<option value="">'+first+'</option>'+Object.entries(TEMPLATES).filter(([k, T]) => k!=="custom" && T.from===from).map(([k, T]) => '<option value="'+k+'"'+(k===sel ? " selected" : "")+'>'+T.icon+" "+esc(tn(T))+'</option>').join("");
const FROM_UNIT = {SF:"area", LF:"line", EA:"count", job:"job"};
// measurements that belong to no category (so they'd be missed in the price), and the ones on a page without a scale
function looseMeasures(){
  const out = [], noScale = [];
  for(const m of measurements){
    if(m.sub) continue;
    const v = measureValue(m); if(v==null){ noScale.push(m); continue; }
    if(v > 0 && !(m.cat && catOf(m.cat))) out.push({m, v, unit:m.type==="area" ? "SF" : m.type==="line" ? "LF" : "EA"});
  }
  return {out, noScale};
}
// ======================= screen 1 · Price: one row per kind of work, one price to change =======================
function renderEstSimple(){
  if(!EST.lines.length && !lastGone && notInPrice().length){ buildFromTakeoff(); changed(); }   // the first time it fills itself in from the takeoff
  const R = EST.rates, t = totals(), groups = [...new Set(EST.lines.map(l => l.group || "General"))];
  const margin = R.markup > 0 ? R.markup/(100+R.markup)*100 : 0, more = EST.lines.length ? notInPrice() : [], {out:loose, noScale} = looseMeasures();
  const empty = groups.filter(g => !(workQty(g).q > 0)), none = groups.filter(g => !(t.gprice.get(g) > 0) && !empty.includes(g)), starting = EST.lines.some(l => /^Starting price/.test(l.src));
  const noCost = groups.filter(g => t.gprice.get(g) > 0 && !(t.groups.get(g) > 0));
  let rows = "";
  for(const g of groups){
    const w = workOf(g), T = tplOf(w && w.key), q = workQty(g), p = t.gprice.get(g) || 0, direct = t.groups.get(g) || 0, own = !!(w && w.price!=null), isOpen = openWork===g;
    const ask = !T && !direct && !own && q.unit!=="job";
    const each = q.unit==="EA" ? "each" : q.unit, qTxt = q.unit==="job" ? "whole job" : !(q.q > 0) ? "nothing measured now" : nfmt(q.q, q.unit==="LF" && q.q < 100 ? 1 : 0)+(q.unit==="EA" ? "" : " "+q.unit);
    const tag = own ? '<i class="pTag mine">your price</i>' : p > 0 || !(q.q > 0) ? "" : '<i class="pTag warn">needs a price</i>';
    rows += `<div class="pWork${isOpen ? " open" : ""}${p > 0 ? "" : " noprice"}" data-g="${esc(g)}"><div class="pRow">
      <button class="pName" data-act="open" data-k="open|${esc(g)}" aria-expanded="${isOpen}" title="See and change what's inside"><span class="pIco">${T ? T.icon : "📐"}</span><span><b data-nt>${esc(g)}</b><small>${qTxt} ${tag} <u>${isOpen ? "close" : "what's inside"}</u></small></span></button>
      ${ask ? '<select class="pKind" data-act="kind" data-k="kind|'+esc(g)+'" title="Pick what it is and the materials, labor and price fill in">'+kindOptions(FROM_UNIT[q.unit], "", "What is it?")+'</select>' : ""}
      <label class="pUnit">${q.unit==="job" ? "" : '$<input inputmode="decimal" data-act="unit" data-k="unit|'+esc(g)+'" value="'+(p > 0 && q.q ? esc((p/q.q).toFixed(2)) : "")+'" placeholder="0.00" title="Price to the customer for one '+q.unit+'"> / '+each}</label>
      <label class="pTotal">$<input inputmode="decimal" data-act="total" data-k="total|${esc(g)}" value="${p > 0 ? esc(p.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2})) : ""}" placeholder="0.00" title="Price to the customer for all of it"></label></div>
      ${isOpen ? workInside(g, w, T, q, p, t) : ""}</div>`;
  }
  const keep = t.price - t.cost;
  $("eMain").innerHTML = `
  <div class="pTop"><div><span class="pLbl">Price to the customer</span><b class="pBig" id="pBig">${money(t.price)}</b>
      ${EST.lines.length ? `<div class="pSub">It costs you <b>${money(t.cost)}</b> · ${keep >= 0 ? "you keep" : '<span class="pBad">you lose'} <b>${money(Math.abs(keep))}</b>${t.price > 0 ? " ("+nfmt(Math.abs(t.margin), 0)+"%)" : ""}${keep >= 0 ? "" : "</span>"}${t.days >= 0.05 ? " · about "+nfmt(t.days, 1)+" days for a crew of "+esc(R.crew) : ""}</div>` : ""}</div>
    ${EST.lines.length ? `<label class="pProfit">Profit I want<span><input id="eMargin" data-k="margin" inputmode="decimal" value="${esc(r2(margin))}">%</span></label><button class="btn primary big" data-go="prop">Proposal →</button>` : ""}</div>
  ${lastGone ? '<div class="pNote">“'+esc(lastGone.g)+'” is out of the price. <button class="btn" id="pUndo">↶ Put it back</button></div>' : ""}
  ${mismatchNote()}
  ${none.length ? '<div class="pNote warn"><b>'+(none.length===1 ? "“"+esc(none[0])+"” needs a price" : none.length+" works need a price")+'</b> — it counts as $0 until you type one.</div>' : ""}
  ${noCost.length ? '<div class="pNote">What does this cost you? <b data-nt>'+noCost.map(esc).join(", ")+'</b> <span>Until you type it (open the work), all of its price counts as profit.</span></div>' : ""}
  ${more.length ? '<div class="pNote">Measured but not in the price: <b data-nt>'+more.map(c => esc(c.name)).join(", ")+'</b> <button class="btn primary" id="pMore">＋ Put '+(more.length===1 ? "it" : "them")+' in</button></div>' : ""}
  ${loose.length ? '<div class="pNote"><b>What '+(loose.length===1 ? "is this" : "are these")+'?</b> Measured without a category, so not in the price yet:<div class="pLoose">'+loose.slice(0, 12).map(x => '<label><span data-nt>'+esc(x.m.name || tr("Measurement"))+' · '+nfmt(x.v, 0)+' '+x.unit+'</span><select data-loose="'+esc(x.m.id)+'">'+kindOptions(FROM_UNIT[x.unit], "", "Pick the work…")+'</select></label>').join("")+(loose.length > 12 ? '<small>…and '+(loose.length-12)+' more</small>' : "")+'</div></div>' : ""}
  ${noScale.length ? '<div class="pNote warn">'+noScale.length+' measurement'+(noScale.length===1 ? " is" : "s are")+' on a page without a scale, so '+(noScale.length===1 ? "it isn't" : "they aren't")+' in the price. Go back to the plan and set the scale.</div>' : ""}
  ${rows ? '<div class="pList">'+rows+'</div>' : loose.length ? "" : `<div class="pEmpty"><b>Nothing to price yet</b><p>Measure the plan and come back: the price fills itself in. Or add the work by hand.</p><button class="btn primary big" id="pQuick">✍️ Quick estimate, no measuring</button> <button class="btn" id="pMeasure">📐 Measure the plan</button></div>`}
  <div class="eRow pFoot"><button class="btn" id="eAddWork">＋ Add work</button>${starting ? '<span class="eSrc">Prices start from typical numbers. Type yours once and it\'s remembered.</span>' : ""}</div>
  <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
  ${EST.lines.length ? `<details class="eCard" id="eSetup" ${lsGet("pt.est.numbers", false) ? "open" : ""}><summary><b>Your numbers</b> <span class="eSrc">labor ${money(R.labor)}/h · overhead ${esc(R.overhead)}% · surprises ${esc(R.contingency)}% · sales tax ${esc(R.tax)}%</span></summary>
    <div class="pNums"><div class="eGrid">
      <label>An hour of labor costs me $<input data-r="labor" data-k="r|labor" value="${esc(R.labor)}" title="With taxes and insurance"></label>
      <label>Overhead %<input data-r="overhead" data-k="r|overhead" value="${esc(R.overhead)}" title="Insurance, trucks, office, your own time"></label>
      <label>Extra for surprises %<input data-r="contingency" data-k="r|contingency" value="${esc(R.contingency)}"></label>
      <label>Sales tax on materials %<input data-r="tax" data-k="r|tax" value="${esc(R.tax)}"></label>
      <label>People in the crew<input data-r="crew" data-k="r|crew" value="${esc(R.crew)}"></label></div>
      <div class="eTot">${totHTML(t, false)}</div></div></details>
  ${realCard(t, groups)}
  <div class="pLinks"><button data-go="prices">Store prices</button><button data-go="permits">Permits</button><button id="eMore">Spreadsheet</button></div>` : ""}
  <datalist id="eBookList">${(lsGet(LS.book, []) || []).map(b => '<option value="'+esc(dShow(b.desc))+'">').join("")}</datalist>`;
  wireEstSimple();
}
// what's inside a work: its materials, labor and machines, each with one number to change
function workInside(g, w, T, q, p, t){
  const direct = t.groups.get(g) || 0, cost = t.direct ? direct*t.cost/t.direct : 0, k = (l, f) => ' data-f="'+f+'" data-k="'+esc(l.id)+"|"+f+'"';
  const rows = linesOf(g).map(l => {
    const c = lineCost(l), kd = kindOf(l), linked = !!(l.cat && catOf(l.cat)), u = esc(lineUnit(l));
    const follows = linked || !!(T && T.items.some(x => x.desc===l.desc && (x.from || T.from)!=="job"));   // its quantity comes from the work's (waste included)
    const qty = follows ? nfmt(c.q, c.q < 10 ? 2 : 0) : '<input class="num"'+k(l, "qty")+' value="'+esc(r2(l.qty))+'" inputmode="decimal">';
    const calc = kd==="hrs" ? '<input class="num"'+k(l, "hours")+' value="'+esc(r2(c.hrs))+'" inputmode="decimal"> hours'
      : kd==="mix" ? qty+" "+u+" × "+money(l.mat + l.equip + l.sub + l.hrs*EST.rates.labor)
      : qty+" "+u+' × $<input class="num"'+k(l, kd)+' value="'+esc(l[kd])+'" inputmode="decimal">';
    return '<div class="pItem" data-id="'+esc(l.id)+'"><input class="pDesc"'+k(l, "desc")+' value="'+esc(dShow(l.desc))+'" placeholder="What is it?" list="eBookList" title="'+KIND[kd]+'"><span class="pCalc">'+calc+'</span><b>'+money(c.total)+'</b><button class="x" data-act="delitem" title="Take this out" aria-label="Take this out">✕</button></div>';
  }).join("");
  return `<div class="pIn"><div class="eRow pInTop"><label>Name<input data-act="rename" data-k="rename|${esc(g)}" value="${esc(g)}"></label>
      ${q.unit!=="job" && !q.linked ? '<label>How much ('+esc(q.unit)+')<input data-act="qty" data-k="qty|'+esc(g)+'" value="'+esc(r2(q.q))+'" inputmode="decimal"></label>' : ""}
      ${q.unit!=="job" ? '<label>Kind of work<select data-act="kind" data-k="kind2|'+esc(g)+'">'+kindOptions(FROM_UNIT[q.unit], T ? w.key : "", T ? "Other" : "Pick one…")+'</select></label>' : ""}</div>
    ${rows}
    <div class="eRow pInFoot"><button class="btn" data-act="addmat">＋ Material or cost</button><button class="btn" data-act="addlab">＋ Labor</button><span class="sp"></span>
      <span class="eSrc">Costs you ${money(cost)} with overhead${p > 0 ? " · you keep "+money(p-cost) : ""}</span>
      ${w && w.price!=null ? '<button class="btn" data-act="auto">↺ Use '+money(direct*t.calc)+' (from the costs)</button>' : ""}
      <button class="btn" data-act="drop">🗑 Take it out</button></div></div>`;
}
function wireEstSimple(){
  wireMismatch();
  const root = $("eMain"), gOf = e => { const x = e.target.closest(".pWork"); return x ? x.dataset.g : ""; };
  const done = () => { changed(); redraw(); };
  if($("eAiDraft")) $("eAiDraft").onclick = aiDraftEstimate;
  if($("pMeasure")) $("pMeasure").onclick = closePanel; if($("pQuick")) $("pQuick").onclick = () => { EST.proposal.easy = "yes"; EST.proposal.doc = EST.proposal.doc || "estimate"; openPanel("prop"); };
  if($("pMore")) $("pMore").onclick = () => { buildFromTakeoff(); done(); };
  if($("pUndo")) $("pUndo").onclick = () => { EST.lines.splice(Math.min(lastGone.at, EST.lines.length), 0, ...lastGone.lines); if(lastGone.work) EST.works.push(lastGone.work); EST.skip = lastGone.skip; lastGone = null; done(); };
  if($("eMore")) $("eMore").onclick = () => { lsSet(LS.simple, false); renderTab(); };
  $("eAddWork").onclick = () => showTemplates();
  wireReal();
  if($("eSetup")) $("eSetup").ontoggle = () => lsSet("pt.est.numbers", $("eSetup").open);
  if($("eMargin")) $("eMargin").onchange = () => { const m = num($("eMargin").value); if(m >= 0 && m < 95){ EST.rates.markup = m/(100-m)*100; saveRates(); } done(); };
  root.onchange = e => {
    const i = e.target, g = gOf(e);
    if(i.dataset.r){ EST.rates[i.dataset.r] = Math.max(0, num(i.value)); saveRates(); done(); return; }
    if(i.dataset.loose){ nameLoose(i.dataset.loose, i.value); done(); return; }
    const row = i.closest(".pItem"), f = i.dataset.f;
    if(row && f){
      const l = lineById(row.dataset.id); if(!l) return;
      if(f==="desc"){ l.desc = dKey(i.value.trim()); const b = (lsGet(LS.book, []) || []).find(x => x.desc===l.desc); if(b && !l.mat && !l.hrs && !l.equip && !l.sub) Object.assign(l, {mat:b.mat, hrs:b.hrs, equip:b.equip, sub:b.sub}); }
      else if(f==="hours"){ const q = lineQty(l), h = Math.max(0, num(i.value)); if(q > 0) l.hrs = h/q; else { l.cat = ""; l.meas = ""; l.waste = 0; l.qty = h; l.unit = "HR"; l.hrs = 1; } l.src = "Your price"; if(l.unit!=="HR") remember(l); }
      else { l[f] = Math.max(0, num(i.value)); if(f!=="qty"){ l.src = "Your price"; remember(l); } }
      done(); return;
    }
    const a = i.dataset.act; if(!g || !a) return;
    if(a==="unit" || a==="total"){
      const w = needWork(g), v = String(i.value).trim()==="" ? null : Math.max(0, num(i.value)), u = workQty(g).unit;
      w.price = v; w.by = a;
      if(u!=="job"){ const book = lsGet(LS.works, {}) || {}; if(v && a==="unit") book[priceKey(w)] = {price:v, unit:u}; else if(v==null) delete book[priceKey(w)]; lsSet(LS.works, book); }
      done();
    }
    if(a==="rename"){ const n = i.value.trim().slice(0, 120); if(n && n!==g){ const nn = freeName(n); linesOf(g).forEach(l => l.group = nn); const w = workOf(g); if(w) w.g = nn; if(openWork===g) openWork = nn; } done(); }
    if(a==="qty"){ setWorkQty(g, Math.max(0, num(i.value))); done(); }
    if(a==="kind"){ setKind(g, i.value); done(); }
  };
  root.onkeydown = e => { if(e.key==="Enter" && e.target.matches("input")) e.target.blur(); };
  root.onfocusin = null;
  root.onclick = e => {
    const b = e.target.closest("button[data-act]"), g = gOf(e); if(!b || !g) return;
    const a = b.dataset.act, blank = {id:uid(), group:g, desc:"", cat:"", meas:"", factor:1, qty:1, unit:"EA", waste:0, mat:0, hrs:0, equip:0, sub:0, note:"", src:"", tax:true};
    if(a==="open"){ openWork = openWork===g ? "" : g; redraw(); return; }
    if(a==="auto"){ const w = needWork(g), book = lsGet(LS.works, {}) || {}; w.price = null; w.by = "unit"; delete book[priceKey(w)]; lsSet(LS.works, book); }
    if(a==="drop"){ const ls = linesOf(g), w = workOf(g); lastGone = {g, lines:ls, work:w, at:EST.lines.indexOf(ls[0]), skip:EST.skip.slice()}; ls.forEach(l => { if(l.cat && !EST.skip.includes(l.cat)) EST.skip.push(l.cat); }); dropWork(g); }
    if(a==="delitem"){ const id = b.closest(".pItem").dataset.id; if(linesOf(g).length > 1) EST.lines = EST.lines.filter(l => l.id!==id); else { say("It's the last item — use “Take it out” to remove the whole work"); return; } }
    if(a==="addmat") putAfter(g, blank);
    if(a==="addlab") putAfter(g, Object.assign(blank, {desc:"Labor", unit:"HR", hrs:1, tax:false}));
    done();
  };
}
function putAfter(g, l){ const i = EST.lines.map(x => x.group || "General").lastIndexOf(g); EST.lines.splice(i+1, 0, l); }
// a typed quantity changes: everything inside follows it
function setWorkQty(g, q){
  const w = needWork(g), old = w.qty, T = tplOf(w.key); w.qty = q;
  for(const l of linesOf(g)){
    if(l.cat && catOf(l.cat)) continue;
    const it = T && T.items.find(x => x.desc===l.desc), from = it ? it.from || T.from : "";
    if(from==="job" || (!it && (l.unit==="HR" || l.unit==="LS"))) continue;
    if(from==="perim" && T.from!=="perim") l.qty = aroundOf(q);
    else if(it) l.qty = q*(l.factor || 1); else if(old > 0) l.qty = l.qty*q/old;
  }
}
// "it's sod": swap what's inside for that kind of work, on the same measurement
function setKind(g, key){
  const w = needWork(g), T = tplOf(key), q = workQty(g), at = EST.lines.findIndex(l => (l.group || "General")===g); if(!T || at < 0) return;
  const cat = q.linked ? catOf(q.cat) : null, lines = tplLines(key, cat, q.q, g);
  EST.lines = EST.lines.filter(l => (l.group || "General")!==g); EST.lines.splice(at, 0, ...lines);
  w.key = key; w.price = yourWorkPrice(w, workQty(g).unit); w.by = "unit";
}
// a measurement without a category gets one, named after the work, and goes into the price
function nameLoose(id, key){
  const m = measurements.find(x => String(x.id)===String(id)), T = tplOf(key); if(!m || !T) return;
  if(typeof pushHistory==="function") try{ pushHistory(); }catch{}
  const c = findOrMakeCat(tn(T)); m.cat = c.id;
  if(typeof refreshCatSelect==="function") refreshCatSelect();
  if(typeof refreshAll==="function") refreshAll();
  if(!EST.lines.some(l => l.cat===c.id)) addTemplate(key, c.id);
}
// ＋ Add work: pick the kind of work, say how much
function showTemplates(){
  let b = $("tplBack");
  if(!b){ b = document.createElement("div"); b.className = "eBack"; b.id = "tplBack"; document.body.appendChild(b); b.addEventListener("mousedown", e => { if(e.target===b) b.classList.remove("open"); }); }
  const pick = key => {
    const T = TEMPLATES[key], cats = T.from==="job" ? [] : orderedCats().filter(c => { const s = catSums(c.id); return !isChildCat(c) && (T.from==="area" ? s.area : T.from==="line" ? s.line : s.count) > 0; });
    const guess = cats.find(c => tplFor(c)===key && !EST.lines.some(l => l.cat===c.id)), unit = T.from==="job" ? "" : MEAS[FROM_MEAS[T.from]][0];
    b.innerHTML = `<div class="eModal" style="width:420px"><h3>${T.icon} ${esc(tn(T))}</h3>
      ${key==="custom" ? '<label class="eF">What is it?<input id="tplName" placeholder="e.g. Irrigation repair"></label><label class="eF">Price to the customer $<input id="tplPrice" inputmode="decimal"></label>' : T.from==="job" ? '<p class="eD">Added once for the job.</p>' : `
      ${cats.length ? `<label class="eF">Where does the quantity come from?<select id="tplCat"><option value="">I'll type it</option>${cats.map(c => '<option value="'+esc(c.id)+'"'+(guess && guess.id===c.id ? " selected" : "")+'>My takeoff: '+esc(c.name)+'</option>').join("")}</select></label>` : ""}
      <label class="eF" id="tplQtyL">How much? (${unit==="SF" ? "square feet" : unit==="LF" ? "linear feet" : "how many"})<input id="tplQty" inputmode="decimal"></label>`}
      <div class="eErr" id="tplErr" hidden></div>
      <div class="actions"><button class="btn" id="tplBackBtn">← Back</button><button class="btn primary" id="tplAdd">＋ Add</button></div></div>`;
    const sync = () => { if($("tplQtyL")) $("tplQtyL").style.display = $("tplCat") && $("tplCat").value ? "none" : ""; };
    if($("tplCat")) $("tplCat").onchange = sync; sync();
    $("tplBackBtn").onclick = list;
    const bad = t => { $("tplErr").textContent = t; $("tplErr").hidden = false; };
    $("tplAdd").onclick = () => {
      const cat = $("tplCat") ? $("tplCat").value : "", qty = $("tplQty") ? num($("tplQty").value) : 0;
      if(key==="custom"){
        const n = $("tplName").value.trim(); if(!n){ bad("Type what it is."); return; }
        const g = addTemplate(key, "", 0, n); linesOf(g)[0].desc = n;
        const pr = num($("tplPrice").value); if(pr > 0){ const w = needWork(g); w.price = pr; w.by = "total"; }
      } else {
        if(T.from!=="job" && !cat && !(qty > 0)){ bad("Type how much."); return; }
        addTemplate(key, cat, qty, "");
      }
      lastGone = null; b.classList.remove("open"); changed(); renderTab();
    };
    b.querySelectorAll("input").forEach(i => i.onkeydown = e => { if(e.key==="Enter") $("tplAdd").click(); });
    const first = b.querySelector("#tplName, #tplCat, #tplQty"); if(first) first.focus();
  };
  const list = () => {
    b.innerHTML = `<div class="eModal" style="width:620px"><h3>What work do you want to add?</h3>
      <div class="tplGrid">${Object.entries(TEMPLATES).map(([k, T]) => '<button class="tplBtn" data-tpl="'+k+'"><span>'+T.icon+'</span>'+esc(tn(T))+'</button>').join("")}</div>
      <div class="actions"><button class="btn" id="tplClose">Close</button></div></div>`;
    $("tplClose").onclick = () => b.classList.remove("open");
    b.querySelectorAll("[data-tpl]").forEach(x => x.onclick = () => pick(x.dataset.tpl));
  };
  list(); b.classList.add("open");
}
function renderEst(){ propUndo = []; askNote = null; EST.works = EST.works.filter(w => linesOf(w.g).length); if(lsGet(LS.simple, true) !== false) renderEstSimple(); else renderEstTable(); }
function renderEstTable(){
  const R = EST.rates, book = lsGet(LS.book, []) || [], simple = false;
  const groups = [], byG = new Map();
  for(const l of EST.lines){ const g = l.group || "General"; if(!byG.has(g)){ byG.set(g, []); groups.push(g); } byG.get(g).push(l); }
  const cols = simple ? 7 : 12;
  let rows = "";
  for(const g of groups){
    rows += '<tr class="grp"><td data-nt colspan="'+cols+'">'+esc(g)+'</td></tr>';
    for(const l of byG.get(g)){
      const c = lineCost(l), linked = !!(l.cat && catOf(l.cat)), cat = linked ? catOf(l.cat) : null;
      const src = l.src ? '<div class="eSrc" title="'+esc(l.src)+'">'+esc(l.src.slice(0, 90))+'</div>' : "";
      const qty = simple
        ? (linked ? '<b>'+nfmt(c.q, 2)+'</b><div class="eSrc" data-nt>'+esc(cat.name)+'</div>' : '<input class="qty" data-f="qty" value="'+esc(l.qty)+'">')
        : (linked ? '<span title="from the takeoff × factor">'+nfmt(c.q, 2)+'</span><br><input class="num" data-f="factor" value="'+esc(l.factor)+'" title="Factor (e.g. 1.0)">' : '<input class="qty" data-f="qty" value="'+esc(l.qty)+'">');
      rows += '<tr data-id="'+esc(l.id)+'"><td><input data-f="desc" value="'+esc(dShow(l.desc))+'" list="eBookList" placeholder="What is it? e.g. Install sod">'+src+'</td>'+
        (simple ? "" : '<td><input data-f="group" value="'+esc(l.group)+'" style="width:110px"></td><td><select data-f="cat">'+catOptions(linked ? l.cat : "")+'</select>'+(linked ? '<select data-f="meas">'+measOptions(l.cat, l.meas)+'</select>' : "")+'</td>')+
        '<td class="n">'+qty+'</td><td><input data-f="unit" value="'+esc(lineUnit(l))+'" style="width:52px"></td>'+
        (simple ? "" : '<td><input class="num" data-f="waste" value="'+esc(l.waste)+'"></td>')+
        '<td><input class="num" data-f="mat" value="'+esc(l.mat)+'"></td><td><input class="num" data-f="hrs" value="'+esc(l.hrs)+'"></td>'+
        (simple ? "" : '<td><input class="num" data-f="equip" value="'+esc(l.equip)+'"></td><td><input class="num" data-f="sub" value="'+esc(l.sub)+'"></td>')+
        '<td class="n" data-cost>'+money(c.total)+'</td><td style="white-space:nowrap"><button class="x" data-act="book" title="Remember this price for next time">★</button><button class="x" data-act="del" title="Delete line">✕</button></td></tr>';
    }
  }
  const t = totals();
  const head = simple
    ? '<th>Item</th><th class="n">Quantity</th><th>Unit</th><th class="n" title="Material cost for one unit">Material $ each</th><th class="n" title="Labor hours for one unit">Labor hours each</th><th class="n">Cost</th><th></th>'
    : '<th>Item</th><th>Section</th><th>Quantity from</th><th class="n">Qty</th><th>Unit</th><th class="n">Waste %</th><th class="n">Material $/u</th><th class="n">Labor h/u</th><th class="n">Equip $/u</th><th class="n">Sub $/u</th><th class="n">Cost</th><th></th>';
  const margin = R.markup > 0 ? R.markup/(100+R.markup)*100 : 0;
  $("eMain").innerHTML = `
  <div class="eCard"><div class="eRow" style="justify-content:space-between">
    <div>${mismatchNote()}<h3 style="margin:0">Spreadsheet</h3><p class="eD" style="margin:4px 0 0">${simple ? "Put in what one unit costs you in material and how many labor hours it takes. Quantities come from your takeoff by themselves." : "Each line takes its quantity from a takeoff category (it follows your measurements) or a number you type. Costs are per unit: material $, labor hours, equipment $ and subcontract $."}</p></div>
    <div class="eRow"><button class="btn primary" id="eAiDraft"${aiOn() ? "" : " hidden"}>✨ Fill it in with AI</button><button class="btn" id="eFromTk" title="One line for each category of the takeoff">⤓ Lines from takeoff</button><button class="btn" id="eAdd">＋ Line</button>
      <button class="btn primary" id="eMore">← Back to the simple view</button></div></div>
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
    ${EST.lines.length ? `<div class="eTableWrap" style="margin-top:10px"><table class="eTable"><thead><tr>${head}</tr></thead><tbody id="eRows">${rows}</tbody></table></div>` :
      '<div class="eNote" style="margin-top:10px">No lines yet. Press <b>⤓ Lines from takeoff</b> and type your prices.</div>'}
    <datalist id="eBookList">${book.map(b => '<option value="'+esc(dShow(b.desc))+'">').join("")}</datalist>
  </div>
  <div class="eRow" style="align-items:flex-start; gap:12px">
    <div class="eCard" style="flex:1; min-width:280px"><h3>Your numbers</h3><div class="eGrid">
      <label>Labor rate $ per hour<input data-r="labor" value="${esc(R.labor)}"></label>
      <label>Profit margin %<input id="eMargin" value="${esc(r2(margin))}" title="The share of the price that's profit"></label>
      <label>Overhead %<input data-r="overhead" value="${esc(R.overhead)}" title="Insurance, trucks, office, your own time"></label>
      <label>Sales tax % on materials<input data-r="tax" value="${esc(R.tax)}"></label>
      ${simple ? "" : `<label>Markup on cost %<input data-r="markup" value="${esc(R.markup)}"></label>
      <label>Contingency %<input data-r="contingency" value="${esc(R.contingency)}"></label>
      <label>Crew size<input data-r="crew" value="${esc(R.crew)}"></label>
      <label>Hours per day<input data-r="hrsDay" value="${esc(R.hrsDay)}"></label>
      <label style="flex-direction:row; align-items:center; gap:6px"><input type="checkbox" data-r="taxOn" ${R.taxOn ? "checked" : ""}> Charge tax on materials</label>`}</div>
      <p class="eD" style="margin-top:8px">Your numbers are remembered for your next estimate.</p></div>
    <div class="eCard" style="flex:1; min-width:300px"><h3>Totals</h3><div class="eTot" id="eTot">${totHTML(t, simple)}</div></div>
  </div>`;
  wireEst();
}
function totHTML(t, simple){
  if(simple==null) simple = false;
  if(simple) return `<div>Your cost (materials, tax, labor, overhead)</div><div>${money(t.cost)}</div>
    <div>Labor</div><div>${nfmt(t.hrs, 1)} hours · ${nfmt(t.days, 1)} days for ${esc(EST.rates.crew)}</div>
    <div class="good">Profit</div><div class="good">${money(t.profit)}</div>
    <div class="big">Price to the customer</div><div class="big">${money(t.price)}</div>
    <div>Margin</div><div class="good">${nfmt(t.margin, 1)}%</div>`;
  return `<div>Materials</div><div>${money(t.mat)}</div><div>Sales tax</div><div>${money(t.tax)}</div>
    <div>Labor (${nfmt(t.hrs, 1)} h · ${nfmt(t.days, 1)} crew-days)</div><div>${money(t.lab)}</div>
    <div>Equipment</div><div>${money(t.eq)}</div><div>Subcontractors</div><div>${money(t.sub)}</div>
    <div><b>Direct cost</b></div><div><b>${money(t.direct)}</b></div>
    <div>Contingency</div><div>${money(t.cont)}</div><div>Overhead</div><div>${money(t.oh)}</div>
    <div><b>Break-even</b></div><div><b>${money(t.cost)}</b></div>
    <div class="good">Profit</div><div class="good">${money(t.profit)}</div>
    <div class="big">Price</div><div class="big">${money(t.price)}</div>
    <div>Margin</div><div class="good">${nfmt(t.margin, 1)}%</div>`;
}
function lineById(id){ return EST.lines.find(l => l.id===id); }
function wireEst(){
  const root = $("eMain");
  wireMismatch();
  $("eAdd").onclick = () => { EST.lines.push({id:uid(), group:"General", desc:"", cat:"", meas:"", factor:1, qty:0, unit:"EA", waste:0, mat:0, hrs:0, equip:0, sub:0, note:"", src:"", tax:true}); changed(); renderTab(); };
  $("eFromTk").onclick = linesFromTakeoff;
  $("eAiDraft").onclick = aiDraftEstimate;
  $("eMore").onclick = () => { lsSet(LS.simple, true); renderTab(); };
  $("eMargin").oninput = () => { const m = num($("eMargin").value); if(m >= 0 && m < 95){ EST.rates.markup = r2(m/(100-m)*100); saveRates(); changed(); $("eTot").innerHTML = totHTML(totals()); updHdr(); } };
  root.querySelectorAll("[data-r]").forEach(i => {
    const set = () => { EST.rates[i.dataset.r] = i.type==="checkbox" ? i.checked : num(i.value); saveRates(); changed(); $("eTot").innerHTML = totHTML(totals()); updHdr(); };
    i.oninput = set; i.onchange = set;
  });
  const body = $("eRows"); if(!body) return;
  body.addEventListener("input", e => {
    const i = e.target.closest("[data-f]"), tr = e.target.closest("tr[data-id]"); if(!i || !tr || i.tagName==="SELECT") return;
    const l = lineById(tr.dataset.id); if(!l) return;
    const f = i.dataset.f;
    l[f] = ["desc", "group", "unit"].includes(f) ? (f==="desc" ? dKey(i.value) : i.value) : num(i.value);
    tr.querySelector("[data-cost]").textContent = money(lineCost(l).total);
    $("eTot").innerHTML = totHTML(totals()); updHdr(); changed();
  });
  body.addEventListener("change", e => {
    const i = e.target.closest("[data-f]"), tr = e.target.closest("tr[data-id]"); if(!i || !tr) return;
    const l = lineById(tr.dataset.id); if(!l) return;
    const f = i.dataset.f;
    if(f==="cat"){ l.cat = i.value; l.meas = l.cat ? bestMeas(l.cat) : ""; if(l.cat) l.unit = MEAS[l.meas][0]; l.factor = 1; changed(); renderTab(); return; }
    if(f==="meas"){ l.meas = i.value; l.unit = MEAS[l.meas][0]; changed(); renderTab(); return; }
    if(f==="desc"){   // a description from the price book fills in its prices (when they're still empty)
      const b = (lsGet(LS.book, []) || []).find(x => x.desc===l.desc);
      if(b && !l.mat && !l.hrs && !l.equip && !l.sub){ Object.assign(l, {mat:b.mat, hrs:b.hrs, equip:b.equip, sub:b.sub, unit:l.cat ? l.unit : (b.unit || l.unit)}); changed(); renderTab(); return; }
    }
    if(f==="group"){ changed(); renderTab(); }
  });
  body.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"), tr = e.target.closest("tr[data-id]"); if(!b || !tr) return;
    const l = lineById(tr.dataset.id); if(!l) return;
    if(b.dataset.act==="del"){ EST.lines = EST.lines.filter(x => x!==l); changed(); renderTab(); updHdr(); }
    if(b.dataset.act==="book"){
      if(!l.desc){ say("Give the line a description first"); return; }
      const book = (lsGet(LS.book, []) || []).filter(x => x.desc!==l.desc);
      book.push({desc:l.desc, unit:lineUnit(l), mat:l.mat, hrs:l.hrs, equip:l.equip, sub:l.sub});
      lsSet(LS.book, book.slice(-500)); say('★ "'+dShow(l.desc)+'" saved to your price book (this browser)');
    }
  });
}
function linesFromTakeoff(){
  const n = linesFromTakeoffCore();
  if(!n){ say(categories.length ? "Every category already has a line" : "Measure something first — each category becomes a line"); return; }
  changed(); renderTab(); updHdr(); say("⤓ "+n+" line"+(n>1?"s":"")+" from the takeoff — now add your prices");
}
function linesFromTakeoffCore(){
  const have = new Set(EST.lines.map(l => l.cat).filter(Boolean));
  let n = 0;
  for(const c of orderedCats()){
    if(isChildCat(c) || have.has(c.id)) continue;
    const meas = bestMeas(c.id), book = (lsGet(LS.book, []) || []).find(x => x.desc.toLowerCase()===c.name.toLowerCase());
    EST.lines.push({id:uid(), group:c.name, desc:c.name, cat:c.id, meas, factor:1, qty:0, unit:MEAS[meas][0], waste:0,
      mat:book ? book.mat : 0, hrs:book ? book.hrs : 0, equip:book ? book.equip : 0, sub:book ? book.sub : 0, note:"", src:book ? "From your price book" : "", tax:true});
    n++;
  }
  return n;
}
async function aiDraftEstimate(){
  const err = $("eErr"); err.hidden = true;
  if(!takeoffSummary().length){ err.textContent = "Measure something first (or use ✨ AI takeoff) — the AI drafts the estimate from your categories."; err.hidden = false; return; }
  if(!aiOn()){ buildFromTakeoff(); changed(); renderTab(); const e2 = $("eErr"); e2.style.color = "var(--dim)"; e2.textContent = AI_OFF+" Lines were made from your takeoff (with your price book's prices where they match) — type the rest."; e2.hidden = false; return; }
  if(EST.lines.length && !window.confirm("The AI writes the whole price again from your takeoff. What's in the price now is replaced. Go on?")) return;
  const stop = busy($("eBusy"), "Drafting the estimate from your takeoff — under a minute");
  try{
    const d = await draftEstimateCore();
    changed(); renderTab(); updHdr();
    if(Array.isArray(d.notes) && d.notes.length){ const e2 = $("eErr"); e2.style.color = "var(--dim)"; e2.textContent = "AI notes: "+d.notes.join(" · "); e2.hidden = false; }
    say("✨ "+d.n+" estimate lines drafted — check every price", 7000);
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; }
  finally{ stop(); }
}
async function draftEstimateCore(){
  const tk = takeoffSummary();
    const J = EST.job, where = [J.city, J.state, J.zip].filter(Boolean).join(", ") || "unknown (assume US national averages)";
    const book = (lsGet(LS.book, []) || []).slice(-80);
    const schema = S.obj({lines:S.arr(S.obj({group:S.str, desc:S.str, category_id:S.str, measure:S.en("sf", "sy", "acre", "lf", "perim", "ea", "cy", "manual"), factor:S.num,
      manual_qty:S.num, unit:S.str, waste_pct:S.num, material_per_unit:S.num, labor_hours_per_unit:S.num, equipment_per_unit:S.num, sub_per_unit:S.num, note:S.str})), notes:S.arr(S.str)});
    const r = await askAI({maxTokens:12000, schema,
      system:"You are a senior estimator for a small contracting business. You turn a quantity takeoff into a complete, practical estimate an owner can check line by line: the work items with material, labor production (hours per unit for a typical crew), equipment and subcontract costs per unit, plus the items a takeoff misses (mobilization, delivery, disposal/dumpster, prep, cleanup). Link each line to a takeoff category where its quantity comes from that category (measure + factor, e.g. mulch CY from a bed area, edging LF from a bed perimeter, base gravel from a paver area with factor 4in/12/27 for CY). Lines not tied to a category use measure \"manual\" with manual_qty. Material costs are typical contractor prices for the job's area; say in the note what each price assumes, in 12 words or fewer. Never inflate; when unsure, use a middle value and note it.",
      content:[{type:"text", text:"Job location: "+where+"\nLabor rate $/hr: "+EST.rates.labor+"\nTakeoff categories (id, name, quantities, notes, material estimate):\n"+
        tk.map(c => "- id "+c.id+": "+c.name+" — "+c.qty+(c.notes ? " — notes: "+c.notes : "")+(c.materials ? " — materials: "+c.materials : "")).join("\n")+
        (book.length ? "\n\nThe contractor's own price book (use these numbers when a line matches):\n"+book.map(b => "- "+b.desc+" per "+b.unit+": material $"+b.mat+", labor "+b.hrs+" h, equipment $"+b.equip+", sub $"+b.sub).join("\n") : "")+
        "\n\nDraft the estimate lines."}]});
    const d = parseJSON(r.text);
    if(!(d.lines || []).length) throw new Error("The AI didn't return any lines — try again.");
    EST.lines = []; EST.works = []; EST.skip = []; lastGone = null; openWork = "";   // the draft takes the place of what was there (asked first); adding to it would count the work twice
    let n = 0;
    for(const x of d.lines || []){
      const cat = x.category_id && catOf(x.category_id) ? x.category_id : "", meas = cat && MEAS[x.measure] ? x.measure : "";
      EST.lines.push({id:uid(), group:String(x.group||"General").slice(0, 120), desc:String(x.desc||"").slice(0, 300), cat:meas ? cat : "", meas,
        factor:meas ? (num(x.factor) || 1) : 1, qty:meas ? 0 : num(x.manual_qty), unit:String(x.unit || (meas ? MEAS[meas][0] : "EA")).slice(0, 20), waste:num(x.waste_pct),
        mat:r2(num(x.material_per_unit)), hrs:+num(x.labor_hours_per_unit).toFixed(4), equip:r2(num(x.equipment_per_unit)), sub:r2(num(x.sub_per_unit)),
        note:String(x.note||"").slice(0, 1000), src:"✨ AI estimate — check: "+String(x.note||"").slice(0, 400), tax:true});
      n++;
    }
    d.n = n; return d;
}
// ======================= 🏷️ local prices (AI estimates + the store's own search to check them) =======================
const STORE_SEARCH = {
  "Home Depot": q => "https://www.homedepot.com/s/"+encodeURIComponent(q),
  "Lowe's": q => "https://www.lowes.com/search?searchTerm="+encodeURIComponent(q),
  "Menards": q => "https://www.menards.com/main/search.html?search="+encodeURIComponent(q),
  "Ace Hardware": q => "https://www.acehardware.com/search?query="+encodeURIComponent(q),
  "Tractor Supply": q => "https://www.tractorsupply.com/tsc/search/"+encodeURIComponent(q),
  "Walmart": q => "https://www.walmart.com/search?q="+encodeURIComponent(q),
  "SiteOne Landscape Supply": q => "https://www.siteone.com/en/search/?text="+encodeURIComponent(q),
};
const gsearch = q => "https://www.google.com/search?q="+encodeURIComponent(q);
function storeLink(store, q, zip){ const f = STORE_SEARCH[store]; return f ? f(q) : gsearch(q+" "+(store && !/local/i.test(store) ? store+" " : "supply yard ")+"near "+(zip||"")); }
// ---- the arithmetic is the app's, never the AI's: shelf price ÷ what one package holds, in the line's unit
const UNIT_FAMILY = {CF:["v", 1], CY:["v", 27], GAL:["v", 0.133681], QT:["v", 0.03342], SF:["a", 1], SY:["a", 9], AC:["a", 43560], MSF:["a", 1000],
  LF:["l", 1], IN:["l", 1/12], YD:["l", 3], LB:["w", 1], OZ:["w", 1/16], TON:["w", 2000], KG:["w", 2.20462], EA:["n", 1], DZ:["n", 12], PR:["n", 2]};
const UNIT_WORDS = [[/^(cu(bic)? ?(ft|feet|foot)|cf|ft3|ft³)$/, "CF"], [/^(cu(bic)? ?(yds?|yards?)|cy|yd3|yd³)$/, "CY"], [/^(gal|gallons?)$/, "GAL"], [/^(qts?|quarts?)$/, "QT"],
  [/^(sq(uare)? ?(ft|feet|foot)|sf|sqft|ft2|ft²)$/, "SF"], [/^(sq(uare)? ?(yds?|yards?)|sy|yd2|yd²)$/, "SY"], [/^(ac|acres?)$/, "AC"], [/^msf$/, "MSF"],
  [/^(lf|ft|feet|foot|lin(ear|eal)? ?(ft|feet|foot)|')$/, "LF"], [/^(in|inch|inches|")$/, "IN"], [/^(yds?|yards?)$/, "YD"], [/^(lbs?|pounds?|#)$/, "LB"], [/^(oz|ounces?)$/, "OZ"],
  [/^(tons?|tn)$/, "TON"], [/^(kgs?)$/, "KG"], [/^(ea|each|pcs?|pieces?|units?|count|ct|plants?|trees?|shrubs?|items?)$/, "EA"], [/^(dz|dozens?)$/, "DZ"], [/^(pr|pairs?)$/, "PR"]];
function unitCode(u){ const t = String(u||"").toLowerCase().replace(/[.\-]/g, " ").replace(/\s+/g, " ").trim(); const hit = UNIT_WORDS.find(([rx]) => rx.test(t)); return hit ? hit[1] : ""; }
// pounds in a cubic foot, only to go between weight and volume (gravel sold by the ton for a line in CY)
const LB_PER_CF = [[/concrete|cement|mortar/i, 133], [/gravel|stone|aggregate|crushed|rock|sand|qp|item 4/i, 100], [/topsoil|top soil|soil|fill|loam/i, 80], [/compost|manure|peat/i, 45]];
// → {per, holds (line units in one package), text} or null when the package can't be turned into the line's unit
function pricePer(p, l){
  let lu = unitCode(lineUnit(l)), pu = unitCode(p.pack_unit), size = p.pack_size, how = "";
  if(!(p.price > 0) || !lu) return null;
  if(lu==="YD") lu = "CY";
  const name = String(p.product||""), [lf, lk] = UNIT_FAMILY[lu];
  // the size printed in the product's name wins over the size the AI wrote
  const printed = [...name.matchAll(/(\d+(?:\.\d+)?)[\s-]*(cu(?:bic)?\.?[\s-]*(?:ft|feet|foot|yds?|yards?)|sq(?:uare)?\.?[\s-]*(?:ft|feet|foot))\b/gi)].map(m => [+m[1], unitCode(m[2])]).find(([n, u]) => n > 0 && u && UNIT_FAMILY[u][0]===lf);
  const each = /^(ea|each|pc|piece|paver|block|brick|slab|stone|unit|sheet|panel)s?$/i.test(p.price_unit.trim());
  const dims = lf==="a" && each && name.match(/(\d+(?:\.\d+)?)[\s-]*(in\.?|"|ft\.?|')?\s*[x×]\s*(\d+(?:\.\d+)?)[\s-]*(in\.?|"|ft\.?|')?/i);
  if(printed && !(pu && UNIT_FAMILY[pu][0]===lf && Math.abs(size*UNIT_FAMILY[pu][1] - printed[0]*UNIT_FAMILY[printed[1]][1]) < 0.02*printed[0]*UNIT_FAMILY[printed[1]][1])){ size = printed[0]; pu = printed[1]; }
  else if(!printed && dims){ const ft = u => /^(ft|')/i.test(u||"") ? 1 : 1/12; size = +(dims[1]*ft(dims[2]||dims[4])*dims[3]*ft(dims[4]||dims[2])).toFixed(4); pu = "SF"; }
  if(!pu || !(size > 0)) return null;
  const [pf, pk] = UNIT_FAMILY[pu];
  let holds = 0;
  if(pf===lf) holds = size*pk/lk;
  else if((pf==="w" && lf==="v") || (pf==="v" && lf==="w")){
    const d = LB_PER_CF.find(([rx]) => rx.test(name+" "+l.desc)); if(!d) return null;
    holds = pf==="w" ? size*pk/d[1]/lk : size*pk*d[1]/lk; how = " (about "+nfmt(d[1]*27/2000, 2)+" tons per CY)";
  }
  if(!(holds > 0)) return null;
  const per = p.price/holds, n = v => nfmt(v, v < 1 ? 3 : 2);
  return {per:per < 1 ? Math.round(per*1000)/1000 : r2(per), holds, text:money(p.price)+" ÷ "+n(size)+" "+pu+(Math.abs(holds - size) > 1e-9 ? " = "+n(holds)+" "+lu : "")+how};
}
// only what a store can sell: a line with labor, machine or subcontract cost and no material isn't a product
const NOT_SOLD = /\((labor|mano de obra)\)|^labou?r\b/i, WORK_WORDS = /\b(labou?r|install(ation)?|spread|dig|excavat\w*|mobiliz\w*|haul\w*|disposal|dumpster|clean ?up|rental|permits?|skid steer|mano de obra)\b/i;
function storeSells(l){
  if(!l.desc || NOT_SOLD.test(l.desc) || /^(ls|hrs?|hours?|days?|wks?|mo|trips?|loads?)$/i.test(lineUnit(l).trim())) return false;
  if(l.mat > 0) return true;
  return !(l.hrs > 0 || l.equip > 0 || l.sub > 0 || WORK_WORDS.test(l.desc));
}
const PRICE_SYSTEM = `You know typical shelf prices of construction and landscape materials at US stores. For each numbered estimate line, give one product that matches it at one or two of the given stores.

Answer with plain lines only, fields separated by " | ", nothing before or after:
PRICE | line number | store | product as the store lists it, with its size | short search phrase for that store's website | price of ONE package in dollars | what is sold (bag, roll, pallet, each, cubic yard, ton) | how much ONE package holds or covers, number only | its unit
SKIP | line number | reason of at most 8 words

Rules:
- Never convert the price to the line's unit and never do any arithmetic: the app does it. Give the package's own price and size.
- Each line says which size to give. Stores sell materials by the bag, roll, pallet or piece: that is what you price, and it is never a reason to SKIP.
- Don't adjust, round up or blend a price. A bag has the bag's price. Only a supply yard sells by the cubic yard or ton.
- Realistic middle prices for the region. Use SKIP only when the line is work, a machine, a rental or a service, or when the words don't say what material it is.

Example for "1 | Mulch 3in | cubic feet in one package", "2 | Edging | feet of one piece", "3 | Sod | square feet one package covers" and "4 | Install edging | feet of one piece":
PRICE | 1 | Home Depot | Brown Mulch 2 cu. ft. bag | brown mulch 2 cu ft | 3.97 | bag | 2 | cu ft
PRICE | 1 | Local supply yards & nurseries | Bulk brown mulch | bulk mulch delivery | 42 | cubic yard | 1 | CY
PRICE | 2 | Lowe's | Aluminum Landscape Edging 8 ft. | aluminum landscape edging | 18.98 | each | 8 | ft
PRICE | 3 | Lowe's | Fescue Sod, 500 sq. ft. pallet | fescue sod pallet | 380 | pallet | 500 | sq ft
SKIP | 4 | labor, not a store product`;
const SIZE_ASK = {v:"cubic feet in one package (cubic yards when sold in bulk)", a:"square feet one package covers", l:"feet of one piece or roll", w:"pounds in one package", n:"how many of these one package gives (1 when sold each)"};
function readPriceLines(text, lines, stores){
  const D = {results:[], notes:[]}, plain = t => String(t||"").toLowerCase().replace(/^the /, "").replace(/[^a-z]/g, "");
  let read = 0;
  for(const raw of String(text||"").split(/\r?\n/)){
    const f = raw.replace(/^[\s\-*`]+/, "").split("|").map(x => x.trim()), k = f[0].toUpperCase();
    if(k!=="PRICE" && k!=="SKIP") continue;
    read++;
    const l = lines[parseInt(f[1], 10) - 1]; if(!l) continue;
    if(k==="SKIP"){ D.notes.push(dShow(l.desc)+": "+(f[2] || "no price")); continue; }
    const st = stores.find(x => plain(x)===plain(f[2])) || stores.find(x => plain(f[2]).length > 3 && plain(x).startsWith(plain(f[2]).slice(0, 5)));
    const price = parseFloat(String(f[5]||"").replace(/[$,\s]/g, "")), size = String(f[7]||"").replace(/,/g, "").match(/^\D*?(\d+(?:\.\d+)?)\s*(.*)$/);
    if(!st || !f[3] || !(price > 0) || /\b(labou?r|rental|installation|service)\b/i.test(f[3])) continue;
    D.results.push(cleanPrice({line_id:l.id, retailer:st, product:f[3], price, price_unit:f[6], pack_size:size ? +size[1] : 0, pack_unit:unitCode(f[8]) || unitCode(size && size[2]),
      url:storeLink(st, String(f[4] || f[3]).slice(0, 120), EST.job.zip), note:"typical price — check it"}));
  }
  for(const l of lines) if(read && !D.results.some(p => p.line_id===l.id) && !D.notes.some(t => t.startsWith(dShow(l.desc)+":"))) D.notes.push(dShow(l.desc));
  if(!read) throw new Error("The AI's answer couldn't be read — try again.");
  return D;
}
const RETAILERS = ["Home Depot", "Lowe's", "Menards", "Ace Hardware", "Tractor Supply", "Walmart", "SiteOne Landscape Supply", "Local supply yards & nurseries"];
function renderPrices(){
  const P = EST.prices, matLines = EST.lines.filter(storeSells), leftOut = EST.lines.filter(l => l.desc).length - matLines.length;
  const res = P.results || [];
  let rows = "";
  for(const p of res){
    const l = lineById(p.line_id), c = l && pricePer(p, l), sold = p.price_unit.trim();
    const packs = c && !/^(cy|sf|lf|lb|ton|cubic yards?|yards?|tons?|square (foot|feet)|(linear )?(foot|feet)|pounds?)$/i.test(sold) && !(sold && c.holds===1) ? Math.ceil(lineQty(l)/c.holds - 1e-6) : 0;
    const tips = c ? [packs > 0 ? "about "+nfmt(packs, 0)+" "+(!sold ? "packages" : /^(each|ea|pc|piece)s?$/i.test(sold) ? "pieces" : packs===1 || /s$/i.test(sold) ? sold : sold+(/(x|ch|sh)$/i.test(sold) ? "es" : "s"))+" for this line" : "", packs > 30 && /bag/i.test(sold) && /^(cy|ton)$/i.test(lineUnit(l)) ? "that many bags: ask a supply yard for a bulk price" : "",
      l.mat > 0 && (c.per > l.mat*2.5 || c.per < l.mat/2.5) ? "very different from the "+money(l.mat)+" in your estimate — check it" : ""].filter(Boolean) : [];
    rows += `<tr><td${l ? " data-nt" : ""}>${esc(l ? dShow(l.desc) : "(line removed)")}</td><td>${esc(p.retailer)}${p.store ? '<div class="eSrc">'+esc(p.store)+'</div>' : ""}</td>
      <td><span data-nt>${esc(p.product)}</span> · ${link(p.url, "check price ↗")}<div class="eSrc">${esc(p.note)}</div></td>
      <td class="n">${p.price ? money(p.price) : "—"}<div class="eSrc">${esc(p.price_unit)}</div></td>
      <td class="n">${c ? "<b>"+(c.per < 1 ? "$"+c.per.toFixed(3).replace(/0$/, "") : money(c.per))+"</b> / "+esc(lineUnit(l)) : "—"}<div class="eSrc">${esc(c ? c.text : p.price ? "can't be turned into "+(l ? lineUnit(l) : "the line's unit")+" — check the size" : "")}</div>${tips.map(t => '<div class="eSrc">'+esc(t)+'</div>').join("")}</td>
      <td>${c ? '<button class="btn" data-use="'+esc(p.line_id)+'" data-pr="'+c.per+'" data-u="'+esc(p.url)+'" data-r="'+esc(p.retailer)+'">Use</button>' : ""}</td></tr>`;
  }
  $("eMain").innerHTML = jobCard() + `<div class="eCard"><h3>🏷️ Local material prices</h3>
    <p class="eD">${aiOn() ? "The AI gives the typical price at the stores you pick, near the job's zip code, for the materials in your estimate, and the app converts it to the line's unit (e.g. $ per bag → $ per CY) and shows the math. The AI can't see today's prices, so these are estimates: each one has a link that opens that store's own search for the product, so you can check today's price before you bid." : "Pick your stores: each material gets a link that opens that store's own search, so you see today's price and type it into the estimate."}</p>
    <div class="eRow" id="eRet">${RETAILERS.map(r => '<label class="eRow" style="gap:4px"><input type="checkbox" value="'+esc(r)+'"'+(P.retailers.includes(r) ? " checked" : "")+'> '+esc(r)+'</label>').join("")}</div>
    <div class="eRow" style="margin-top:10px"><span class="eD" style="margin:0">${matLines.length ? "Lines to price:" : leftOut ? "No materials in the estimate yet." : "Add estimate lines first."}</span>
      ${matLines.length ? '<select id="ePrLines" multiple size="'+Math.min(6, matLines.length)+'" style="min-width:260px">'+matLines.map(l => '<option value="'+esc(l.id)+'" selected>'+esc(dShow(l.desc)+" ("+lineUnit(l)+")")+'</option>').join("")+'</select>' : ""}
      <button class="btn primary" id="ePrGo" ${matLines.length ? "" : "disabled"}>${aiOn() ? "🔎 Get local prices" : "🔗 Get the store links"}</button></div>
    ${leftOut ? '<p class="eSrc" style="margin:6px 0 0">'+(leftOut===1 ? "1 line isn't listed" : leftOut+" lines aren't listed")+": labor, machines and services aren't sold in stores.</p>" : ""}
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
    ${res.length ? `<p class="eD" style="margin-top:10px">${res.some(p => p.price > 0) ? "AI estimates" : "Store links"} from ${esc(P.at)} near ${esc([EST.job.city, EST.job.state, EST.job.zip].filter(Boolean).join(", "))}</p>
      <div class="eTableWrap"><table class="eTable"><thead><tr><th>Estimate line</th><th>Store</th><th>Product</th><th class="n">Typical price</th><th class="n">Per line unit</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${P.sources.length ? '<p class="eSrc" style="margin-top:8px">Sources: '+P.sources.slice(0, 20).map(s => link(s.url, s.title || hostOf(s.url))).join(" · ")+'</p>' : ""}` : ""}
  </div>`;
  wireJob($("eMain"));
  $("eRet").onchange = () => { P.retailers = [...$("eRet").querySelectorAll("input:checked")].map(i => i.value); changed(); };
  if($("ePrGo")) $("ePrGo").onclick = findPrices;
  $("eMain").querySelectorAll("[data-use]").forEach(b => b.onclick = () => {
    const l = lineById(b.dataset.use); if(!l) return;
    l.mat = num(b.dataset.pr); l.src = "🏷️ "+b.dataset.r+" typical price (AI estimate), "+P.at+(b.dataset.u ? " — check: "+b.dataset.u : "");
    changed(); updHdr(); say("Material price set to "+money(l.mat)+" / "+lineUnit(l)+" for "+dShow(l.desc));
  });
}
async function findPrices(){
  const err = $("eErr"); err.hidden = true;
  const J = EST.job;
  if(!J.zip && !J.city){ err.textContent = "Type the job's zip code (or city) first."; err.hidden = false; return; }
  const ids = $("ePrLines") ? [...$("ePrLines").selectedOptions].map(o => o.value) : [];
  const lines = EST.lines.filter(l => ids.includes(l.id) && storeSells(l)).slice(0, 20);
  if(!lines.length){ err.textContent = "Pick the lines to price."; err.hidden = false; return; }
  const stores = EST.prices.retailers.length ? EST.prices.retailers : ["Home Depot", "Lowe's"];
  if(!aiOn()){   // no AI: a link to each store's own search for each line, to look the price up
    const ok = new Set(lines.map(l => l.id));
    const got = lines.flatMap(l => stores.map(st => cleanPrice({line_id:l.id, retailer:st, product:l.desc, price:0, price_unit:"", note:"open the link, then type the price in the estimate"})).map(c => (c.url = storeLink(c.retailer, c.product, J.zip), c)));
    EST.prices.results = [...EST.prices.results.filter(p => !ok.has(p.line_id)), ...got]; EST.prices.sources = []; EST.prices.at = today();
    changed(); renderTab(); say("🔗 Store links ready", 6000); return;
  }
  const stop = busy($("eBusy"), "Getting typical prices near "+(J.zip || J.city)+" — under a minute");
  $("ePrGo").disabled = true;
  try{
    const r = await askAI({maxTokens:4000, system:PRICE_SYSTEM,
      content:[{type:"text", text:"Job zip code: "+(J.zip||"?")+" · "+[J.city, J.state].filter(Boolean).join(", ")+"\nStores: "+stores.join(", ")+
        "\n\nEstimate lines (number | description | size to give | notes):\n"+lines.map((l, i) => (i+1)+" | "+l.desc.replace(/\|/g, "/")+" | "+(SIZE_ASK[(UNIT_FAMILY[unitCode(lineUnit(l))] || ["n"])[0]])+" | "+(l.note||"").replace(/[|\n]/g, " ").slice(0, 200)).join("\n")}]});
    const d = readPriceLines(r.text, lines, stores), ok = new Set(lines.map(l => l.id)), got = d.results;
    EST.prices.results = [...EST.prices.results.filter(p => !ok.has(p.line_id)), ...got];
    EST.prices.sources = [];
    EST.prices.at = today();
    changed(); renderTab();
    if(d.notes.length){ const e2 = $("eErr"); e2.style.color = "var(--dim)"; e2.textContent = "No price for — "+d.notes.join(" · "); e2.hidden = false; }
    say("🏷️ "+got.length+" typical prices — check one with its link, then press Use", 6000);
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; if($("ePrGo")) $("ePrGo").disabled = false; }
  finally{ stop(); }
}

// ======================= 🏛️ permits (AI guidance + links to the city's own pages) =======================
function renderPermits(){
  const P = EST.permits;
  let h = jobCard() + `<div class="eCard"><h3>🏛️ Permits for this job</h3>
    <p class="eD">${aiOn() ? "The AI tells you what this job's work usually needs in that city: which permits, typical fees, how to apply, inspections and contractor licences — with links to find the building department, its permit portal and the permits already on file for the property." : "Links to find the building department, its permit portal and the permits already on file for the property."} <span>Rules change and depend on the details: confirm with the building department before you start work.</span></p>
    <label class="eF" style="max-width:none">Work description (filled from the estimate — edit it)<textarea id="ePmWork" rows="3">${esc(workDescription())}</textarea></label>
    <div class="eRow" style="margin-top:8px"><button class="btn primary" id="ePmGo">${aiOn() ? "🔎 Look up permits" : "🔗 Get the links"}</button></div>
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div></div>`;
  if(P){
    const d = P.department, cls = {required:"req", likely:"lo", maybe:"", "not needed":"hi"};
    h += `<div class="eCard"><h3><span data-nt>${esc(P.jurisdiction || "—")}</span> <span class="eSrc">${P.permits.length ? "AI guidance, " : ""}${esc(P.at)} — confirm with the city</span></h3>
      ${d.name || d.url ? '<p class="eD"><b data-nt>'+esc(d.name || P.jurisdiction)+'</b>'+(d.phone ? " · "+esc(d.phone) : "")+(d.address ? " · "+esc(d.address) : "")+(d.url ? " · "+link(d.url, "find their website ↗") : "")+(d.portal ? " · "+link(d.portal, "find the permit portal ↗") : "")+'</p>' : ""}
      ${P.permits.length ? `<table class="eTable"><thead><tr><th>Permit</th><th>Needed?</th><th>Why</th><th>Fee</th><th></th></tr></thead><tbody>
      ${P.permits.map((x, i) => '<tr><td><b>'+esc(x.name)+'</b>'+(x.notes ? '<div class="eSrc">'+esc(x.notes)+'</div>' : "")+'</td><td><span class="eChip '+(cls[x.needed]||"")+'">'+esc(x.needed)+'</span></td><td>'+esc(x.why)+'</td><td>'+esc(x.fee)+'</td><td>'+(x.url ? link(x.url, "look it up ↗") : "")+
        (x.needed!=="not needed" ? ' <button class="btn" data-pfee="'+i+'" title="Add a line for this permit to the estimate">＋ Estimate</button>' : "")+'</td></tr>').join("")}
      </tbody></table>` : ""}
      ${P.licensing.length ? '<h3 style="margin-top:12px">Contractor licensing</h3><ul>'+P.licensing.map(x => '<li><b>'+esc(x.name)+'</b> — '+esc(x.notes)+(x.url ? " "+link(x.url, "link") : "")+'</li>').join("")+'</ul>' : ""}
      ${P.inspections.length ? '<h3 style="margin-top:12px">Inspections</h3><ul>'+P.inspections.map(x => '<li>'+esc(x)+'</li>').join("")+'</ul>' : ""}
      ${P.timeline ? '<p class="eD"><b>Timeline:</b> '+esc(P.timeline)+'</p>' : ""}
      <h3 style="margin-top:12px">Permit history for the property</h3><p class="eD">${esc(P.records.how)} ${P.records.url ? link(P.records.url, "Find the permits on file ↗") : ""}</p>
      ${P.records.found.length ? '<table class="eTable"><thead><tr><th>Permit #</th><th>Type</th><th>Status</th><th>Date</th><th>Description</th></tr></thead><tbody>'+P.records.found.map(x => '<tr><td>'+esc(x.number)+'</td><td>'+esc(x.type)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.date)+'</td><td>'+esc(x.desc)+'</td></tr>').join("")+'</tbody></table>' : ""}
      ${P.notes.length ? '<div class="eNote">'+P.notes.map(esc).join("<br>")+'</div>' : ""}
      ${P.sources.length ? '<p class="eSrc">Sources: '+P.sources.slice(0, 20).map(s => link(s.url, s.title || hostOf(s.url))).join(" · ")+'</p>' : ""}</div>`;
  }
  $("eMain").innerHTML = h;
  wireJob($("eMain"));
  $("ePmGo").onclick = findPermits;
  $("eMain").querySelectorAll("[data-pfee]").forEach(b => b.onclick = () => {
    const x = P.permits[+b.dataset.pfee]; if(!x) return;
    const fee = (String(x.fee).match(/\$\s*([\d,]+(?:\.\d+)?)/) || [])[1];
    EST.lines.push({id:uid(), group:"Permits & fees", desc:x.name, cat:"", meas:"", factor:1, qty:1, unit:"LS", waste:0, mat:0, hrs:0, equip:0, sub:fee ? num(fee) : 0,
      note:x.fee, src:"🏛️ "+(P.jurisdiction||"")+" — "+x.fee+(x.url ? " — "+x.url : ""), tax:false});
    changed(); updHdr(); say("Added “"+x.name+"” to the estimate"+(fee ? " at $"+fee : " — put in the fee"));
  });
}
function workDescription(){
  const groups = [...new Set(EST.lines.map(l => l.group).filter(Boolean))];
  const items = EST.lines.length ? EST.lines.map(l => dShow(l.desc)+" ("+nfmt(lineQty(l), 0)+" "+lineUnit(l)+")").slice(0, 40) : takeoffSummary().map(c => c.name+" ("+c.qty+")");
  return (groups.length ? groups.join(", ")+": " : "")+items.join("; ");
}
async function findPermits(){
  const err = $("eErr"); err.hidden = true;
  const J = EST.job;
  if(!(J.city || J.zip)){ err.textContent = "Type the job's city and state (or zip code) first."; err.hidden = false; return; }
  const work = $("ePmWork").value.trim().slice(0, 4000);
  if(!aiOn()){   // no AI: the links to find the department, its portal and the property's permits
    const place = [J.city, J.state].filter(Boolean).join(" ") || J.zip;
    EST.permits = cleanPermits({jurisdiction:place, at:today(), department:{name:"", url:gsearch(place+" building department permits"), portal:gsearch(place+" building permit online portal apply")},
      permits:[], licensing:[], records:{how:"Most cities let you look up permits on file online or by a records request.", url:gsearch(place+" property permit history lookup"+(J.address ? " "+J.address : "")), found:[]},
      inspections:[], timeline:"", notes:["Use the links above to find what this job needs."], sources:[]});
    changed(); renderTab(); return;
  }
  const stop = busy($("eBusy"), "Checking permits for "+([J.city, J.state].filter(Boolean).join(", ") || J.zip)+" — under a minute");
  $("ePmGo").disabled = true;
  try{
    const schema = S.obj({jurisdiction:S.str, department:S.obj({name:S.str}),
      permits:S.arr(S.obj({name:S.str, needed:S.en("required", "likely", "maybe", "not needed"), why:S.str, fee:S.str, notes:S.str})),
      licensing:S.arr(S.obj({name:S.str, notes:S.str})), records:S.obj({how:S.str}), inspections:S.arr(S.str), timeline:S.str, notes:S.arr(S.str)});
    const r = await askAI({maxTokens:6000, schema,
      system:"You help a contractor find the permits a job needs. Work out which city, town or village (and county) has jurisdiction over the property and name its building department. Say which permits this work usually needs there (required / likely / maybe / not needed) and why, the usual fee or how it is worked out (write \"ask the department\" when you don't know it), how to apply, inspections, typical review time and contractor licensing (state, county or city licences, e.g. a county home-improvement licence). For the property's permit history say how it's usually looked up there (online lookup, records/FOIL request, or in person). Never give a phone number, street address or permit number, and never invent a fee. Say plainly what must be confirmed with the department.",
      content:[{type:"text", text:"Property: "+[J.address, J.city, J.state, J.zip].filter(Boolean).join(", ")+"\nWork: "+work+"\nToday: "+today()}]});
    const d = parseJSON(r.text), place = [d.jurisdiction || J.city, J.state].filter(Boolean).join(" ");
    d.at = today(); d.sources = [];
    d.department = Object.assign({}, {name:String(d.department && d.department.name || "")}, {url:gsearch(place+" building department permits"), portal:gsearch(place+" building permit online portal apply")});
    (d.permits || []).forEach(x => { if(x) x.url = gsearch(place+" "+x.name+" permit"); });
    (d.licensing || []).forEach(x => { if(x) x.url = gsearch(x.name+" "+(J.state||"")); });
    d.records = {how:(d.records && d.records.how) || "", url:gsearch(place+" property permit history lookup"+(J.address ? " "+J.address : "")), found:[]};
    EST.permits = cleanPermits(d);
    changed(); renderTab();
    say("🏛️ Permits found for "+(EST.permits.jurisdiction || "the job"), 5000);
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; if($("ePmGo")) $("ePmGo").disabled = false; }
  finally{ stop(); }
}

// ======================= 📄 proposal =======================
function company(){ return Object.assign({name:"", address:"", phone:"", email:"", web:"", license:"", pay:"", logo:"", color:"#0B7A47"}, lsGet(LS.company, {}) || {}); }
// "Smith Residence - 24 Elm Street, Scarsdale NY - Landscape Plan" already says where the job is
function addressFromName(){
  const n = (typeof projectName!=="undefined" && projectName) || "", J = EST.job; if(J.address) return;
  const m = n.match(/(?:^|[-–—]\s+)(\d+[\w-]*\s+[^,]{3,60}),\s*([A-Za-z .'-]{2,40}?),?\s+([A-Z]{2})(?:\s+(\d{5}))?(?=\s*(?:$|[-–—,]))/);
  if(m){ J.address = m[1].trim(); J.city = m[2].trim(); J.state = m[3]; J.zip = m[4] || ""; changed(); }
}
// ======================= screen 2 · Proposal: work areas in the contractor's words, and the page the customer gets =======================
// A work area = the estimate lines that share a group. What the customer reads for each line is sayOf(line); the area's own words are work.text.
// It works by itself too: with no plan and no measurements, areas are described, typed or picked, and priced by hand.
const MINE = "Typed by you";   // marks an item written by hand, with its own quantity and customer price
const alone = () => !docs.length && !measurements.length;
function hasWork(){ const c = EST.job.client; return !!(EST.lines.length || c.name || c.email || c.phone || EST.job.address || EST.proposal.ask); }
function propName(){ return [EST.job.client.name || EST.job.address, EST.proposal.number].filter(Boolean).join(" - ") || "Proposal"; }
const ownScope = () => { const P = EST.proposal; return !!(P.scope && P.scope!==P.autoScope && P.own!=="no"); };   // text written before there were work areas: never thrown away
const areas = () => [...new Set(EST.lines.map(l => l.group || "General"))];
const DEPTH_RX = /^(.*?)(\d+(?:\.\d+)?)in\b(.*)$/;
function sayOf(l){   // "" = the customer doesn't read this line (tools, labor already said)
  if(l.say) return l.say;
  const k = String(l.desc||"").toLowerCase().trim(); if(!k) return "";
  const word = x => propEs() && SAY_ES[SAY[x]] || SAY[x];
  if(Object.prototype.hasOwnProperty.call(SAY, k)) return word(k);
  const m = k.match(DEPTH_RX);   // "Mulch 2in" reads like "Mulch 3in", with its own depth
  if(m){ const k0 = Object.keys(SAY).find(x => { const n = x.match(DEPTH_RX); return n && n[1]===m[1] && n[3]===m[3]; }); if(k0) return word(k0).replace(/\d+(?:\.\d+)?/, m[2]); }
  return l.hrs && !l.mat && !l.sub ? "" : custName(l);
}
const freeUnit = g => { const w = workOf(g), q = workQty(g); return !q.linked && !(w && w.key && w.key!=="custom"); };   // own work: any unit, or none
const visItems = g => linesOf(g).filter(l => { const t = sayOf(l); return t && (l.src===MINE || t.toLowerCase()!==g.toLowerCase()); });
const UNIT_WORD = {SF:"sq ft", LF:"linear ft", EA:"how many", CY:"cubic yards", TON:"tons", HR:"hours", DAY:"days"};
const unitWord = u => UNIT_WORD[u] || u;
function amountText(g){ const q = workQty(g); return q.unit==="job" || !(q.q > 0) ? "" : px("about")+" "+nfmt(q.q, 0)+" "+(q.unit==="EA" ? px("total") : px(unitWord(q.unit))); }
// an item typed by hand with its own quantity and customer price ("20 bags × $6"): what it adds up to, and how it reads
const askOf = l => l.src===MINE && l.ask > 0 ? r2(l.ask*(l.qty || 1)) : 0;
const sayQty = l => l.src===MINE && l.qty > 0 && l.qty!==1 ? nfmt(l.qty, 2)+" × "+sayOf(l) : sayOf(l);
// ---- undo for everything done on this screen
let openArea = "", propUndo = [], askNote = null, askFocus = "";
function keepUndo(){
  const P = EST.proposal; if(propUndo.est!==EST){ propUndo = []; propUndo.est = EST; }
  propUndo.push(JSON.stringify({lines:EST.lines, works:EST.works, skip:EST.skip, exclusions:P.exclusions, open:openArea})); if(propUndo.length > 40) propUndo.shift();
}
function undoProp(){
  if(propUndo.est!==EST || !propUndo.length) return;
  const o = JSON.parse(propUndo.pop()); EST.lines = o.lines; EST.works = o.works; EST.skip = o.skip; EST.proposal.exclusions = o.exclusions; openArea = o.open; askNote = null;
}
// ---- changes to an area
function takeOut(g){ for(const l of linesOf(g)) if(l.cat && !EST.skip.includes(l.cat)) EST.skip.push(l.cat); dropWork(g); lastGone = null; if(openArea===g) openArea = ""; }
function renameArea(g, n){
  n = String(n||"").trim().slice(0, 120); if(!n || n===g) return g;
  const nn = freeName(n), w = workOf(g); linesOf(g).forEach(l => { if(!l.cat && l.desc===g && (!l.say || l.say===g)){ l.desc = nn; l.say = ""; } l.group = nn; }); if(w) w.g = nn; if(openArea===g) openArea = nn; return nn;
}
function areaPrice(g, v, by){ const w = needWork(g); w.price = v; w.by = by || "total"; }
function areaQty(g, q){   // a typed amount wins over the plan's: the area stops following the measurement
  const w = needWork(g), was = workQty(g);
  if(was.linked){
    for(const l of linesOf(g)) if(l.cat){
      const b = catOf(l.cat) && l.meas ? takeoffQty(l.cat, l.meas) : 0;
      if(!EST.skip.includes(l.cat)) EST.skip.push(l.cat);
      l.qty = (b||0)*(l.factor==null ? 1 : l.factor); l.cat = ""; l.meas = "";
    }
    w.cat = ""; w.unit = was.unit; w.qty = was.q;
  }
  setWorkQty(g, q);
}
function areaDepth(g, d){   // mulch, topsoil or concrete at another depth: its material and the labor that moves it follow
  const l = linesOf(g).find(x => /^(mulch|topsoil|concrete) \d+(\.\d+)?in$/i.test(x.desc)); if(!l || !(d > 0 && d <= 24)) return;
  const old = +l.desc.match(/(\d+(?:\.\d+)?)in$/i)[1]; if(old===d) return;
  for(const x of linesOf(g)) if((x===l || x.hrs > 0) && Math.abs(x.factor - CY(old)) < 1e-6){ x.factor = CY(d); if(!x.cat) x.qty = x.qty*d/old; }
  l.desc = l.desc.replace(/\d+(?:\.\d+)?in$/i, d+"in");
}
function moveAsk(g, by){   // an item with its own price moves the price of the area
  if(!by) return; const w = needWork(g), now = w.price!=null ? totals().gprice.get(g) || 0 : 0, v = r2(Math.max(0, now + by)); areaPrice(g, v > 0 ? v : null);
}
function addItem(g, words, price, qty){   // something more in an area; a price is what the customer pays for each one
  words = String(words||"").trim().slice(0, 300); if(!words) return null; qty = qty > 0 ? qty : 1;
  const w = needWork(g), first = linesOf(g), t = totals(), costs = (t.groups.get(g) || 0) > 0, blank = !costs && first.length===1 && !first[0].say && first[0].src!==MINE && first[0].desc.toLowerCase()===g.toLowerCase() ? first[0] : null;
  const l = blank || {id:uid(), group:g, desc:words, cat:"", meas:"", factor:1, waste:0, mat:0, hrs:0, equip:0, sub:0, note:"", tax:false};
  Object.assign(l, {desc:words, say:words, src:MINE, qty, unit:qty===1 ? "LS" : "EA", ask:0}); if(!blank) putAfter(g, l);
  if(price > 0){ if(costs && w.price==null && t.calc > 0) l.sub = +(price/t.calc).toFixed(4); else { l.ask = price; moveAsk(g, askOf(l)); } }
  return l;
}
function newArea(name, key, qty){
  if(key && key!=="custom" && tplOf(key)) return addTemplate(key, "", qty||0, name||"");
  const g = addTemplate("custom", "", 0, name || tr("New work")); linesOf(g)[0].desc = g; return g;
}
// ---- works saved by the contractor, to use again in any proposal
const MYW = "pt.myworks";
const myWorks = () => (lsGet(MYW, []) || []).filter(x => x && x.name && Array.isArray(x.lines)).slice(0, 60);
function saveMyWork(g){
  const w = workOf(g) || {}, q = workQty(g), bare = linesOf(g).map(l => ({desc:l.desc, say:l.say||"", factor:l.factor, qty:l.cat && catOf(l.cat) ? (takeoffQty(l.cat, l.meas)||0)*(l.factor==null ? 1 : l.factor) : l.qty, unit:lineUnit(l), waste:l.waste, mat:l.mat, hrs:l.hrs, equip:l.equip, sub:l.sub, ask:l.ask, src:l.src===MINE ? MINE : "", tax:l.tax!==false}));
  lsSet(MYW, [{name:g, text:w.text||"", key:w.key||"", unit:q.unit, qty:q.unit==="job" ? 0 : q.q, price:w.price==null ? null : w.price, by:w.by||"unit", lines:bare}, ...myWorks().filter(x => x.name.toLowerCase()!==g.toLowerCase())].slice(0, 60));
}
function useMyWork(x){
  const g = freeName(String(x.name).slice(0, 120)), e = cleanEst({lines:x.lines.map(l => Object.assign({}, l, {id:uid(), group:g, cat:"", meas:""})), works:[{g, key:x.key, cat:"", qty:x.qty, unit:x.unit, price:x.price, by:x.by, text:x.text}]});
  EST.lines.push(...e.lines); EST.works.push(...e.works); return g;
}
// ---- "Tell me about the job": the contractor's own words become work areas
const kindList = () => Object.entries(TEMPLATES).filter(([k]) => k!=="custom").map(([k, T]) => k+" ("+(T.from==="job" ? "once per job" : T.from==="count" ? "how many" : T.from==="line" ? "linear feet" : "square feet")+") comes with: "+T.items.map(i => SAY[i.desc.toLowerCase()]).filter(Boolean).map((t, i) => (i+1)+". "+t).join("; ")).join("\n");
const ASK_SYSTEM = () => `You help a small contractor build a proposal from what they tell you. The proposal is made of work areas (Lawn, Mulch beds, Patio…). Each area has a name, a short description the customer reads, and items. The contractor may write with mistakes, in English or Spanish. Do only what they ask.

Answer with plain lines only, fields separated by " | ", nothing before or after:
NEW | area name | kind | how much (number only, empty if they didn't say) | unit (sq ft, linear ft, each, cubic yards) | depth in inches (only if they said it) | description for the customer
AREA | number of an area that is already there | new name (empty = keep) | new description (empty = keep)
Lines about the NEW or AREA line just above them:
ADD | one more item, in the customer's words
WORDS | item number | better words for that item
OUT | item number
MUCH | new amount, number only
PRICE | dollars, number only | total or each
Lines on their own:
DROP | number of the area to take out
NOT | something the contractor says is not included
ASK | a short question about something important they left out (at most 2)

Kinds, with the items each one already comes with (never repeat those with ADD):
${kindList()}
other: anything else; give its items with ADD (1 to 5)

Rules:
- One area for each kind of work. If an area for that work is already there, use AREA with its number, not NEW.
- Never make up an amount, a size, a price, a date, a brand or a guarantee. Use only what they wrote. A 20 by 30 patio is 600 sq ft.
- PRICE only when they wrote a price. A new price for work already there ("the patio is 9000 now") is AREA with its number, then PRICE. OUT and DROP only when they ask to take something out.
- Use WORDS when they said a size, plant or material that is different from the item's words.
- The description is 1 or 2 short, plain sentences about what will be done, with the places and plants they named. No prices, no promises, no sales talk.
- Write everything the customer reads in ${propEs() ? "Spanish as used in the United States" : "English"}, spelled correctly.

Example, nothing there yet, "sod in the frnt yard 1200 feet, 10 boxwood by the walk 5 gal, fix sprinkler $450, no permits":
NEW | Front lawn | sod | 1200 | sq ft | | We will prepare the front yard and lay new sod.
NEW | Boxwood along the walk | shrubs | 10 | each | | We will plant boxwood shrubs along the walk.
WORDS | 1 | Supply and plant boxwood shrubs (5 gal.)
NEW | Sprinkler repair | other | | | | We will repair the sprinkler system.
ADD | Find and repair the sprinkler problem
ADD | Test the system when done
PRICE | 450 | total
NOT | Permits
ASK | Which part of the sprinkler system needs repair?`;
const TAKE_WORDS = /\b(remove|take|taking|out|delete|drop|erase|skip|without|don'?t|do not|no|not|cancel|quita\w*|saca\w*|elimina\w*|borra\w*|sin|cancela\w*)\b/i;
const NUM_WORDS = {one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, fifteen:15, twenty:20, thirty:30, forty:40, fifty:50, hundred:100, dozen:12, couple:2, un:1, una:1, uno:1, dos:2, tres:3, cuatro:4, cinco:5, seis:6, siete:7, ocho:8, nueve:9, diez:10, once:11, doce:12, quince:15, veinte:20, treinta:30, cuarenta:40, cincuenta:50, cien:100, docena:12};
function numbersIn(t){
  const s = String(t||"").toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1"), out = [...s.matchAll(/\d+(?:\.\d+)?(\s?k\b)?/g)].map(m => parseFloat(m[0])*(m[1] ? 1000 : 1));
  for(const w of s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]+/g) || []) if(Object.prototype.hasOwnProperty.call(NUM_WORDS, w)) out.push(NUM_WORDS[w]);
  return out;
}
// a number counts only when it's in the contractor's words, or it's two of their numbers multiplied (20 by 30)
function saidNumber(n, list){ return n > 0 && (list.some(x => Math.abs(x-n) < 0.01) || list.some((a, i) => list.some((b, j) => j>i && Math.abs(a*b-n) < 0.5))); }
function readAsk(text){
  const out = [];
  for(const raw of String(text||"").split(/\r?\n/)){
    const f = raw.replace(/^[\s\-*`]+/, "").split("|").map(x => x.trim()), k = f[0].toUpperCase();
    if(/^(NEW|AREA|ADD|WORDS|OUT|MUCH|PRICE|DROP|NOT|ASK)$/.test(k)) { if(k==="ADD" || k==="WORDS") f[f.length-1] = f[f.length-1].replace(/^\d{1,2}[.)]\s+/, ""); out.push([k, ...f.slice(1)]); }
  }
  if(!out.length) throw new Error("The AI's answer couldn't be read — try again.");
  return out;
}
const plainWords = s => String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// without the AI (or when it doesn't answer): one area for each thing written, with the numbers that were written
const NOT_NAMES = new Set("the a an is are now it to of for and with make made change set each every old new que los las una uno unos con para del por son esta ahora haz cambia pon cada nuevo nueva viejo vieja install replace remove repair build plant take out put add instalar poner quitar cambiar reemplazar reparar plantar sacar".split(" "));
const nameWords = s => (plainWords(s).match(/[a-z]{4,}/g) || []).filter(w => !NOT_NAMES.has(w)).map(w => w.replace(/(ing|es|s)$/, "").slice(0, 6));
const sameThing = (a, b) => { const B = nameWords(b); return nameWords(a).some(w => B.some(x => x===w || (Math.min(x.length, w.length) >= 4 && (x.startsWith(w) || w.startsWith(x))))); };
const OUT_FIRST = /^(please |por favor )?(remove|take out|take off|delete|drop|cancel|quit[ae]\w*|sac[ao]\w*|sacar|elimin\w*|borr\w*|cancel\w*)\b/i, NOT_FIRST = /^(no|not|without|skip|don'?t include|not included|sin|no incluye|no incluir)\b[:\s]*/i;
const NEW_VALUE = /\b(is|are|costs?|make|change|set|should be|es|son|cuestan?|cambi\w*|haz|pon|ponle|sube\w*|baja\w*)\b/i;
const areaSays = g => g+" "+((workOf(g)||{}).text||"")+" "+visItems(g).map(sayOf).join(" ");
// work on what's already there (mow, fix, clean, paint…) is never priced like putting in something new
const OTHER_WORK = /\b(mow\w*|cut|cutting|trim\w*|prun\w*|repair\w*|fix\w*|clean|cleaning|paint\w*|stain\w*|seal\w*|power ?wash\w*|pressure ?wash\w*|wash\w*|remov\w*|demolish|tear|haul|deliver\w*|water\w*|fertiliz\w*|weed\w*|aerat\w*|maint\w*|replace|move|reset|level\w*|cort\w*|pod\w+|repar\w*|arregl\w*|limpi\w*|pint\w*|sell\w*|lav\w*|quit\w*|saca\w*|demol\w*|entreg\w*|rieg\w*|fertiliz\w*|desyerb\w*|mant\w*|reemplaz\w*|cambi\w*|mover|nivel\w*)\b/;
const HOW_MUCH = /\b\d+(?:\.\d+)?\s*(?:'|ft|feet|pies)?\s*(?:x|by|por)\s*\d+(?:\.\d+)?\s*(?:sq\.? ?ft|square feet|ft|feet|pies|')?|\b\d+(?:\.\d+)?\s*(?:sq\.? ?ft\.?|square feet|square foot|sf|linear feet|lin\.? ?ft|lf|feet|ft|pies cuadrados|pies lineales|pies|cubic yards?|cu\.? ?yds?|cy|yards?|yds?|yardas?)\b(?!\s*(?:tall|high|wide|deep|long|alto|altos|alta|altas|de alto|ancho|de ancho))(?:\s+(?:of|de)\b)?/i;
function splitAsk(text){
  const out = [], list = areas(), s = String(text||"").replace(/(\d),(?=\d{3}\b)/g, "$1");
  for(const raw of s.split(/[\n;,]+|\.(?!\d)|\s(?:and|y|then|luego)\s/i)){
    let p = raw.trim().replace(/^(and|y|then|also|we will|we'll|i will|i want|i need|put|add|install|poner|instalar)\s+/i, ""); if(p.length < 3) continue;
    const low = plainWords(p).replace(/clean[\s-]up/g, "cleanup"), hit = Object.entries(TEMPLATES).flatMap(([k, T]) => T.keys.filter(w => new RegExp("\\b"+w+"(s|es)?\\b").test(low)).map(w => [w.length, k])).sort((a, b) => b[0]-a[0])[0], own = OTHER_WORK.test(low) && !(hit && hit[1]==="cleanup") && !/\b(install|new|plant|instalar|sembrar|poner)\b/.test(plainWords(raw)), key = hit && !own ? hit[1] : "";
    const at = list.findIndex(g => low.includes(plainWords(g)) || (key && (workOf(g)||{}).key===key));
    const first = plainWords(raw.trim()), named = at >= 0 ? at : [g => g, areaSays].reduce((i, f) => i >= 0 ? i : list.findIndex(g => sameThing(f(g), low)), -1);
    if(OUT_FIRST.test(first) || NOT_FIRST.test(first)){   // "take out the doors" · "no permits"; "remove old deck" with no such area is work to do
      if(named >= 0){ out.push(["DROP", String(named+1)]); continue; }
      if(NOT_FIRST.test(first)){ const x = p.replace(NOT_FIRST, "").trim(); if(x) out.push(["NOT", /^permi(t|so)s?$/i.test(x) ? (propEs() ? "Permisos" : "Permits") : x.charAt(0).toUpperCase()+x.slice(1)]); continue; }
    }
    const nums = numbersIn(low), one = low.match(/\$\s?(\d+(?:\.\d+)?)\s*(?:each|ea\b|apiece|a piece|per\b|cada|c\/u|por (?:pie|pieza|unidad|metro))/) || (nums.length > 1 && low.match(/(\d+(?:\.\d+)?)\s*(?:dollars?|dolares|bucks)?\s*(?:each|ea\b|apiece|a piece|cada un[oa]|c\/u)/));
    if(named >= 0 && NEW_VALUE.test(low) && nums.length===1){ out.push(["AREA", String(named+1), "", ""], /\$|dollar|dolar|price|precio|cost|cuesta/.test(low) || (/\b(is|are|es|son)\b/.test(low) && nums[0] >= 100) ? ["PRICE", String(nums[0]), "total"] : ["MUCH", String(nums[0])]); continue; }
    const price = one || low.match(/\$\s?(\d+(?:\.\d+)?)/) || low.match(/(\d+(?:\.\d+)?)\s*(?:dollars?|dolares|bucks)\b/), how = one ? "each" : "total", dim = low.match(/(\d+(?:\.\d+)?)\s*(?:'|ft|feet|pies)?\s*(?:x|by|por)\s*(\d+(?:\.\d+)?)/), deep = low.match(/(\d+(?:\.\d+)?)\s*(?:in\b|inch|"|pulg)/);
    const rest = low.replace(price ? price[0] : "\u0000", " ").replace(deep ? deep[0] : "\u0000", " ").replace(/\d+\s*gal\w*/g, " "), q = dim ? dim[1]*dim[2] : (numbersIn(rest)[0] || 0);
    if(at >= 0){ out.push(["AREA", String(at+1), "", ""]); if(q) out.push(["MUCH", String(q)]); if(price) out.push(["PRICE", price[1], how]); continue; }
    if(price){ const i = low.indexOf(price[0]); if(low.length===p.length && i >= 0) p = (p.slice(0, i).replace(/\s+(for|por|at|a)?\s*$/i, "")+p.slice(i+price[0].length)).trim() || p; }
    if(key){ const x = p.replace(/\b\d+(?:\.\d+)?\s*(?:inch(?:es)?|in\.?|"|pulgadas?|pulg\.?)(?:\s+(?:of|de|deep)\b|(?=\s|$))/i, " ").replace(HOW_MUCH, " ").replace(tplOf(key).from==="count" ? /(^|\s)\d+\s+(?=[a-zñáéíóú]{4,})/i : /^(\s*)\d+\s+/, "$1").replace(/\s+/g, " ").replace(/^\s*(of|de)\s+|\s+(of|de)?\s*$/gi, "").trim(); p = x.length > 2 ? x : ""; }
    out.push(["NEW", p.charAt(0).toUpperCase()+p.slice(1), key || "other", q ? String(q) : "", q && /\d\s*(cubic|cu\.?)?\s*(yards?|yds?|cy|yardas?)\b/.test(low) ? "cubic yards" : "", deep ? deep[1] : "", ""]); if(p && (key==="trees" || key==="shrubs") && !/^(plant |sembrar |plantar )?(trees?|shrubs?|arbol(es)?|arbustos?)$/.test(plainWords(p))) out.push(["WORDS", "1", (propEs() ? "Suministrar y sembrar: " : "Supply and plant: ")+p.replace(/^(plant|sembrar|plantar)\s+/i, "")]); if(price) out.push(["PRICE", price[1], how]);
  }
  return out;
}
// the changes, one by one; the note afterwards is made from what was really done, not from what the AI says it did
function doAsk(ops, text){
  const list = areas(), items = new Map(list.map(g => [g, visItems(g)])), said = numbersIn(text), mayTake = TAKE_WORDS.test(text), P = EST.proposal;
  const did = {added:[], changed:[], out:[], not:[]}, asks = [], mark = g => { if(!did.added.includes(g) && !did.changed.includes(g)) did.changed.push(g); };
  let g = "", its = [], many = 0;
  for(const [k, ...f] of ops){
    const n = parseInt(f[0], 10), v = num(String(f[0]||"").replace(/[$,]/g, ""));
    if(k==="NEW"){
      const key = Object.prototype.hasOwnProperty.call(TEMPLATES, String(f[1]).toLowerCase()) && f[1].toLowerCase()!=="custom" ? f[1].toLowerCase() : "", T = tplOf(key), d = num(f[4]), deep = saidNumber(d, said) ? d : 0;
      let q = num(String(f[2]||"").replace(/,/g, "")); if(!saidNumber(q, said)) q = 0;
      const u = unitCode(f[3]), fam = u && UNIT_FAMILY[u] ? UNIT_FAMILY[u][0] : "";
      const need = T ? {area:"a", line:"l", count:"n"}[T.from] : "", by = T && T.items.find(i => /^(mulch|topsoil|concrete) \d/i.test(i.desc)), in0 = by ? +by.desc.match(/\d+/)[0] : 0;
      if(q && fam && need && fam!==need) q = need==="a" && fam==="v" && in0 ? Math.round(q*UNIT_FAMILY[u][1]/27/CY(deep || in0)/(1+(by.waste||0)/100)) : 0; else if(q && fam==="a" && need==="a") q *= UNIT_FAMILY[u][1];
      const cat = !q && T ? notInPrice().find(c => tplFor(c)===key) : null;   // measured on the plan and not in yet: use it
      g = cat ? addTemplate(key, cat.id, 0, f[0]) : newArea(f[0], key, q);
      if(deep) areaDepth(g, deep);
      if(f[5]) needWork(g).text = f[5].slice(0, 2000);
      its = visItems(g); did.added.push(g); many = q; continue;
    }
    if(k==="AREA"){ many = 0; g = list[n-1] || ""; if(!g) continue; its = items.get(g) || []; if(f[1] && f[1]!==g){ const nn = renameArea(g, f[1]); list[n-1] = nn; g = nn; mark(g); } if(f[2]){ needWork(g).text = f[2].slice(0, 2000); mark(g); } continue; }
    if(k==="DROP"){ const x = list[n-1]; if(x && mayTake){ takeOut(x); did.out.push(x); list[n-1] = ""; if(g===x) g = ""; } continue; }
    if(k==="NOT"){ if(/^permi(t|so)s?$/i.test(f[0]||"")) f[0] = propEs() ? "Permisos" : "Permits"; if(f[0]) did.not.push(f[0].slice(0, 200)); if(f[0] && !plainWords(P.exclusions).includes(plainWords(f[0]))) P.exclusions = (P.exclusions ? P.exclusions.replace(/\s+$/, "")+"\n" : "")+f[0].slice(0, 200); continue; }
    if(k==="ASK"){ if(f[0] && asks.length < 2) asks.push(f[0].slice(0, 200)); continue; }
    if(!g) continue;
    if(k==="ADD" && f[0] && !visItems(g).some(l => plainWords(sayOf(l))===plainWords(f[0]))){ addItem(g, f[0], 0); mark(g); }
    if(k==="WORDS" && its[n-1] && f[1]){ its[n-1].say = f[1].slice(0, 300); mark(g); }
    if(k==="OUT" && its[n-1] && mayTake && linesOf(g).length > 1){ const id = its[n-1].id; EST.lines = EST.lines.filter(l => l.id!==id); mark(g); }
    if(k==="MUCH" && saidNumber(v, said) && workQty(g).unit!=="job"){ areaQty(g, v); mark(g); }
    if(k==="PRICE" && saidNumber(v, said)){ const one = /each|unit|per/i.test(f[1]||""), job = workQty(g).unit==="job"; areaPrice(g, one && job && many > 1 ? Math.round(v*many*100)/100 : v, one && !job ? "unit" : "total"); mark(g); }
  }
  return Object.assign(did, {asks});
}
async function runAsk(){
  const text = $("wAsk").value.trim(), err = $("eErr"); err.hidden = true;
  if(text.length < 3){ err.textContent = tr("Write what you're going to do first — a few words are enough."); err.hidden = false; $("wAsk").focus(); return; }
  const est = EST, go = $("wGo"), stop = busy($("eBusy"), aiOn() ? "Making your work areas" : "Working"); go.disabled = true; let ops, plain = !aiOn();
  try{
    if(aiOn()) try{
      const list = areas(), t = totals();
      const now = list.map((g, i) => { const q = workQty(g); return (i+1)+". "+g+(q.unit==="job" ? "" : " — "+(q.q > 0 ? nfmt(q.q, 0)+" "+unitWord(q.unit)+(q.linked ? ", measured on the plan" : "") : "amount not known"))+((workOf(g)||{}).text ? " — "+workOf(g).text.slice(0, 300) : "")+"\n"+visItems(g).map((l, j) => "   item "+(j+1)+". "+sayOf(l)).join("\n"); }).join("\n");
      ops = readAsk((await askAI({system:ASK_SYSTEM(), maxTokens:3000, content:[{type:"text", text:"Areas already in the proposal:\n"+(now || "(none yet)")+"\n\nThe contractor says:\n"+text.slice(0, 6000)}]})).text);
    }catch(e){ console.warn("AI proposal", e); plain = true; }
    if(EST!==est || !$("wAsk")) return;   // another project was opened meanwhile
    if(!ops) ops = splitAsk(text);
    keepUndo();
    let did = doAsk(ops, text); const nothing = d => !(d.added.length || d.changed.length || d.out.length || d.not.length);
    if(!plain && nothing(did)){ const again = splitAsk(text); if(again.length && again.every(o => o[0]!=="NEW")){ const d2 = doAsk(again, text); if(!nothing(d2)) did = d2; } }
    askNote = Object.assign(did, {plain:plain && aiOn()}); if(!(did.added.length || did.changed.length || did.out.length || did.not.length)) propUndo.pop();
    EST.proposal.ask = ""; openArea = ""; changed(); renderTab(); const n = $("wNote"); if(n) n.scrollIntoView({block:"nearest", behavior:"smooth"});
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; }
  finally{ stop(); go.disabled = false; }
}
function askNoteHTML(){
  const N = askNote; if(!N) return "";
  const t = totals(), has = g => EST.lines.some(l => (l.group||"General")===g), li = (a, b) => b.length ? '<div>'+a+' <b data-nt>'+b.map(esc).join(", ")+'</b></div>' : "";
  const noQty = N.added.filter(g => has(g) && workQty(g).unit!=="job" && !(workQty(g).q > 0) && !(t.gprice.get(g) > 0)), noPrice = N.added.filter(g => has(g) && workQty(g).unit==="job" && !(t.gprice.get(g) > 0));
  const none = !(N.added.length || N.changed.length || N.out.length || N.not.length);
  return '<div class="pNote '+(noQty.length || noPrice.length || N.asks.length || none ? "warn" : "ok")+' wNote" id="wNote">'+(N.plain ? '<div>The AI didn\'t answer, so your words were split into work areas. Check them.</div>' : "")+
    (none ? '<div>Nothing was changed. Say it another way, or use the buttons below.</div>' : "")+li("✓ Added:", N.added)+li("✓ Changed:", N.changed)+li("✓ Taken out:", N.out)+li("✓ Not included:", N.not)+
    li("Tell me how much:", noQty)+li("Type a price for:", noPrice)+N.asks.map(q => '<div data-nt>❓ '+esc(q)+'</div>').join("")+'</div>';
}
// ---- after the job (Estimates): the real cost of each work next to the planned one
let realOpen = false;
function realCard(t, groups){
  const plan = g => t.direct ? (t.groups.get(g)||0)*t.cost/t.direct : 0, given = g => { const w = workOf(g); return w && w.real!=null ? w.real : null; };
  const known = groups.filter(g => given(g)!=null), real = known.reduce((x, g) => x+given(g), 0), was = known.reduce((x, g) => x+plan(g), 0), price = known.reduce((x, g) => x+(t.gprice.get(g)||0), 0), kept = price-real, over = real-was;
  const rows = groups.map(g => '<label class="wReal"><span><b data-nt>'+esc(g)+'</b><small>Planned: <span data-nt>'+money(plan(g))+'</span></small></span><span class="wRealIn">$<input inputmode="decimal" data-real="'+esc(g)+'" data-k="real|'+esc(g)+'" value="'+(given(g)==null ? "" : esc(given(g).toFixed(2)))+'" placeholder="0.00" aria-label="Real cost"></span></label>').join("");
  return '<details class="eCard" id="eReal"'+(realOpen || known.length ? " open" : "")+'><summary><b>After the job</b> <span class="eSrc">what did it really cost you?</span></summary>'+
    '<p class="eSrc">Add up what you paid for materials, people and machines, and type it here. Only you see this.</p>'+rows+
    (known.length ? '<div class="pNote '+(kept < 0 ? "warn" : "ok")+'" id="eRealSum"><div>'+(kept < 0 ? "You really lost" : "You really kept")+' <b data-nt>'+money(Math.abs(kept))+'</b></div><div>'+(Math.abs(over) < 0.5 ? "It cost what you planned." : (over > 0 ? "It cost more than planned:" : "It cost less than planned:")+' <b data-nt>'+money(Math.abs(over))+'</b>')+'</div>'+(known.length < groups.length ? '<small>Counting only the works with a real cost typed.</small>' : "")+'</div>' : "")+'</details>';
}
function wireReal(){
  const d = $("eReal"); if(!d) return;
  d.ontoggle = () => { realOpen = d.open; };
  d.querySelectorAll("[data-real]").forEach(i => i.onchange = e => { e.stopPropagation(); needWork(i.dataset.real).real = i.value.trim()==="" ? null : Math.max(0, num(i.value)); realOpen = true; changed(); redraw(); });
}
// ---- the screen
function areaCard(g, i, t){
  const w = workOf(g) || {}, q = workQty(g), T = tplOf(w.key), p = t.gprice.get(g) || 0, vis = visItems(g), open = openArea===g, noQ = q.unit!=="job" && !(q.q > 0), key = esc(g);
  const price = '<label class="wPrice"><small>Price</small><span>$<input inputmode="decimal" data-w="price" data-k="wp|'+key+'" value="'+(p > 0 ? esc(p.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2})) : "")+'" placeholder="0.00"></span></label>';
  const head = '<div class="wTop"><span class="wIco">'+(T ? T.icon : "📐")+'</span>'+(open ? '<label class="wName"><small>Name of this work area</small><input data-w="name" data-k="wn|'+key+'" value="'+key+'"></label>'
    : '<button class="wName" data-w="open"><b data-nt>'+key+'</b><small>'+(noQ && !(p > 0) ? '<i class="pTag warn">how much?</i>' : '<span data-nt>'+esc(amountText(g))+'</span>')+'</small></button>')+price+'</div>';
  if(!open) return '<div class="wArea" data-g="'+key+'">'+head+((w.text || vis.length) ? '<p class="wSum" data-nt>'+esc(w.text || vis.map(sayQty).join(" · "))+'</p>' : "")+
    '<div class="wBtns"><button class="btn" data-w="open">✏️ Change</button><button class="btn" data-w="out">🗑 Take out</button>'+(i ? '<button class="btn" data-w="up" title="Move this work area up" aria-label="Move this work area up">↑</button>' : "")+'</div></div>';
  return '<div class="wArea open" data-g="'+key+'">'+head+
    (freeUnit(g) ? '<div class="wF">How much? <small>Only if you want the customer to see it.</small><span class="wRow">'+(q.unit==="job" ? "" : '<input inputmode="decimal" class="wQty" data-w="qty" data-k="wq|'+key+'" value="'+(q.q > 0 ? esc(nfmt(q.q, 1)) : "")+'" placeholder="0" aria-label="How much?">')+
      '<select data-w="unit" data-k="wu|'+key+'" aria-label="Measured in">'+[["job", "the whole job"], ...Object.entries(UNIT_WORD)].map(([k, n]) => '<option value="'+k+'"'+(k===q.unit ? " selected" : "")+'>'+n+'</option>').join("")+'</select></span></div>' : q.unit==="job" ? "" : '<label class="wF">How much? <span class="wRow"><input inputmode="decimal" class="wQty" data-w="qty" data-k="wq|'+key+'" value="'+(q.q > 0 ? esc(nfmt(q.q, 1)) : "")+'" placeholder="0"> <span>'+unitWord(q.unit)+'</span>'+(q.linked ? '<i class="pTag">from the plan</i>' : "")+'</span></label>')+
    '<label class="wF">What will you do here? <small>The customer reads this.</small><textarea rows="3" data-w="text" data-k="wt|'+key+'" placeholder="'+esc(tr("Write it your way. Example: We will clean the beds and put fresh mulch."))+'">'+esc(w.text||"")+'</textarea></label>'+
    '<div class="wF">What is included <small>Work, a material, a delivery… anything. The price is optional.</small></div>'+vis.map(l => '<div class="wItem" data-id="'+esc(l.id)+'"><span>✓</span><input data-w="say" data-k="ws|'+esc(l.id)+'" value="'+esc(sayOf(l))+'" aria-label="Item">'+(l.src===MINE && !l.sub ? '<span class="wMoney"><input data-w="iq" data-k="iq|'+esc(l.id)+'" inputmode="decimal" value="'+esc(nfmt(l.qty || 1, 2))+'" aria-label="How many" title="How many"> × $<input data-w="ip" data-k="ip|'+esc(l.id)+'" inputmode="decimal" value="'+(l.ask > 0 ? esc(l.ask.toFixed(2)) : "")+'" placeholder="0.00" aria-label="Price of each one" title="Price of each one"></span>' : "")+'<button class="btn" data-w="outitem">✕ Remove</button></div>').join("")+
    '<div class="wAdd"><input data-w="newitem" data-k="wi|'+key+'" placeholder="Add something else…" aria-label="Add something else"><span class="wMoney"><input data-w="newqty" inputmode="decimal" placeholder="1" aria-label="How many" title="How many"> × $<input data-w="newprice" inputmode="decimal" placeholder="0.00" aria-label="Price of each one" title="Price of each one"></span><button class="btn primary" data-w="add">＋ Add</button></div>'+
    '<div class="wBtns"><button class="btn primary" data-w="close">✓ Done</button><button class="btn" data-w="save">★ Save for next time</button><button class="btn" data-w="out">🗑 Take out this work</button></div></div>';
}
function renderProp(){
  if(isEasy()) return renderEasy();
  const P = EST.proposal, C = company(), cl = EST.job.client, t = totals(), list = areas(), own = ownScope(), k01 = propEs() ? 1 : 0;
  if(!P.number){ P.number = nextNo("P"); }
  warmPdf(); if(!P.date) P.date = today();
  if(!P.terms) P.terms = PROP_TEXT.terms[0];
  propTexts(); P.intro = P.intro || PROP_TEXT.intro[k01]; P.exclusions = P.exclusions || PROP_TEXT.exclusions[k01];
  addressFromName();
  if(openArea && !list.includes(openArea)) openArea = "";
  const more = notInPrice(), canUndo = propUndo.est===EST && propUndo.length > 0;
  const f = (k, label, ph) => '<label class="eF">'+label+'<input data-p="'+k+'" value="'+esc(P[k])+'" placeholder="'+esc(ph||"")+'"></label>';
  const ta = (k, label, rows, ph) => '<label class="eF">'+label+'<textarea data-p="'+k+'" rows="'+rows+'" placeholder="'+esc(tr(ph||""))+'">'+esc(P[k])+'</textarea></label>';
  const co = (k, l) => '<label class="eF">'+l+'<input data-c="'+k+'" value="'+esc(C[k])+'"></label>';
  const show = [["lump", "Only the total"], ["sections", "Price of each area"], ["items", "Price of every item"]];
  $("eMain").innerHTML = `<div class="wWrap"><div class="wMain">${own ? '<button hidden id="qEasy"></button>' : '<button class="qLink" id="qEasy">← Quick screen</button>'}
    <section class="wCard wTell"><h2><i>1</i> ${list.length ? "Want to change something? Say it here" : "Tell me about the job"}</h2>
      <p>${list.length ? "Example: “add edging around the beds, take out the fence, the sod is $6,500”." : "Write it like you would tell a friend. Spelling doesn't matter. Example: “New sod in the front, 1,200 feet. 3 inches of mulch in the beds. 10 boxwoods along the walk. Clean up at the end.”"}</p>
      <textarea id="wAsk" rows="${list.length ? 2 : 5}" placeholder="${esc(tr("Write here…"))}">${esc(P.ask)}</textarea>
      <button class="btn primary wBig" id="wGo">${list.length ? (aiOn() ? "✨ Make the change" : "Make the change") : aiOn() ? "✨ Make my proposal" : "Make my proposal"}</button>
      <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>${askNoteHTML()}</section>
    <section class="wCard"><h2><i>2</i> Work areas <span class="sp"></span>${canUndo ? '<button class="btn" id="wUndo">↶ Undo</button>' : ""}</h2>
      ${own ? '<div class="pNote">This proposal shows the text you wrote before. <button class="btn" id="wOwnOff">Show the work areas instead</button>'+ta("scope", "Your text", 8)+'</div>' : P.own==="no" && P.scope ? '<p><button class="btn" id="wOwnOn">Go back to the text I wrote</button></p>' : ""}
      ${mismatchNote()}
      ${more.length ? '<div class="pNote">You measured this on the plan: <b data-nt>'+more.map(c => esc(c.name)).join(", ")+'</b> <button class="btn primary" id="wPlan">＋ Put it in</button></div>' : ""}
      ${list.length ? list.map((g, i) => areaCard(g, i, t)).join("") : '<p class="wEmpty">Nothing here yet. Write about the job above, or add the work with this button:</p>'}
      <button class="btn wBig wNew" id="wNew">＋ Add a work area</button></section>
    <section class="wCard"><h2><i>3</i> Your customer</h2><div class="eGrid g2">
      <label class="eF wide">Name<input data-cl="name" value="${esc(cl.name)}" autocomplete="off"></label>
      <label class="eF">Phone<input data-cl="phone" value="${esc(cl.phone)}" inputmode="tel" autocomplete="off"></label><label class="eF">Email<input data-cl="email" value="${esc(cl.email)}" inputmode="email" autocomplete="off"></label>
      <label class="eF wide">Address of the job<input data-job="address" value="${esc(EST.job.address)}" autocomplete="off"></label>
      <label class="eF">City<input data-job="city" value="${esc(EST.job.city)}"></label><div class="eGrid g2"><label class="eF">State<input data-job="state" value="${esc(EST.job.state)}" maxlength="20"></label><label class="eF">Zip<input data-job="zip" value="${esc(EST.job.zip)}" inputmode="numeric" maxlength="10"></label></div></div></section>
    <details class="wCard" id="eCo" ${C.name ? "" : "open"}><summary><b${C.name ? " data-nt" : ""}>${C.name ? esc(C.name) : "Your company"}</b> <span class="eSrc">${C.name ? "your company, logo and colour — change" : "you fill this in only once"}</span></summary><div class="eGrid g2" style="margin-top:12px">
      <label class="eF wide">Company name<input data-c="name" value="${esc(C.name)}"></label>${co("phone", "Phone")}${co("email", "Email")}${co("address", "Address")}${co("license", "License #")}${co("web", "Website")}
      <div>${logoBox(C)}${C.logo ? '<button class="qLink" data-nologo>Take the logo out</button>' : ""}</div>
      <label class="eF">Colour<input type="color" data-c="color" value="${esc(/^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47")}"></label></div></details>
    <details class="wCard" id="eTxt"><summary><b>More options</b> <span class="eSrc">payments, warranty, terms, date</span></summary>
      <div class="eGrid g3" style="margin-top:10px">${f("deposit", "Deposit %")}${f("progress", "Progress %")}${f("final", "At the end %")}</div>
      ${ta("intro", "Introduction", 3)}
      ${ta("exclusions", "Not included (one per line)", 4)}
      ${ta("schedule", "Schedule", 2, "Start within 2 weeks of the signed proposal and deposit.")}
      ${ta("warranty", "Warranty", 2, "Plants guaranteed for one year when watered as instructed.")}
      ${ta("terms", "Terms", 5)}
      <div class="eGrid g3">${f("number", "Proposal #")}${f("date", "Date")}${f("valid", "Valid (days)")}${pField("addTax", "Sales tax to add %", "0", "decimal")}</div>${ta("notes", "Note for the customer", 2)}
      <label class="eF">Billing address, if different<input data-cl="address" value="${esc(cl.address)}"></label></details>
    </div>
    <div class="wSide"><section class="wCard${list.length || own ? "" : " none"}"><h2><i>4</i> Look at it and send it <span class="sp"></span><span class="pSendT">${money(docSums(t.price).total)}</span></h2>
      ${docSeg()}${docKind()==="invoice" ? invFields()+pField("invNo", "Invoice #")+pField("invDate", "Date") : ""}
      <div class="pNote" id="ePrMiss"></div>
      <div class="wPick"><div class="pSeg" id="ePrLang" data-nt><button data-l="en"${k01 ? "" : ' class="on"'}>English</button><button data-l="es"${k01 ? ' class="on"' : ""}>Español</button></div>
      <div class="pSeg" id="ePrShow">${show.map(([k, n]) => '<button data-show="'+k+'"'+(P.show===k ? ' class="on"' : "")+'>'+n+'</button>').join("")}</div></div>
      <div class="wBtns"><button class="btn primary wBig" id="ePrPdf">📤 Make the PDF and send it</button><button class="btn" id="ePrPrint">🖨️ Print</button><button class="btn" id="ePrMail">✉️ Email</button><button class="btn" id="ePrCopy">Copy text</button></div><div class="eBusy" id="ePdfBusy"></div>
      <iframe id="ePrev" title="Proposal preview"></iframe></section></div></div>`;
  const root = $("eMain");
  const miss = () => {   // what's still missing, said while he types
    const c = company(), none = [...totals().gprice].filter(([, p]) => !(p > 0)).map(([g]) => g);
    const m = [!c.name && "your company name", !cl.name && "the customer's name", !EST.job.address && "the job address"].filter(Boolean);
    const el = $("ePrMiss"); if(!el) return;
    const off = countMismatches();
    el.className = "pNote"+(m.length || none.length || off.length || !EST.lines.length ? " warn" : " ok");
    el.innerHTML = (off.length ? "⚠️ <b>Counts that don't match the plan:</b> <span data-nt>"+esc(off.map(x => x.c.name+" ("+x.marked+" marked, plan says "+x.plan+")").join(", "))+".</span> " : "")+(!EST.lines.length ? "There's no work in it yet. Start with step 1." : (none.length ? "<b>No price yet:</b> <span data-nt>"+esc(none.join(", "))+".</span> " : "")+(m.length ? "<b>Missing:</b> <span data-nt>"+esc(m.map(tr).join(", "))+".</span>" : none.length || off.length ? "" : "✓ <b>Ready to send.</b>"));
  };
  wireFields(root, miss); wireLogo(root, () => { renderTab(); $("eCo").open = true; }); wireDoc(); $("qEasy").onclick = () => { P.easy = "yes"; changed(); renderTab(); };
  $("ePrLang").onclick = e => { const b = e.target.closest("[data-l]"); if(!b) return; P.lang = b.dataset.l; changed(); renderTab(); };
  $("ePrShow").onclick = e => { const b = e.target.closest("[data-show]"); if(!b) return; P.show = b.dataset.show; changed(); $("ePrShow").querySelectorAll("button").forEach(x => x.classList.toggle("on", x===b)); prevNow(); };
  $("ePrPrint").onclick = printDoc; $("ePrPdf").onclick = sendPDF;
  $("ePrMail").onclick = () => { if(docGate()) sendPDF(); };
  $("ePrCopy").onclick = async () => { if(!docGate()) return; try{ await navigator.clipboard.writeText(proposalText()); say("Proposal text copied"); }catch{ say("Couldn't copy — select the text in the preview instead"); } };
  wireAreas(root); wireMismatch(); miss(); prevNow();
  if(askFocus){ const el = root.querySelector('[data-k="'+CSS.escape(askFocus)+'"]'); askFocus = ""; if(el){ el.focus(); if(el.select) el.select(); el.closest(".wArea").scrollIntoView({block:"nearest"}); } }
}
function wireAreas(root){
  const P = EST.proposal, done = () => { changed(); redraw(); }, gOf = e => { const x = e.target.closest(".wArea"); return x ? x.dataset.g : ""; };
  $("wAsk").oninput = () => { P.ask = $("wAsk").value; changed(); };
  $("wGo").onclick = runAsk;
  $("wNew").onclick = pickArea;
  if($("wUndo")) $("wUndo").onclick = () => { undoProp(); done(); };
  if($("wPlan")) $("wPlan").onclick = () => { keepUndo(); buildFromTakeoff(); done(); };
  if($("wOwnOff")) $("wOwnOff").onclick = () => { P.own = "no"; done(); };
  if($("wOwnOn")) $("wOwnOn").onclick = () => { P.own = ""; done(); };
  const put = (box) => {   // the "Add something else" box of an area
    const g = box.dataset.g, i = box.querySelector('[data-w="newitem"]'), p = num(String(box.querySelector('[data-w="newprice"]').value).replace(/[$,]/g, "")); if(!i.value.trim()){ i.focus(); return; }
    keepUndo(); addItem(g, i.value, p, num(String(box.querySelector('[data-w="newqty"]').value).replace(/,/g, ""))); askFocus = "wi|"+g; done();
  };
  root.addEventListener("input", e => { const g = gOf(e); if(g && e.target.dataset.w==="text"){ needWork(g).text = e.target.value.slice(0, 2000); changed(); prevSoon(); } });
  root.addEventListener("change", e => {
    const i = e.target, a = i.dataset.w, g = gOf(e); if(!g || !["name", "price", "qty", "say", "unit", "iq", "ip"].includes(a)) return;
    keepUndo(); const v = Math.max(0, num(String(i.value).replace(/[$,\s]/g, "")));
    if(a==="name") i.closest(".wArea").dataset.g = renameArea(g, i.value);
    if(a==="price") areaPrice(g, i.value.trim()==="" ? null : v);
    if(a==="qty") areaQty(g, v);
    if(a==="unit"){ const w = needWork(g); if(w.price!=null) areaPrice(g, r2(totals().gprice.get(g) || 0)); w.unit = i.value; w.key = w.key || "custom"; askFocus = i.value==="job" ? "" : "wq|"+g; }
    if(a==="iq" || a==="ip"){ const l = lineById(i.closest(".wItem").dataset.id), was = askOf(l); if(a==="iq"){ l.qty = v || 1; l.unit = l.qty===1 ? "LS" : "EA"; } else l.ask = v; moveAsk(g, r2(askOf(l) - was)); }
    if(a==="say"){ const l = lineById(i.closest(".wItem").dataset.id); if(l) l.say = i.value.trim().slice(0, 300); }
    done();
  });
  root.addEventListener("keydown", e => { if(e.key!=="Enter" || !e.target.matches(".wArea input")) return; e.preventDefault(); if(/^new/.test(e.target.dataset.w)) put(e.target.closest(".wArea")); else e.target.blur(); });
  root.addEventListener("click", e => {
    const b = e.target.closest("button[data-w]"), g = gOf(e); if(!b || !g) return;
    const a = b.dataset.w;
    if(a==="open"){ openArea = g; done(); }
    if(a==="close"){ openArea = ""; done(); }
    if(a==="add") put(b.closest(".wArea"));
    if(a==="save"){ saveMyWork(g); say(g+" ★ "+tr("saved — find it in “Add a work area”")); }
    if(a==="up"){ keepUndo(); const l = areas(), i = l.indexOf(g); if(i > 0){ l.splice(i-1, 0, l.splice(i, 1)[0]); EST.lines = l.flatMap(linesOf); } done(); }
    if(a==="out"){ keepUndo(); takeOut(g); done(); say(g+" — "+tr("taken out. Press ↶ Undo to bring it back"), 6000); }
    if(a==="outitem"){
      const id = b.closest(".wItem").dataset.id; keepUndo(); moveAsk(g, -askOf(lineById(id)));
      if(linesOf(g).length > 1) EST.lines = EST.lines.filter(l => l.id!==id); else { const w = needWork(g), l = lineById(id); if(w.price==null){ const p = totals().gprice.get(g); if(p > 0) areaPrice(g, r2(p)); } Object.assign(l, {desc:g, say:"", src:"", ask:0, qty:1, mat:0, hrs:0, equip:0, sub:0}); }
      done(); say(tr("Taken out. Press ↶ Undo to bring it back"), 5000);
    }
  });
}
// ======================= quick estimate or invoice: one screen, no plan, no measuring (source: tools/quick318) =======================
// The same data as the full proposal: each thing written here is a work area with its price, so changing screens never loses anything.
const DOC_WORD = {estimate:"Estimate", proposal:"Proposal", invoice:"Invoice"};
const docKind = () => EST.proposal.doc==="estimate" || EST.proposal.doc==="invoice" ? EST.proposal.doc : "proposal";
const docNo = () => docKind()==="invoice" ? EST.proposal.invNo : EST.proposal.number;
const docDate = () => docKind()==="invoice" ? EST.proposal.invDate : EST.proposal.date;
// document numbers go in order (P-1001, P-1002… INV-1001…). Type your own once, like 2027-015, and the next one follows it. A number counts as used when its project has something in it.
const NO_OLD = /^(?:P|INV)-\d{8}-\d{3}$/, noParts = v => { const m = String(v||"").trim().match(/^(.*?)(\d{1,9})$/); return m && !NO_OLD.test(m[0]) ? m : null; };
const nextNo = k => { const last = noParts(lsGet(LS.last, {})[k]); return last ? last[1]+String(+last[2]+1).padStart(last[2].length, "0") : k+"-1001"; };
function usedNo(k, v, typed){
  const m = noParts(v); if(!m) return; const all = lsGet(LS.last, {}), last = noParts(all[k]);
  if(!last || (last[1]===m[1] ? +m[2] > +last[2] : typed)) lsSet(LS.last, Object.assign({}, all, {[k]:m[0]}));
}
function usedNos(){ if(!hasWork()) return; usedNo("P", EST.proposal.number); usedNo("INV", EST.proposal.invNo); }
// the PDF tool loads quietly once a proposal is on screen: the first PDF is quick, and it works later with no signal
let warmed = false;
function warmPdf(){ if(warmed || typeof loadPdfLib!=="function" || navigator.onLine===false || (navigator.connection && navigator.connection.saveData)) return; warmed = true; setTimeout(() => loadPdfLib().catch(() => { warmed = false; }), 1500); }
function setDoc(k){
  const P = EST.proposal; P.doc = k==="proposal" ? "" : k;
  if(k==="invoice"){ if(!P.invNo) P.invNo = nextNo("INV"); if(!P.invDate) P.invDate = today(); }
}
// what the customer pays: the price, the sales tax if it's added on top, and what was already paid (invoices)
function docSums(price){
  const P = EST.proposal, sub = r2(price), tax = P.addTax > 0 ? r2(sub*P.addTax/100) : 0, total = r2(sub+tax), paid = docKind()==="invoice" ? Math.max(0, P.paid) : 0;
  return {sub, tax, total, paid, due:Math.max(0, r2(total-paid))};
}
const taxInside = t => EST.rates.taxOn && EST.rates.tax > 0 && t.direct > 0 && !(EST.proposal.addTax > 0);   // a price typed by hand says nothing about tax
const dayPlus = (d, n) => { const m = String(d||"").match(/^(\d{4})-(\d\d)-(\d\d)$/); if(!m) return ""; const x = new Date(+m[1], m[2]-1, +m[3]+(+n||0)); return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2, "0")+"-"+String(x.getDate()).padStart(2, "0"); };
const jobName = () => { const n = (typeof projectName!=="undefined" && projectName) || "", P = EST.proposal, who = EST.job.client.name || EST.job.address; return [P.number, P.invNo].some(x => x && (n===x || n.endsWith(" - "+x))) || (who && n.startsWith(who+" - ") && /^[A-Z]{0,5}-?\d[\d-]*$/i.test(n.slice(who.length+3))) ? "" : n; };   // a name the app gave by itself ("María - P-2026…") isn't for the customer
const sayDate = d => { const m = String(d||"").match(/^(\d{4})-(\d\d)-(\d\d)$/); return m ? new Date(+m[1], m[2]-1, +m[3]).toLocaleDateString(propEs() ? "es-US" : "en-US", {year:"numeric", month:"long", day:"numeric"}) : String(d||""); };
const masc = s => propEs() && docKind()==="estimate" ? s.replace("Válida", "Válido").replace("Preparada", "Preparado") : s;   // el presupuesto, la propuesta
const stdText = k => PROP_TEXT[k] && PROP_TEXT[k].includes(EST.proposal[k]);   // the proposal's ready-made paragraphs stay out of a simple estimate or invoice
const textOf = k => docKind()==="proposal" || !stdText(k) ? EST.proposal[k] : "";
function isEasy(){
  const P = EST.proposal; if(P.easy==="no" || ownScope()) return false;
  if(P.easy==="yes"){ if(!alone() && !EST.lines.length){ P.easy = ""; if(P.doc==="estimate") P.doc = ""; return false; } return true; }   // a plan was measured meanwhile: the full screen
  return alone() && !hasWork();
}
// ---- the contractor's company travels inside the project too, so the logo is there on another phone or computer
function cleanCo(c){
  if(!c || typeof c!=="object") return null;
  const o = {}; for(const k of CO_KEYS) o[k] = String(c[k]==null ? "" : c[k]).slice(0, 600);
  o.logo = typeof c.logo==="string" && c.logo.length < 400000 && LOGO_RX.test(c.logo) ? c.logo : ""; return o.name || o.logo ? o : null;
}
function saveCo(c){ lsSet(LS.company, c); EST.co = cleanCo(c); changed(); }
function adoptCo(){ usedNos(); const c = company(); if(EST.co && !c.name && !c.logo) lsSet(LS.company, Object.assign({}, c, EST.co, {color:EST.co.color || c.color})); }
// any picture works as a logo: it's made small here (a phone's photo is 100 times too big)
function smallLogo(src){
  return new Promise((res, rej) => {
    const im = new Image(); im.onerror = () => rej(new Error("image"));
    im.onload = () => {
      const w = im.naturalWidth || 600, h = im.naturalHeight || 300, k = Math.min(1, 640/w, 360/h), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w*k)); c.height = Math.max(1, Math.round(h*k));
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, c.width, c.height); let out = c.toDataURL("image/png");
      if(out.length > 180000){ x.globalCompositeOperation = "destination-over"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); out = c.toDataURL("image/jpeg", .86); }
      res({url:out, w:c.width, h:c.height});
    };
    im.src = src;
  });
}
async function takeLogo(file, done){
  if(!file) return; if(file.size > 30*1024*1024){ say(tr("That picture is too big. Choose another one.")); return; }
  try{
    const src = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = rej; rd.readAsDataURL(file); });
    const c = company(); c.logo = (await smallLogo(src)).url; saveCo(c); say(tr("Your logo is in. It goes on everything you send.")); done();
  }catch{ say(tr("That file isn't a picture that opens here. Use a PNG or a JPG."), 6000); }
}
const logoBox = C => '<label class="qLogo'+(C.logo ? " has" : "")+'" title="Your logo">'+(C.logo && LOGO_RX.test(C.logo) ? '<img src="'+C.logo+'" alt="">' : '<b>＋</b>')+'<span>'+(C.logo ? "Change the logo" : "Add your logo")+'</span><input type="file" data-logo accept="image/*"></label>';
function wireLogo(root, done){
  root.querySelectorAll("[data-logo]").forEach(i => i.onchange = () => takeLogo(i.files[0], done));
  root.querySelectorAll("[data-nologo]").forEach(b => b.onclick = e => { e.preventDefault(); const c = company(); c.logo = ""; saveCo(c); done(); });
}
// ---- fields that both screens share
const NUM_FIELDS = ["valid", "deposit", "progress", "final", "addTax", "dep", "due", "paid"];
function wireFields(root, miss){
  const P = EST.proposal;
  root.querySelectorAll("[data-p]").forEach(i => { i.oninput = () => { P[i.dataset.p] = NUM_FIELDS.includes(i.dataset.p) ? Math.max(0, num(i.value)) : i.value; changed(); miss(); prevSoon(); }; if(i.dataset.p==="number" || i.dataset.p==="invNo") i.onchange = () => { usedNo(i.dataset.p==="number" ? "P" : "INV", i.value, true); }; });
  root.querySelectorAll("[data-c]").forEach(i => { i.oninput = () => { const c = company(); c[i.dataset.c] = i.value; saveCo(c); miss(); prevSoon(); }; });
  root.querySelectorAll("[data-cl]").forEach(i => { i.oninput = () => { EST.job.client[i.dataset.cl] = i.value.trim(); changed(); miss(); prevSoon(); }; });
  wireJob(root); root.querySelectorAll("[data-job]").forEach(i => i.oninput = () => { EST.job[i.dataset.job] = i.value.trim(); changed(); miss(); prevSoon(); });
}
const pField = (k, label, ph, mode) => { const v = EST.proposal[k]; return '<label class="eF">'+label+'<input data-p="'+k+'" data-k="p|'+k+'"'+(mode ? ' inputmode="'+mode+'"' : "")+' value="'+esc(NUM_FIELDS.includes(k) && !v ? "" : v)+'" placeholder="'+esc(ph||"")+'"></label>'; };
const payField = () => '<label class="eF">How to pay you<textarea data-c="pay" rows="2" placeholder="'+esc(tr("Example: Zelle to 555-123-4567, or a check to my company"))+'">'+esc(company().pay||"")+'</textarea></label>';
const invFields = () => '<div class="eGrid g2">'+pField("paid", "Already paid $", "0.00", "decimal")+pField("due", "Days to pay", tr("0 = now"), "numeric")+'</div>'+payField();
const docSeg = () => '<div class="pSeg" id="ePrDoc">'+[["estimate", "📝 Estimate"], ["proposal", "📄 Proposal"], ["invoice", "🧾 Invoice"]].map(([k, n]) => '<button data-doc="'+k+'"'+(docKind()===k ? ' class="on"' : "")+'>'+n+'</button>').join("")+'</div>';
function wireDoc(){ $("ePrDoc").onclick = e => { const b = e.target.closest("[data-doc]"); if(!b) return; setDoc(b.dataset.doc); changed(); redraw(); }; }
const langSeg = () => '<div class="pSeg" id="ePrLang" data-nt><button data-l="en"'+(propEs() ? "" : ' class="on"')+'>English</button><button data-l="es"'+(propEs() ? ' class="on"' : "")+'>Español</button></div>';
const docGate = () => typeof window.__trialExportGate!=="function" || window.__trialExportGate();
function printDoc(){ if(!docGate()) return; prevNow(); const w = $("ePrev").contentWindow; setTimeout(() => phonePrint(w), 150); }
// ---- the screen
let qMore = false, qOpen = new Set(), qBlank = false, qDraft = {}, qCoAsk = null;   // qCoAsk: the business card stays open while it's being filled, and folds up from the next project on
const soloItem = g => { const L = linesOf(g), l = L[0]; return L.length===1 && !l.cat && !(l.mat || l.hrs || l.equip || l.sub) && (l.say || l.desc)===g ? l : null; };
function setEach(g, qty, each){   // "20 × $6.50"
  const l = soloItem(g); if(!l) return;
  Object.assign(l, qty > 0 && (each > 0 || qty!==1) ? {desc:g, say:"", src:MINE, qty, unit:qty===1 ? "LS" : "EA", ask:each} : {desc:g, say:"", src:"", qty:1, unit:"LS", ask:0});
  if(each > 0) areaPrice(g, r2((qty > 0 ? qty : 1)*each));
}
function quickRow(g, i, t){
  const w = workOf(g) || {}, q = workQty(g), p = t.gprice.get(g) || 0, key = esc(g), l = soloItem(g), each = l && l.src===MINE, own = l || q.unit==="job", open = qOpen.has(g) || !!w.text || each;
  const inc = l ? "" : visItems(g).map(sayQty).join(" · ");
  return '<div class="qRow" data-g="'+key+'"><div class="qLine"><label class="qWhat"><small>'+"Work or material"+'</small><input data-q="name" data-k="qn|'+key+'" value="'+key+'"></label><label class="qPrice"><small>Price</small><span>$<input data-q="price" data-k="qp|'+key+'" inputmode="decimal" value="'+(p > 0 ? esc(p.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2})) : "")+'" placeholder="0.00"></span></label><button class="btn qX" data-q="out" title="Take it out" aria-label="Take it out">✕</button></div>'+
    (own ? "" : '<label class="qMany">How much? <input data-q="qty" data-k="qq|'+key+'" inputmode="decimal" value="'+(q.q > 0 ? esc(nfmt(q.q, 1)) : "")+'" placeholder="0"> <span>'+unitWord(q.unit)+'</span></label>')+
    (inc ? '<p class="qInc" data-nt>'+esc(inc)+'</p>' : "")+
    (open ? '<div class="qDet"><textarea data-q="text" data-k="qt|'+key+'" rows="2" placeholder="'+esc(tr("Details for the customer, if you want"))+'">'+esc(w.text||"")+'</textarea>'+(l ? '<div class="qMany">How many? <input data-q="many" data-k="qm|'+key+'" inputmode="decimal" value="'+(each ? esc(nfmt(l.qty, 2)) : "")+'" placeholder="1"> <span>× $</span><input data-q="each" data-k="qe|'+key+'" inputmode="decimal" value="'+(each && l.ask > 0 ? esc(l.ask.toFixed(2)) : "")+'" placeholder="0.00" aria-label="Price of each one"> <span>each one</span></div>' : "")+'</div>'
      : '<button class="qLink" data-q="more">＋ Details or how many</button>')+'</div>';
}
const quickBlank = first => '<div class="qRow new"><div class="qLine"><label class="qWhat"><small>Work or material</small><input data-q="newname" data-k="qn|" value="'+esc(qDraft.name||"")+'" placeholder="'+esc(tr(first ? "Example: Cut the lawn and clean the beds" : "What else?"))+'"></label><label class="qPrice"><small>Price</small><span>$<input data-q="newprice" data-k="qp|" inputmode="decimal" value="'+esc(qDraft.price||"")+'" placeholder="0.00"></span></label></div></div>';
function renderEasy(){
  const P = EST.proposal; if(P.easy!=="yes"){ P.easy = "yes"; if(!P.doc) P.doc = "estimate"; }
  if(!P.number) P.number = nextNo("P");
  warmPdf(); if(!P.date) P.date = today(); if(!P.terms) P.terms = PROP_TEXT.terms[0]; propTexts(); const k01 = propEs() ? 1 : 0; P.intro = P.intro || PROP_TEXT.intro[k01]; P.exclusions = P.exclusions || PROP_TEXT.exclusions[k01];
  const C = company(), cl = EST.job.client, t = totals(), list = areas(), D = docSums(t.price), kind = docKind(), canUndo = propUndo.est===EST && propUndo.length > 0;
  if(!qCoAsk || qCoAsk.est!==EST) qCoAsk = {est:EST, open:!(C.name && C.phone)}; const coBig = qCoAsk.open;
  $("eMain").innerHTML = `<div class="wWrap qWrap"><div class="wMain">
    <div class="qTop"><h1>Quick estimate</h1><button class="qLink" id="qFull">All the options →</button></div>${docSeg()}
    ${coBig ? "" : '<section class="wCard qCoS">'+(C.logo && LOGO_RX.test(C.logo) ? '<img src="'+C.logo+'" alt="">' : "")+'<b data-nt>'+esc(C.name)+'</b><button class="qLink" id="qCoOpen">'+(C.logo ? "Change" : "Add your logo")+'</button></section>'}<section class="wCard"${coBig ? "" : " hidden"}><h2><i>1</i> Your business <span class="sp"></span><small>only once</small></h2>
      <div class="qCo">${logoBox(C)}<div class="qCoF"><label class="eF">Name of your business<input data-c="name" data-k="c|name" value="${esc(C.name)}" autocomplete="organization"></label><label class="eF">Phone<input data-c="phone" data-k="c|phone" value="${esc(C.phone)}" inputmode="tel" autocomplete="tel"></label></div></div>
      <details id="qCoMore"><summary>Email, address, license, colour</summary><div class="eGrid g2"><label class="eF">Email<input data-c="email" value="${esc(C.email)}" inputmode="email"></label><label class="eF">Address<input data-c="address" value="${esc(C.address)}"></label><label class="eF">License #<input data-c="license" value="${esc(C.license)}"></label><label class="eF">Website<input data-c="web" value="${esc(C.web)}"></label><label class="eF">Colour<input type="color" data-c="color" value="${esc(/^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47")}"></label>${C.logo ? '<button class="btn" data-nologo>Take the logo out</button>' : ""}</div></details></section>
    <section class="wCard"><h2><i>2</i> Your customer</h2><div class="eGrid g2">
      <label class="eF wide">Name<input data-cl="name" data-k="cl|name" value="${esc(cl.name)}" autocomplete="off"></label><label class="eF">Phone<input data-cl="phone" value="${esc(cl.phone)}" inputmode="tel" autocomplete="off"></label><label class="eF">Email<input data-cl="email" value="${esc(cl.email)}" inputmode="email" autocomplete="off"></label><label class="eF wide">Address of the job<input data-job="address" value="${esc(EST.job.address)}" autocomplete="off"></label></div></section>
    <section class="wCard"><h2><i>3</i> The work and the price <span class="sp"></span>${canUndo ? '<button class="btn" id="wUndo">↶ Undo</button>' : ""}</h2>
      <div id="qRows">${list.map((g, i) => quickRow(g, i, t)).join("")}${!list.length || qBlank ? quickBlank(!list.length) : ""}</div>
      <div class="wBtns">${list.length ? '<button class="btn wNew" id="qAdd">＋ Add another</button>' : ""}<button class="btn" id="qPick">📋 Choose from a list</button></div>
      <details id="qSay"${P.ask ? " open" : ""}><summary>Or write the whole job and it's split for you</summary><textarea id="wAsk" rows="3" placeholder="${esc(tr("Example: mow the lawn $80, trim 6 bushes $120, haul away the branches $50"))}">${esc(P.ask)}</textarea><button class="btn" id="wGo">Put it in</button></details>
      <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>${askNoteHTML()}
      <div class="qTotal" id="qTotal"></div></section>
    ${kind==="invoice" ? '<section class="wCard"><h2>Payment</h2>'+invFields()+'</section>' : ""}
    <details class="wCard" id="qMoreD"${qMore ? " open" : ""}><summary><b>More</b> <span class="eSrc">date, sales tax, deposit, a note</span></summary><div class="eGrid g2" style="margin-top:10px">
      ${kind==="invoice" ? pField("invNo", "Invoice #")+pField("invDate", "Date") : pField("number", "Number")+pField("date", "Date")+pField("valid", "Valid (days)", "", "numeric")}${kind==="estimate" ? pField("dep", "Deposit to start %", "0", "decimal") : ""}${pField("addTax", "Sales tax to add %", "0", "decimal")}</div>
      <label class="eF" style="margin-top:9px">Note for the customer<textarea data-p="notes" rows="2">${esc(P.notes)}</textarea></label></details>
    </div>
    <div class="wSide"><section class="wCard"><h2><i>4</i> Send it <span class="sp"></span><span class="pSendT" id="qSum"></span></h2>
      <div class="pNote" id="ePrMiss"></div>
      <div class="wBtns"><button class="btn primary wBig" id="ePrPdf">📤 Make the PDF and send it</button><button class="btn" id="ePrPrint">🖨️ Print</button></div>
      <div class="eBusy" id="ePdfBusy"></div><div class="wPick">${langSeg()}</div>
      <iframe id="ePrev" title="Proposal preview"></iframe></section></div></div>`;
  const root = $("eMain"), done = () => { changed(); redraw(); };
  const sum = () => {
    const d = docSums(totals().price), rows = [];
    if(d.tax) rows.push(["Subtotal", d.sub], ["Sales tax", d.tax]); rows.push(["Total", d.total]); if(d.paid) rows.push(["Already paid", -d.paid], ["Balance due", d.due]);
    $("qTotal").innerHTML = rows.map(([a, v], i) => '<div'+(i===rows.length-1 ? ' class="big"' : "")+'><span>'+a+'</span><b data-nt>'+money(v)+'</b></div>').join(""); $("qSum").textContent = money(d.paid ? d.due : d.total);
  };
  const miss = () => {
    sum(); const c = company(), pr = totals().gprice, none = areas().filter(g => !(pr.get(g) > 0)), m = [!EST.lines.length && "the work", !c.name && "your business name", !EST.job.client.name && "the customer's name"].filter(Boolean), el = $("ePrMiss");
    el.className = "pNote"+(m.length || none.length ? " warn" : " ok");
    el.innerHTML = (none.length ? "<b>No price yet:</b> <span data-nt>"+esc(none.join(", "))+".</span> " : "")+(m.length ? "<b>Missing:</b> <span data-nt>"+esc(m.map(tr).join(", "))+".</span>" : none.length ? "" : "✓ <b>Ready to send.</b>");
  };
  wireFields(root, miss); wireLogo(root, redraw); wireDoc();
  $("ePrLang").onclick = e => { const b = e.target.closest("[data-l]"); if(!b) return; P.lang = b.dataset.l; done(); };
  $("ePrPdf").onclick = sendPDF; $("ePrPrint").onclick = printDoc;
  if($("qCoOpen")) $("qCoOpen").onclick = () => { qCoAsk.open = true; renderTab(); };
  $("qFull").onclick = () => { P.easy = "no"; done(); };
  $("qMoreD").ontoggle = () => { qMore = $("qMoreD").open; };
  if($("qAdd")) $("qAdd").onclick = () => { qBlank = true; askFocus = "qn|"; renderTab(); };
  $("qPick").onclick = pickArea; $("wAsk").oninput = () => { P.ask = $("wAsk").value; changed(); }; $("wGo").onclick = runAsk;
  if($("wUndo")) $("wUndo").onclick = () => { undoProp(); done(); };
  const box = $("qRows"), gOf = e => { const x = e.target.closest(".qRow"); return x ? x.dataset.g || "" : ""; }, val = i => Math.max(0, num(i.value));
  box.addEventListener("input", e => {
    const a = e.target.dataset.q, g = gOf(e);
    if(a==="newname") qDraft.name = e.target.value; if(a==="newprice") qDraft.price = e.target.value;
    if(a==="text" && g){ needWork(g).text = e.target.value.slice(0, 2000); changed(); prevSoon(); }
  });
  box.addEventListener("change", e => {
    const i = e.target, a = i.dataset.q, row = i.closest(".qRow"); let g = gOf(e); if(!a || a==="text") return;
    if(a==="newname" || a==="newprice"){   // the empty line becomes real once it says what it is
      const n = String(qDraft.name||"").trim(); if(!n) return; keepUndo(); g = newArea(n.slice(0, 120), "custom", 0); const p = num(qDraft.price); if(p > 0) areaPrice(g, r2(p));
      qDraft = {}; qBlank = false; row.dataset.g = g; row.querySelectorAll("[data-k]").forEach(x => x.dataset.k = x.dataset.k.slice(0, 3)+g); row.querySelector('[data-q="newname"]').dataset.q = "name"; row.querySelector('[data-q="newprice"]').dataset.q = "price"; done(); return;
    }
    if(!g) return; keepUndo();
    if(a==="name"){ const was = g, o = qOpen.has(g); g = renameArea(g, i.value); qOpen.delete(was); if(o) qOpen.add(g); row.dataset.g = g; row.querySelectorAll("[data-k]").forEach(x => x.dataset.k = x.dataset.k.slice(0, 3)+g); }
    if(a==="price"){ const l = soloItem(g); if(l && l.src===MINE) setEach(g, 1, 0); areaPrice(g, i.value.trim()==="" ? null : val(i)); }
    if(a==="qty") areaQty(g, val(i));
    if(a==="many" || a==="each"){ const f = k => num(row.querySelector('[data-q="'+k+'"]').value), n = f("many") || 1; let p = f("each"); if(a==="many" && !p){ const now = totals().gprice.get(g)||0; p = now > 0 ? now : 0; } qOpen.add(g); setEach(g, n, Math.max(0, p)); }
    done();
  });
  box.addEventListener("keydown", e => { if(e.key!=="Enter" || !e.target.matches("input")) return; e.preventDefault(); const a = e.target.dataset.q, row = e.target.closest(".qRow"); if(/name$/.test(a)) row.querySelector(".qPrice input").focus(); else e.target.blur(); });
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-q]"), g = gOf(e); if(!b || !g) return;
    if(b.dataset.q==="more"){ qOpen.add(g); askFocus = "qt|"+g; renderTab(); }
    if(b.dataset.q==="out"){ keepUndo(); takeOut(g); qOpen.delete(g); done(); say(g+" — "+tr("taken out. Press ↶ Undo to bring it back"), 6000); }
  });
  miss(); prevNow();
  if(askFocus){ const el = root.querySelector('[data-k="'+CSS.escape(askFocus)+'"]'); askFocus = ""; if(el){ el.focus(); el.closest(".qRow").scrollIntoView({block:"nearest"}); } }
}
// ======================= a real PDF file, made here on the device from the same page the customer sees =======================
const WIN_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const pdfSafe = s => String(s).normalize("NFC").replace(/[\u2212\u2010\u2011]/g, "-").replace(/[\u2009\u202f\u00a0]/g, " ").replace(/[^\n\x20-\x7E\xA1-\xFF]/g, ch => WIN_EXTRA.includes(ch) ? ch : "");
const pdfLoses = s => [...String(s).normalize("NFC")].some(ch => /[\p{L}\p{N}]/u.test(ch) && !/[\x20-\x7E\xA1-\xFF]/.test(ch) && !WIN_EXTRA.includes(ch));   // an alphabet the built-in letters don't have
async function docPDF(){
  const src = proposalHTML(), L = await loadPdfLib(), d = new DOMParser().parseFromString(src, "text/html"), pdf = await L.PDFDocument.create(), C = company();
  const reg = await pdf.embedFont(L.StandardFonts.Helvetica), bold = await pdf.embedFont(L.StandardFonts.HelveticaBold), W = 612, H = 792, M = 44, FOOT = 46;
  const col = h => { const n = parseInt(h.slice(1), 16); return L.rgb((n>>16&255)/255, (n>>8&255)/255, (n&255)/255); };
  const ACC = col(/^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47"), INK = col("#1b1f1d"), DIM = col("#555555"), LINE = col("#dddddd");
  let page = null, y = 0, dry = false;
  const newPage = () => { page = pdf.addPage([W, H]); y = H-M; }, need = h => { if(!dry && y-h < FOOT) newPage(); };
  const txt = e => { const c = e.cloneNode(true); c.querySelectorAll("br").forEach(b => b.replaceWith("\u0001")); return pdfSafe(c.textContent.replace(/\s+/g, " ").replace(/ ?\u0001 ?/g, "\n")).trim(); };
  const wrap = (s, f, z, w) => {
    const out = [];
    for(const para of String(s).split("\n")){
      let cur = "";
      for(let word of para.split(" ")){
        while(f.widthOfTextAtSize(word, z) > w){ let n = word.length-1; while(n > 1 && f.widthOfTextAtSize(word.slice(0, n), z) > w) n--; if(cur){ out.push(cur); cur = ""; } out.push(word.slice(0, n)); word = word.slice(n); }
        const t = cur ? cur+" "+word : word; if(f.widthOfTextAtSize(t, z) <= w) cur = t; else { out.push(cur); cur = word; }
      }
      out.push(cur);
    }
    return out;
  };
  const put = (s, x, yy, z, f, c, right) => { if(!dry && s) page.drawText(s, {x:right ? x-f.widthOfTextAtSize(s, z) : x, y:yy, size:z, font:f, color:c||INK}); };
  const rule = (yy, x1, x2, th, c) => { if(!dry) page.drawLine({start:{x:x1, y:yy}, end:{x:x2, y:yy}, thickness:th, color:c}); };
  const para = (s, o) => { o = Object.assign({z:10.5, f:reg, c:INK, x:M, w:W-2*M, lead:1.38, after:5}, o||{}); if(!s) return; for(const ln of wrap(s, o.f, o.z, o.w)){ need(o.z*o.lead); y -= o.z*o.lead; put(ln, o.x, y+o.z*.25, o.z, o.f, o.c); } y -= o.after; };
  const list = u => { for(const li of u.children){ const ls = wrap(txt(li), reg, 10.5, W-2*M-16); ls.forEach((ln, i) => { need(14.5); y -= 14.5; if(!i) put("•", M+4, y+3, 10.5, reg); put(ln, M+16, y+3, 10.5, reg); }); } y -= 5; };
  const head = s => { need(56); y -= 12; y -= 17; put(s, M, y+4, 12.5, bold, ACC); y -= 2; rule(y, M, W-M, .8, LINE); y -= 6; };
  const table = tb => {
    for(const row of tb.querySelectorAll("tr")){
      const cs = [...row.children], th = cs[0] && cs[0].tagName==="TH", f = th ? bold : reg, z = th ? 9 : 10, cw = cs.length > 2 ? 100 : 110, first = W-2*M-cw*(cs.length-1)-8, a = cs[0] ? wrap(txt(cs[0]), f, z, first) : [], h = Math.max(1, a.length)*13+6;
      need(h); a.forEach((ln, i) => put(ln, M+2, y-12-i*13, z, f, th ? DIM : INK)); cs.slice(1).forEach((c, i) => { let s = txt(c), zz = z; while(f.widthOfTextAtSize(s, zz) > cw-6 && zz > 6) zz -= .5; put(s, W-M-2-cw*(cs.length-2-i), y-12, zz, f, th ? DIM : INK, true); });
      y -= h; rule(y, M, W-M, th ? 1 : .6, LINE);
    }
    y -= 6;
  };
  const pair = (l, r, z, f, c) => { const rw = r ? bold.widthOfTextAtSize(r, z)+14 : 0, ls = wrap(l, f, z, W-2*M-rw); need(ls.length*z*1.35+18); ls.forEach((ln, i) => { y -= z*1.35; put(ln, M, y+3, z, f, c); if(!i && r) put(r, W-M, y+3, z, bold, INK, true); }); };
  const logo = async e => { const im = e.querySelector("img"); if(!im) return null; try{ const s = /^data:image\/(png|jpeg);/.test(im.getAttribute("src")) ? {url:im.getAttribute("src")} : await smallLogo(im.getAttribute("src")), b = Uint8Array.from(atob(s.url.split(",")[1]), c => c.charCodeAt(0)); return /^data:image\/png/.test(s.url) ? await pdf.embedPng(b) : await pdf.embedJpg(b); }catch(err){ console.warn("logo", err); return null; } };
  const block = async e => {
    const is = c => e.classList.contains(c), tag = e.tagName;
    if(is("top")){
      const co = e.querySelector(".co"), im = await logo(co), name = txt(co.querySelector("b")), rest = (() => { const c = co.cloneNode(true); c.querySelectorAll("b, img").forEach(x => x.remove()); return txt(c); })(), y0 = y, lw = 300; let ly = y0;
      if(im){ const k = Math.min(200/im.width, 66/im.height), w = im.width*k, h = im.height*k; page.drawImage(im, {x:M, y:y0-h, width:w, height:h}); ly -= h+6; }
      for(const ln of wrap(name, bold, 15, lw)){ ly -= 19; put(ln, M, ly+4, 15, bold); } if(rest) for(const ln of wrap(rest, reg, 10, lw)){ ly -= 13.5; put(ln, M, ly+3, 10, reg, DIM); }
      let ry = y0-22; put(txt(e.querySelector("h1")), W-M, ry+3, 20, bold, ACC, true); for(const ln of txt(e.querySelector(".meta")).split("\n")){ ry -= 13.5; put(ln, W-M, ry, 10, reg, DIM, true); }
      y = Math.min(ly, ry)-8; rule(y, M, W-M, 2.4, ACC); y -= 14; return;
    }
    if(is("two")){ const y0 = y; let low = y; [...e.children].forEach((b, i) => { let yy = y0-9; const x = M+i*((W-2*M)/2+8), lb = b.querySelector(".lbl"), c = b.cloneNode(true); c.querySelector(".lbl").remove(); put(txt(lb).toUpperCase(), x, yy, 8.5, bold, ACC); for(const ln of wrap(txt(c), reg, 10, (W-2*M)/2-16)){ yy -= 14; put(ln, x, yy, 10, reg); } low = Math.min(low, yy); }); y = low-12; return; }
    if(is("area")){ const h = e.querySelector(".ah"); y -= 5; pair(txt(h.querySelector("h3")), h.querySelector("b") ? txt(h.querySelector("b")) : "", 11.5, bold); y -= 3; for(const x of [...e.children].slice(1)) await block(x); rule(y, M, W-M, .6, LINE); y -= 3; return; }
    if(is("sums")){ need(e.children.length*17+16); y -= 6; for(const r of e.children){ const big = r.classList.contains("big"), z = big ? 14 : 10.5; if(big){ y -= 4; rule(y, W-M-240, W-M, 1.6, ACC); y -= 4; } y -= z*1.5; put(txt(r.children[0]), W-M-240, y+3, big ? 11 : z, big ? bold : reg, big ? INK : DIM); put(txt(r.children[1]), W-M, y+3, z, big ? bold : reg, INK, true); } y -= 8; return; }
    if(is("sig")){ need(60); y -= 40; const w = (W-2*M-30)/2; [...e.children].forEach((b, i) => { const x = M+i*(w+30); rule(y, x, x+w, .9, INK); let zz = 9.5; const s = txt(b); while(reg.widthOfTextAtSize(s, zz) > w && zz > 6) zz -= .5; put(s, x, y-13, zz, reg, DIM); }); y -= 22; return; }
    if(is("avoid")){ const y0 = y, p0 = page; dry = true; for(const x of e.children) await block(x); dry = false; const h = y0-y; y = y0; page = p0; if(y-h < FOOT && h < H-M-FOOT) newPage(); for(const x of e.children) await block(x); return; }
    if(tag==="H2") return head(txt(e)); if(tag==="H3") return para(txt(e), {f:bold, z:11, after:2}); if(tag==="UL") return list(e); if(tag==="TABLE") return table(e);
    if(tag==="P") return para(txt(e), is("small") ? {z:9, c:DIM} : null);
    if(tag==="DIV"){ for(const x of e.children) await block(x); }
  };
  newPage(); for(const e of d.body.children) await block(e);
  const ps = pdf.getPages(), label = pdfSafe(tr2(DOC_WORD[docKind()])+" "+docNo()); if(ps.length > 1) ps.forEach((p, i) => { const s = label+"  ·  "+(i+1)+" / "+ps.length; p.drawText(s, {x:W-M-reg.widthOfTextAtSize(s, 8.5), y:24, size:8.5, font:reg, color:DIM}); });
  pdf.setTitle(tr2(DOC_WORD[docKind()])+" "+docNo()); if(C.name) pdf.setAuthor(C.name); pdf.setLanguage(propEs() ? "es" : "en");
  return {blob:new Blob([await pdf.save()], {type:"application/pdf"}), pages:ps.length, loses:pdfLoses(d.body.textContent)};
}
const tr2 = x => px(x);
const docFile = () => ([px(DOC_WORD[docKind()]), docNo(), EST.job.client.name].filter(Boolean).join(" - ").normalize("NFC").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 110) || "Estimate")+".pdf";
let pdfBusy = false;
async function sendPDF(){
  if(pdfBusy || !docGate()) return; pdfBusy = true; const stop = busy($("ePdfBusy"), "Making the PDF"), name = docFile();
  try{ const r = await docPDF(); readyPDF(r, name); }
  catch(e){ console.warn("PDF", e); say(tr("Couldn't make the PDF. Check your internet and try again, or use Print."), 7000); }
  finally{ stop(); pdfBusy = false; }
}
// the file is ready: one press to send it. (Phones only open their Share list from a press, so it can't open by itself)
function readyPDF(r, name){
  let b = $("qPdfBack"); if(!b){ b = document.createElement("div"); b.className = "eBack"; b.id = "qPdfBack"; document.body.appendChild(b); b.addEventListener("mousedown", e => { if(e.target===b) b.classList.remove("open"); }); b.addEventListener("keydown", e => { if(e.key==="Escape"){ e.stopPropagation(); b.classList.remove("open"); } }); }
  const f = new File([r.blob], name, {type:"application/pdf"}); let can = false; try{ can = !!(navigator.canShare && navigator.canShare({files:[f]})); }catch{}
  const finger = matchMedia("(pointer:coarse)").matches;
  b.innerHTML = '<div class="eModal qPdfM" role="dialog" aria-modal="true"><h3>✓ Your PDF is ready</h3><p class="qFile" data-nt>'+esc(name)+'</p>'+(r.loses ? '<div class="pNote warn">Some letters of another alphabet can\'t go in this file. Use Print and choose “Save as PDF” instead.</div>' : "")+
    (can ? '<button class="btn primary wBig" id="qShare">📤 Send it to the customer</button><small>WhatsApp, Messages, Mail…</small>' : "")+(can && finger ? "" : '<button class="btn'+(can ? "" : " primary")+' wBig" id="qSave">⬇️ Save it on this computer</button><button class="btn wBig" id="qMail">✉️ Save it and write the email</button><small>Your email opens with the message written. Attach the file you just saved.</small>')+'<button class="btn" id="qPdfX">Close</button></div>';
  if($("qShare")) $("qShare").onclick = async () => { try{ await navigator.share({files:[f], title:name.replace(/\.pdf$/, "")}); b.classList.remove("open"); }catch(e){ if(e.name!=="AbortError"){ downloadBlob(r.blob, name); say(tr("Couldn't open the list of apps, so the PDF was saved here."), 6000); } } };
  if($("qSave")) $("qSave").onclick = () => { downloadBlob(r.blob, name); say(tr("PDF saved in your downloads")); };
  if($("qMail")) $("qMail").onclick = () => { downloadBlob(r.blob, name); setTimeout(mailProposal, 700); };
  $("qPdfX").onclick = () => b.classList.remove("open");
  b.classList.add("open"); (b.querySelector(".primary") || $("qPdfX")).focus();
}
// ＋ Add a work area: one press and it's in, ready to fill
function pickArea(){
  let b = $("wPickBack");
  if(!b){ b = document.createElement("div"); b.className = "eBack"; b.id = "wPickBack"; document.body.appendChild(b); b.addEventListener("mousedown", e => { if(e.target===b) b.classList.remove("open"); }); b.addEventListener("keydown", e => { if(e.key==="Escape"){ e.stopPropagation(); b.classList.remove("open"); } }); }
  const mine = myWorks();
  b.innerHTML = `<div class="eModal wPickM"><h3>What do you want to add?</h3>
    <div class="wOwn"><button class="tplBtn" data-tpl="custom"><span>✏️</span><b>My own work</b><small>Write it your way, with your price</small></button><button class="tplBtn" data-tpl="mat"><span>📦</span><b>A material or anything else</b><small>Bags, plants, a machine, a delivery… how many and the price</small></button></div>
    ${mine.length ? '<h4>Saved by you</h4><div class="tplGrid">'+mine.map((x, i) => '<div class="wMine"><button class="tplBtn" data-my="'+i+'"><span>★</span><span data-nt>'+esc(x.name)+'</span></button><button class="x" data-mydel="'+i+'" title="Delete from your saved works" aria-label="Delete from your saved works">✕</button></div>').join("")+'</div>' : ""}<h4>Or start from a common work</h4>
    <div class="tplGrid">${Object.entries(TEMPLATES).filter(([k]) => k!=="custom").map(([k, T]) => '<button class="tplBtn" data-tpl="'+k+'"><span>'+T.icon+'</span>'+esc(tn(T))+'</button>').join("")}</div>
    <div class="actions"><button class="btn" id="wPickX">Close</button></div></div>`;
  $("wPickX").onclick = () => b.classList.remove("open");
  b.onclick = e => {
    const d = e.target.closest("[data-mydel]"), x = e.target.closest("[data-my]"), k = e.target.closest("[data-tpl]");
    if(d){ const n = mine[+d.dataset.mydel].name; if(window.confirm(tr("Delete this saved work?")+"\n"+n)){ lsSet(MYW, myWorks().filter(y => y.name!==n)); pickArea(); } return; }
    if(!x && !k) return;
    keepUndo(); askNote = null;
    const own = k && /^(custom|mat)$/.test(k.dataset.tpl), g = x ? useMyWork(mine[+x.dataset.my]) : newArea(k.dataset.tpl==="mat" ? tr("Materials") : "", own ? "custom" : k.dataset.tpl, 0);
    openArea = g; if(isEasy()){ qBlank = false; askFocus = (own ? "qn|" : workQty(g).unit==="job" ? "qp|" : "qq|")+g; } else askFocus = (k && k.dataset.tpl==="mat" ? "wi|" : own ? "wn|" : workQty(g).unit==="job" ? "wp|" : "wq|")+g;
    b.classList.remove("open"); changed(); renderTab();
  };
  b.classList.add("open"); const first = b.querySelector(".tplBtn"); if(first) first.focus();
}

// ======================= Projects: everything saved, and starting something new with or without a plan =======================
const INFO = "pt.projinfo", infoKey = n => String(n||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\.json$/, "").replace(/[^a-z0-9]+/g, " ").trim();
const hasAnything = () => measurements.length > 0 || categories.length > 0 || docs.length > 0 || hasWork();
function noteProject(){   // what each saved project has, remembered on this computer for the list
  if(!hasAnything()) return; const k = infoKey(defaultProjectName()), all = lsGet(INFO, {}) || {}; delete all[k];
  all[k] = {c:EST.job.client.name, p:Math.round(totals().price), w:areas().length, d:docs.length, m:measurements.length, g:measurements.some(m => m.src==="map")};
  const ks = Object.keys(all); for(const x of ks.slice(0, Math.max(0, ks.length-300))) delete all[x]; lsSet(INFO, all);
}
function infoChips(x){
  if(!x) return ""; const c = (cls, t, nt) => '<i class="hChip '+cls+'"'+(nt ? " data-nt" : "")+'>'+t+'</i>';
  return (x.c ? c("", "👤 "+esc(x.c), 1) : "")+(x.d ? c("", "📐 Plan") : "")+(x.g ? c("", "🗺️ Map") : "")+(x.p > 0 ? c("money", "💲 "+esc(money(x.p).replace(/\.00$/, "")), 1) : x.w ? c("", "💲 Estimate") : "");
}
const projChips = name => { const h = infoChips((lsGet(INFO, {}) || {})[infoKey(name)]); return h ? '<div class="hChips">'+h+'</div>' : ""; };
let pendingStart = null;
function drawNow(){   // the project that's open, at the top of the Projects screen
  const box = $("hNow"); if(!box) return; const has = hasAnything(); $("cloudBack").classList.toggle("noNow", !has); if(!has){ box.innerHTML = ""; return; }
  const x = {c:EST.job.client.name, p:Math.round(totals().price), w:areas().length, d:docs.length, g:measurements.some(m => m.src==="map")};
  box.innerHTML = '<div class="hOpen"><div><small>Open now</small><b data-nt>'+esc(defaultProjectName())+'</b><div class="hChips">'+infoChips(x)+'</div></div><button class="btn primary" id="hBack">Keep working →</button></div>';
  $("hBack").onclick = () => { closeModal("cloudBack"); if(alone() && !panelOpen()) openPanel("prop"); };
}
async function startNew(kind){
  if(typeof viewBlocked==="function" && viewBlocked()) return;
  if(hasAnything() && window.__trialGate && !window.__trialGate("project")) return;   // the free trial has its number of projects
  const run = () => {
    closeModal("cloudBack"); closePanel();
    if(kind==="prop"){ openPanel("prop"); const first = $("eMain").querySelector('[data-c="name"]'); const a = company().name ? $("eMain").querySelector('[data-k="qn|"]') || $("wAsk") : first; if(a) a.focus({preventScroll:true}); }
    else if(kind==="map"){ setMode("map"); setTimeout(() => { const a = $("addrInput"); if(a) a.focus(); }, 120); }
    else { setMode("pdf"); $("fileInput").click(); }
  };
  if(!hasAnything()) return run();
  if(typeof cloudOn==="function" && cloudOn()){   // the open project goes to the cloud first, without questions
    let ok = !window.__isDirty; if(!ok){ say(tr("Saving your project first…")); try{ ok = await window.__cloudQuickSave(true); }catch{} }
    if(ok){ resetProject(); return run(); }
  }
  pendingStart = run; closeModal("cloudBack"); if(typeof askNewProject==="function") askNewProject();
}
function wireShell(){
  const nav = $("mainNav"); if(!nav) return;
  // Plan and Map leave the price and the proposal; every tab leaves the project list
  nav.addEventListener("click", e => { const b = e.target.closest("button"); if(!b) return; if(b.id!=="tbOpen") closeModal("cloudBack"); if(b.id==="modePdf" || b.id==="modeMap") closePanel(); }, true);
  document.querySelectorAll("#cloudBack [data-start]").forEach(b => b.onclick = () => startNew(b.dataset.start));
  if($("newCancel")) $("newCancel").addEventListener("click", () => { pendingStart = null; });
  if(typeof openCloud==="function"){ const o = openCloud; openCloud = function(){ const r = o.apply(this, arguments); drawNow(); return r; }; $("cloudMenuOpen").onclick = () => { if(typeof closePops==="function") try{ closePops(); }catch{} openCloud(); }; }
  if(typeof setCloudSaving==="function"){ const o = setCloudSaving; setCloudSaving = function(on, ok){ const r = o.apply(this, arguments); if(!on && ok) try{ noteProject(); }catch{} return r; }; }
  if(typeof showDoc==="function"){ const o = showDoc; showDoc = function(){ if(panelOpen()) closePanel(); return o.apply(this, arguments); }; }   // a plan being opened is a plan being looked at
}
let prevT = 0;
function prevSoon(){ clearTimeout(prevT); prevT = setTimeout(prevNow, 350); }
function prevNow(){ const f = $("ePrev"); if(f) f.srcdoc = proposalHTML(); }
// the price split by section (each section carries its share of tax, contingency, overhead and profit), in whole cents
function priceBySection(){
  const t = totals(), out = [];
  const totalC = Math.round(t.price*100);
  let acc = 0;
  const gs = [...t.gprice];
  gs.forEach(([g, v], i) => { const c = i===gs.length-1 ? totalC-acc : Math.round(v*100); acc += c; out.push({group:g, price:c/100}); });
  return {t, sections:out};
}
function scopeBlocks(txt){   // "## Title" starts a section; "- " lines are bullets
  const out = []; let cur = null;
  for(const raw of String(txt||"").split("\n")){
    const s = raw.trim(); if(!s) continue;
    if(/^#{1,3}\s+/.test(s)){ cur = {title:s.replace(/^#{1,3}\s+/, ""), lines:[]}; out.push(cur); continue; }
    if(!cur){ cur = {title:"", lines:[]}; out.push(cur); }
    cur.lines.push(s);
  }
  return out;
}
// the starting texts follow the proposal's language until somebody edits them
function propTexts(){
  const P = EST.proposal, k = propEs() ? 1 : 0;
  for(const f in PROP_TEXT) if(P[f]===PROP_TEXT[f][1-k]) P[f] = PROP_TEXT[f][k];
}
function proposalHTML(){
  const P = EST.proposal, C = company(), J = EST.job, cl = J.client, {t, sections} = priceBySection();
  const acc = /^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47";
  const logo = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(C.logo||"") ? '<img src="'+C.logo+'" style="max-height:70px;max-width:220px">' : "";
  const lines = s => esc(s).replace(/\n/g, "<br>");
  const validTo = (() => { const d = new Date(P.date || today()); if(isNaN(d)) return ""; d.setDate(d.getDate() + (P.valid||30)); return d.toISOString().slice(0, 10); })();
  const own = ownScope(), kindD = docKind(), D = docSums(t.price), simple = kindD!=="proposal"; let pricing = "", work = "";
  if(!own) for(const x of sections){   // one block for each work area: its price, its words and what's included
    const g = x.group, w = workOf(g) || {}, v = t.groups.get(g) || 0, solo = soloItem(g), each = solo && solo.src===MINE, amt = each ? nfmt(solo.qty, 2)+(P.show!=="lump" && solo.ask > 0 ? " × "+money(solo.ask) : "") : amountText(g), vis = each ? [] : visItems(g); let inside = "";
    if(P.show==="items" && v > 0){
      const rows = linesOf(g).map(l => { const c = lineCost(l), tx = EST.rates.taxOn && l.tax!==false ? c.mat*EST.rates.tax/100 : 0; return c.total ? '<tr><td>'+esc(l.say || custName(l))+'</td><td class="n">'+(lineUnit(l)==="LS" ? "" : nfmt(c.q, 1)+' '+esc(lineUnit(l)))+'</td><td class="n">'+money((c.total+tx)*x.price/v)+'</td></tr>' : sayOf(l) && (l.say || vis.includes(l)) ? '<tr><td>'+esc(sayOf(l))+'</td><td></td><td class="n">'+px("included")+'</td></tr>' : ""; }).join("");
      inside = '<table class="it"><thead><tr><th>'+px("Item")+'</th><th class="n">'+px("Quantity")+'</th><th class="n">'+px("Amount")+'</th></tr></thead><tbody>'+rows+'</tbody></table>';
    } else if(vis.length && !(vis.length===1 && sayQty(vis[0]).toLowerCase()===g.toLowerCase())) inside = '<ul>'+vis.map(l => '<li>'+esc(sayQty(l))+'</li>').join("")+'</ul>';
    if(P.show==="items" && !(v > 0)){   // items typed with their own price
      const mine = vis.filter(l => askOf(l) > 0), sum = r2(mine.reduce((n, l) => n+askOf(l), 0));
      if(mine.length && Math.abs(sum-x.price) < 0.01) inside = '<table class="it"><thead><tr><th>'+px("Item")+'</th><th class="n">'+px("Quantity")+'</th><th class="n">'+px("Amount")+'</th></tr></thead><tbody>'+vis.map(l => '<tr><td>'+esc(sayOf(l))+'</td><td class="n">'+(l.src===MINE && l.qty!==1 ? nfmt(l.qty, 2)+" × "+money(l.ask) : "")+'</td><td class="n">'+(askOf(l) > 0 ? money(askOf(l)) : px("included"))+'</td></tr>').join("")+'</tbody></table>';
    }
    work += '<div class="area"><div class="ah"><h3>'+esc(gName(g))+(amt ? ' <span>— '+esc(amt)+'</span>' : "")+'</h3>'+(P.show!=="lump" && x.price > 0 ? '<b>'+money(x.price)+'</b>' : "")+'</div>'+(w.text ? '<p>'+lines(w.text)+'</p>' : "")+inside+'</div>';
  }
  if(!own); else if(P.show==="items"){
    const rows = [];
    for(const [g, p] of t.gprice){
      const v = t.groups.get(g) || 0, wq = workQty(g);
      if(!(v > 0)){ rows.push('<tr><td>'+esc(gName(g))+'</td><td class="n">'+(wq.unit==="job" ? "" : nfmt(wq.q, 0)+' '+esc(wq.unit))+'</td><td class="n">'+money(p)+'</td></tr>'); continue; }
      for(const l of linesOf(g)){ const c = lineCost(l), tx = EST.rates.taxOn && l.tax!==false ? c.mat*EST.rates.tax/100 : 0; if(c.total) rows.push('<tr><td>'+esc(custName(l))+'<div class="g">'+esc(gName(g))+'</div></td><td class="n">'+nfmt(c.q, 1)+' '+esc(lineUnit(l))+'</td><td class="n">'+money((c.total+tx)*p/v)+'</td></tr>'); }
    }
    pricing = '<table><thead><tr><th>'+px("Item")+'</th><th class="n">'+px("Quantity")+'</th><th class="n">'+px("Amount")+'</th></tr></thead><tbody>'+rows.join("")+'</tbody></table>';
  } else if(P.show==="sections"){
    pricing = '<table><thead><tr><th>'+px("Section")+'</th><th class="n">'+px("Amount")+'</th></tr></thead><tbody>'+sections.map(s => '<tr><td>'+esc(gName(s.group))+'</td><td class="n">'+money(s.price)+'</td></tr>').join("")+'</tbody></table>';
  }
  const scope = !own ? work : scopeBlocks(P.scope).map(b => (b.title ? '<h3>'+esc(b.title)+'</h3>' : "")+'<ul>'+b.lines.map(x => '<li>'+esc(x.replace(/^[-•*]\s*/, ""))+'</li>').join("")+'</ul>').join("");
  const excl = String(docKind()==="invoice" ? "" : textOf("exclusions")||"").split("\n").map(x => x.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
  const pay = [[px("Deposit on acceptance"), P.deposit], [px("Progress payment"), P.progress], [px("On completion"), P.final]].filter(p => p[1] > 0);
  return `<!DOCTYPE html><html lang="${propEs() ? "es" : "en"}"><head><meta charset="utf-8"><title>${esc(px(DOC_WORD[kindD])+" "+docNo())}</title><style>
  @page{size:letter; margin:0.6in;}
  body{font:11pt/1.45 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color:#1b1f1d; margin:0; padding:28px; background:#fff;}
  @media print{body{padding:0;}}
  .top{display:flex; justify-content:space-between; gap:20px; align-items:flex-start; border-bottom:3px solid ${acc}; padding-bottom:14px;}
  .co{font-size:10pt; color:#444;} .co b{font-size:15pt; color:#111; display:block; margin-bottom:3px;}
  h1{font-size:20pt; margin:0; color:${acc}; letter-spacing:.5px; text-align:right;} .meta{text-align:right; font-size:10pt; color:#444;}
  .two{display:flex; gap:24px; margin:18px 0;} .two div{flex:1; font-size:10pt;} .lbl{font-size:8.5pt; text-transform:uppercase; letter-spacing:1px; color:${acc}; font-weight:700; margin-bottom:3px;}
  h2{font-size:12.5pt; color:${acc}; border-bottom:1px solid #ddd; padding-bottom:3px; margin:22px 0 8px;} h3{font-size:11pt; margin:12px 0 4px;}
  ul{margin:4px 0 8px 18px; padding:0;} li{margin:2px 0;}
  table{width:100%; border-collapse:collapse; font-size:10.5pt;} th{text-align:left; font-size:9pt; color:#555; border-bottom:1.5px solid #bbb; padding:5px 4px;} td{padding:5px 4px; border-bottom:1px solid #e4e4e4; vertical-align:top;}
  .n{text-align:right; white-space:nowrap;} .g{font-size:8.5pt; color:#777;}
  .sums{margin:12px 0 0 auto; width:min(330px, 100%);} .sums div{display:flex; justify-content:space-between; gap:16px; padding:3px 0;} .sums span{color:#555;} .sums b{font-weight:500; white-space:nowrap;} .sums .big{border-top:2px solid ${acc}; margin-top:5px; padding-top:8px; font-size:14pt; align-items:baseline;} .sums .big span{font-size:11pt; font-weight:700; color:#1b1f1d;} .sums .big b{font-weight:800;}
  .total{display:flex; justify-content:flex-end; margin-top:10px;} .total div{border:2px solid ${acc}; border-radius:8px; padding:10px 18px; font-size:14pt; font-weight:800;}
  .total span{font-size:9pt; font-weight:600; color:#555; display:block;}
  .sig{display:flex; gap:30px; margin-top:34px;} .sig div{flex:1; font-size:9.5pt; color:#444;} .sig .ln{border-bottom:1px solid #333; height:34px; margin-bottom:4px;}
  .small{font-size:9pt; color:#555;} .avoid{page-break-inside:avoid;}
  .area{border-bottom:1px solid #e4e4e4; padding:4px 0 6px;} .area p{margin:4px 0 6px;} .ah{display:flex; justify-content:space-between; gap:16px; align-items:baseline; page-break-after:avoid;} .ah h3{font-size:12pt; margin:8px 0 2px;} .ah h3 span{font-weight:400; font-size:9.5pt; color:#666;} .ah b{white-space:nowrap; font-size:12pt;}
  </style></head><body>
  <div class="top"><div class="co">${logo}<b>${esc(C.name || px("Your company name"))}</b>${lines([C.address, [C.phone, C.email].filter(Boolean).join(" · "), C.web, C.license ? px("License #")+" "+C.license : ""].filter(Boolean).join("\n"))}</div>
    <div><h1>${px(DOC_WORD[kindD].toUpperCase())}</h1><div class="meta">#${esc(docNo())}<br>${px("Date")}: ${esc(sayDate(docDate()))}${kindD==="invoice" ? "<br>"+(P.due > 0 ? px("Pay by")+": "+esc(sayDate(dayPlus(P.invDate, P.due))) : px("Due now")) : validTo ? "<br>"+masc(px("Valid until"))+": "+esc(sayDate(validTo)) : ""}</div></div></div>
  <div class="two"><div><div class="lbl">${masc(px(kindD==="invoice" ? "Bill to" : "Prepared for"))}</div>${lines([cl.name || px("Customer name"), cl.address, [cl.phone, cl.email].filter(Boolean).join(" · ")].filter(Boolean).join("\n"))}</div>
    <div><div class="lbl">${px("Project")}</div>${lines([jobName(), J.address, [J.city, J.state, J.zip].filter(Boolean).join(", ")].filter(Boolean).join("\n"))}</div></div>
  ${textOf("intro") ? "<p>"+lines(textOf("intro"))+"</p>" : ""}
  ${scope ? "<h2>"+px(simple ? "Work" : "Scope of work")+"</h2>"+scope : ""}
  <div class="avoid">${own ? "<h2>"+px("Investment")+"</h2>"+pricing : ""}
  <div class="sums">${D.tax ? "<div><span>"+px("Subtotal")+"</span><b>"+money(D.sub)+"</b></div><div><span>"+px("Sales tax")+" "+nfmt(P.addTax, 3)+"%</span><b>"+money(D.tax)+"</b></div>" : ""}${D.paid ? "<div><span>"+px("Total")+"</span><b>"+money(D.total)+"</b></div><div><span>"+px("Already paid")+"</span><b>"+money(-D.paid)+"</b></div>" : ""}<div class="big"><span>${D.paid ? px("Balance due") : px(simple ? "Total" : "Total price")+(taxInside(t) ? " "+px("(tax included)") : "")}</span><b>${money(D.paid ? D.due : D.total)}</b></div></div></div>
  ${kindD==="estimate" && P.dep > 0 ? "<p><b>"+px("Deposit to start")+" ("+nfmt(P.dep, 1)+"%): "+money(D.total*P.dep/100)+"</b></p>" : ""}${C.pay && simple && (kindD==="invoice" || P.dep > 0) ? "<h2>"+px("How to pay")+"</h2><p>"+lines(C.pay)+"</p>" : ""}${P.notes ? "<p>"+lines(P.notes)+"</p>" : ""}
  ${pay.length && !simple ? '<h2>'+px("Payment schedule")+'</h2><table><tbody>'+pay.map(p => '<tr><td>'+esc(p[0])+' ('+nfmt(p[1], 0)+'%)</td><td class="n">'+money(D.total*p[1]/100)+'</td></tr>').join("")+'</tbody></table>' : ""}
  ${P.schedule && kindD!=="invoice" ? "<h2>"+px("Schedule")+"</h2><p>"+lines(P.schedule)+"</p>" : ""}
  ${excl.length ? "<h2>"+px("Exclusions")+"</h2><ul>"+excl.map(x => "<li>"+esc(x)+"</li>").join("")+"</ul>" : ""}
  ${P.warranty ? "<h2>"+px("Warranty")+"</h2><p>"+lines(P.warranty)+"</p>" : ""}
  ${textOf("terms") ? '<h2>'+px("Terms & conditions")+'</h2><p class="small">'+lines(textOf("terms"))+"</p>" : ""}
  ${kindD==="invoice" ? "<p>"+px("Thank you for your business.")+"</p>" : kindD==="estimate" ? '<div class="avoid"><p class="small">'+px("Signing here means you accept this work and price.")+'</p><div class="sig"><div><div class="ln"></div>'+esc(px("Customer signature & date"))+'</div><div><div class="ln"></div>'+esc((C.name || px("Contractor"))+" "+px("& date"))+'</div></div></div>' : `<div class="avoid"><h2>${px("Acceptance")}</h2><p class="small">${propEs() ? "Se aceptan los precios, el alcance y las condiciones de arriba. Se autoriza a "+esc(C.name || "el contratista")+" a hacer el trabajo descrito, y el pago se hará como se indica arriba." : "The above prices, scope and conditions are accepted. "+esc(C.name || "We")+" "+(C.name ? "is" : "are")+" authorized to do the work as described, and payment will be made as outlined above."}</p>
  <div class="sig"><div><div class="ln"></div>${px("Customer signature & date").replace("&", "&amp;")}</div><div><div class="ln"></div>${esc(C.name || px("Contractor"))} ${px("& date").replace("&", "&amp;")}</div></div></div>`}
  </body></html>`;
}
function proposalText(){
  const P = EST.proposal, C = company(), {t, sections} = priceBySection();
  const D = docSums(t.price), simple = docKind()!=="proposal", out = [px(DOC_WORD[docKind()].toUpperCase())+" #"+docNo()+" — "+sayDate(docDate()), C.name, "", px("Prepared for")+": "+(EST.job.client.name||""), px("Project")+": "+[EST.job.address, EST.job.city, EST.job.state].filter(Boolean).join(", "), ""];
  if(textOf("intro")) out.push(textOf("intro"), "");
  if(!ownScope()){
    out.push(px("Scope of work").toUpperCase(), "");
    for(const x of sections){ const g = x.group, amt = amountText(g), w = workOf(g) || {}; out.push(gName(g)+(amt ? " — "+amt : "")+(P.show!=="lump" && x.price > 0 ? ": "+money(x.price) : ""), ...(w.text ? [w.text] : []), ...visItems(g).map(l => "- "+sayQty(l)), ""); }
  } else out.push(px("Scope of work").toUpperCase(), P.scope, "");
  if(ownScope() && P.show!=="lump") out.push(px("Investment").toUpperCase(), ...sections.map(s => gName(s.group)+": "+money(s.price)));
  if(D.tax) out.push(px("Subtotal")+": "+money(D.sub), px("Sales tax")+": "+money(D.tax)); out.push("TOTAL: "+money(D.total)); if(D.paid) out.push(px("Already paid")+": "+money(D.paid), px("Balance due")+": "+money(D.due)); out.push("");
  if(P.notes) out.push(P.notes, ""); if(simple){ if(C.pay && (docKind()==="invoice" || P.dep > 0)) out.push(px("How to pay")+": "+C.pay); return out.join("\n"); }
  if(P.exclusions) out.push(px("Exclusions").toUpperCase(), P.exclusions, "");
  if(P.schedule) out.push(px("Schedule").toUpperCase(), P.schedule, "");
  out.push(px("PAYMENT")+": "+[[px("deposit"), P.deposit], [px("progress"), P.progress], [px("on completion"), P.final]].filter(p => p[1] > 0).map(p => p[1]+"% "+p[0]).join(", "));
  if(P.warranty) out.push("", px("Warranty").toUpperCase(), P.warranty);
  if(P.terms) out.push("", px("TERMS"), P.terms);
  return out.join("\n");
}
function mailProposal(){
  const P = EST.proposal, C = company(), cl = EST.job.client, {t} = priceBySection(), k = docKind(), D = docSums(t.price), what = px(DOC_WORD[k]), first = (cl.name||"").split(" ")[0];
  const to = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(cl.email||"") ? cl.email : "", where = [EST.job.address, EST.job.city].filter(Boolean).join(", "), inv = k==="invoice", sum = money(inv ? D.due : D.total);
  const subject = what+" "+docNo()+(C.name ? " "+px("from")+" "+C.name : "")+(jobName() ? " — "+jobName() : "");
  const say1 = propEs() ? (inv ? "Gracias por su confianza. Adjunto la factura "+docNo()+(where ? " por el trabajo en "+where : "")+". Falta por pagar: "+sum+"." : "Gracias por la oportunidad. Adjunto "+(k==="estimate" ? "el presupuesto " : "nuestra propuesta ")+docNo()+" para "+(where || "su proyecto")+", con un total de "+sum+".") : inv ? "Thank you for your business. Attached is invoice "+docNo()+(where ? " for the work at "+where : "")+". Balance due: "+sum+"." : "Thank you for the opportunity. Attached is our "+(k==="estimate" ? "estimate " : "proposal ")+docNo()+" for "+(where || "your project")+", total "+sum+".";
  const say2 = inv ? C.pay || "" : propEs() ? (k==="proposal" ? "Para aceptarla, firme la sección de aceptación y envíela de vuelta con el depósito. " : "Para aceptarlo, fírmelo y envíelo de vuelta. ")+"Con gusto le respondo cualquier pregunta." : (k==="proposal" ? "To accept, sign the acceptance section and send it back with the deposit. " : "To accept, sign it and send it back. ")+"Happy to answer any questions.";
  const body = [(propEs() ? "Hola " : "Hi ")+first+(propEs() ? ":" : ","), say1, say2, [C.name, C.phone, C.email].filter(Boolean).join("\n")].filter(Boolean).join("\n\n").replace(/^(Hola|Hi) ([:,])/, "$1$2");
  say(tr("Your email app opens. Attach the PDF you just saved."), 7000);
  location.href = "mailto:"+encodeURIComponent(to)+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);
}
const custName = l => (propEs() && DESC_ES[l.desc] || l.desc).replace(/\s*\((labor|mano de obra)\)\s*$/i, "") || px("Item");

// ======================= Spanish =======================
const NAME_ES = {"Sod lawn":"Césped en rollo", "Seed lawn":"Césped de semilla", "Mulch beds":"Camas con mulch", "Plant shrubs":"Plantar arbustos", "Plant trees":"Plantar árboles", "Paver patio or walk":"Patio o camino de adoquines",
  "Concrete walk or pad 4in":"Acera o losa de concreto 4in", "Retaining wall (about 3 ft)":"Muro de contención (unos 3 ft)", "Bed edging":"Borde de camas", "Fence":"Cerca", "Topsoil and grading":"Tierra y nivelación",
  "Cleanup and disposal":"Limpieza y retiro de escombros", "Mobilization":"Movilización", "Something else":"Otra cosa", "Permits & fees":"Permisos y tarifas"};
const DESC_ES = {"Sod":"Césped en rollo", "Topsoil 2in":"Tierra negra 2in", "Prep, grade and lay sod (labor)":"Preparar, nivelar y poner césped (mano de obra)", "Sod roller / skid steer":"Rodillo / minicargador",
  "Grass seed":"Semilla de césped", "Starter fertilizer and straw":"Fertilizante inicial y paja", "Prep, seed and cover (labor)":"Preparar, sembrar y cubrir (mano de obra)",
  "Mulch 3in":"Mulch 3in", "Weed control / pre-emergent":"Control de maleza / preemergente", "Spread mulch (labor)":"Regar mulch (mano de obra)",
  "Shrub 3 gal":"Arbusto 3 gal", "Soil amendment":"Abono para la tierra", "Dig and plant (labor)":"Excavar y plantar (mano de obra)",
  "Tree 2.5in caliper":"Árbol 2.5in de calibre", "Stakes, ties and mulch ring":"Estacas, amarres y aro de mulch", "Dig and plant tree (labor)":"Excavar y plantar árbol (mano de obra)", "Delivery / machine":"Entrega / máquina",
  "Pavers":"Adoquines", "Base gravel 6in":"Base de grava 6in", "Bedding sand 1in":"Cama de arena 1in", "Polymeric sand":"Arena polimérica", "Edge restraint":"Borde de contención", "Excavate, base and lay pavers (labor)":"Excavar, base y poner adoquines (mano de obra)", "Excavator, compactor and saw":"Excavadora, compactadora y sierra",
  "Concrete 4in":"Concreto 4in", "Base gravel 4in":"Base de grava 4in", "Wire mesh / rebar":"Malla / varilla", "Forms":"Formaletas", "Form, pour and finish (labor)":"Formaletear, vaciar y acabar (mano de obra)", "Equipment / pump":"Equipo / bomba",
  "Wall block and caps (3 ft high)":"Bloques y tapas del muro (3 ft de alto)", "Drain gravel":"Grava de drenaje", "Drain pipe":"Tubo de drenaje", "Dig, base and build wall (labor)":"Excavar, base y levantar muro (mano de obra)", "Excavator and compactor":"Excavadora y compactadora",
  "Edging":"Borde", "Install edging (labor)":"Instalar borde (mano de obra)", "Fence panels, posts and hardware":"Paneles, postes y herrajes de cerca", "Concrete for posts":"Concreto para postes", "Set posts and build fence (labor)":"Poner postes y armar cerca (mano de obra)", "Auger":"Barrena",
  "Topsoil 4in":"Tierra negra 4in", "Spread and grade (labor)":"Regar y nivelar (mano de obra)", "Skid steer":"Minicargador", "Dumpster / disposal":"Contenedor / botadero", "Final cleanup (labor)":"Limpieza final (mano de obra)",
  "Equipment delivery":"Transporte de equipo", "Load, travel and set up (labor)":"Cargar, viajar e instalar (mano de obra)", "Labor":"Mano de obra"};
const SAY_ES = {"Supply and install sod":"Suministrar e instalar césped en rollo", "Supply and spread 2 in. of topsoil":"Suministrar y regar 2 pulg. de tierra negra", "Prepare and grade the ground":"Preparar y nivelar el terreno",
  "Supply and spread grass seed":"Suministrar y regar semilla de césped", "Starter fertilizer and straw cover":"Fertilizante inicial y cubierta de paja", "Prepare the ground and seed":"Preparar el terreno y sembrar",
  "Supply and spread mulch, 3 in. deep":"Suministrar y regar mulch, 3 pulg. de espesor", "Weed control under the mulch":"Control de maleza debajo del mulch",
  "Supply and plant shrubs (3 gal.)":"Suministrar y plantar arbustos (3 gal.)", "Soil amendment for each plant":"Abono para la tierra de cada planta",
  "Supply and plant trees (2.5 in. caliper)":"Suministrar y plantar árboles (2.5 pulg. de calibre)", "Stakes, ties and a mulch ring for each tree":"Estacas, amarres y un aro de mulch para cada árbol",
  "Supply and lay pavers":"Suministrar e instalar adoquines", "6 in. compacted gravel base":"Base de grava compactada de 6 pulg.", "1 in. bedding sand":"Cama de arena de 1 pulg.", "Polymeric sand in the joints":"Arena polimérica en las juntas", "Edge restraint around the pavers":"Borde de contención alrededor de los adoquines", "Excavate and prepare the area":"Excavar y preparar el área",
  "Pour and finish concrete, 4 in. thick":"Vaciar y acabar concreto, 4 pulg. de espesor", "4 in. compacted gravel base":"Base de grava compactada de 4 pulg.", "Wire mesh reinforcement":"Refuerzo con malla de acero",
  "Build retaining wall with block and caps, about 3 ft high":"Construir muro de contención con bloques y tapas, de unos 3 pies de alto", "Drainage gravel behind the wall":"Grava de drenaje detrás del muro", "Drain pipe behind the wall":"Tubo de drenaje detrás del muro", "Excavate and prepare the wall base":"Excavar y preparar la base del muro",
  "Supply and install edging":"Suministrar e instalar borde", "Supply and install fence panels, posts and hardware":"Suministrar e instalar paneles, postes y herrajes de cerca", "Set the posts in concrete":"Fijar los postes con concreto",
  "Supply and spread 4 in. of topsoil":"Suministrar y regar 4 pulg. de tierra negra", "Grade the area":"Nivelar el área", "Remove and dispose of debris":"Retirar y botar los escombros", "Final cleanup of the work area":"Limpieza final del área de trabajo", "Mobilization and set-up":"Movilización y preparación"};
// the words of the proposal itself
const PROP_ES = {"Item":"Concepto", "Quantity":"Cantidad", "Amount":"Importe", "Section":"Trabajo", "Deposit on acceptance":"Depósito al aceptar", "Progress payment":"Pago de avance", "On completion":"Al terminar",
  "Proposal":"Propuesta", "PROPOSAL":"PROPUESTA", "Estimate":"Presupuesto", "ESTIMATE":"PRESUPUESTO", "Invoice":"Factura", "INVOICE":"FACTURA", "Bill to":"Cobrar a", "Pay by":"Pagar antes del", "Due now":"Pagar al recibir", "Work":"Trabajo", "Subtotal":"Subtotal", "Sales tax":"Impuesto de venta", "Total":"Total", "Already paid":"Ya pagado", "Balance due":"Falta por pagar", "Deposit to start":"Depósito para empezar", "How to pay":"Cómo pagar", "Thank you for your business.":"Gracias por su confianza.", "Signing here means you accept this work and price.":"Al firmar aquí, acepta este trabajo y este precio.", "Your company name":"Nombre de su empresa", "License #":"Licencia #", "Date":"Fecha", "Valid until":"Válida hasta", "Prepared for":"Preparada para", "Project":"Proyecto", "Customer name":"Nombre del cliente",
  "Scope of work":"Alcance del trabajo", "Investment":"Inversión", "Total price":"Precio total", "(tax included)":"(impuesto incluido)", "Payment schedule":"Plan de pagos", "Schedule":"Calendario", "Exclusions":"No incluye", "Warranty":"Garantía", "Terms & conditions":"Términos y condiciones",
  "Acceptance":"Aceptación", "Customer signature & date":"Firma del cliente y fecha", "Contractor":"Contratista", "& date":"y fecha", "PAYMENT":"PAGO", "deposit":"depósito", "progress":"avance", "on completion":"al terminar", "TERMS":"TÉRMINOS", "from":"de",
  "included":"incluido", "cubic yards":"yardas cúbicas", "tons":"toneladas", "hours":"horas", "days":"días", "about":"aprox.", "sq ft":"pies cuadrados", "linear ft":"pies lineales", "total":"en total"};
const PROP_TEXT = {
  intro:["Thank you for the opportunity to quote this work. This proposal describes what we will do and what it costs.", "Gracias por la oportunidad de cotizar este trabajo. Esta propuesta describe lo que haremos y lo que cuesta."],
  terms:["Work will be completed in a workmanlike manner according to standard practices. Any change to the scope above will be agreed in writing before the work is done and may change the price. Owner to provide access to the work area, water and electricity. Not responsible for damage to unmarked underground utilities, sprinkler lines or invisible fences.",
    "El trabajo se hará de forma profesional y según las prácticas usuales. Cualquier cambio al alcance de arriba se acordará por escrito antes de hacerlo y puede cambiar el precio. El dueño dará acceso al área de trabajo, agua y electricidad. No somos responsables por daños a servicios subterráneos, tuberías de riego o cercas invisibles que no estén marcados."],
  exclusions:[["Permit fees unless listed", "Rock, ledge or buried debris removal", "Repairs to irrigation, utilities or other hidden items", "Work not described in this proposal"].join("\n"),
    ["Costo de permisos, salvo que esté listado", "Retiro de roca o escombros enterrados", "Reparaciones de riego, servicios públicos u otras cosas ocultas", "Trabajo no descrito en esta propuesta"].join("\n")]};
// the screens (TerraTakeoff in Spanish)
const SCREEN_ES = {
  "Quick estimate":"Presupuesto rápido", "All the options →":"Más opciones →", "Change":"Cambiar", "← Quick screen":"← Pantalla rápida", "📝 Estimate":"📝 Presupuesto", "🧾 Invoice":"🧾 Factura", "Your business":"Tu negocio", "only once":"solo una vez", "Name of your business":"Nombre de tu negocio", "Email, address, license, colour":"Correo, dirección, licencia, color",
  "Add your logo":"Pon tu logo", "Change the logo":"Cambiar el logo", "Take the logo out":"Quitar el logo", "Your logo":"Tu logo", "Your logo is in. It goes on everything you send.":"Tu logo ya está. Sale en todo lo que envíes.", "That picture is too big. Choose another one.":"Esa imagen es demasiado grande. Elige otra.", "That file isn't a picture that opens here. Use a PNG or a JPG.":"Ese archivo no es una imagen que se abra aquí. Usa un PNG o un JPG.",
  "The work and the price":"El trabajo y el precio", "Work or material":"Trabajo o material", "Example: Cut the lawn and clean the beds":"Ejemplo: Cortar la grama y limpiar las camas", "What else?":"¿Qué más?", "＋ Add another":"＋ Añadir otro", "📋 Choose from a list":"📋 Escoger de una lista", "Or write the whole job and it's split for you":"O escribe todo el trabajo y se separa solo", "Example: mow the lawn $80, trim 6 bushes $120, haul away the branches $50":"Ejemplo: cortar la grama $80, podar 6 arbustos $120, botar las ramas $50", "Put it in":"Ponerlo",
  "＋ Details or how many":"＋ Detalles o cantidad", "Details for the customer, if you want":"Detalles para el cliente, si quieres", "How many?":"¿Cuántos?", "How much?":"¿Cuánto?", "each one":"cada uno", "Take it out":"Quitarlo", "Payment":"Pago", "Already paid $":"Ya pagado $", "Days to pay":"Días para pagar", "0 = now":"0 = ahora", "How to pay you":"Cómo te pagan", "Example: Zelle to 555-123-4567, or a check to my company":"Ejemplo: Zelle al 555-123-4567, o cheque a mi empresa",
  "More":"Más", "date, sales tax, deposit, a note":"fecha, impuesto, depósito, una nota", "Number":"Número", "Invoice #":"Factura #", "Deposit to start %":"Depósito para empezar %", "Sales tax to add %":"Impuesto de venta a sumar %", "Note for the customer":"Nota para el cliente", "Send it":"Enviarlo", "📤 Make the PDF and send it":"📤 Hacer el PDF y enviarlo", "🖨️ Print":"🖨️ Imprimir", "Subtotal":"Subtotal", "Sales tax":"Impuesto de venta", "Total":"Total", "Already paid":"Ya pagado", "Balance due":"Falta por pagar",
  "the work":"el trabajo", "your business name":"el nombre de tu negocio", "Making the PDF":"Haciendo el PDF", "Couldn't make the PDF. Check your internet and try again, or use Print.":"No se pudo hacer el PDF. Revisa tu internet y prueba otra vez, o usa Imprimir.", "✓ Your PDF is ready":"✓ Tu PDF está listo", "📤 Send it to the customer":"📤 Enviarlo al cliente", "WhatsApp, Messages, Mail…":"WhatsApp, Mensajes, Correo…", "⬇️ Save it on this computer":"⬇️ Guardarlo en esta computadora", "✉️ Save it and write the email":"✉️ Guardarlo y escribir el correo", "Your email opens with the message written. Attach the file you just saved.":"Se abre tu correo con el mensaje escrito. Adjunta el archivo que acabas de guardar.", "PDF saved in your downloads":"PDF guardado en tus descargas", "Couldn't open the list of apps, so the PDF was saved here.":"No se pudo abrir la lista de apps; el PDF se guardó aquí.",
  "Some letters of another alphabet can't go in this file. Use Print and choose “Save as PDF” instead.":"Algunas letras de otro alfabeto no caben en este archivo. Usa Imprimir y elige “Guardar como PDF”.", "No plan, no measuring: estimate, invoice or proposal":"Sin plano y sin medir: presupuesto, factura o propuesta", "✍️ Quick estimate, no plan needed":"✍️ Presupuesto rápido, sin plano", "✍️ Quick estimate, no measuring":"✍️ Presupuesto rápido, sin medir", "Your email app opens. Attach the PDF you just saved.":"Se abre tu correo. Adjunta el PDF que acabas de guardar.",
  "📄 Proposal":"📄 Propuesta", "My costs (optional)":"Mis costos (opcional)", "← Close":"← Cerrar", "＋ New proposal":"＋ Propuesta nueva", "Tell me about the job":"Cuéntame del trabajo", "Want to change something? Say it here":"¿Quieres cambiar algo? Dilo aquí", "Example: “add edging around the beds, take out the fence, the sod is $6,500”.":"Ejemplo: “añade borde alrededor de las camas, quita la cerca, el césped es $6,500”.", "Write it like you would tell a friend. Spelling doesn't matter. Example: “New sod in the front, 1,200 feet. 3 inches of mulch in the beds. 10 boxwoods along the walk. Clean up at the end.”":"Escríbelo como se lo contarías a un amigo. No importa la ortografía. Ejemplo: “Césped nuevo al frente, 1,200 pies. 3 pulgadas de mulch en las camas. 10 boxwoods junto al paso. Limpieza al final.”", "Write here…":"Escribe aquí…", "✨ Make the change":"✨ Hacer el cambio", "Make the change":"Hacer el cambio", "✨ Make my proposal":"✨ Hacer mi propuesta", "Make my proposal":"Hacer mi propuesta", "Work areas":"Áreas de trabajo", "↶ Undo":"↶ Deshacer", "This proposal shows the text you wrote before.":"Esta propuesta muestra el texto que escribiste antes.", "Show the work areas instead":"Mostrar las áreas de trabajo", "Your text":"Tu texto", "Go back to the text I wrote":"Volver al texto que escribí", "Nothing here yet. Write about the job above, or add the work with this button:":"Todavía no hay nada. Cuenta el trabajo arriba, o añádelo con este botón:", "＋ Add a work area":"＋ Añadir un área de trabajo", "Your customer":"Tu cliente", "Address of the job":"Dirección del trabajo", "your company, logo and colour — change":"tu empresa, logo y color — cambiar", "you fill this in only once":"lo llenas una sola vez", "More options":"Más opciones", "payments, warranty, terms, date":"pagos, garantía, términos, fecha", "Look at it and send it":"Míralo y envíalo", "Only the total":"Solo el total", "Price of each area":"Precio por área", "Price of every item":"Precio de cada cosa", "🖨️ Save as PDF / Print":"🖨️ Guardar PDF / Imprimir", "There's no work in it yet. Start with step 1.":"Todavía no tiene trabajo. Empieza por el paso 1.", "Write what you're going to do first — a few words are enough.":"Primero escribe lo que vas a hacer; bastan unas palabras.", "✓ Added:":"✓ Añadido:", "✓ Changed:":"✓ Cambiado:", "After the job":"Después del trabajo", "what did it really cost you?":"¿cuánto te costó de verdad?", "Add up what you paid for materials, people and machines, and type it here. Only you see this.":"Suma lo que pagaste en materiales, gente y máquinas, y escríbelo aquí. Solo tú lo ves.", "Planned:":"Calculado:", "Real cost":"Costo real", "You really kept":"De verdad te quedó", "You really lost":"De verdad perdiste", "It cost what you planned.":"Costó lo que calculaste.", "It cost more than planned:":"Costó más de lo calculado:", "It cost less than planned:":"Costó menos de lo calculado:", "Counting only the works with a real cost typed.":"Cuenta solo los trabajos con costo real escrito.", "✓ Not included:":"✓ No incluido:", "✓ Taken out:":"✓ Quitado:", "Tell me how much:":"Dime cuánto:", "Type a price for:":"Escribe el precio de:", "The AI didn't answer, so your words were split into work areas. Check them.":"La IA no contestó, así que tus palabras se separaron en áreas de trabajo. Revísalas.", "Nothing was changed. Say it another way, or use the buttons below.":"No se cambió nada. Dilo de otra forma o usa los botones de abajo.", "Price":"Precio", "Name of this work area":"Nombre de esta área", "how much?":"¿cuánto?", "✏️ Change":"✏️ Cambiar", "🗑 Take out":"🗑 Quitar", "Move this work area up":"Subir esta área", "sq ft":"pies cuadrados", "linear ft":"pies lineales", "how many":"cuántos", "from the plan":"del plano", "What will you do here?":"¿Qué vas a hacer aquí?", "The customer reads this.":"Esto lo lee el cliente.", "Write it your way. Example: We will clean the beds and put fresh mulch.":"Escríbelo a tu manera. Ejemplo: Limpiaremos las camas y pondremos mulch nuevo.", "What is included":"Qué incluye", "✕ Remove":"✕ Quitar", "Add something else…":"Añade algo más…", "Add something else":"Añade algo más", "optional":"opcional", "Price, optional":"Precio, opcional", "✓ Done":"✓ Listo", "★ Save for next time":"★ Guardar para la próxima", "🗑 Take out this work":"🗑 Quitar este trabajo", "New work":"Trabajo nuevo", "saved — find it in “Add a work area”":"guardado: está en “Añadir un área de trabajo”", "taken out. Press ↶ Undo to bring it back":"quitado. Pulsa ↶ Deshacer para traerlo de vuelta", "Taken out. Press ↶ Undo to bring it back":"Quitado. Pulsa ↶ Deshacer para traerlo de vuelta", "Saved by you":"Guardados por ti", "Common works":"Trabajos comunes", "Delete this saved work?":"¿Borrar este trabajo guardado?", "Delete from your saved works":"Borrar de tus trabajos guardados", "Making your work areas":"Haciendo tus áreas de trabajo", "Working":"Trabajando",
  "Main screens":"Pantallas principales", "All your projects, and starting a new one":"Todos tus proyectos y empezar uno nuevo", "Projects":"Proyectos", "Estimates":"Presupuesto", "Proposal":"Propuesta", "Measure on a PDF plan":"Medir en un plano PDF", "Measure on the map from above":"Medir en el mapa desde arriba", "What it costs you and what you charge":"Lo que te cuesta y lo que cobras", "What your customer gets — with or without a plan":"Lo que recibe tu cliente, con o sin plano", "📁 Projects…":"📁 Proyectos…", "📁 Projects":"📁 Proyectos", "📂 Open":"📂 Abrir", "✍️ No plan? Write an estimate or a proposal":"✍️ ¿Sin plano? Escribe un presupuesto o una propuesta", "Start something new":"Empezar algo nuevo", "I have a plan":"Tengo un plano", "Open the PDF and measure on it":"Abre el PDF y mide encima", "Measure on the map":"Medir en el mapa", "Type the address and measure from above":"Escribe la dirección y mide desde arriba", "No plan":"Sin plano", "Write an estimate or a proposal right away":"Escribe un presupuesto o una propuesta de una vez", "Saved projects":"Proyectos guardados", "Nothing saved yet.":"Todavía no hay nada guardado.", "Open now":"Abierto ahora", "Keep working →":"Seguir trabajando →", "Saving your project first…":"Guardando primero tu proyecto…", "📐 Plan":"📐 Plano", "🗺️ Map":"🗺️ Mapa", "Work, a material, a delivery… anything. The price is optional.":"Un trabajo, un material, una entrega… lo que sea. El precio es opcional.", "How many":"Cuántos", "Price of each one":"Precio de cada uno", "each":"cada uno", "What do you want to add?":"¿Qué quieres añadir?", "My own work":"Mi propio trabajo", "Write it your way, with your price":"Escríbelo a tu manera, con tu precio", "A material or anything else":"Un material o cualquier cosa", "Bags, plants, a machine, a delivery… how many and the price":"Bolsas, plantas, una máquina, una entrega… cuántos y el precio", "Or start from a common work":"O empieza con un trabajo común", "Only if you want the customer to see it.":"Solo si quieres que el cliente lo vea.", "Measured in":"Se mide en", "the whole job":"todo el trabajo", "cubic yards":"yardas cúbicas", "tons":"toneladas", "days":"días", "What does this cost you?":"¿Cuánto te cuesta esto?", "Until you type it (open the work), all of its price counts as profit.":"Hasta que lo escribas (abre el trabajo), todo su precio cuenta como ganancia.", "Couldn't reach the AI — check your internet connection.":"No se pudo conectar con la IA: revisa tu internet.", "The AI has been used a lot in the last hour — wait a few minutes and try again.":"La IA se ha usado mucho en la última hora: espera unos minutos e inténtalo otra vez.", "The AI's answer couldn't be read — try again.":"No se pudo leer la respuesta de la IA: inténtalo otra vez.", "The AI isn't switched on yet — everything else works: measure by hand, and the estimate and proposal are built from your takeoff.":"La IA todavía no está encendida. Lo demás funciona: mide a mano, y el presupuesto y la propuesta salen de tus mediciones.",
  "Typed by you":"Escrito por ti", "Plans":"Planos", "Imagery source — Esri is the flattest straight-down view":"Fuente de imágenes: Esri es la vista más recta desde arriba", "Google Hybrid":"Google Híbrido", "Google Satellite":"Google Satélite", "Esri Top-Down":"Esri desde arriba", "Set the scale":"Poner la escala", "Curve handles on or off":"Puntos de curva sí o no", "Tools and shortcuts":"Herramientas y atajos",
  "💲 Estimate":"💲 Presupuesto", "← Back to the plan":"← Volver al plano", "1 · Price":"1 · Precio", "2 · Proposal":"2 · Propuesta", "← Back to the price":"← Volver al precio", "Measurement":"Medición",
  "Price to the customer":"Precio al cliente", "It costs you":"Te cuesta", "· you keep":"· te queda", "you lose":"pierdes", "·":"·", "Profit I want":"Ganancia que quiero", "Proposal →":"Propuesta →", "↶ Put it back":"↶ Volver a ponerlo",
  "— it counts as $0 until you type one.":"— cuenta como $0 hasta que escribas uno.", "Measured but not in the price:":"Medido, pero no está en el precio:", "＋ Put it in":"＋ Agregarlo", "＋ Put them in":"＋ Agregarlos",
  "What is this?":"¿Qué es esto?", "What are these?":"¿Qué son estos?", "Measured without a category, so not in the price yet:":"Medido sin categoría, así que todavía no está en el precio:", "Pick the work…":"Elige el trabajo…", "What is it?":"¿Qué es?",
  "Nothing to price yet":"Todavía no hay nada que cobrar", "Measure the plan and come back: the price fills itself in. Or add the work by hand.":"Mide el plano y vuelve: el precio se llena solo. O agrega el trabajo a mano.", "📐 Measure the plan":"📐 Medir el plano", "＋ Add work":"＋ Agregar trabajo",
  "Prices start from typical numbers. Type yours once and it's remembered.":"Los precios empiezan con números típicos. Escribe el tuyo una vez y se recuerda.", "Your numbers":"Tus números",
  "An hour of labor costs me $":"Una hora de mano de obra me cuesta $", "With taxes and insurance":"Con impuestos y seguro", "Overhead %":"Gastos generales %", "Insurance, trucks, office, your own time":"Seguro, camiones, oficina, tu propio tiempo", "Extra for surprises %":"Extra para imprevistos %", "Sales tax on materials %":"Impuesto de ventas en materiales %", "People in the crew":"Personas en la cuadrilla",
  "Store prices":"Precios de tienda", "Permits":"Permisos", "Spreadsheet":"Hoja de cálculo", "your price":"tu precio", "needs a price":"falta el precio", "whole job":"todo el trabajo", "nothing measured now":"no hay nada medido ahora", "close":"cerrar", "what's inside":"ver qué incluye", "/ each":"/ cada uno",
  "See and change what's inside":"Ver y cambiar lo que incluye", "Pick what it is and the materials, labor and price fill in":"Elige qué es y se llenan los materiales, la mano de obra y el precio", "Price to the customer for all of it":"Precio al cliente por todo",
  "How much?":"¿Cuánto?", "Kind of work":"Tipo de trabajo", "Pick one…":"Elige uno…", "Other":"Otro", "＋ Material or cost":"＋ Material o costo", "＋ Labor":"＋ Mano de obra", "🗑 Take it out":"🗑 Quitarlo", "Take this out":"Quitar esto", "hours":"horas", "Subcontract":"Subcontrato", "Mixed":"Mixto",
  "What work do you want to add?":"¿Qué trabajo quieres agregar?", "e.g. Irrigation repair":"ej. Reparación de riego", "Price to the customer $":"Precio al cliente $", "Added once for the job.":"Se agrega una vez para todo el trabajo.", "Where does the quantity come from?":"¿De dónde sale la cantidad?", "I'll type it":"La escribo yo",
  "How much? (square feet)":"¿Cuánto? (pies cuadrados)", "How much? (linear feet)":"¿Cuánto? (pies lineales)", "How much? (how many)":"¿Cuántos?", "← Back":"← Atrás", "＋ Add":"＋ Agregar", "Type what it is.":"Escribe qué es.", "Type how much.":"Escribe cuánto.",
  "It's the last item — use “Take it out” to remove the whole work":"Es lo último que queda — usa “Quitarlo” para sacar todo el trabajo",
  "Materials":"Materiales", "Sales tax":"Impuesto de ventas", "Subcontractors":"Subcontratistas", "Direct cost":"Costo directo", "Contingency":"Imprevistos", "Overhead":"Gastos generales", "Break-even":"Punto de equilibrio", "Profit":"Ganancia", "Margin":"Margen", "Totals":"Totales",
  "Each line takes its quantity from a takeoff category (it follows your measurements) or a number you type. Costs are per unit: material $, labor hours, equipment $ and subcontract $.":"Cada línea toma su cantidad de una categoría medida (sigue tus mediciones) o de un número que escribes. Los costos son por unidad: material $, horas de mano de obra, equipo $ y subcontrato $.",
  "⤓ Lines from takeoff":"⤓ Líneas de lo medido", "One line for each category of the takeoff":"Una línea por cada categoría medida", "＋ Line":"＋ Línea", "← Back to the simple view":"← Volver a la vista simple", "No lines yet. Press":"Todavía no hay líneas. Pulsa", "and type your prices.":"y escribe tus precios.",
  "Section":"Sección", "Quantity from":"Cantidad de", "Qty":"Cant.", "Waste %":"Desperdicio %", "Material $/u":"Material $/u", "Labor h/u":"Mano de obra h/u", "Equip $/u":"Equipo $/u", "Sub $/u":"Sub $/u", "Typed quantity":"Cantidad escrita", "Area (SF)":"Área (SF)", "Area (SY)":"Área (SY)", "Area (acres)":"Área (acres)", "Length (LF)":"Longitud (LF)", "Perimeter (LF)":"Perímetro (LF)", "Count (EA)":"Conteo (EA)", "Volume (CY)":"Volumen (CY)",
  "from the takeoff × factor":"de lo medido × factor", "Factor (e.g. 1.0)":"Factor (ej. 1.0)", "What is it? e.g. Install sod":"¿Qué es? ej. Instalar césped", "Remember this price for next time":"Recordar este precio para la próxima", "Delete line":"Borrar línea", "Your price":"Tu precio", "Starting price — change it to yours":"Precio inicial — cámbialo por el tuyo", "From your price book":"De tu lista de precios",
  "Labor rate $ per hour":"Mano de obra $ por hora", "Profit margin %":"Margen de ganancia %", "The share of the price that's profit":"La parte del precio que es ganancia", "Sales tax % on materials":"Impuesto de ventas % en materiales", "Markup on cost %":"Recargo sobre el costo %", "Contingency %":"Imprevistos %", "Crew size":"Tamaño de la cuadrilla", "Hours per day":"Horas por día", "Charge tax on materials":"Cobrar impuesto en materiales", "Your numbers are remembered for your next estimate.":"Tus números se recuerdan para tu próximo presupuesto.",
  "Give the line a description first":"Primero ponle una descripción a la línea", "Every category already has a line":"Cada categoría ya tiene una línea", "Measure something first — each category becomes a line":"Mide algo primero — cada categoría se vuelve una línea",
  "📍 Job location":"📍 Lugar del trabajo", "Property address":"Dirección de la propiedad", "City":"Ciudad", "State":"Estado", "Zip code":"Código postal", "Zip":"Código postal",
  "🏷️ Local material prices":"🏷️ Precios locales de materiales", "Pick your stores: each material gets a link that opens that store's own search, so you see today's price and type it into the estimate.":"Elige tus tiendas: cada material recibe un enlace que abre el buscador de esa tienda, para que veas el precio de hoy y lo escribas en el presupuesto.",
  "Local supply yards & nurseries":"Proveedores y viveros locales", "Lines to price:":"Líneas por cotizar:", "No materials in the estimate yet.":"Todavía no hay materiales en el presupuesto.", "Add estimate lines first.":"Primero agrega líneas al presupuesto.", "🔗 Get the store links":"🔗 Buscar los enlaces", "Estimate line":"Línea del presupuesto", "Store":"Tienda", "Product":"Producto", "Typical price":"Precio típico", "Per line unit":"Por unidad de la línea", "check price ↗":"ver precio ↗", "(line removed)":"(línea quitada)",
  "open the link, then type the price in the estimate":"abre el enlace y luego escribe el precio en el presupuesto", "Type the job's zip code (or city) first.":"Primero escribe el código postal (o la ciudad) del trabajo.", "Pick the lines to price.":"Elige las líneas por cotizar.", "🔗 Store links ready":"🔗 Enlaces listos",
  "🏛️ Permits for this job":"🏛️ Permisos para este trabajo", "Links to find the building department, its permit portal and the permits already on file for the property.":"Enlaces para encontrar el departamento de construcción, su portal de permisos y los permisos ya registrados de la propiedad.", "Rules change and depend on the details: confirm with the building department before you start work.":"Las reglas cambian y dependen de los detalles: confirma con el departamento de construcción antes de empezar.",
  "Work description (filled from the estimate — edit it)":"Descripción del trabajo (sale del presupuesto — edítala)", "🔗 Get the links":"🔗 Buscar los enlaces", "find their website ↗":"buscar su página ↗", "find the permit portal ↗":"buscar el portal de permisos ↗", "Permit history for the property":"Historial de permisos de la propiedad", "Most cities let you look up permits on file online or by a records request.":"La mayoría de las ciudades te deja consultar los permisos registrados en línea o con una solicitud.", "Find the permits on file ↗":"Buscar los permisos registrados ↗", "Use the links above to find what this job needs.":"Usa los enlaces de arriba para saber qué necesita este trabajo.", "Type the job's city and state (or zip code) first.":"Primero escribe la ciudad y el estado (o el código postal) del trabajo.",
  "There's no price yet. Go back to":"Todavía no hay precio. Vuelve a", "first.":"primero.", "No price yet:":"Falta el precio:", "Missing:":"Falta:", "✓":"✓", "Ready to send.":"Lista para enviar.", "your company name":"el nombre de tu empresa", "the customer's name":"el nombre del cliente", "the job address":"la dirección del trabajo",
  "Customer":"Cliente", "Job address":"Dirección del trabajo", "Your company":"Tu empresa", "your company — change":"tu empresa — cambiar", "once, for every proposal":"una vez, para todas las propuestas", "Company name":"Nombre de la empresa", "License #":"Licencia #", "Website":"Página web", "Logo":"Logo", "Colour":"Color",
  "The customer sees":"El cliente ve", "One price":"Un precio", "Each work":"Cada trabajo", "Every item":"Cada concepto", "Change the words":"Cambiar los textos", "scope, payments, terms":"alcance, pagos, términos", "↻ Write the scope again from the price":"↻ Volver a escribir el alcance desde el precio", "Introduction":"Introducción", "Scope of work (## starts a title, - a bullet)":"Alcance del trabajo (## empieza un título, - una viñeta)", "Not included (one per line)":"No incluye (uno por línea)", "Schedule":"Calendario",
  "Start within 2 weeks of the signed proposal and deposit.":"Empezamos dentro de 2 semanas de la propuesta firmada y el depósito.", "Deposit %":"Depósito %", "Progress %":"Avance %", "At the end %":"Al final %", "Warranty":"Garantía", "Plants guaranteed for one year when watered as instructed.":"Plantas garantizadas por un año si se riegan según las instrucciones.", "Proposal #":"Propuesta #", "Valid (days)":"Válida (días)", "Billing address, if different":"Dirección de cobro, si es otra",
  "Copy text":"Copiar texto", "✉️ Email":"✉️ Correo", "Save as PDF / Print":"Guardar PDF / Imprimir", "Proposal preview":"Vista previa de la propuesta", "Use a logo under 400 KB":"Usa un logo de menos de 400 KB", "Proposal text copied":"Texto de la propuesta copiado", "Couldn't copy — select the text in the preview instead":"No se pudo copiar — selecciona el texto en la vista previa", "Your email app opens — attach the PDF you saved with 🖨️ Print / Save as PDF":"Se abre tu correo — adjunta el PDF que guardaste con Guardar PDF / Imprimir",
  "Scope written from your estimate lines — read it through and edit anything":"Alcance escrito desde tu presupuesto — léelo y cambia lo que quieras", "Build the estimate first — the scope is written from it.":"Primero haz el presupuesto — el alcance sale de ahí.", "Replace the scope you've written with one made from the price?":"¿Reemplazar el alcance que escribiste por uno hecho desde el precio?"
};
const SCREEN_ES_RX = [
  [/^You measured this on the plan:$/, "Mediste esto en el plano:"],
  [/^“(.+)” needs a price$/, "Falta el precio de “$1”"], [/^(\d+) works need a price$/, "Falta el precio de $1 trabajos"], [/^“(.+)” is out of the price\.$/, "“$1” ya no está en el precio."], [/^…and (\d+) more$/, "…y $1 más"],
  [/^(\(\d+%\))? ?· about ([\d.,]+) days for a crew of (.+)$/, (m, a, b, c) => (a ? a+" " : "")+"· unos "+b+" días para una cuadrilla de "+c], [/^%?\)? ?\((\d+)%\)$/, "($1%)"],
  [/^(\d+) measurements? (?:is|are) on a page without a scale, so (?:it isn't|they aren't) in the price\. Go back to the plan and set the scale\.$/, "Mediciones en una página sin escala: $1. No están en el precio. Vuelve al plano y pon la escala."],
  [/^labor (\$[\d.,]+)\/h · overhead ([\d.]+)% · surprises ([\d.]+)% · sales tax ([\d.]+)%$/, "mano de obra $1/h · gastos generales $2% · imprevistos $3% · impuesto $4%"],
  [/^Costs you (\S+) with overhead(?: · you keep (\S+))?$/, (m, a, b) => "Te cuesta "+a+" con gastos generales"+(b ? " · te queda "+b : "")], [/^↺ Use (\S+) \(from the costs\)$/, "↺ Usar $1 (según los costos)"],
  [/^How much \((\w+)\)$/, "Cuánto ($1)"], [/^My takeoff: (.+)$/, "Lo medido: $1"], [/^Price to the customer for one (\w+)$/, "Precio al cliente por un $1"], [/^Labor \(([\d.,]+) h · ([\d.,]+) crew-days\)$/, "Mano de obra ($1 h · $2 días de cuadrilla)"],
  [/^⤓ (\d+) lines? from the takeoff — now add your prices$/, "⤓ $1 líneas de lo medido — ahora pon tus precios"], [/^★ "(.+)" saved to your price book \(this browser\)$/, "★ \"$1\" guardado en tu lista de precios (este navegador)"],
  [/^(\d+) lines? (?:isn't|aren't) listed: labor, machines and services aren't sold in stores\.$/, "Líneas que no salen aquí: $1. La mano de obra, las máquinas y los servicios no se venden en tiendas."],
  [/^Store links from (\S+) near (.*)$/, "Enlaces de tiendas del $1 cerca de $2"], [/^(\d{4}-\d\d-\d\d) — confirm with the city$/, "$1 — confirma con la ciudad"]
];

// ======================= buttons =======================
function showAiButtons(){ const on = aiOn(); if($("tbAI")) $("tbAI").style.display = on ? "" : "none"; if($("pmAI")) $("pmAI").style.display = on ? "" : "none"; }   // no button for something that's switched off
function wire(){
  const ai = $("tbAI"), est = $("tbEst");
  if(ai) ai.onclick = openAi;
  showAiButtons();
  if(est) est.onclick = () => openPanel("est");
  for(const x of ["tbProp", "hintProp"]) if($(x)) $(x).onclick = () => openPanel("prop");
  if($("pmProp")) $("pmProp").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openPanel("prop"); });
  wireShell();
  if($("pmAI")) $("pmAI").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openAi(); });
  if($("pmEst")) $("pmEst").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openPanel("est"); });
  if(typeof ES!=="undefined"){ for(const k in SCREEN_ES) if(ES[k]==null) ES[k] = SCREEN_ES[k]; ES_RX.push(...SCREEN_ES_RX); if(es()) trTree(document.body); }
  window.ptEstimator = {openAi, openPanel, totals, pricePer, storeSells, readPriceLines, countMismatches, showAiResult, addAiItems, hasWork, propName, docPDF, proposalText, setDoc, company, areas, doAsk, splitAsk, projChips, startNew, readAsk, get est(){ return EST; }};
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
