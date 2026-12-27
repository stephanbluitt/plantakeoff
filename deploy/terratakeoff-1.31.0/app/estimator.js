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
const VER = "3.14.1";
const LS = {rates:"pt.est.rates", trade:"pt.ai.trade", simple:"pt.est.simple", book:"pt.pricebook", company:"pt.company", job:"pt.lastjob"};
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
const today = () => new Date().toISOString().slice(0, 10);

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
    if(j && j.ok && j.ai){ aiLive = true; if(typeof renderTab==="function" && $("estPanel") && $("estPanel").classList.contains("open")) renderTab(); }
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
  return {v:1, job:{zip:last.zip||"", city:last.city||"", state:last.state||"", address:"", client:{name:"", email:"", phone:"", address:""}},
    lines:[], rates:Object.assign({labor:65, tax:8.875, taxOn:true, contingency:5, overhead:10, markup:25, crew:3, hrsDay:8}, lsGet(LS.rates, {}) || {}),
    prices:{retailers:["Home Depot", "Lowe's"], results:[], sources:[], at:""}, permits:null,
    proposal:{number:"", date:"", valid:30, show:"sections", intro:"", scope:"", exclusions:"", schedule:"", terms:"", deposit:30, progress:40, final:30, warranty:"", notes:""}};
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
    price_per_line_unit:num(p.price_per_line_unit), line_unit:s(p.line_unit, 20), conversion:s(p.conversion, 400), store:s(p.store, 200), checked:s(p.checked, 40), note:s(p.note, 400)};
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
  t.profit = t.cost*R.markup/100;
  t.price = t.cost + t.profit;
  t.margin = t.price ? t.profit/t.price*100 : 0;
  t.days = R.crew>0 && R.hrsDay>0 ? t.hrs/(R.crew*R.hrsDay) : 0;
  t.factor = t.direct ? t.price/t.direct : 1;   // what one dollar of direct cost sells for
  return t;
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

Geometry, in absolute pixels of the image named by "image" (1 = whole sheet; close-ups are numbered after it):
- kind "area": in "locations" give one point per separate space, placed on open paper well inside that space (not on a line, hatch, text or symbol), and in near_text the exact words of a label printed inside that space, copied from the word list ("" if none). In "paths" give the outline corners of each space in order, one path per space, in the same order as the locations.
- kind "line": in "paths" give the points along each run (fence, edging, curb, wall, pipe), one path per separate run. "locations" stays empty.
- kind "count": in "locations" give one point at the centre of each symbol or item. If a schedule or label gives the quantity, put it in written_qty too.
For lines and counts near_text is "". Prefer image 1 for coordinates; use a close-up only when it shows the spot much more clearly.

