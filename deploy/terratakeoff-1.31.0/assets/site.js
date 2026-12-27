/* TerraTakeoff website: fills in prices and business details from config.js, remembers the language,
   and runs the example plan in the hero (drag a lawn corner and the square footage updates). */
(function(){
  "use strict";
  var C = window.TT_CONFIG || {};
  var ES = (document.documentElement.lang || "").indexOf("es")===0;
  function each(sel, fn){ Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  function placeholder(v){ return !v || /YOUR[-_ ]|xxxx|\.\.\./i.test(String(v)); }

  // ---- settings from config.js ----
  if(C.priceMonthly) each("[data-price-m]", function(el){ el.textContent = C.priceMonthly; });
  if(C.priceYearly) each("[data-price-y]", function(el){ el.textContent = C.priceYearly; });
  if(C.trialDays) each("[data-trial]", function(el){ el.textContent = C.trialDays; });
  if(C.trialProjects) each("[data-trial-p]", function(el){ el.textContent = C.trialProjects; });
  if(C.trialMeasurements) each("[data-trial-m]", function(el){ el.textContent = C.trialMeasurements; });
  var num = function(s){ var m = String(s||"").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? +m[0] : 0; };
  var pm = num(C.priceMonthly || "$49.99"), py = num(C.priceYearly || "$499.99");
  var free = pm>0 && py>0 ? Math.round((12*pm - py)/pm) : 0;
  each("[data-save]", function(el){
    if(free>=1) el.textContent = ES ? (free===1 ? "1 mes gratis" : free+" meses gratis") : (free===1 ? "1 month free" : free+" months free");
    else el.style.display = "none";
  });
  each("[data-co]", function(el){
    if(placeholder(C.company)){ el.textContent = ES ? "[nombre de tu negocio — ponlo en config.js]" : "[your business name — set it in config.js]"; el.classList.add("unset"); }
    else el.textContent = C.company;
  });
  each("[data-state]", function(el){ if(C.companyState) el.textContent = C.companyState; });
  each("[data-email]", function(el){
    if(placeholder(C.supportEmail)){ el.textContent = ES ? "[correo de soporte — ponlo en config.js]" : "[support email — set it in config.js]"; el.classList.add("unset"); return; }
    el.textContent = C.supportEmail;
    if(el.tagName==="A") el.href = "mailto:"+C.supportEmail;
  });
  each("[data-social]", function(a){
    var u = C[a.getAttribute("data-social")];
    if(u && /^https:\/\//.test(u)){ a.href = u; a.hidden = false; a.target = "_blank"; a.rel = "noopener"; }
  });
  each("[data-year]", function(el){ el.textContent = new Date().getFullYear(); });

  // ---- language choice (shared with the app) ----
  each("[data-setlang]", function(a){
    a.addEventListener("click", function(){ try{ localStorage.setItem("tt_lang", a.getAttribute("data-setlang")); }catch(e){} });
  });

  // ---- the example plan ----
  var svg = document.getElementById("plan");
  if(!svg) return;
  var SF = 0.04;            // 1 drawing unit = 0.2 ft, so 1 unit² = 0.04 SF
  var LOT = {x0:28, x1:458, y0:232, y1:372};   // where lawn corners can go
  var lawn = document.getElementById("lawn");
  var verts = Array.prototype.slice.call(document.querySelectorAll("#lawnV .vtx"));
  var pts = verts.map(function(g){ return {x:+g.getAttribute("data-x"), y:+g.getAttribute("data-y")}; });
  var chip = document.getElementById("lawnChip"), chipBox = chip.querySelector("rect"), chipTxt = chip.querySelector("text");
  var out = document.getElementById("tvLawn"), live = document.getElementById("lawnLive"), cell = document.getElementById("tbLawn");
  var nf = new Intl.NumberFormat("en-US", {maximumFractionDigits:0});
  var label = chipTxt.getAttribute("data-label");

  function area(p){ var s = 0; for(var i=0; i<p.length; i++){ var a = p[i], b = p[(i+1)%p.length]; s += a.x*b.y - b.x*a.y; } return Math.abs(s)/2; }
  function cross(a, b, c, d){   // do segments ab and cd cross?
    function o(p, q, r){ return (q.x-p.x)*(r.y-p.y) - (q.y-p.y)*(r.x-p.x); }
    return o(a,b,c)*o(a,b,d) < 0 && o(c,d,a)*o(c,d,b) < 0;
  }
  function simple(p){
    var n = p.length;
    for(var i=0; i<n; i++) for(var j=i+1; j<n; j++){
      if(j===i+1 || (i===0 && j===n-1)) continue;
      if(cross(p[i], p[(i+1)%n], p[j], p[(j+1)%n])) return false;
    }
    return true;
  }
  function sfText(){ return nf.format(Math.round(area(pts)*SF)); }
  function draw(){
    lawn.setAttribute("points", pts.map(function(p){ return p.x+","+p.y; }).join(" "));
    verts.forEach(function(g, i){ g.setAttribute("transform", "translate("+pts[i].x+" "+pts[i].y+")"); });
    var v = sfText();
    chipTxt.textContent = label+" — "+v+" SF";
    out.textContent = v;
    var cx = 0, cy = 0; pts.forEach(function(p){ cx += p.x; cy += p.y; }); cx /= pts.length; cy /= pts.length;
    var w = chipTxt.getComputedTextLength ? chipTxt.getComputedTextLength() + 20 : 150;
    chipBox.setAttribute("width", w); chipBox.setAttribute("x", cx - w/2); chipBox.setAttribute("y", cy - 13);
    chipTxt.setAttribute("x", cx); chipTxt.setAttribute("y", cy + 4.5);
  }
  function announce(){ live.textContent = label+": "+sfText()+" SF"; }
  function moveTo(i, x, y){
    x = Math.max(LOT.x0, Math.min(LOT.x1, x)); y = Math.max(LOT.y0, Math.min(LOT.y1, y));
    var keep = pts[i]; pts[i] = {x:Math.round(x), y:Math.round(y)};
    if(!simple(pts)){ pts[i] = keep; return; }   // never let the outline cross itself
    draw();
  }
  function toSvg(e){
    var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  verts.forEach(function(g, i){
    g.addEventListener("pointerdown", function(e){
      e.preventDefault(); g.setPointerCapture(e.pointerId); g.focus({preventScroll:true});
      cell.classList.add("hot");
      function mv(ev){ var p = toSvg(ev); moveTo(i, p.x, p.y); }
      function up(){ g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up); cell.classList.remove("hot"); announce(); }
      g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
    });
    g.addEventListener("keydown", function(e){
      var d = e.shiftKey ? 12 : 4, k = e.key;
      var dx = k==="ArrowLeft" ? -d : k==="ArrowRight" ? d : 0, dy = k==="ArrowUp" ? -d : k==="ArrowDown" ? d : 0;
      if(!dx && !dy) return;
      e.preventDefault(); moveTo(i, pts[i].x+dx, pts[i].y+dy);
    });
    g.addEventListener("keyup", function(e){ if(/^Arrow/.test(e.key)) announce(); });
  });
  draw();

  // one moment on load: the lawn gets measured, corner by corner
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(still || !lawn.animate) return;
  var per = 0; for(var i=0; i<pts.length; i++){ var a = pts[i], b = pts[(i+1)%pts.length]; per += Math.hypot(b.x-a.x, b.y-a.y); }
  lawn.style.strokeDasharray = per; lawn.style.strokeDashoffset = per; lawn.style.fillOpacity = 0; chip.style.opacity = 0;
  verts.forEach(function(g){ g.style.opacity = 0; });
  var T = 1100, D = 350;
  function play(el, frames, opt, reset){   // run once, then hand control back to the plain attributes
    var an = el.animate(frames, Object.assign({fill:"forwards"}, opt));
    an.onfinish = function(){ reset(); an.cancel(); };
  }
  play(lawn, [{strokeDashoffset:per}, {strokeDashoffset:0}], {duration:T, delay:D, easing:"cubic-bezier(.45,.05,.3,1)"},
    function(){ lawn.style.strokeDasharray = ""; lawn.style.strokeDashoffset = ""; });
  verts.forEach(function(g, i){
    play(g, [{opacity:0}, {opacity:1}], {duration:220, delay:D + i*T/verts.length, easing:"ease-out"}, function(){ g.style.opacity = ""; });
  });
  play(lawn, [{fillOpacity:0}, {fillOpacity:.22}], {duration:420, delay:D+T}, function(){ lawn.style.fillOpacity = ""; });
  play(chip, [{opacity:0}, {opacity:1}], {duration:300, delay:D+T+200}, function(){ chip.style.opacity = ""; });
})();

// ---- the satellite measuring demo: types the address, zooms in, measures the yard; then the lawn corners can be dragged ----
(function(){
  "use strict";
  var svg = document.getElementById("mapDemo");
  if(!svg) return;
  var SF = 0.04, FT = 0.2;   // 1 drawing unit = 0.2 ft
  var LOT = {x0:64, x1:536, y0:38, y1:200};
  var lawn = document.getElementById("mdLawn");
  var verts = Array.prototype.slice.call(svg.querySelectorAll("#mdLawnV .vtx"));
  var pts = verts.map(function(g){ return {x:+g.getAttribute("data-x"), y:+g.getAttribute("data-y")}; });
  var chip = document.getElementById("mdLawnChip"), chipBox = chip.querySelector("rect"), chipTxt = chip.querySelector("text");
  var tvLawn = document.getElementById("mdTvLawn"), tvSod = document.getElementById("mdTvSod");
  var cell = document.getElementById("mdTbLawn"), live = document.getElementById("mdLive");
  var nf = new Intl.NumberFormat("en-US", {maximumFractionDigits:0});
  var label = chipTxt.getAttribute("data-label");

  function area(p){ var s = 0; for(var i=0; i<p.length; i++){ var a = p[i], b = p[(i+1)%p.length]; s += a.x*b.y - b.x*a.y; } return Math.abs(s)/2; }
  function cross(a, b, c, d){
    function o(p, q, r){ return (q.x-p.x)*(r.y-p.y) - (q.y-p.y)*(r.x-p.x); }
    return o(a,b,c)*o(a,b,d) < 0 && o(c,d,a)*o(c,d,b) < 0;
  }
  function simple(p){
    var n = p.length;
    for(var i=0; i<n; i++) for(var j=i+1; j<n; j++){
      if(j===i+1 || (i===0 && j===n-1)) continue;
      if(cross(p[i], p[(i+1)%n], p[j], p[(j+1)%n])) return false;
    }
    return true;
  }
  function sf(){ return Math.round(area(pts)*SF); }
  function fitChip(g, cx, cy){   // size a label chip to its text and center it
    var r = g.querySelector("rect"), t = g.querySelector("text");
    var w = t.getComputedTextLength ? t.getComputedTextLength() + 20 : 150;
    r.setAttribute("width", w); r.setAttribute("x", cx - w/2); r.setAttribute("y", cy - 13);
    t.setAttribute("x", cx); t.setAttribute("y", cy + 4.5);
  }
  function draw(){
    lawn.setAttribute("points", pts.map(function(p){ return p.x+","+p.y; }).join(" "));
    verts.forEach(function(g, i){ g.setAttribute("transform", "translate("+pts[i].x+" "+pts[i].y+")"); });
    var v = sf();
    chipTxt.textContent = label+" — "+nf.format(v)+" SF";
    tvLawn.textContent = nf.format(v);
    tvSod.textContent = nf.format(Math.ceil(v*1.05));
    var cx = 0, cy = 0; pts.forEach(function(p){ cx += p.x; cy += p.y; }); cx /= pts.length; cy /= pts.length;
    fitChip(chip, cx, cy);
  }
  function announce(){ live.textContent = label+": "+nf.format(sf())+" SF"; }
  function moveTo(i, x, y){
    x = Math.max(LOT.x0, Math.min(LOT.x1, x)); y = Math.max(LOT.y0, Math.min(LOT.y1, y));
    var keep = pts[i]; pts[i] = {x:Math.round(x), y:Math.round(y)};
    if(!simple(pts)){ pts[i] = keep; return; }
    draw();
  }
  function toSvg(e){
    var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  verts.forEach(function(g, i){
    g.addEventListener("pointerdown", function(e){
      e.preventDefault(); g.setPointerCapture(e.pointerId); g.focus({preventScroll:true});
      cell.classList.add("hot");
      function mv(ev){ var p = toSvg(ev); moveTo(i, p.x, p.y); }
      function up(){ g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up); cell.classList.remove("hot"); announce(); }
      g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
    });
    g.addEventListener("keydown", function(e){
      var d = e.shiftKey ? 12 : 4, k = e.key;
      var dx = k==="ArrowLeft" ? -d : k==="ArrowRight" ? d : 0, dy = k==="ArrowUp" ? -d : k==="ArrowDown" ? d : 0;
      if(!dx && !dy) return;
      e.preventDefault(); moveTo(i, pts[i].x+dx, pts[i].y+dy);
    });
    g.addEventListener("keyup", function(e){ if(/^Arrow/.test(e.key)) announce(); });
  });
  // the fence and tree labels: fence length from its points, tree chip under the front-yard tree
  var fence = document.getElementById("mdFence"), fp = fence.getAttribute("points").trim().split(/\s+/).map(function(s){ var a = s.split(","); return {x:+a[0], y:+a[1]}; });
  var flen = 0; for(var k=1; k<fp.length; k++) flen += Math.hypot(fp[k].x-fp[k-1].x, fp[k].y-fp[k-1].y);
  var fchip = document.getElementById("mdFenceChip"), ftxt = fchip.querySelector("text");
  ftxt.textContent = ftxt.textContent.replace(/\d[\d,]*/, nf.format(Math.round(flen*FT)));
  fitChip(fchip, 420, 29);
  fitChip(document.getElementById("mdTreeChip"), 112, 370);
  draw();

  // ---- the moment it scrolls into view ----
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(still || !lawn.animate || !window.IntersectionObserver) return;
  var scene = document.getElementById("mdScene"), pin = document.getElementById("mdPin");
  var addr = document.getElementById("mdAddr"), caret = document.getElementById("mdCaret"), full = addr.textContent;
  var fenceDots = document.getElementById("mdFenceDots"), treeChip = document.getElementById("mdTreeChip");
  var marks = Array.prototype.slice.call(svg.querySelectorAll(".mdTreeMark"));
  var counts = Array.prototype.slice.call(svg.parentNode.querySelectorAll(".tblock .tv span"));
  var per = 0; for(var i=0; i<pts.length; i++){ var a = pts[i], b = pts[(i+1)%pts.length]; per += Math.hypot(b.x-a.x, b.y-a.y); }
  var hidden = [chip, fchip, treeChip, fenceDots, pin].concat(verts, marks);
  // start state: empty search box, no measurements
  addr.textContent = "";
  hidden.forEach(function(el){ el.style.opacity = 0; });
  lawn.style.strokeDasharray = per; lawn.style.strokeDashoffset = per; lawn.style.fillOpacity = 0;
  fence.style.strokeDasharray = flen; fence.style.strokeDashoffset = flen;
  counts.forEach(function(s){ s.setAttribute("data-final", s.textContent); s.textContent = "0"; });

  function play(el, frames, opt, reset){
    var an = el.animate(frames, Object.assign({fill:"forwards"}, opt));
    an.onfinish = function(){ if(reset) reset(); an.cancel(); };
    return an;
  }
  function show(el, delay, dur){ play(el, [{opacity:0}, {opacity:1}], {duration:dur||260, delay:delay, easing:"ease-out"}, function(){ el.style.opacity = ""; }); }
  function countUp(s, delay){
    var end = +String(s.getAttribute("data-final")).replace(/,/g, "");
    setTimeout(function(){
      var t0 = performance.now();
      (function step(now){
        var f = Math.min(1, (now - t0)/700), e = 1 - Math.pow(1-f, 3);
        s.textContent = nf.format(Math.round(end*e));
        if(f < 1) requestAnimationFrame(step); else s.textContent = s.getAttribute("data-final");
      })(t0);
    }, delay);
  }
  function run(){
    // 1. the address types itself into the search box
    caret.style.opacity = 1;
    var n = 0, typeMs = 55;
    var tick = setInterval(function(){
      n++; addr.textContent = full.slice(0, n);
      caret.setAttribute("x", 40 + (addr.getComputedTextLength ? addr.getComputedTextLength() + 2 : n*7));
      if(n >= full.length){ clearInterval(tick); setTimeout(function(){ caret.style.opacity = 0; }, 250); }
    }, typeMs);
    var t = full.length*typeMs + 200;
    // 2. the satellite view zooms in on the property, and the pin drops
    scene.style.transformBox = "view-box"; scene.style.transformOrigin = "295px 238px";
    play(scene, [{transform:"scale(1.9)", filter:"blur(3px)"}, {transform:"scale(1)", filter:"blur(0)"}], {duration:1100, delay:t, easing:"cubic-bezier(.3,.1,.2,1)"});
    play(pin, [{opacity:0, transform:"translate(295px, 200px)"}, {opacity:1, transform:"translate(295px, 238px)"}], {duration:420, delay:t+900, easing:"cubic-bezier(.3,1.6,.5,1)"},
      function(){ pin.style.opacity = ""; });
    t += 1500;
    // 3. measure: lawn outline, then the fence, then each tree
    var T = 1000;
    play(lawn, [{strokeDashoffset:per}, {strokeDashoffset:0}], {duration:T, delay:t, easing:"cubic-bezier(.45,.05,.3,1)"},
      function(){ lawn.style.strokeDasharray = ""; lawn.style.strokeDashoffset = ""; });
    verts.forEach(function(g, i){ show(g, t + i*T/verts.length, 200); });
    play(lawn, [{fillOpacity:0}, {fillOpacity:.28}], {duration:400, delay:t+T}, function(){ lawn.style.fillOpacity = ""; });
    show(chip, t+T+150, 300);
    countUp(counts[0], t+T+150); countUp(counts[1], t+T+250);
    t += T + 300;
    play(fence, [{strokeDashoffset:flen}, {strokeDashoffset:0}], {duration:900, delay:t, easing:"cubic-bezier(.45,.05,.3,1)"},
      function(){ fence.style.strokeDasharray = ""; fence.style.strokeDashoffset = ""; });
    show(fenceDots, t+700); show(fchip, t+900, 300); countUp(counts[2], t+900);
    t += 1100;
    marks.forEach(function(m, i){
      var xy = m.getAttribute("transform").match(/-?[\d.]+/g), tr = "translate("+xy[0]+"px, "+xy[1]+"px)";   // CSS form of the SVG attribute
      play(m, [{opacity:0, transform:tr+" scale(.2)"}, {opacity:1, transform:tr+" scale(1)"}], {duration:320, delay:t+i*180, easing:"cubic-bezier(.3,1.6,.5,1)"},
        function(){ m.style.opacity = ""; });
    });
    show(treeChip, t+marks.length*180+100, 300); countUp(counts[3], t+marks.length*180+100);
  }
  var io = new IntersectionObserver(function(entries){
    if(entries[0].isIntersecting){ io.disconnect(); setTimeout(run, 250); }
  }, {threshold:.45});
  io.observe(svg);
})();
