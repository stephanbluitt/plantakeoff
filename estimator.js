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
const LS = {rates:"pt.est.rates", trade:"pt.ai.trade", simple:"pt.est.simple", book:"pt.pricebook", company:"pt.company", job:"pt.lastjob", works:"pt.workprices"};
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
const es = () => IS_TT && typeof lang!=="undefined" && lang==="es";
const tr = x => es() && SCREEN_ES[x] || x;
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
function busy(el, label){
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
    proposal:{number:"", date:"", valid:30, show:"sections", intro:"", scope:"", exclusions:"", schedule:"", terms:"", deposit:30, progress:40, final:30, warranty:"", notes:"", autoScope:"", lang:""}};
}
let EST = freshEst();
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
    mat:num(l.mat), hrs:num(l.hrs), equip:num(l.equip), sub:num(l.sub), note:str(l.note, 1000), src:str(l.src, 600), tax: l.tax===false ? false : true}));
  if(Array.isArray(e.works)) o.works = e.works.filter(w => w && typeof w==="object").slice(0, 500).map(w => ({g:str(w.g, 120), key:/^(sod|seed|mulch|shrubs|trees|pavers|concrete|wall|edging|fence|topsoil|cleanup|mobilize|custom)$/.test(String(w.key)) ? String(w.key) : "", cat:str(w.cat, 64),
    qty:Math.max(0, num(w.qty)), unit:str(w.unit, 20), price:w.price==null ? null : Math.max(0, num(w.price)), by:w.by==="total" ? "total" : "unit"}));
  if(Array.isArray(e.skip)) o.skip = e.skip.map(x => str(x, 64)).slice(0, 500);
  if(e.rates && typeof e.rates==="object") for(const k in o.rates) if(k in e.rates) o.rates[k] = k==="taxOn" ? !!e.rates[k] : num(e.rates[k]);
  if(e.prices && typeof e.prices==="object"){
    if(Array.isArray(e.prices.retailers)) o.prices.retailers = e.prices.retailers.map(x => str(x, 60)).slice(0, 12);
    if(Array.isArray(e.prices.results)) o.prices.results = e.prices.results.slice(0, 300).map(cleanPrice);
    if(Array.isArray(e.prices.sources)) o.prices.sources = e.prices.sources.slice(0, 100).map(s => ({url:safeUrl(s && s.url), title:str(s && s.title, 200)})).filter(s => s.url);
    o.prices.at = str(e.prices.at, 40);
  }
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
  applyProject = function(data){ const e = data && data.estimate; const r = orig.apply(this, arguments); EST = cleanEst(e); if(panelOpen()) renderTab(); return r; };
}
if(typeof resetProject==="function"){
  const orig = resetProject;
  resetProject = function(){ const r = orig.apply(this, arguments); EST = freshEst(); if(panelOpen()) renderTab(); return r; };
}
// the last session restored from this browser also carries it
try{
  const AS = typeof AS_KEY!=="undefined" ? AS_KEY : null;
  if(AS && typeof storeGet==="function"){ const s = storeGet(AS); if(s){ const d = JSON.parse(s); if(d && d.estimate) EST = cleanEst(d.estimate); } }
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
  for(const [g, v] of t.groups){ const w = workOf(g), p = w && w.price!=null ? (w.by==="total" ? w.price : w.price*workQty(g).q) : v*t.calc; t.gprice.set(g, p); t.price += p; }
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
  p.innerHTML = `<div class="eHead"><button class="btn" id="eClose">← Back to the plan</button><div class="eTabs" id="eTabs"></div><span class="sp"></span><span class="eProj" id="eProj"></span></div>
    <div class="eBody"><div class="eWrap" id="eMain"></div></div>`;
  document.body.appendChild(p);
  $("eClose").onclick = closePanel;
  $("eTabs").onclick = e => { const b = e.target.closest("button[data-t]"); if(b){ tab = b.dataset.t; renderTab(); } };
  document.addEventListener("keydown", e => { if(e.key==="Escape" && panelOpen() && !document.querySelector(".eBack.open")) closePanel(); });
  return p;
}
function openPanel(t){ ensurePanel().classList.add("open"); tab = (t==="tk" ? "est" : t) || tab || "est"; renderTab(); }
function closePanel(){ const p = $("estPanel"); if(p) p.classList.remove("open"); if(typeof refreshAll==="function") refreshAll(); }
const STEPS = [["est", "Price"], ["prop", "Proposal"]];   // store prices, permits and the spreadsheet open from Price
function renderTab(){
  if(!$("estPanel")) return;
  const cur = tab==="prop" ? "prop" : "est";
  $("eTabs").innerHTML = STEPS.map(([t, n], i) => '<button data-t="'+t+'"'+(t===cur ? ' class="on"' : "")+'>'+(i+1)+' · '+n+'</button>').join('<span class="eArrow">›</span>');
  const pn = (typeof projectName!=="undefined" && projectName) || ""; $("eProj").toggleAttribute("data-nt", !!pn); $("eProj").textContent = pn || "Untitled project";
  const old = $("eMain"), box = old.cloneNode(false); old.replaceWith(box);   // a fresh box each time, so buttons never answer twice
  ({est:renderEst, prices:renderPrices, permits:renderPermits, prop:renderProp}[tab] || renderEst)();
  if(tab==="prices" || tab==="permits") $("eMain").insertAdjacentHTML("afterbegin", '<div class="eRow" style="margin-bottom:12px"><button class="btn" data-go="est">← Back to the price</button></div>');
  $("eMain").querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
}
function go(t){ tab = t; renderTab(); $("estPanel").querySelector(".eBody").scrollTop = 0; }
// draw again after a change, keeping the place on the page and the box being typed in
let drawT = 0;
function redraw(){
  clearTimeout(drawT);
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
  shrubs: {icon:"🌳", name:"Plant shrubs", from:"count", keys:["shrub", "perennial", "plant", "planting", "gal", "bush", "boxwood", "arbusto", "planta"], items:[
    {desc:"Shrub 3 gal", unit:"EA", mat:35}, {desc:"Soil amendment", unit:"EA", mat:3}, {desc:"Dig and plant (labor)", unit:"EA", hrs:0.5}]},
  trees:  {icon:"🌲", name:"Plant trees", from:"count", keys:["tree", "cal", "caliper", "evergreen", "arbol"], items:[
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
  cleanup:{icon:"🧹", name:"Cleanup and disposal", from:"job", keys:["cleanup", "disposal", "dumpster", "removal", "demo"], items:[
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
  ${more.length ? '<div class="pNote">Measured but not in the price: <b data-nt>'+more.map(c => esc(c.name)).join(", ")+'</b> <button class="btn primary" id="pMore">＋ Put '+(more.length===1 ? "it" : "them")+' in</button></div>' : ""}
  ${loose.length ? '<div class="pNote"><b>What '+(loose.length===1 ? "is this" : "are these")+'?</b> Measured without a category, so not in the price yet:<div class="pLoose">'+loose.slice(0, 12).map(x => '<label><span data-nt>'+esc(x.m.name || tr("Measurement"))+' · '+nfmt(x.v, 0)+' '+x.unit+'</span><select data-loose="'+esc(x.m.id)+'">'+kindOptions(FROM_UNIT[x.unit], "", "Pick the work…")+'</select></label>').join("")+(loose.length > 12 ? '<small>…and '+(loose.length-12)+' more</small>' : "")+'</div></div>' : ""}
  ${noScale.length ? '<div class="pNote warn">'+noScale.length+' measurement'+(noScale.length===1 ? " is" : "s are")+' on a page without a scale, so '+(noScale.length===1 ? "it isn't" : "they aren't")+' in the price. Go back to the plan and set the scale.</div>' : ""}
  ${rows ? '<div class="pList">'+rows+'</div>' : loose.length ? "" : `<div class="pEmpty"><b>Nothing to price yet</b><p>Measure the plan and come back: the price fills itself in. Or add the work by hand.</p><button class="btn" id="pMeasure">📐 Measure the plan</button></div>`}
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
  if($("pMeasure")) $("pMeasure").onclick = closePanel;
  if($("pMore")) $("pMore").onclick = () => { buildFromTakeoff(); done(); };
  if($("pUndo")) $("pUndo").onclick = () => { EST.lines.splice(Math.min(lastGone.at, EST.lines.length), 0, ...lastGone.lines); if(lastGone.work) EST.works.push(lastGone.work); EST.skip = lastGone.skip; lastGone = null; done(); };
  if($("eMore")) $("eMore").onclick = () => { lsSet(LS.simple, false); renderTab(); };
  $("eAddWork").onclick = () => showTemplates();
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
    if(from==="job" || (!it && l.unit==="HR")) continue;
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
function renderEst(){ EST.works = EST.works.filter(w => linesOf(w.g).length); if(lsGet(LS.simple, true) !== false) renderEstSimple(); else renderEstTable(); }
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
function company(){ return Object.assign({name:"", address:"", phone:"", email:"", web:"", license:"", logo:"", color:"#0B7A47"}, lsGet(LS.company, {}) || {}); }
// "Smith Residence - 24 Elm Street, Scarsdale NY - Landscape Plan" already says where the job is
function addressFromName(){
  const n = (typeof projectName!=="undefined" && projectName) || "", J = EST.job; if(J.address) return;
  const m = n.match(/(?:^|[-–—]\s+)(\d+[\w-]*\s+[^,]{3,60}),\s*([A-Za-z .'-]{2,40}?),?\s+([A-Z]{2})(?:\s+(\d{5}))?(?=\s*(?:$|[-–—,]))/);
  if(m){ J.address = m[1].trim(); J.city = m[2].trim(); J.state = m[3]; J.zip = m[4] || ""; changed(); }
}
// ======================= screen 2 · Proposal: the page the customer gets, and only what's missing to fill in =======================
function renderProp(){
  const P = EST.proposal, C = company(), cl = EST.job.client, t = totals();
  if(!P.number){ P.number = "P-"+today().replace(/-/g, "")+"-"+String(Math.floor(Math.random()*90)+10); }
  if(!P.date) P.date = today();
  if(!P.terms) P.terms = PROP_TEXT.terms[0];
  propTexts();
  addressFromName();
  if(EST.lines.length && (!P.scope || P.scope===P.autoScope)) templateScope();   // written from the price, and it follows it until he edits it
  const f = (k, label, ph) => '<label class="eF">'+label+'<input data-p="'+k+'" value="'+esc(P[k])+'" placeholder="'+esc(ph||"")+'"></label>';
  const ta = (k, label, rows, ph) => '<label class="eF">'+label+'<textarea data-p="'+k+'" rows="'+rows+'" placeholder="'+esc(tr(ph||""))+'">'+esc(P[k])+'</textarea></label>';
  const co = (k, l) => '<label class="eF">'+l+'<input data-c="'+k+'" value="'+esc(C[k])+'"></label>';
  const show = [["lump", "One price"], ["sections", "Each work"], ["items", "Every item"]];
  $("eMain").innerHTML = `<div class="ePropWrap"><div>
    <div class="pNote" id="ePrMiss"></div>
    <div class="eCard"><h3>Customer</h3><div class="eGrid g2">
      <label class="eF wide">Name<input data-cl="name" value="${esc(cl.name)}"></label>
      <label class="eF">Email<input data-cl="email" value="${esc(cl.email)}"></label><label class="eF">Phone<input data-cl="phone" value="${esc(cl.phone)}"></label>
      <label class="eF wide">Job address<input data-job="address" value="${esc(EST.job.address)}"></label>
      <label class="eF">City<input data-job="city" value="${esc(EST.job.city)}"></label><div class="eGrid g2"><label class="eF">State<input data-job="state" value="${esc(EST.job.state)}" maxlength="20"></label><label class="eF">Zip<input data-job="zip" value="${esc(EST.job.zip)}" inputmode="numeric" maxlength="10"></label></div></div></div>
    <details class="eCard" id="eCo" ${C.name ? "" : "open"}><summary><b${C.name ? " data-nt" : ""}>${C.name ? esc(C.name) : "Your company"}</b> <span class="eSrc">${C.name ? "your company — change" : "once, for every proposal"}</span></summary><div class="eGrid g2" style="margin-top:10px">
      <label class="eF wide">Company name<input data-c="name" value="${esc(C.name)}"></label>${co("phone", "Phone")}${co("email", "Email")}${co("address", "Address")}${co("license", "License #")}${co("web", "Website")}
      <label class="eF">Logo<input type="file" id="eLogo" accept="image/png,image/jpeg,image/svg+xml,image/webp"></label>
      <label class="eF">Colour<input type="color" data-c="color" value="${esc(/^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47")}"></label></div></details>
    <div class="eCard"><h3>The customer sees</h3><div class="pSeg" id="ePrLang" data-nt style="margin-bottom:8px"><button data-l="en"${propEs() ? "" : ' class="on"'}>English</button><button data-l="es"${propEs() ? ' class="on"' : ""}>Español</button></div><div class="pSeg" id="ePrShow">${show.map(([k, n]) => '<button data-show="'+k+'"'+(P.show===k ? ' class="on"' : "")+'>'+n+'</button>').join("")}</div></div>
    <details class="eCard" id="eTxt"><summary><b>Change the words</b> <span class="eSrc">scope, payments, terms</span></summary>
      <div class="eRow" style="margin:10px 0"><button class="btn" id="ePrAi">${aiOn() ? "✨ Write the scope with AI" : "↻ Write the scope again from the price"}</button></div>
      <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
      ${ta("intro", "Introduction", 3)}
      ${ta("scope", "Scope of work (## starts a title, - a bullet)", 9)}
      ${ta("exclusions", "Not included (one per line)", 4)}
      ${ta("schedule", "Schedule", 2, "Start within 2 weeks of the signed proposal and deposit.")}
      <div class="eGrid g3">${f("deposit", "Deposit %")}${f("progress", "Progress %")}${f("final", "At the end %")}</div>
      ${ta("warranty", "Warranty", 2, "Plants guaranteed for one year when watered as instructed.")}
      ${ta("terms", "Terms", 5)}
      <div class="eGrid g3">${f("number", "Proposal #")}${f("date", "Date")}${f("valid", "Valid (days)")}</div>
      <label class="eF">Billing address, if different<input data-cl="address" value="${esc(cl.address)}"></label></details>
    </div>
    <div><div class="eRow pSend"><span class="pSendT">${money(t.price)}</span><span class="sp"></span>
      <button class="btn" id="ePrCopy">Copy text</button><button class="btn" id="ePrMail">✉️ Email</button><button class="btn primary big" id="ePrPrint">Save as PDF / Print</button></div>
      <iframe id="ePrev" title="Proposal preview"></iframe></div></div>`;
  const root = $("eMain");
  const miss = () => {   // what's still missing, said while he types
    const c = company(), none = [...totals().gprice].filter(([, p]) => !(p > 0)).map(([g]) => g);
    const m = [!c.name && "your company name", !cl.name && "the customer's name", !EST.job.address && "the job address"].filter(Boolean);
    const el = $("ePrMiss"); if(!el) return;
    const off = countMismatches();
    el.className = "pNote"+(m.length || none.length || off.length || !EST.lines.length ? " warn" : " ok");
    el.innerHTML = (off.length ? "⚠️ <b>Counts that don't match the plan:</b> <span data-nt>"+esc(off.map(x => x.c.name+" ("+x.marked+" marked, plan says "+x.plan+")").join(", "))+".</span> " : "")+(!EST.lines.length ? "There's no price yet. Go back to <b>1 · Price</b> first." : (none.length ? "<b>No price yet:</b> <span data-nt>"+esc(none.join(", "))+".</span> " : "")+(m.length ? "<b>Missing:</b> <span data-nt>"+esc(m.map(tr).join(", "))+".</span>" : none.length || off.length ? "" : "✓ <b>Ready to send.</b>"));
  };
  root.querySelectorAll("[data-p]").forEach(i => { i.oninput = () => { P[i.dataset.p] = ["valid", "deposit", "progress", "final"].includes(i.dataset.p) ? num(i.value) : i.value; changed(); prevSoon(); }; });
  root.querySelectorAll("[data-c]").forEach(i => { i.oninput = () => { const c = company(); c[i.dataset.c] = i.value; lsSet(LS.company, c); miss(); prevSoon(); }; });
  root.querySelectorAll("[data-cl]").forEach(i => { i.oninput = () => { EST.job.client[i.dataset.cl] = i.value.trim(); changed(); miss(); prevSoon(); }; });
  wireJob(root); root.querySelectorAll("[data-job]").forEach(i => i.oninput = () => { EST.job[i.dataset.job] = i.value.trim(); changed(); miss(); prevSoon(); });
  $("ePrLang").onclick = e => { const b = e.target.closest("[data-l]"); if(!b) return; P.lang = b.dataset.l; changed(); renderTab(); };
  $("ePrShow").onclick = e => { const b = e.target.closest("[data-show]"); if(!b) return; P.show = b.dataset.show; changed(); $("ePrShow").querySelectorAll("button").forEach(x => x.classList.toggle("on", x===b)); prevNow(); };
  $("eLogo").onchange = e => {
    const file = e.target.files[0]; if(!file) return;
    if(file.size > 400*1024){ say("Use a logo under 400 KB"); return; }
    const rd = new FileReader(); rd.onload = () => { if(/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(rd.result)){ const c = company(); c.logo = rd.result; lsSet(LS.company, c); prevNow(); } }; rd.readAsDataURL(file);
  };
  $("ePrAi").onclick = aiScope;
  const gate = () => typeof window.__trialExportGate!=="function" || window.__trialExportGate();
  $("ePrPrint").onclick = () => { if(!gate()) return; prevNow(); const w = $("ePrev").contentWindow; setTimeout(() => { w.focus(); w.print(); }, 150); };
  $("ePrMail").onclick = () => { if(gate()) mailProposal(); };
  $("ePrCopy").onclick = async () => { if(!gate()) return; try{ await navigator.clipboard.writeText(proposalText()); say("Proposal text copied"); }catch{ say("Couldn't copy — select the text in the preview instead"); } };
  miss(); prevNow();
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
  let pricing = "";
  if(P.show==="items"){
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
  const scope = scopeBlocks(P.scope).map(b => (b.title ? '<h3>'+esc(b.title)+'</h3>' : "")+'<ul>'+b.lines.map(x => '<li>'+esc(x.replace(/^[-•*]\s*/, ""))+'</li>').join("")+'</ul>').join("");
  const excl = String(P.exclusions||"").split("\n").map(x => x.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
  const pay = [[px("Deposit on acceptance"), P.deposit], [px("Progress payment"), P.progress], [px("On completion"), P.final]].filter(p => p[1] > 0);
  return `<!DOCTYPE html><html lang="${propEs() ? "es" : "en"}"><head><meta charset="utf-8"><title>${esc(px("Proposal")+" "+P.number)}</title><style>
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
  .total{display:flex; justify-content:flex-end; margin-top:10px;} .total div{border:2px solid ${acc}; border-radius:8px; padding:10px 18px; font-size:14pt; font-weight:800;}
  .total span{font-size:9pt; font-weight:600; color:#555; display:block;}
  .sig{display:flex; gap:30px; margin-top:34px;} .sig div{flex:1; font-size:9.5pt; color:#444;} .sig .ln{border-bottom:1px solid #333; height:34px; margin-bottom:4px;}
  .small{font-size:9pt; color:#555;} .avoid{page-break-inside:avoid;}
  </style></head><body>
  <div class="top"><div class="co">${logo}<b>${esc(C.name || px("Your company name"))}</b>${lines([C.address, [C.phone, C.email].filter(Boolean).join(" · "), C.web, C.license ? px("License #")+" "+C.license : ""].filter(Boolean).join("\n"))}</div>
    <div><h1>${px("PROPOSAL")}</h1><div class="meta">#${esc(P.number)}<br>${px("Date")}: ${esc(P.date)}${validTo ? "<br>"+px("Valid until")+": "+esc(validTo) : ""}</div></div></div>
  <div class="two"><div><div class="lbl">${px("Prepared for")}</div>${lines([cl.name || px("Customer name"), cl.address, [cl.phone, cl.email].filter(Boolean).join(" · ")].filter(Boolean).join("\n"))}</div>
    <div><div class="lbl">${px("Project")}</div>${lines([(typeof projectName!=="undefined" && projectName) || "", J.address, [J.city, J.state, J.zip].filter(Boolean).join(", ")].filter(Boolean).join("\n"))}</div></div>
  ${P.intro ? "<p>"+lines(P.intro)+"</p>" : ""}
  ${scope ? "<h2>"+px("Scope of work")+"</h2>"+scope : ""}
  <div class="avoid"><h2>${px("Investment")}</h2>${pricing}
  <div class="total"><div><span>${px("Total price")}${EST.rates.taxOn && EST.rates.tax ? " "+px("(tax included)") : ""}</span>${money(t.price)}</div></div></div>
  ${pay.length ? '<h2>'+px("Payment schedule")+'</h2><table><tbody>'+pay.map(p => '<tr><td>'+esc(p[0])+' ('+nfmt(p[1], 0)+'%)</td><td class="n">'+money(t.price*p[1]/100)+'</td></tr>').join("")+'</tbody></table>' : ""}
  ${P.schedule ? "<h2>"+px("Schedule")+"</h2><p>"+lines(P.schedule)+"</p>" : ""}
  ${excl.length ? "<h2>"+px("Exclusions")+"</h2><ul>"+excl.map(x => "<li>"+esc(x)+"</li>").join("")+"</ul>" : ""}
  ${P.warranty ? "<h2>"+px("Warranty")+"</h2><p>"+lines(P.warranty)+"</p>" : ""}
  ${P.terms ? '<h2>'+px("Terms & conditions")+'</h2><p class="small">'+lines(P.terms)+"</p>" : ""}
  <div class="avoid"><h2>${px("Acceptance")}</h2><p class="small">${propEs() ? "Se aceptan los precios, el alcance y las condiciones de arriba. Se autoriza a "+esc(C.name || "el contratista")+" a hacer el trabajo descrito, y el pago se hará como se indica arriba." : "The above prices, scope and conditions are accepted. "+esc(C.name || "We")+" "+(C.name ? "is" : "are")+" authorized to do the work as described, and payment will be made as outlined above."}</p>
  <div class="sig"><div><div class="ln"></div>${px("Customer signature & date").replace("&", "&amp;")}</div><div><div class="ln"></div>${esc(C.name || px("Contractor"))} ${px("& date").replace("&", "&amp;")}</div></div></div>
  </body></html>`;
}
function proposalText(){
  const P = EST.proposal, C = company(), {t, sections} = priceBySection();
  const out = [px("PROPOSAL")+" #"+P.number+" — "+P.date, C.name, "", px("Prepared for")+": "+(EST.job.client.name||""), px("Project")+": "+[EST.job.address, EST.job.city, EST.job.state].filter(Boolean).join(", "), ""];
  if(P.intro) out.push(P.intro, "");
  if(P.scope) out.push(px("Scope of work").toUpperCase(), P.scope, "");
  if(P.show!=="lump") out.push(px("Investment").toUpperCase(), ...sections.map(s => gName(s.group)+": "+money(s.price)));
  out.push("TOTAL: "+money(t.price), "");
  if(P.exclusions) out.push(px("Exclusions").toUpperCase(), P.exclusions, "");
  if(P.schedule) out.push(px("Schedule").toUpperCase(), P.schedule, "");
  out.push(px("PAYMENT")+": "+[[px("deposit"), P.deposit], [px("progress"), P.progress], [px("on completion"), P.final]].filter(p => p[1] > 0).map(p => p[1]+"% "+p[0]).join(", "));
  if(P.warranty) out.push("", px("Warranty").toUpperCase(), P.warranty);
  if(P.terms) out.push("", px("TERMS"), P.terms);
  return out.join("\n");
}
function mailProposal(){
  const P = EST.proposal, C = company(), cl = EST.job.client, {t} = priceBySection();
  const to = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(cl.email||"") ? cl.email : "";
  const subject = px("Proposal")+" "+P.number+(C.name ? " "+px("from")+" "+C.name : "")+((typeof projectName!=="undefined" && projectName) ? " — "+projectName : "");
  const where = [EST.job.address, EST.job.city].filter(Boolean).join(", ");
  const body = propEs() ? "Hola "+(cl.name ? cl.name.split(" ")[0] : "")+":\n\nGracias por la oportunidad. Adjunto nuestra propuesta "+P.number+" para "+(where || "su proyecto")+", con un total de "+money(t.price)+".\n\nPara aceptarla, firme la sección de aceptación y envíela de vuelta con el depósito. Con gusto le respondo cualquier pregunta.\n\n"+[C.name, C.phone, C.email].filter(Boolean).join("\n") : "Hi "+(cl.name ? cl.name.split(" ")[0] : "")+",\n\nThank you for the opportunity. Attached is our proposal "+P.number+" for "+
    ([EST.job.address, EST.job.city].filter(Boolean).join(", ") || "your project")+", total "+money(t.price)+".\n\nTo accept, sign the acceptance section and send it back with the deposit. Happy to answer any questions.\n\n"+
    [C.name, C.phone, C.email].filter(Boolean).join("\n");
  say("Your email app opens — attach the PDF you saved with 🖨️ Print / Save as PDF", 7000);
  location.href = "mailto:"+encodeURIComponent(to)+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);
}
async function aiScope(){
  const err = $("eErr"); err.hidden = true;
  if(!EST.lines.length && !categories.length){ err.textContent = "Build the estimate first — the scope is written from it."; err.hidden = false; return; }
  const P = EST.proposal;
  if(P.scope && P.scope!==P.autoScope && !confirmReplace()) return;
  if(!aiOn()){ templateScope(); changed(); renderTab(); say("Scope written from your estimate lines — read it through and edit anything"); return; }
  const stop = busy($("eBusy"), "Writing the scope of work");
  try{ await scopeCore(); changed(); renderTab(); say("✨ Scope written — read it through and edit anything"); }
  catch(e){ err.textContent = friendlyError(e); err.hidden = false; }
  finally{ stop(); }
}
// without the AI: a plain scope from the estimate's sections and lines
const custName = l => (propEs() && DESC_ES[l.desc] || l.desc).replace(/\s*\((labor|mano de obra)\)\s*$/i, "") || px("Item");
function templateScope(){
  const P = EST.proposal, out = [];
  const groups = [...new Set(EST.lines.map(l => l.group || "General"))];
  for(const g of groups){
    const wq = workQty(g), bul = [];
    for(const l of linesOf(g)){
      const k = l.desc.toLowerCase().trim(), known = Object.prototype.hasOwnProperty.call(SAY, k), txt = known ? (propEs() && SAY_ES[SAY[k]] || SAY[k]) : custName(l);
      if(!l.desc || !txt || (!known && l.hrs && !l.mat && !l.sub)) continue;
      bul.push("- "+txt);
    }
    if(!bul.length) bul.push("- "+gName(g));
    out.push("## "+gName(g)+(wq.unit==="job" || !wq.q ? "" : " — "+px("about")+" "+nfmt(wq.q, 0)+" "+(wq.unit==="SF" ? px("sq ft") : wq.unit==="LF" ? px("linear ft") : wq.unit==="EA" ? px("total") : wq.unit))+"\n"+bul.join("\n"));
  }
  const k = propEs() ? 1 : 0; P.intro = P.intro || PROP_TEXT.intro[k];
  P.scope = P.autoScope = out.join("\n\n");
  P.exclusions = P.exclusions || PROP_TEXT.exclusions[k];
}
async function scopeCore(){
  if(!aiOn()){ templateScope(); return; }
  const P = EST.proposal;
    const items = EST.lines.length ? EST.lines.map(l => "["+(l.group||"General")+"] "+l.desc+" — "+nfmt(lineQty(l), 2)+" "+lineUnit(l)+(l.note ? " ("+l.note.slice(0, 160)+")" : ""))
      : takeoffSummary().map(c => "["+c.name+"] "+c.qty+(c.notes ? " ("+c.notes+")" : ""));
    const schema = S.obj({intro:S.str, scope:S.arr(S.obj({title:S.str, bullets:S.arr(S.str)})), exclusions:S.arr(S.str)});
    const r = await askAI({maxTokens:8000, schema,
      system:"You write clear, professional proposals for a contracting business to send to homeowners and property managers. Plain words a customer understands, specific quantities and materials, no prices (the proposal shows them separately), no promises the estimate doesn't support. One scope section per estimate section, 2–8 bullets each. Exclusions: the usual items not included for this kind of work (e.g. permits if not listed, rock removal, irrigation repairs, utility relocation). Keep the intro to 2 sentences. Don't mention a schedule, a warranty or a guarantee."+(propEs() ? " Write everything in Spanish as used in the United States." : ""),
      content:[{type:"text", text:"Company: "+(company().name || "the contractor")+"\nCustomer: "+(EST.job.client.name || "the customer")+"\nProject: "+[(typeof projectName!=="undefined" && projectName) || "", EST.job.address, EST.job.city, EST.job.state].filter(Boolean).join(", ")+
        "\nEstimate lines:\n"+items.join("\n")+"\n\nWrite the proposal text."}]});
    const d = parseJSON(r.text);
    P.intro = String(d.intro||""); P.scope = (d.scope||[]).map(s => "## "+s.title+"\n"+(s.bullets||[]).map(b => "- "+b).join("\n")).join("\n\n");
    P.exclusions = (d.exclusions||[]).join("\n");
}
function confirmReplace(){ return window.confirm(tr(aiOn() ? "Replace the introduction, scope and exclusions you've written with the AI's version?" : "Replace the scope you've written with one made from the price?")); }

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
  "Proposal":"Propuesta", "PROPOSAL":"PROPUESTA", "Your company name":"Nombre de su empresa", "License #":"Licencia #", "Date":"Fecha", "Valid until":"Válida hasta", "Prepared for":"Preparada para", "Project":"Proyecto", "Customer name":"Nombre del cliente",
  "Scope of work":"Alcance del trabajo", "Investment":"Inversión", "Total price":"Precio total", "(tax included)":"(impuesto incluido)", "Payment schedule":"Plan de pagos", "Schedule":"Calendario", "Exclusions":"No incluye", "Warranty":"Garantía", "Terms & conditions":"Términos y condiciones",
  "Acceptance":"Aceptación", "Customer signature & date":"Firma del cliente y fecha", "Contractor":"Contratista", "& date":"y fecha", "PAYMENT":"PAGO", "deposit":"depósito", "progress":"avance", "on completion":"al terminar", "TERMS":"TÉRMINOS", "from":"de",
  "about":"aprox.", "sq ft":"pies cuadrados", "linear ft":"pies lineales", "total":"en total"};
const PROP_TEXT = {
  intro:["Thank you for the opportunity to quote this work. This proposal describes what we will do and what it costs.", "Gracias por la oportunidad de cotizar este trabajo. Esta propuesta describe lo que haremos y lo que cuesta."],
  terms:["Work will be completed in a workmanlike manner according to standard practices. Any change to the scope above will be agreed in writing before the work is done and may change the price. Owner to provide access to the work area, water and electricity. Not responsible for damage to unmarked underground utilities, sprinkler lines or invisible fences.",
    "El trabajo se hará de forma profesional y según las prácticas usuales. Cualquier cambio al alcance de arriba se acordará por escrito antes de hacerlo y puede cambiar el precio. El dueño dará acceso al área de trabajo, agua y electricidad. No somos responsables por daños a servicios subterráneos, tuberías de riego o cercas invisibles que no estén marcados."],
  exclusions:[["Permit fees unless listed", "Rock, ledge or buried debris removal", "Repairs to irrigation, utilities or other hidden items", "Work not described in this proposal"].join("\n"),
    ["Costo de permisos, salvo que esté listado", "Retiro de roca o escombros enterrados", "Reparaciones de riego, servicios públicos u otras cosas ocultas", "Trabajo no descrito en esta propuesta"].join("\n")]};
// the screens (TerraTakeoff in Spanish)
const SCREEN_ES = {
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
  if(est) est.onclick = () => openPanel();
  if($("pmAI")) $("pmAI").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openAi(); });
  if($("pmEst")) $("pmEst").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openPanel(); });
  if(IS_TT && typeof ES!=="undefined"){ for(const k in SCREEN_ES) if(ES[k]==null) ES[k] = SCREEN_ES[k]; ES_RX.push(...SCREEN_ES_RX); if(es()) for(const x of ["tbEst", "pmEst"]) if($(x)) trTree($(x)); }
  window.ptEstimator = {openAi, openPanel, totals, pricePer, storeSells, readPriceLines, countMismatches, showAiResult, addAiItems, get est(){ return EST; }};
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