scale_text: the drawing scale exactly as written (e.g. 1" = 20' or 1/8" = 1'-0"), or "" if none is written. Put quantities written on the plan in written_qty/written_unit (0 and "" when none). Confidence: high when the item is clearly drawn and labelled. State any assumption briefly.`;
function takeoffSchema(){
  const pt = S.obj({image:S.int, x:S.num, y:S.num, near_text:S.str});
  return S.obj({
    sheet: S.obj({title:S.str, discipline:S.str, scale_text:S.str}),
    summary: S.str,
    assumptions: S.arr(S.str),
    items: S.arr(S.obj({category:S.str, kind:S.en("area", "line", "count"), description:S.str, spec:S.str,
      locations:S.arr(pt), paths:S.arr(S.obj({points:S.arr(pt)})), written_qty:S.num, written_unit:S.str, confidence:S.en("high", "medium", "low")})),
  });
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
  const r = await askAI({system:TAKEOFF_SYSTEM, content, schema:takeoffSchema(), maxTokens:12000});
  const data = parseJSON(r.text);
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
  h += '<div class="eRow" style="margin-bottom:6px"><button class="btn" id="aiAllOn">All</button><button class="btn" id="aiAllOff">None</button><span class="eD" style="margin:0">'+items.length+' categories found</span></div><div class="eList">';
  items.forEach((it, i) => {
    h += '<div class="eItem"><input type="checkbox" data-ai="'+i+'" checked style="margin-top:6px">'+
      '<div><input class="cat" data-ainame="'+i+'" value="'+esc(it.category)+'"><div class="meta">'+icon[it.kind]+' '+esc(it.kind)+' · '+esc(geom(it))+
      (it.written_qty ? ' · on plan: <b>'+esc(nfmt(it.written_qty, 2)+" "+(it.written_unit||""))+'</b>' : '')+
      (it.description ? '<br>'+esc(it.description) : '')+(it.spec ? '<br><i>'+esc(it.spec)+'</i>' : '')+'</div></div>'+
      '<span class="eChip '+(it.confidence==="high" ? "hi" : it.confidence==="low" ? "lo" : "")+'">'+esc(it.confidence)+'</span></div>';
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
    say(addedText(n)+" — check them; ⌘Z takes it all back", 9000);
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
  }finally{
    try{ smartCut = keepCut; }catch{}
    activeCatId = !keepCat || categories.some(c => c.id===keepCat) ? keepCat : "";
    if(typeof scaleHintCheck==="function") try{ scaleHintCheck(); }catch{}
    refreshCatSelect(); refreshAll(); changed();
  }
  return {area:nArea, traced:nTraced, line:nLine, count:nCount, fail:nFail};
}

// ======================= 💲 Estimate panel =======================
let tab = "";
const panelOpen = () => !!($("estPanel") && $("estPanel").classList.contains("open"));
function ensurePanel(){
  let p = $("estPanel"); if(p) return p;
  p = document.createElement("div"); p.id = "estPanel";
  p.innerHTML = `<div class="eHead"><h2>💲 Bid: takeoff → estimate → proposal</h2><span class="eChip" id="eProj"></span><span class="sp"></span>
    <span class="eChip">Price <b id="eHdrPrice">$0.00</b></span><span class="eChip">Margin <b id="eHdrMargin">0%</b></span>
        <button class="btn primary" id="eClose">✕ Back to takeoff</button></div>
    <div class="eTabs" id="eTabs">
    </div><div class="eBody"><div class="eWrap" id="eMain"></div></div>`;
  document.body.appendChild(p);
  $("eClose").onclick = closePanel;
  $("eTabs").onclick = e => { const b = e.target.closest("button[data-t]"); if(b){ tab = b.dataset.t; renderTab(); } };
  document.addEventListener("keydown", e => { if(e.key==="Escape" && panelOpen() && !document.querySelector(".eBack.open")) closePanel(); });
  return p;
}
function openPanel(t){ ensurePanel().classList.add("open"); tab = t || tab || (EST.lines.length ? "est" : "tk"); renderTab(); }
function closePanel(){ const p = $("estPanel"); if(p) p.classList.remove("open"); }
function renderTab(){
  if(!$("estPanel")) return;
  $("eTabs").innerHTML = stepsHTML();
  $("eProj").textContent = (typeof projectName!=="undefined" && projectName) || "Untitled project";
  ({tk:renderTk, est:renderEst, prices:renderPrices, permits:renderPermits, prop:renderProp})[tab]();
  const nav = document.createElement("div"); nav.innerHTML = navHTML(); $("eMain").appendChild(nav.firstChild);
  $("eMain").querySelectorAll("[data-go]").forEach(b => b.onclick = () => {
    if(b.dataset.go==="print"){ if($("ePrPrint")) $("ePrPrint").click(); return; }
    tab = b.dataset.go; renderTab(); $("estPanel").querySelector(".eBody").scrollTop = 0;
  });
  updHdr();
}
function updHdr(){ const t = totals(); if($("eHdrPrice")){ $("eHdrPrice").textContent = money(t.price); $("eHdrMargin").textContent = nfmt(t.margin, 1)+"%"; } }
// ---- the five steps, in order; 3 and 4 can be skipped ----
const STEPS = [["tk", "Measure"], ["est", "Price it"], ["prop", "Proposal"]];   // store prices and permits open from step 2
function stepDone(t){
  if(t==="tk") return categories.length > 0 && measurements.length > 0;
  if(t==="est") return EST.lines.length > 0 && totals().price > 0;
  if(t==="prices") return (EST.prices.results||[]).length > 0;
  if(t==="permits") return !!EST.permits;
  if(t==="prop") return !!(EST.proposal.scope && company().name && EST.job.client.name);
  return false;
}
function stepsHTML(){
  const cur = tab==="prices" || tab==="permits" ? "est" : tab;
  return STEPS.map(([t, n], i) => '<button data-t="'+t+'"'+(t===cur ? ' class="on"' : "")+'><span class="eNum'+(stepDone(t) ? " ok" : "")+'">'+(stepDone(t) ? "✓" : i+1)+'</span>'+n+'</button>').join('<span class="eArrow">›</span>');
}
function navHTML(){
  if(tab==="prices" || tab==="permits") return '<div class="eNav"><button class="btn primary" data-go="est">← Back to the estimate</button><span></span></div>';
  const i = STEPS.findIndex(s => s[0]===tab), prev = STEPS[i-1], next = STEPS[i+1];
  return '<div class="eNav">'+(prev ? '<button class="btn" data-go="'+prev[0]+'">← '+prev[1]+'</button>' : '<span></span>')+
    (next ? '<button class="btn primary" data-go="'+next[0]+'">'+(tab==="prices" || tab==="permits" ? "Next (or skip)" : "Next")+': '+next[1]+' →</button>' : '<button class="btn primary" data-go="print">🖨️ Print / Save the proposal as PDF</button>')+'</div>';
}
function renderTk(){
  const tk = takeoffSummary(), plan = !!pdfDoc && mode==="pdf", has = tk.length > 0;
  const lastTrade = lsGet(LS.trade, "landscape");
  $("eMain").innerHTML = `
  <div class="eCard eHero"><h3>✨ Do it all for me</h3>
    <p class="eD">${!aiOn() ? (has ? "Builds the estimate from your takeoff (your price book fills the prices it knows) and writes the proposal. Then you type the missing prices, put in the customer, and send it." : "Measure the plan first (back to the takeoff), then press Do it all to build the estimate and the proposal from it.")+(aiOffered() ? '</p><p class="eD">ℹ️ The AI that reads plans by itself isn\'t switched on yet.' : "") : plan ? "The AI reads the sheet on screen, measures what it finds, builds the estimate and writes the proposal. Then you check the numbers, put in the customer, and send it." : "Open your plan first (back to the takeoff, 📂 Open or Add PDF plans), then come back here."}</p>
    <div class="eRow"><select id="eAutoTrade"${aiOffered() ? "" : ' hidden'}>${Object.keys(TRADE_NAMES).map(k => '<option value="'+k+'"'+(k===lastTrade ? " selected" : "")+'>'+esc(TRADE_NAMES[k])+'</option>').join("")}</select>
      ${has && aiOn() ? '<label class="eRow" style="gap:4px; font-size:12px"><input type="checkbox" id="eAutoRead"> Read the sheet again (you already have a takeoff)</label>' : ""}
      <button class="btn primary big" id="eAutoGo" ${has || (plan && aiOn()) ? "" : "disabled"}>✨ Do it all</button></div>
    <div id="eAutoSteps"></div><div class="eErr" id="eErr" hidden></div></div>
  <div class="eCard"><h3>Your takeoff</h3>
    ${has ? '<p class="eD">What\'s measured now (it updates as you measure):</p><table class="eTable"><tbody>'+tk.map(c => '<tr><td><b>'+esc(c.name)+'</b></td><td>'+esc(c.qty)+'</td></tr>').join("")+'</tbody></table>'
      : '<p class="eD">Nothing measured yet.</p>'}
    <div class="eRow" style="margin-top:10px"><button class="btn" id="eTkAi" ${plan && aiOn() ? "" : "disabled"}${aiOffered() ? "" : " hidden"}>✨ Read this sheet with AI</button><button class="btn" id="eTkHand">📐 Measure by hand</button></div></div>`;
  $("eTkAi").onclick = () => { closePanel(); openAi(); };
  $("eTkHand").onclick = closePanel;
  $("eAutoGo").onclick = autoBid;
}
const TRADE_NAMES = {landscape:"Landscaping & hardscape", site:"Site work & paving", building:"General construction (building)", roofing:"Roofing & exterior", all:"Everything on the sheet"};
// ✨ Do it all: read the sheet → add everything → draft the estimate → write the proposal → show it
async function autoBid(){
  const err = $("eErr"); err.hidden = true;
  const trade = $("eAutoTrade").value; lsSet(LS.trade, trade);
  if(!aiOn() && !categories.length){ err.textContent = (aiOffered() ? AI_OFF.replace(" — everything else works:", ".")+" " : "")+"Measure the plan first (back to the takeoff), then press Do it all."; err.hidden = false; return; }
  const readIt = aiOn() && !!pdfDoc && mode==="pdf" && (!categories.length || ($("eAutoRead") && $("eAutoRead").checked));
  const list = [readIt && ["read", "Reading the sheet and measuring"], ["est", EST.lines.length ? "Keeping your estimate lines" : "Building the estimate"], ["prop", "Writing the proposal"]].filter(Boolean);
  const box = $("eAutoSteps"), state = {};
  const draw = (cur, t0) => { box.innerHTML = '<div class="eList" style="margin-top:10px">'+list.map(([k, n]) => '<div class="eStep">'+(state[k]==="ok" ? "✅" : state[k]==="x" ? "⚠️" : k===cur ? '<span class="eSpin"></span>' : "⏳")+' '+esc(n)+(state[k+"msg"] ? ' <span class="eSrc">— '+esc(state[k+"msg"])+'</span>' : "")+(k===cur ? ' <span class="eSrc">'+Math.round((Date.now()-t0)/1000)+' s</span>' : "")+'</div>').join("")+'</div>'; };
  $("eAutoGo").disabled = true;
  try{
    for(const [k] of list){
      const t0 = Date.now(); const iv = setInterval(() => draw(k, t0), 1000); draw(k, t0);
      try{
        if(k==="read"){
          const L = await readSheet(trade, "", "std");
          const n = await addAiItems(L, L.data.items || [], true);
          if(!n) throw new Error("Couldn't add to the sheet");
          state.readmsg = addedText(n).replace("✨ ", "");
        } else if(k==="est"){
          if(!EST.lines.length){
            if(aiOn()){ const d = await draftEstimateCore(); state.estmsg = d.n+" lines, "+money(totals().price); }
            else { const n = buildFromTakeoff(); state.estmsg = n+" work areas from your takeoff, with starting prices"; }
          }
        } else if(k==="prop"){
          await scopeCore(); state.propmsg = "scope, exclusions and terms";
        }
        state[k] = "ok"; changed();
      }catch(e){ state[k] = "x"; state[k+"msg"] = friendlyError(e); clearInterval(iv); draw(null, 0); throw e; }
      clearInterval(iv); draw(null, 0);
    }
    say("✨ Done — check the estimate, add the customer, then print or email the proposal", 8000);
    tab = "prop"; renderTab();
  }catch(e){ err.textContent = friendlyError(e)+" — you can carry on from the step that stopped."; err.hidden = false; if($("eAutoGo")) $("eAutoGo").disabled = false; }
}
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
  return '<option value="">Typed quantity</option>'+orderedCats().map(c => '<option value="'+esc(c.id)+'"'+(c.id===sel ? " selected" : "")+'>'+esc((isChildCat(c) ? "· " : "")+c.name)+'</option>').join("");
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
  sod:    {icon:"🌱", name:"Sod lawn", from:"area", keys:["sod", "lawn", "turf", "grass"], items:[
    {desc:"Sod", unit:"SF", waste:5, mat:0.55}, {desc:"Topsoil 2in", unit:"CY", factor:CY(2), waste:10, mat:40},
    {desc:"Prep, grade and lay sod (labor)", unit:"SF", hrs:0.015}, {desc:"Sod roller / skid steer", unit:"SF", equip:0.04}]},
  seed:   {icon:"🌾", name:"Seed lawn", from:"area", keys:["seed", "hydroseed"], items:[
    {desc:"Grass seed", unit:"LB", factor:0.005, mat:4}, {desc:"Starter fertilizer and straw", unit:"SF", mat:0.03},
    {desc:"Prep, seed and cover (labor)", unit:"SF", hrs:0.005}]},
  mulch:  {icon:"🪵", name:"Mulch beds", from:"area", keys:["mulch", "bed", "planting bed"], items:[
    {desc:"Mulch 3in", unit:"CY", factor:CY(3), waste:10, mat:40}, {desc:"Weed control / pre-emergent", unit:"SF", mat:0.02},
    {desc:"Spread mulch (labor)", unit:"CY", factor:CY(3), hrs:1}]},
  shrubs: {icon:"🌳", name:"Plant shrubs", from:"count", keys:["shrub", "perennial", "plant", "gal", "bush"], items:[
    {desc:"Shrub 3 gal", unit:"EA", mat:35}, {desc:"Soil amendment", unit:"EA", mat:3}, {desc:"Dig and plant (labor)", unit:"EA", hrs:0.5}]},
  trees:  {icon:"🌲", name:"Plant trees", from:"count", keys:["tree", "cal", "evergreen"], items:[
    {desc:"Tree 2.5in caliper", unit:"EA", mat:250}, {desc:"Stakes, ties and mulch ring", unit:"EA", mat:20}, {desc:"Dig and plant tree (labor)", unit:"EA", hrs:2.5},
    {desc:"Delivery / machine", unit:"EA", equip:40}]},
  pavers: {icon:"🧱", name:"Paver patio or walk", from:"area", keys:["paver", "patio", "walkway", "brick"], items:[
    {desc:"Pavers", unit:"SF", waste:5, mat:4.5}, {desc:"Base gravel 6in", unit:"CY", factor:CY(6), waste:10, mat:45},
    {desc:"Bedding sand 1in", unit:"CY", factor:CY(1), waste:10, mat:50}, {desc:"Polymeric sand", unit:"SF", mat:0.3},
    {desc:"Edge restraint", unit:"LF", from:"perim", mat:1.5}, {desc:"Excavate, base and lay pavers (labor)", unit:"SF", hrs:0.15},
    {desc:"Excavator, compactor and saw", unit:"SF", equip:0.5}]},
  concrete:{icon:"⬜", name:"Concrete walk or pad 4in", from:"area", keys:["concrete", "sidewalk", "slab", "pad", "walk"], items:[
    {desc:"Concrete 4in", unit:"CY", factor:CY(4), waste:5, mat:165}, {desc:"Base gravel 4in", unit:"CY", factor:CY(4), waste:10, mat:45},
    {desc:"Wire mesh / rebar", unit:"SF", mat:0.45}, {desc:"Forms", unit:"LF", from:"perim", mat:1},
    {desc:"Form, pour and finish (labor)", unit:"SF", hrs:0.08}, {desc:"Equipment / pump", unit:"SF", equip:0.3}]},
  wall:   {icon:"🪨", name:"Retaining wall (about 3 ft)", from:"line", keys:["wall", "retaining", "block"], items:[
    {desc:"Wall block and caps (3 ft high)", unit:"LF", mat:45}, {desc:"Drain gravel", unit:"CY", factor:0.1, mat:45},
    {desc:"Drain pipe", unit:"LF", mat:2}, {desc:"Dig, base and build wall (labor)", unit:"LF", hrs:1.2}, {desc:"Excavator and compactor", unit:"LF", equip:5}]},
  edging: {icon:"〰️", name:"Bed edging", from:"line", keys:["edging", "edge", "border"], items:[
    {desc:"Edging", unit:"LF", waste:5, mat:3}, {desc:"Install edging (labor)", unit:"LF", hrs:0.05}]},
  fence:  {icon:"🚧", name:"Fence", from:"line", keys:["fence", "rail", "gate"], items:[
    {desc:"Fence panels, posts and hardware", unit:"LF", mat:22}, {desc:"Concrete for posts", unit:"LF", mat:1.5},
    {desc:"Set posts and build fence (labor)", unit:"LF", hrs:0.3}, {desc:"Auger", unit:"LF", equip:1}]},
  topsoil:{icon:"🟫", name:"Topsoil and grading", from:"area", keys:["topsoil", "grading", "grade", "soil", "fill"], items:[
    {desc:"Topsoil 4in", unit:"CY", factor:CY(4), waste:10, mat:40}, {desc:"Spread and grade (labor)", unit:"SF", hrs:0.004}, {desc:"Skid steer", unit:"SF", equip:0.05}]},
  cleanup:{icon:"🧹", name:"Cleanup and disposal", from:"job", keys:["cleanup", "disposal", "dumpster", "removal", "demo"], items:[
    {desc:"Dumpster / disposal", unit:"EA", sub:550}, {desc:"Final cleanup (labor)", unit:"LS", hrs:4}]},
  mobilize:{icon:"🚚", name:"Mobilization", from:"job", keys:["mobilization", "mobilize"], items:[
    {desc:"Equipment delivery", unit:"LS", equip:250}, {desc:"Load, travel and set up (labor)", unit:"LS", hrs:3}]},
  custom: {icon:"✏️", name:"Something else", from:"job", keys:[], items:[{desc:"", unit:"EA"}]},
};
const FROM_MEAS = {area:"sf", perim:"perim", line:"lf", count:"ea"};
const FROM_NAME = {area:"area (SF)", perim:"perimeter (LF)", line:"length (LF)", count:"count (EA)", job:"one per job"};
function tplFor(cat){   // the template that best fits a takeoff category, by its name, else by what's measured
  const n = (cat.name+" "+(cat.notes||"")).toLowerCase();
  let best = null, score = 0;
  for(const [k, T] of Object.entries(TEMPLATES)) for(const w of T.keys) if(n.includes(w) && w.length > score){ best = k; score = w.length; }
  if(best) return best;
  return null;
}
// add one template as a work area; cat = the takeoff category its quantity follows ("" = type a quantity)
function addTemplate(key, catId, qty, areaName){
  const T = TEMPLATES[key]; if(!T) return 0;
  const book = lsGet(LS.book, []) || [], cat = catId ? catOf(catId) : null;
  let group = areaName || (cat ? cat.name : T.name), k = 2;
  while(EST.lines.some(l => l.group===group)) group = (areaName || (cat ? cat.name : T.name))+" "+(k++);
  for(const it of T.items){
    const from = it.from || T.from, meas = cat && FROM_MEAS[from] ? FROM_MEAS[from] : "";
    const b = it.desc && book.find(x => x.desc.toLowerCase()===it.desc.toLowerCase());
    EST.lines.push({id:uid(), group, desc:it.desc, cat:meas ? cat.id : "", meas, factor:it.factor || 1,
      qty: meas ? 0 : (from==="job" ? 1 : (num(qty) || 0)*(it.factor || 1)), unit:it.unit, waste:it.waste || 0,
      mat:b ? b.mat : (it.mat||0), hrs:b ? b.hrs : (it.hrs||0), equip:b ? b.equip : (it.equip||0), sub:b ? b.sub : (it.sub||0),
      note:"", src:b ? "Your price" : (it.desc ? "Starting price — change it to yours" : ""), tax:!(it.hrs && !it.mat), tpl:key});
  }
  return T.items.length;
}
// one click: a work area for every takeoff category, with the template that fits it
function buildFromTakeoff(){
  const have = new Set(EST.lines.map(l => l.cat).filter(Boolean));
  let n = 0;
  for(const c of orderedCats()){
    if(isChildCat(c) || have.has(c.id)) continue;
    const s = catSums(c.id); if(!s.area && !s.line && !s.count) continue;
    const key = tplFor(c);
    if(key){ addTemplate(key, c.id); n++; continue; }
    const meas = bestMeas(c.id), b = (lsGet(LS.book, []) || []).find(x => x.desc.toLowerCase()===c.name.toLowerCase());
    EST.lines.push({id:uid(), group:c.name, desc:c.name, cat:c.id, meas, factor:1, qty:0, unit:MEAS[meas][0], waste:0,
      mat:b ? b.mat : 0, hrs:b ? b.hrs : 0, equip:b ? b.equip : 0, sub:b ? b.sub : 0, note:"", src:b ? "Your price" : "Put in your price", tax:true});
    n++;
  }
  return n;
}
function remember(l){   // your prices follow you to the next estimate
  if(!l.desc) return;
  const book = (lsGet(LS.book, []) || []).filter(x => x.desc.toLowerCase()!==l.desc.toLowerCase());
  book.push({desc:l.desc, unit:lineUnit(l), mat:l.mat, hrs:l.hrs, equip:l.equip, sub:l.sub});
  lsSet(LS.book, book.slice(-500));
}
const eachCost = l => l.mat + l.equip + l.sub + l.hrs*EST.rates.labor;
function kindOf(l){ const k = [l.mat && "mat", l.hrs && "hrs", l.equip && "equip", l.sub && "sub"].filter(Boolean); return k.length===1 ? k[0] : k.length ? "mix" : "mat"; }
const KIND = {mat:"Material", hrs:"Labor", equip:"Equipment", sub:"Subcontract", mix:"Mixed"};
let openLine = null;
function renderEstSimple(){
  const R = EST.rates, t = totals(), groups = [], byG = new Map();
  for(const l of EST.lines){ const g = l.group || "General"; if(!byG.has(g)){ byG.set(g, []); groups.push(g); } byG.get(g).push(l); }
  const margin = R.markup > 0 ? R.markup/(100+R.markup)*100 : 0;
  const factor = t.direct ? t.price/t.direct : 1 + R.markup/100;
  let areas = "";
  for(const g of groups){
    const ls = byG.get(g), cost = ls.reduce((s, l) => s + lineCost(l).total, 0), hrs = ls.reduce((s, l) => s + lineCost(l).hrs, 0);
    areas += `<div class="wArea" data-g="${esc(g)}"><div class="wHead"><input class="wName" data-gname value="${esc(g)}" title="Rename this work area">
      <span class="eSrc">${nfmt(hrs, 1)} h</span><b class="wPrice" title="Price to the customer for this work area">${money(cost*factor)}</b>
      <button class="x" data-gdel title="Delete this work area">✕</button></div><div class="wRows">`;
    for(const l of ls){
      const c = lineCost(l), linked = !!(l.cat && catOf(l.cat)), k = kindOf(l), isOpen = openLine===l.id;
      const qty = linked ? '<b>'+nfmt(c.q, c.q < 10 ? 2 : 0)+'</b> '+esc(lineUnit(l)) : '<input class="qty" data-f="qty" value="'+esc(r2(l.qty))+'"> '+esc(lineUnit(l));
      const each = k==="mix" ? '<span title="Material + labor + equipment + subcontract for one '+esc(lineUnit(l))+'">'+money(eachCost(l))+'</span>'
        : k==="hrs" ? '<input class="num" data-f="hrs" value="'+esc(l.hrs)+'"> h'
        : '$<input class="num" data-f="'+k+'" value="'+esc(l[k])+'">';
      areas += `<div class="wRow${isOpen ? " open" : ""}" data-id="${esc(l.id)}">
        <span class="wKind k-${k}" title="${KIND[k]}">${k==="hrs" ? "👷" : k==="equip" ? "🚜" : k==="sub" ? "🤝" : k==="mix" ? "◆" : "📦"}</span>
        <input class="wDesc" data-f="desc" value="${esc(l.desc)}" placeholder="What is it?" list="eBookList">
        <span class="wQty">${qty}${linked ? '<div class="eSrc">from '+esc(catOf(l.cat).name)+'</div>' : ""}</span>
        <span class="wEach">${each}<div class="eSrc">each</div></span>
        <span class="wCost">${money(c.total)}</span>
        <button class="x" data-act="more" title="More: where the quantity comes from, waste, all costs">${isOpen ? "▴" : "▾"}</button>
        ${isOpen ? `<div class="wMore">
          <label>Quantity from<select data-f="cat">${catOptions(linked ? l.cat : "")}</select></label>
          ${linked ? '<label>Measure<select data-f="meas">'+measOptions(l.cat, l.meas)+'</select></label><label>× factor<input class="num" data-f="factor" value="'+esc(+(+l.factor).toFixed(5))+'"></label>' : ""}
          <label>Unit<input data-f="unit" value="${esc(lineUnit(l))}" style="width:60px"></label>
          <label>Waste %<input class="num" data-f="waste" value="${esc(l.waste)}"></label>
          <label>Material $<input class="num" data-f="mat" value="${esc(l.mat)}"></label>
          <label>Labor hours<input class="num" data-f="hrs" value="${esc(l.hrs)}"></label>
          <label>Equipment $<input class="num" data-f="equip" value="${esc(l.equip)}"></label>
          <label>Subcontract $<input class="num" data-f="sub" value="${esc(l.sub)}"></label>
          <label class="eRow" style="gap:4px"><input type="checkbox" data-f="tax" ${l.tax!==false ? "checked" : ""}> Taxed</label>
          <button class="btn" data-act="del">🗑 Delete item</button>
          ${l.src ? '<div class="eSrc" style="flex-basis:100%">'+esc(l.src.slice(0, 200))+'</div>' : ""}</div>` : ""}
      </div>`;
    }
    areas += `</div><button class="btn wAdd" data-additem>＋ Item</button></div>`;
  }
  const cats = orderedCats().filter(c => !isChildCat(c)), todo = cats.filter(c => !EST.lines.some(l => l.cat===c.id) && (catSums(c.id).area || catSums(c.id).line || catSums(c.id).count));
  $("eMain").innerHTML = `
  <div class="wTiles">
    <div class="wTile"><span>Your cost</span><b>${money(t.direct)}</b><em>materials, tax, labor, equipment</em></div>
    <div class="wTile"><span>Break-even</span><b>${money(t.cost)}</b><em>cost + ${esc(R.overhead)}% overhead</em></div>
    <div class="wTile hi"><span>Price to the customer</span><b>${money(t.price)}</b><em>profit ${money(t.profit)} · <label>margin <input id="eMargin" value="${esc(r2(margin))}">%</label></em></div>
    <div class="wTile"><span>Crew time</span><b>${nfmt(t.hrs, 1)} h</b><em>${nfmt(t.days, 1)} days for a crew of ${esc(R.crew)}</em></div>
  </div>
  ${todo.length ? `<div class="eCard eHero"><h3>⚡ Build the estimate from your takeoff</h3>
    <p class="eD">${todo.map(c => esc(c.name)+(tplFor(c) ? ' → <b>'+esc(TEMPLATES[tplFor(c)].name)+'</b>' : "")).join(" · ")}</p>
    <p class="eD">Each one gets its materials, labor and equipment with starting prices. Change any price once — it's remembered for every next estimate.</p>
    <div class="eRow"><button class="btn primary big" id="eBuild">⚡ Build it (${todo.length})</button>${aiOn() ? '<button class="btn" id="eAiDraft">✨ Let the AI do it instead</button>' : ""}</div></div>` : ""}
  ${areas || (todo.length ? "" : '<div class="eNote">Nothing measured yet. Measure your plan (back to the takeoff), or add the work by hand with <b>＋ Add work</b>.</div>')}
  <div class="eRow" style="margin:4px 0 14px"><button class="btn primary" id="eAddWork">＋ Add work</button>
    <button class="btn" id="eGoPrices">🏷️ Check store prices</button><button class="btn" id="eGoPermits">🏛️ Permits for this job</button>
    <span class="sp" style="flex:1"></span><label class="eRow" style="gap:4px; font-size:12px; color:var(--dim)"><input type="checkbox" id="eMore"> Spreadsheet view</label></div>
  <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
  <details class="eCard" ${lsGet("pt.est.setup", false) ? "" : "open"} id="eSetup"><summary><b>⚙️ Your company numbers</b> <span class="eSrc">— set once, used in every estimate</span></summary>
    <div class="eGrid" style="margin-top:8px">
      <label>Labor cost $ per hour<input data-r="labor" value="${esc(R.labor)}" title="What an hour of labor costs you, with taxes and insurance"></label>
      <label>Overhead %<input data-r="overhead" value="${esc(R.overhead)}" title="Insurance, trucks, office, your own time"></label>
      <label>Sales tax % on materials<input data-r="tax" value="${esc(R.tax)}"></label>
      <label>Crew size<input data-r="crew" value="${esc(R.crew)}"></label></div></details>
  <datalist id="eBookList">${(lsGet(LS.book, []) || []).map(b => '<option value="'+esc(b.desc)+'">').join("")}</datalist>`;
  wireEstSimple();
}
function refreshTiles(){ if(tab==="est" && lsGet(LS.simple, true)!==false){ const y = $("estPanel").querySelector(".eBody").scrollTop; renderTab(); $("estPanel").querySelector(".eBody").scrollTop = y; } }
function wireEstSimple(){
  const root = $("eMain");
  const keep = fn => (...a) => { const b = $("estPanel").querySelector(".eBody"), y = b.scrollTop; fn(...a); b.scrollTop = y; };
  if($("eBuild")) $("eBuild").onclick = () => { const n = buildFromTakeoff(); changed(); renderTab(); say("⚡ "+n+" work area"+(n===1 ? "" : "s")+" added — change any starting price to yours", 6000); };
  if($("eAiDraft")) $("eAiDraft").onclick = aiDraftEstimate;
  $("eAddWork").onclick = () => showTemplates();
  $("eGoPrices").onclick = () => { tab = "prices"; renderTab(); };
  $("eGoPermits").onclick = () => { tab = "permits"; renderTab(); };
  $("eMore").onchange = e => { lsSet(LS.simple, !e.target.checked); renderTab(); };
  $("eSetup").ontoggle = () => lsSet("pt.est.setup", !$("eSetup").open);
  $("eMargin").onchange = keep(() => { const m = num($("eMargin").value); if(m >= 0 && m < 95){ EST.rates.markup = r2(m/(100-m)*100); saveRates(); changed(); renderTab(); } });
  root.querySelectorAll("[data-r]").forEach(i => i.onchange = keep(() => { EST.rates[i.dataset.r] = num(i.value); saveRates(); changed(); renderTab(); }));
  root.querySelectorAll("[data-gname]").forEach(i => i.onchange = () => { const old = i.closest(".wArea").dataset.g, v = i.value.trim() || old; EST.lines.forEach(l => { if((l.group || "General")===old) l.group = v; }); changed(); renderTab(); });
  root.querySelectorAll("[data-gdel]").forEach(b => b.onclick = () => { const g = b.closest(".wArea").dataset.g; if(!confirm("Delete the work area “"+g+"” and its items?")) return; EST.lines = EST.lines.filter(l => (l.group || "General")!==g); changed(); renderTab(); });
  root.querySelectorAll("[data-additem]").forEach(b => b.onclick = () => { const g = b.closest(".wArea").dataset.g, id = uid(); EST.lines.push({id, group:g, desc:"", cat:"", meas:"", factor:1, qty:1, unit:"EA", waste:0, mat:0, hrs:0, equip:0, sub:0, note:"", src:"", tax:true}); openLine = id; changed(); renderTab(); });
  root.addEventListener("change", keep(e => {
    const i = e.target.closest("[data-f]"), row = e.target.closest(".wRow"); if(!i || !row) return;
    const l = lineById(row.dataset.id); if(!l) return;
    const f = i.dataset.f;
    if(f==="cat"){ l.cat = i.value; l.meas = l.cat ? bestMeas(l.cat) : ""; if(l.cat) l.unit = MEAS[l.meas][0]; else l.qty = r2(lineQty(l)); l.factor = 1; }
    else if(f==="meas"){ l.meas = i.value; l.unit = MEAS[l.meas][0]; }
    else if(f==="tax") l.tax = i.checked;
    else if(f==="desc"){ l.desc = i.value; const b = (lsGet(LS.book, []) || []).find(x => x.desc===l.desc); if(b && !l.mat && !l.hrs && !l.equip && !l.sub) Object.assign(l, {mat:b.mat, hrs:b.hrs, equip:b.equip, sub:b.sub}); }
    else if(f==="unit") l.unit = i.value;
    else { l[f] = num(i.value); if(["mat", "hrs", "equip", "sub"].includes(f)){ l.src = "Your price"; remember(l); } }
    changed(); renderTab();
  }));
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"), row = e.target.closest(".wRow"); if(!b || !row) return;
    const l = lineById(row.dataset.id); if(!l) return;
    if(b.dataset.act==="more"){ openLine = openLine===l.id ? null : l.id; keep(renderTab)(); }
    if(b.dataset.act==="del"){ EST.lines = EST.lines.filter(x => x!==l); changed(); keep(renderTab)(); }
  });
}
// ＋ Add work: pick the kind of work, then where its quantity comes from
function showTemplates(){
  let b = $("tplBack");
  if(!b){ b = document.createElement("div"); b.className = "eBack"; b.id = "tplBack"; document.body.appendChild(b); b.addEventListener("mousedown", e => { if(e.target===b) b.classList.remove("open"); }); }
  const pick = key => {
    const T = TEMPLATES[key], cats = orderedCats().filter(c => !isChildCat(c));
    const guess = cats.find(c => tplFor(c)===key && !EST.lines.some(l => l.cat===c.id));
    b.innerHTML = `<div class="eModal" style="width:460px"><h3>${T.icon} ${esc(T.name)}</h3>
      ${T.from==="job" ? '<p class="eD">Added once for the job. You can change every item and price after.</p>' : `
      <label class="eF" style="max-width:none">Quantity from my takeoff (${FROM_NAME[T.from]})<select id="tplCat"><option value="">— I'll type the quantity —</option>${cats.map(c => '<option value="'+esc(c.id)+'"'+(guess && guess.id===c.id ? " selected" : "")+'>'+esc(c.name)+'</option>').join("")}</select></label>
      <label class="eF" style="max-width:none" id="tplQtyL">Quantity (${MEAS[FROM_MEAS[T.from]][0]})<input id="tplQty" inputmode="decimal"></label>`}
      <label class="eF" style="max-width:none">Work area name<input id="tplName" value="${esc(guess ? guess.name : T.name)}"></label>
      <p class="eSrc">Adds: ${T.items.map(i => esc(i.desc || "a blank item")).join(", ")}</p>
      <div class="actions"><button class="btn" id="tplBackBtn">← Back</button><button class="btn primary" id="tplAdd">＋ Add</button></div></div>`;
    const sync = () => { if($("tplQtyL")) $("tplQtyL").style.display = $("tplCat").value ? "none" : ""; };
    if($("tplCat")){ $("tplCat").onchange = () => { const c = catOf($("tplCat").value); if(c) $("tplName").value = c.name; sync(); }; sync(); }
    $("tplBackBtn").onclick = list;
    $("tplAdd").onclick = () => { addTemplate(key, $("tplCat") ? $("tplCat").value : "", $("tplQty") ? $("tplQty").value : 0, $("tplName").value.trim()); b.classList.remove("open"); changed(); renderTab(); say("＋ "+T.name+" added"); };
  };
  const list = () => {
    b.innerHTML = `<div class="eModal" style="width:620px"><h3>＋ Add work</h3><p class="eD">Pick the kind of work. It comes with its materials, labor and equipment — you change any price once and it's remembered.</p>
      <div class="tplGrid">${Object.entries(TEMPLATES).map(([k, T]) => '<button class="tplBtn" data-tpl="'+k+'"><span>'+T.icon+'</span>'+esc(T.name)+'</button>').join("")}</div>
      <div class="actions"><button class="btn" id="tplClose">Close</button></div></div>`;
    $("tplClose").onclick = () => b.classList.remove("open");
    b.querySelectorAll("[data-tpl]").forEach(x => x.onclick = () => pick(x.dataset.tpl));
  };
  list(); b.classList.add("open");
}
function renderEst(){ if(lsGet(LS.simple, true) !== false) renderEstSimple(); else renderEstTable(); }
function renderEstTable(){
  const R = EST.rates, book = lsGet(LS.book, []) || [], simple = lsGet(LS.simple, true) !== false;
  const groups = [], byG = new Map();
  for(const l of EST.lines){ const g = l.group || "General"; if(!byG.has(g)){ byG.set(g, []); groups.push(g); } byG.get(g).push(l); }
  const cols = simple ? 7 : 12;
  let rows = "";
  for(const g of groups){
    rows += '<tr class="grp"><td colspan="'+cols+'">'+esc(g)+'</td></tr>';
    for(const l of byG.get(g)){
      const c = lineCost(l), linked = !!(l.cat && catOf(l.cat)), cat = linked ? catOf(l.cat) : null;
      const src = l.src ? '<div class="eSrc" title="'+esc(l.src)+'">'+esc(l.src.slice(0, 90))+'</div>' : "";
      const qty = simple
        ? (linked ? '<b>'+nfmt(c.q, 2)+'</b><div class="eSrc">from '+esc(cat.name)+'</div>' : '<input class="qty" data-f="qty" value="'+esc(l.qty)+'">')
        : (linked ? '<span title="from the takeoff × factor">'+nfmt(c.q, 2)+'</span><br><input class="num" data-f="factor" value="'+esc(l.factor)+'" title="Factor (e.g. 1.0)">' : '<input class="qty" data-f="qty" value="'+esc(l.qty)+'">');
      rows += '<tr data-id="'+esc(l.id)+'"><td><input data-f="desc" value="'+esc(l.desc)+'" list="eBookList" placeholder="What is it? e.g. Install sod">'+src+'</td>'+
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
    <div><h3 style="margin:0">💲 Estimate</h3><p class="eD" style="margin:4px 0 0">${simple ? "Put in what one unit costs you in material and how many labor hours it takes. Quantities come from your takeoff by themselves." : "Each line takes its quantity from a takeoff category (it follows your measurements) or a number you type. Costs are per unit: material $, labor hours, equipment $ and subcontract $."}</p></div>
    <div class="eRow"><button class="btn primary" id="eAiDraft"${aiOn() ? "" : " hidden"}>✨ Fill it in with AI</button><button class="btn" id="eFromTk" title="One line for each category of the takeoff">⤓ Lines from takeoff</button><button class="btn" id="eAdd">＋ Line</button>
      <label class="eRow" style="gap:4px; font-size:12px; color:var(--dim)"><input type="checkbox" id="eMore" ${simple ? "" : "checked"}> More columns</label></div></div>
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
    ${EST.lines.length ? `<div class="eTableWrap" style="margin-top:10px"><table class="eTable"><thead><tr>${head}</tr></thead><tbody id="eRows">${rows}</tbody></table></div>` :
      '<div class="eNote" style="margin-top:10px">No lines yet. Press <b>✨ Fill it in with AI</b> and the AI builds the estimate from your takeoff (you can change every number), or <b>⤓ Lines from takeoff</b> to type your own prices.</div>'}
    <datalist id="eBookList">${book.map(b => '<option value="'+esc(b.desc)+'">').join("")}</datalist>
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
  if(simple==null) simple = lsGet(LS.simple, true) !== false;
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
  $("eAdd").onclick = () => { EST.lines.push({id:uid(), group:"General", desc:"", cat:"", meas:"", factor:1, qty:0, unit:"EA", waste:0, mat:0, hrs:0, equip:0, sub:0, note:"", src:"", tax:true}); changed(); renderTab(); };
  $("eFromTk").onclick = linesFromTakeoff;
  $("eAiDraft").onclick = aiDraftEstimate;
  $("eMore").onchange = e => { lsSet(LS.simple, !e.target.checked); renderTab(); };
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
    l[f] = ["desc", "group", "unit"].includes(f) ? i.value : num(i.value);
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
      lsSet(LS.book, book.slice(-500)); say('★ "'+l.desc+'" saved to your price book (this browser)');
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
  const stop = busy($("eBusy"), "Drafting the estimate from your takeoff");
  try{
    const d = await draftEstimateCore();
    changed(); renderTab(); updHdr();
    if(Array.isArray(d.notes) && d.notes.length){ const e2 = $("eErr"); e2.style.color = "var(--dim)"; e2.textContent = "AI notes: "+d.notes.join(" · "); e2.hidden = false; }
    say("✨ "+d.n+" estimate lines drafted — check every price, or find local prices in step 3", 7000);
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
      system:"You are a senior estimator for a small contracting business. You turn a quantity takeoff into a complete, practical estimate an owner can check line by line: the work items with material, labor production (hours per unit for a typical crew), equipment and subcontract costs per unit, plus the items a takeoff misses (mobilization, delivery, disposal/dumpster, prep, cleanup). Link each line to a takeoff category where its quantity comes from that category (measure + factor, e.g. mulch CY from a bed area, edging LF from a bed perimeter, base gravel from a paver area with factor 4in/12/27 for CY). Lines not tied to a category use measure \"manual\" with manual_qty. Material costs are typical contractor prices for the job's area; say in the note what each price assumes. Never inflate; when unsure, use a middle value and note it.",
      content:[{type:"text", text:"Job location: "+where+"\nLabor rate $/hr: "+EST.rates.labor+"\nTakeoff categories (id, name, quantities, notes, material estimate):\n"+
        tk.map(c => "- id "+c.id+": "+c.name+" — "+c.qty+(c.notes ? " — notes: "+c.notes : "")+(c.materials ? " — materials: "+c.materials : "")).join("\n")+
        (book.length ? "\n\nThe contractor's own price book (use these numbers when a line matches):\n"+book.map(b => "- "+b.desc+" per "+b.unit+": material $"+b.mat+", labor "+b.hrs+" h, equipment $"+b.equip+", sub $"+b.sub).join("\n") : "")+
        "\n\nDraft the estimate lines."}]});
    const d = parseJSON(r.text);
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
const RETAILERS = ["Home Depot", "Lowe's", "Menards", "Ace Hardware", "Tractor Supply", "Walmart", "SiteOne Landscape Supply", "Local supply yards & nurseries"];
function renderPrices(){
  const P = EST.prices, matLines = EST.lines.filter(l => l.desc);
  const res = P.results || [];
  let rows = "";
  for(const p of res){
    const l = lineById(p.line_id);
    rows += `<tr><td>${esc(l ? l.desc : "(line removed)")}</td><td>${esc(p.retailer)}${p.store ? '<div class="eSrc">'+esc(p.store)+'</div>' : ""}</td>
      <td>${esc(p.product)} · ${link(p.url, "check price ↗")}<div class="eSrc">${esc(p.note)}</div></td>
      <td class="n">${p.price ? money(p.price) : "—"}<div class="eSrc">${esc(p.price_unit)}</div></td>
      <td class="n">${p.price_per_line_unit ? "<b>"+money(p.price_per_line_unit)+"</b> / "+esc(p.line_unit || (l ? lineUnit(l) : "")) : "—"}<div class="eSrc" title="${esc(p.conversion)}">${esc(p.conversion.slice(0, 80))}</div></td>
      <td>${l && p.price_per_line_unit ? '<button class="btn" data-use="'+esc(p.line_id)+'" data-pr="'+p.price_per_line_unit+'" data-u="'+esc(p.url)+'" data-r="'+esc(p.retailer)+'">Use</button>' : ""}</td></tr>`;
  }
  $("eMain").innerHTML = jobCard() + `<div class="eCard"><h3>🏷️ Local material prices</h3>
    <p class="eD">The AI gives the typical price at the stores you pick, near the job's zip code, for the materials in your estimate — converted to the line's unit (e.g. $ per bag → $ per CY). These are estimates: each one has a link that opens that store's own search for the product, so you can check today's price before you bid.</p>
    <div class="eRow" id="eRet">${RETAILERS.map(r => '<label class="eRow" style="gap:4px"><input type="checkbox" value="'+esc(r)+'"'+(P.retailers.includes(r) ? " checked" : "")+'> '+esc(r)+'</label>').join("")}</div>
    <div class="eRow" style="margin-top:10px"><span class="eD" style="margin:0">${matLines.length ? "Lines to price:" : "Add estimate lines first."}</span>
      ${matLines.length ? '<select id="ePrLines" multiple size="'+Math.min(6, matLines.length)+'" style="min-width:260px">'+matLines.map(l => '<option value="'+esc(l.id)+'" selected>'+esc(l.desc+" ("+lineUnit(l)+")")+'</option>').join("")+'</select>' : ""}
      <button class="btn primary" id="ePrGo" ${matLines.length ? "" : "disabled"}>🔎 Get local prices</button></div>
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
    ${res.length ? `<p class="eD" style="margin-top:10px">AI estimates from ${esc(P.at)} near ${esc([EST.job.city, EST.job.state, EST.job.zip].filter(Boolean).join(", "))}</p>
      <div class="eTableWrap"><table class="eTable"><thead><tr><th>Estimate line</th><th>Store</th><th>Product</th><th class="n">Typical price</th><th class="n">Per line unit</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${P.sources.length ? '<p class="eSrc" style="margin-top:8px">Sources: '+P.sources.slice(0, 20).map(s => link(s.url, s.title || hostOf(s.url))).join(" · ")+'</p>' : ""}` : ""}
  </div>`;
  wireJob($("eMain"));
  $("eRet").onchange = () => { P.retailers = [...$("eRet").querySelectorAll("input:checked")].map(i => i.value); changed(); };
  if($("ePrGo")) $("ePrGo").onclick = findPrices;
  $("eMain").querySelectorAll("[data-use]").forEach(b => b.onclick = () => {
    const l = lineById(b.dataset.use); if(!l) return;
    l.mat = r2(num(b.dataset.pr)); l.src = "🏷️ "+b.dataset.r+" typical price (AI estimate), "+P.at+(b.dataset.u ? " — check: "+b.dataset.u : "");
    changed(); updHdr(); say("Material price set to "+money(l.mat)+" / "+lineUnit(l)+" for "+l.desc);
  });
}
async function findPrices(){
  const err = $("eErr"); err.hidden = true;
  const J = EST.job;
  if(!J.zip && !J.city){ err.textContent = "Type the job's zip code (or city) first."; err.hidden = false; return; }
  const ids = $("ePrLines") ? [...$("ePrLines").selectedOptions].map(o => o.value) : [];
  const lines = EST.lines.filter(l => ids.includes(l.id)).slice(0, 20);
  if(!lines.length){ err.textContent = "Pick the lines to price."; err.hidden = false; return; }
  const stores = EST.prices.retailers.length ? EST.prices.retailers : ["Home Depot", "Lowe's"];
  if(!aiOn()){   // no AI: a link to each store's own search for each line, to look the price up
    const ok = new Set(lines.map(l => l.id));
    const got = lines.flatMap(l => stores.map(st => cleanPrice({line_id:l.id, retailer:st, product:l.desc, price:0, price_per_line_unit:0, line_unit:lineUnit(l), price_unit:"", conversion:"", note:"open the link, then type the price in the estimate"})).map(c => (c.url = storeLink(c.retailer, c.product, J.zip), c)));
    EST.prices.results = [...EST.prices.results.filter(p => !ok.has(p.line_id)), ...got]; EST.prices.sources = []; EST.prices.at = today();
    changed(); renderTab(); say("🔗 Store links ready — the AI price estimates come once the AI is switched on", 6000); return;
  }
  const stop = busy($("eBusy"), "Getting typical prices near "+(J.zip || J.city)+" — under a minute");
  $("ePrGo").disabled = true;
  try{
    const schema = S.obj({results:S.arr(S.obj({line_id:S.str, retailer:S.str, product:S.str, search:S.str, price:S.num, price_unit:S.str,
      price_per_line_unit:S.num, line_unit:S.str, conversion:S.str, note:S.str})), notes:S.arr(S.str)});
    const r = await askAI({maxTokens:8000, schema,
      system:"You know typical retail prices of construction and landscape materials at US stores. For each estimate line give the typical shelf price of a product that matches it at 1–3 of the given stores (different stores when possible), for the job's area. Give the product as a store would list it (size, type, brand if usual) and a short search phrase a person would type in that store's website to find it. Convert each price to the estimate line's unit and say how (for example a 2 cu ft bag at $4.48 → $60.48 per CY since 13.5 bags make a CY). Use realistic middle prices for the region, never inflated. These are estimates the contractor will check, so if you don't know a price, leave that line out and say so in notes.",
      content:[{type:"text", text:"Job zip code: "+(J.zip||"?")+" · "+[J.city, J.state].filter(Boolean).join(", ")+"\nStores: "+stores.join(", ")+"\nToday: "+today()+
        "\n\nEstimate lines (id | description | unit | notes):\n"+lines.map(l => l.id+" | "+l.desc+" | "+lineUnit(l)+" | "+(l.note||"").slice(0, 200)).join("\n")}]});
    const d = parseJSON(r.text), ok = new Set(lines.map(l => l.id));
    const got = (d.results || []).map(x => { const c = cleanPrice(x); c.url = storeLink(c.retailer, String(x.search || c.product || "").slice(0, 120), J.zip); c.note = c.note || "typical price — check it"; return c; })
      .filter(p => ok.has(p.line_id) && (p.price > 0 || p.price_per_line_unit > 0));
    EST.prices.results = [...EST.prices.results.filter(p => !ok.has(p.line_id)), ...got];
    EST.prices.sources = [];
    EST.prices.at = today();
    changed(); renderTab();
    if(Array.isArray(d.notes) && d.notes.filter(Boolean).length){ const e2 = $("eErr"); e2.style.color = "var(--dim)"; e2.textContent = d.notes.filter(Boolean).join(" · "); e2.hidden = false; }
    say("🏷️ "+got.length+" typical prices — check one with its link, then press Use", 6000);
  }catch(e){ err.textContent = friendlyError(e); err.hidden = false; if($("ePrGo")) $("ePrGo").disabled = false; }
  finally{ stop(); }
}

// ======================= 🏛️ permits (AI guidance + links to the city's own pages) =======================
function renderPermits(){
  const P = EST.permits;
  let h = jobCard() + `<div class="eCard"><h3>🏛️ Permits for this job</h3>
    <p class="eD">The AI tells you what this job's work usually needs in that city: which permits, typical fees, how to apply, inspections and contractor licences — with links to find the building department, its permit portal and the permits already on file for the property. Rules change and depend on the details: confirm with the building department before you start work.</p>
    <label class="eF" style="max-width:none">Work description (filled from the estimate — edit it)<textarea id="ePmWork" rows="3">${esc(workDescription())}</textarea></label>
    <div class="eRow" style="margin-top:8px"><button class="btn primary" id="ePmGo">🔎 Look up permits</button></div>
    <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div></div>`;
  if(P){
    const d = P.department, cls = {required:"req", likely:"lo", maybe:"", "not needed":"hi"};
    h += `<div class="eCard"><h3>${esc(P.jurisdiction || "Jurisdiction")} <span class="eSrc">AI guidance, ${esc(P.at)} — confirm with the city</span></h3>
      ${d.name ? '<p class="eD"><b>'+esc(d.name)+'</b>'+(d.phone ? " · "+esc(d.phone) : "")+(d.address ? " · "+esc(d.address) : "")+(d.url ? " · "+link(d.url, "find their website ↗") : "")+(d.portal ? " · "+link(d.portal, "find the permit portal ↗") : "")+'</p>' : ""}
      <table class="eTable"><thead><tr><th>Permit</th><th>Needed?</th><th>Why</th><th>Fee</th><th></th></tr></thead><tbody>
      ${P.permits.map((x, i) => '<tr><td><b>'+esc(x.name)+'</b>'+(x.notes ? '<div class="eSrc">'+esc(x.notes)+'</div>' : "")+'</td><td><span class="eChip '+(cls[x.needed]||"")+'">'+esc(x.needed)+'</span></td><td>'+esc(x.why)+'</td><td>'+esc(x.fee)+'</td><td>'+(x.url ? link(x.url, "look it up ↗") : "")+
        (x.needed!=="not needed" ? ' <button class="btn" data-pfee="'+i+'" title="Add a line for this permit to the estimate">＋ Estimate</button>' : "")+'</td></tr>').join("")}
      </tbody></table>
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
  const items = EST.lines.length ? EST.lines.map(l => l.desc+" ("+nfmt(lineQty(l), 0)+" "+lineUnit(l)+")").slice(0, 40) : takeoffSummary().map(c => c.name+" ("+c.qty+")");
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
      inspections:[], timeline:"", notes:[(aiOffered() ? AI_OFF.split(" — ")[0]+": u" : "U")+"se the links above to find what this job needs."], sources:[]});
    changed(); renderTab(); return;
  }
  const stop = busy($("eBusy"), "Checking permits for "+([J.city, J.state].filter(Boolean).join(", ") || J.zip)+" — under a minute");
  $("ePmGo").disabled = true;
  try{
    const schema = S.obj({jurisdiction:S.str, department:S.obj({name:S.str, phone:S.str, address:S.str}),
      permits:S.arr(S.obj({name:S.str, needed:S.en("required", "likely", "maybe", "not needed"), why:S.str, fee:S.str, notes:S.str})),
      licensing:S.arr(S.obj({name:S.str, notes:S.str})), records:S.obj({how:S.str}), inspections:S.arr(S.str), timeline:S.str, notes:S.arr(S.str)});
    const r = await askAI({maxTokens:6000, schema,
      system:"You help a contractor find the permits a job needs. Work out which city, town or village (and county) has jurisdiction over the property and name its building department. Say which permits this work usually needs there (required / likely / maybe / not needed) and why, the usual fee or how it is worked out (write \"ask the department\" when you don't know it), how to apply, inspections, typical review time and contractor licensing (state, county or city licences, e.g. a county home-improvement licence). For the property's permit history say how it's usually looked up there (online lookup, records/FOIL request, or in person). Never invent a phone number, address, permit number or fee; leave a field empty instead. Say plainly what must be confirmed with the department.",
      content:[{type:"text", text:"Property: "+[J.address, J.city, J.state, J.zip].filter(Boolean).join(", ")+"\nWork: "+work+"\nToday: "+today()}]});
    const d = parseJSON(r.text), place = [d.jurisdiction || J.city, J.state].filter(Boolean).join(" ");
    d.at = today(); d.sources = [];
    d.department = Object.assign({}, d.department, {url:gsearch(place+" building department permits"), portal:gsearch(place+" building permit online portal apply")});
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
function renderProp(){
  const P = EST.proposal, C = company(), cl = EST.job.client;
  if(!P.number){ P.number = "P-"+today().replace(/-/g, "")+"-"+String(Math.floor(Math.random()*90)+10); }
  if(!P.date) P.date = today();
  if(!P.terms) P.terms = "Work will be completed in a workmanlike manner according to standard practices. Any change to the scope above will be agreed in writing before the work is done and may change the price. Owner to provide access to the work area, water and electricity. Not responsible for damage to unmarked underground utilities, sprinkler lines or invisible fences.";
  const f = (k, label, ph) => '<label class="eF">'+label+'<input data-p="'+k+'" value="'+esc(P[k])+'" placeholder="'+esc(ph||"")+'"></label>';
  const ta = (k, label, rows, ph) => '<label class="eF">'+label+'<textarea data-p="'+k+'" rows="'+rows+'" placeholder="'+esc(ph||"")+'">'+esc(P[k])+'</textarea></label>';
  const miss = [!C.name && "your company name", !cl.name && "the customer's name", !EST.job.address && "the job address", !P.scope && (aiOffered() ? "the scope of work (✨ Write scope with AI)" : "the scope of work")].filter(Boolean);
  $("eMain").innerHTML = (miss.length ? '<div class="eNote" style="margin-top:0"><b>To finish the proposal, add:</b> '+esc(miss.join(", "))+'</div>' : '<div class="eNote" style="margin-top:0">✅ <b>Ready to send.</b> Print / Save as PDF, then email it to your customer.</div>')+`<div class="ePropWrap"><div>
    <div class="eCard"><h3>🏢 Your company <span class="eSrc">(kept in this browser, used on every proposal)</span></h3><div class="eGrid" style="grid-template-columns:1fr 1fr">
      ${["name:Company name", "license:License #", "phone:Phone", "email:Email", "address:Address", "web:Website"].map(s => { const [k, l] = s.split(":"); return '<label class="eF">'+l+'<input data-c="'+k+'" value="'+esc(C[k])+'"></label>'; }).join("")}
      <label class="eF">Logo<input type="file" id="eLogo" accept="image/png,image/jpeg,image/svg+xml,image/webp"></label>
      <label class="eF">Accent colour<input type="color" data-c="color" value="${esc(/^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47")}"></label></div></div>
    <div class="eCard"><h3>👤 Customer</h3><div class="eGrid" style="grid-template-columns:1fr 1fr">
      <label class="eF">Name<input data-cl="name" value="${esc(cl.name)}"></label><label class="eF">Email<input data-cl="email" value="${esc(cl.email)}"></label>
      <label class="eF">Phone<input data-cl="phone" value="${esc(cl.phone)}"></label><label class="eF">Billing address<input data-cl="address" value="${esc(cl.address)}"></label>
      <label class="eF">Job address<input data-job="address" value="${esc(EST.job.address)}"></label><label class="eF">City, state, zip<input id="eCSZ" value="${esc([EST.job.city, EST.job.state, EST.job.zip].filter(Boolean).join(", "))}" disabled></label></div></div>
    <div class="eCard"><h3>📄 Proposal</h3><div class="eGrid" style="grid-template-columns:1fr 1fr 1fr">
      ${f("number", "Proposal #")}${f("date", "Date")}${f("valid", "Valid (days)")}</div>
      <label class="eF" style="margin-top:8px">Pricing shown<select data-p="show"><option value="lump">Lump sum (one price)</option><option value="sections">By section</option><option value="items">Itemized (each line)</option></select></label>
      <div class="eRow" style="margin:10px 0${aiOffered() ? "" : ";display:none"}"><button class="btn primary" id="ePrAi">✨ Write scope with AI</button><span class="eD" style="margin:0">from the estimate — then edit it</span></div>
      <div class="eBusy" id="eBusy"></div><div class="eErr" id="eErr" hidden></div>
      ${ta("intro", "Introduction", 3, "Thank you for the opportunity to quote…")}
      ${ta("scope", "Scope of work", 9, "One section per line, e.g.\n## Planting\n- Install 24 shrubs (3 gal) …")}
      ${ta("exclusions", "Exclusions (one per line)", 4)}
      ${ta("schedule", "Schedule", 2, "Start within 2 weeks of signed proposal and deposit; about 4 working days on site.")}
      <div class="eGrid" style="grid-template-columns:1fr 1fr 1fr; margin-top:6px">${f("deposit", "Deposit %")}${f("progress", "Progress %")}${f("final", "On completion %")}</div>
      ${ta("warranty", "Warranty", 2, "Plant material guaranteed for one year when watered as instructed; workmanship one year.")}
      ${ta("terms", "Terms & conditions", 5)}
    </div></div>
    <div><div class="eRow" style="margin-bottom:8px; justify-content:flex-end">
      <button class="btn" id="ePrCopy">📋 Copy text</button><button class="btn" id="ePrMail">✉️ Email to customer</button><button class="btn primary" id="ePrPrint">🖨️ Print / Save as PDF</button></div>
      <iframe id="ePrev" title="Proposal preview"></iframe></div></div>`;
  const root = $("eMain");
  root.querySelector('[data-p="show"]').value = P.show;
  root.querySelectorAll("[data-p]").forEach(i => { i.oninput = () => { P[i.dataset.p] = ["valid", "deposit", "progress", "final"].includes(i.dataset.p) ? num(i.value) : i.value; changed(); prevSoon(); }; i.onchange = i.oninput; });
  root.querySelectorAll("[data-c]").forEach(i => { i.oninput = () => { const c = company(); c[i.dataset.c] = i.value; lsSet(LS.company, c); prevSoon(); }; });
  root.querySelectorAll("[data-cl]").forEach(i => { i.oninput = () => { EST.job.client[i.dataset.cl] = i.value.trim(); changed(); prevSoon(); }; });
  wireJob(root); root.querySelectorAll("[data-job]").forEach(i => i.oninput = () => { EST.job[i.dataset.job] = i.value.trim(); changed(); prevSoon(); });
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
  prevNow();
}
let prevT = 0;
function prevSoon(){ clearTimeout(prevT); prevT = setTimeout(prevNow, 350); }
function prevNow(){ const f = $("ePrev"); if(f) f.srcdoc = proposalHTML(); }
// the price split by section (each section carries its share of tax, contingency, overhead and profit), in whole cents
function priceBySection(){
  const t = totals(), out = [];
  const totalC = Math.round(t.price*100);
  let acc = 0;
  const gs = [...t.groups];
  gs.forEach(([g, v], i) => { const c = i===gs.length-1 ? totalC-acc : Math.round(v*t.factor*100); acc += c; out.push({group:g, price:c/100}); });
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
function proposalHTML(){
  const P = EST.proposal, C = company(), J = EST.job, cl = J.client, {t, sections} = priceBySection();
  const acc = /^#[0-9a-f]{6}$/i.test(C.color) ? C.color : "#0B7A47";
  const logo = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(C.logo||"") ? '<img src="'+C.logo+'" style="max-height:70px;max-width:220px">' : "";
  const lines = s => esc(s).replace(/\n/g, "<br>");
  const validTo = (() => { const d = new Date(P.date || today()); if(isNaN(d)) return ""; d.setDate(d.getDate() + (P.valid||30)); return d.toISOString().slice(0, 10); })();
  let pricing = "";
  if(P.show==="items"){
    const rows = []; const f = t.factor;
    for(const l of EST.lines){ const c = lineCost(l), tx = EST.rates.taxOn && l.tax!==false ? c.mat*EST.rates.tax/100 : 0; rows.push('<tr><td>'+esc(l.desc)+'<div class="g">'+esc(l.group)+'</div></td><td class="n">'+nfmt(c.q, 2)+' '+esc(lineUnit(l))+'</td><td class="n">'+money((c.total+tx)*f)+'</td></tr>'); }
    pricing = '<table><thead><tr><th>Item</th><th class="n">Quantity</th><th class="n">Amount</th></tr></thead><tbody>'+rows.join("")+'</tbody></table>';
  } else if(P.show==="sections"){
    pricing = '<table><thead><tr><th>Section</th><th class="n">Amount</th></tr></thead><tbody>'+sections.map(s => '<tr><td>'+esc(s.group)+'</td><td class="n">'+money(s.price)+'</td></tr>').join("")+'</tbody></table>';
  }
  const scope = scopeBlocks(P.scope).map(b => (b.title ? '<h3>'+esc(b.title)+'</h3>' : "")+'<ul>'+b.lines.map(x => '<li>'+esc(x.replace(/^[-•*]\s*/, ""))+'</li>').join("")+'</ul>').join("");
  const excl = String(P.exclusions||"").split("\n").map(x => x.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
  const pay = [["Deposit on acceptance", P.deposit], ["Progress payment", P.progress], ["On completion", P.final]].filter(p => p[1] > 0);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc("Proposal "+P.number)}</title><style>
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
  <div class="top"><div class="co">${logo}<b>${esc(C.name || "Your company name")}</b>${lines([C.address, [C.phone, C.email].filter(Boolean).join(" · "), C.web, C.license ? "License # "+C.license : ""].filter(Boolean).join("\n"))}</div>
    <div><h1>PROPOSAL</h1><div class="meta">#${esc(P.number)}<br>Date: ${esc(P.date)}${validTo ? "<br>Valid until: "+esc(validTo) : ""}</div></div></div>
  <div class="two"><div><div class="lbl">Prepared for</div>${lines([cl.name || "Customer name", cl.address, [cl.phone, cl.email].filter(Boolean).join(" · ")].filter(Boolean).join("\n"))}</div>
    <div><div class="lbl">Project</div>${lines([(typeof projectName!=="undefined" && projectName) || "", J.address, [J.city, J.state, J.zip].filter(Boolean).join(", ")].filter(Boolean).join("\n"))}</div></div>
  ${P.intro ? "<p>"+lines(P.intro)+"</p>" : ""}
  ${scope ? "<h2>Scope of work</h2>"+scope : ""}
  <div class="avoid"><h2>Investment</h2>${pricing}
  <div class="total"><div><span>Total price${EST.rates.taxOn && EST.rates.tax ? " (tax included)" : ""}</span>${money(t.price)}</div></div></div>
  ${pay.length ? '<h2>Payment schedule</h2><table><tbody>'+pay.map(p => '<tr><td>'+esc(p[0])+' ('+nfmt(p[1], 0)+'%)</td><td class="n">'+money(t.price*p[1]/100)+'</td></tr>').join("")+'</tbody></table>' : ""}
  ${P.schedule ? "<h2>Schedule</h2><p>"+lines(P.schedule)+"</p>" : ""}
  ${excl.length ? "<h2>Exclusions</h2><ul>"+excl.map(x => "<li>"+esc(x)+"</li>").join("")+"</ul>" : ""}
  ${P.warranty ? "<h2>Warranty</h2><p>"+lines(P.warranty)+"</p>" : ""}
  ${P.terms ? '<h2>Terms & conditions</h2><p class="small">'+lines(P.terms)+"</p>" : ""}
  <div class="avoid"><h2>Acceptance</h2><p class="small">The above prices, scope and conditions are accepted. ${esc(C.name || "We")} ${C.name ? "is" : "are"} authorized to do the work as described, and payment will be made as outlined above.</p>
  <div class="sig"><div><div class="ln"></div>Customer signature &amp; date</div><div><div class="ln"></div>${esc(C.name || "Contractor")} &amp; date</div></div></div>
  </body></html>`;
}
function proposalText(){
  const P = EST.proposal, C = company(), {t, sections} = priceBySection();
  const out = ["PROPOSAL #"+P.number+" — "+P.date, C.name, "", "Prepared for: "+(EST.job.client.name||""), "Project: "+[EST.job.address, EST.job.city, EST.job.state].filter(Boolean).join(", "), ""];
  if(P.intro) out.push(P.intro, "");
  if(P.scope) out.push("SCOPE OF WORK", P.scope, "");
  if(P.show!=="lump") out.push("INVESTMENT", ...sections.map(s => s.group+": "+money(s.price)));
  out.push("TOTAL: "+money(t.price), "");
  if(P.exclusions) out.push("EXCLUSIONS", P.exclusions, "");
  if(P.schedule) out.push("SCHEDULE", P.schedule, "");
  out.push("PAYMENT: "+[["deposit", P.deposit], ["progress", P.progress], ["on completion", P.final]].filter(p => p[1] > 0).map(p => p[1]+"% "+p[0]).join(", "));
  if(P.warranty) out.push("", "WARRANTY", P.warranty);
  if(P.terms) out.push("", "TERMS", P.terms);
  return out.join("\n");
}
function mailProposal(){
  const P = EST.proposal, C = company(), cl = EST.job.client, {t} = priceBySection();
  const to = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(cl.email||"") ? cl.email : "";
  const subject = "Proposal "+P.number+(C.name ? " from "+C.name : "")+((typeof projectName!=="undefined" && projectName) ? " — "+projectName : "");
  const body = "Hi "+(cl.name ? cl.name.split(" ")[0] : "")+",\n\nThank you for the opportunity. Attached is our proposal "+P.number+" for "+
    ([EST.job.address, EST.job.city].filter(Boolean).join(", ") || "your project")+", total "+money(t.price)+".\n\nTo accept, sign the acceptance section and send it back with the deposit. Happy to answer any questions.\n\n"+
    [C.name, C.phone, C.email].filter(Boolean).join("\n");
  say("Your email app opens — attach the PDF you saved with 🖨️ Print / Save as PDF", 7000);
  location.href = "mailto:"+encodeURIComponent(to)+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);
}
async function aiScope(){
  const err = $("eErr"); err.hidden = true;
  if(!EST.lines.length && !categories.length){ err.textContent = "Build the estimate first — the scope is written from it."; err.hidden = false; return; }
  const P = EST.proposal;
  if((P.scope || P.intro) && !confirmReplace()) return;
  if(!aiOn()){ templateScope(); changed(); renderTab(); say("Scope written from your estimate lines — read it through and edit anything"); return; }
  const stop = busy($("eBusy"), "Writing the scope of work");
  try{ await scopeCore(); changed(); renderTab(); say("✨ Scope written — read it through and edit anything"); }
  catch(e){ err.textContent = friendlyError(e); err.hidden = false; }
  finally{ stop(); }
}
// without the AI: a plain scope from the estimate's sections and lines
function templateScope(){
  const P = EST.proposal, groups = new Map();
  const src = EST.lines.length ? EST.lines.map(l => [l.group || "General", l.desc+" — about "+nfmt(lineQty(l), 0)+" "+lineUnit(l)])
    : takeoffSummary().map(c => [c.name, c.name+" — "+c.qty]);
  for(const [g, b] of src){ if(!groups.has(g)) groups.set(g, []); groups.get(g).push(b); }
  P.intro = P.intro || "Thank you for the opportunity to quote this work. This proposal describes what we will do and what it costs.";
  P.scope = [...groups].map(([g, b]) => "## "+g+"\n"+b.map(x => "- "+x).join("\n")).join("\n\n");
  P.exclusions = P.exclusions || ["Permit fees unless listed", "Rock, ledge or buried debris removal", "Repairs to irrigation, utilities or other hidden items", "Work not described in this proposal"].join("\n");
}
async function scopeCore(){
  if(!aiOn()){ templateScope(); return; }
  const P = EST.proposal;
    const items = EST.lines.length ? EST.lines.map(l => "["+(l.group||"General")+"] "+l.desc+" — "+nfmt(lineQty(l), 2)+" "+lineUnit(l)+(l.note ? " ("+l.note.slice(0, 160)+")" : ""))
      : takeoffSummary().map(c => "["+c.name+"] "+c.qty+(c.notes ? " ("+c.notes+")" : ""));
    const schema = S.obj({intro:S.str, scope:S.arr(S.obj({title:S.str, bullets:S.arr(S.str)})), exclusions:S.arr(S.str), schedule:S.str, warranty:S.str});
    const r = await askAI({maxTokens:8000, schema,
      system:"You write clear, professional proposals for a contracting business to send to homeowners and property managers. Plain words a customer understands, specific quantities and materials, no prices (the proposal shows them separately), no promises the estimate doesn't support. One scope section per estimate section, 2–8 bullets each. Exclusions: the usual items not included for this kind of work (e.g. permits if not listed, rock removal, irrigation repairs, utility relocation). Keep the intro to 2 sentences.",
      content:[{type:"text", text:"Company: "+(company().name || "the contractor")+"\nCustomer: "+(EST.job.client.name || "the customer")+"\nProject: "+[(typeof projectName!=="undefined" && projectName) || "", EST.job.address, EST.job.city, EST.job.state].filter(Boolean).join(", ")+
        "\nEstimate lines:\n"+items.join("\n")+"\n\nWrite the proposal text."}]});
    const d = parseJSON(r.text);
    P.intro = String(d.intro||""); P.scope = (d.scope||[]).map(s => "## "+s.title+"\n"+(s.bullets||[]).map(b => "- "+b).join("\n")).join("\n\n");
    P.exclusions = (d.exclusions||[]).join("\n"); if(d.schedule) P.schedule = String(d.schedule); if(d.warranty) P.warranty = String(d.warranty);
}
function confirmReplace(){ return window.confirm("Replace the introduction, scope, exclusions, schedule and warranty you've written with the AI's version?"); }

// ======================= buttons =======================
function wire(){
  const ai = $("tbAI"), est = $("tbEst");
  if(ai) ai.onclick = openAi;
  if(!aiOffered()){ if(ai) ai.hidden = true; if($("pmAI")) $("pmAI").hidden = true; }
  if(est) est.onclick = () => openPanel();
  if($("pmAI")) $("pmAI").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openAi(); });
  if($("pmEst")) $("pmEst").addEventListener("click", () => { if(typeof closePops==="function") try{ closePops(); }catch{} openPanel(); });
  window.ptEstimator = {openAi, openPanel, totals, get est(){ return EST; }};
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
