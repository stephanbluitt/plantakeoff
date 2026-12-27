// TerraTakeoff admin numbers. Uses the session from the app on this same site (sign in at /app/ with an admin account);
// the server answers only accounts marked is_admin in D1. Nothing here can change data — it only reads.
(function () {
  "use strict";
  var C = window.TT_CONFIG || {};
  var API = String(C.supabaseUrl || "").replace(/\/+$/, "");
  var main = document.getElementById("main");
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function usd(v, d) { return v == null ? "—" : "$" + (+v).toLocaleString("en-US", {minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d}); }
  function bytes(n) { n = +n || 0; return n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.round(n / 1e3) + " KB"; }
  function pct(f) { return f == null ? "—" : (f * 100).toFixed(1) + "%"; }
  function day(s) { try { return new Date(s).toLocaleString(); } catch (e) { return s; } }
  function k(label, value, extra, cls) { return '<div class="k"><div class="l">' + esc(label) + '</div><div class="v ' + (cls || "") + '">' + value + '</div>' + (extra ? '<div class="x">' + extra + '</div>' : "") + "</div>"; }
  function table(head, rows, num) {
    if (!rows.length) return '<p class="x" style="color:var(--faint)">Nothing yet.</p>';
    return "<table><thead><tr>" + head.map(function (h, i) { return '<th class="' + (num && num[i] ? "n" : "") + '">' + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (c, i) { return '<td class="' + (num && num[i] ? "n" : "") + '">' + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
  }
  var NAMES = {converted: "Trial → paid", resubscribed: "Came back", canceled: "Ended", cancel_requested: "Asked to cancel", cancel_undone: "Kept subscription", upgrade: "Upgrades", downgrade: "Downgrades", past_due: "Payment failed"};
  function token() { try { var s = JSON.parse(localStorage.getItem("tt.session") || "null"); return s && s.access_token; } catch (e) { return null; } }
  async function load() {
    var tok = token();
    if (!tok) { main.innerHTML = '<div class="msg">Sign in to the <a href="../app/">app</a> with the admin account first, then come back here.</div>'; return; }
    main.innerHTML = '<div class="msg">Loading…</div>';
    var r, j;
    try { r = await fetch(API + "/admin/stats", {headers: {Authorization: "Bearer " + tok}}); j = await r.json(); }
    catch (e) { main.innerHTML = '<div class="msg bad">Couldn\'t reach the server.</div>'; return; }
    if (!r.ok) { main.innerHTML = '<div class="msg bad">' + esc(r.status === 403 ? "This account isn't an admin." : r.status === 401 ? "Your session ended — sign in to the app again." : (j.error && j.error.message) || "Error " + r.status) + "</div>"; return; }
    draw(j.data);
  }
  function draw(d) {
    document.getElementById("when").textContent = "as of " + day(d.at);
    var subsN = d.subs.reduce(function (a, s) { return a + s.n; }, 0), canceling = d.subs.reduce(function (a, s) { return a + (s.canceling || 0); }, 0);
    var l30 = d.last30 || {}, all = d.allTime || {}, um = d.usageMonth, ua = d.usageAll;
    var h = '<div class="grid">' +
      k("Monthly recurring revenue", usd(d.mrr), subsN + " paying subscribers") +
      k("Free trials running", d.trials, d.signups30 + " sign-ups in 30 days") +
      k("Trial → paid (30 days)", l30.converted || 0, "conversion " + pct(d.conversionRate30) + " · all time " + (all.converted || 0)) +
      k("Cancellations (30 days)", (l30.canceled || 0), (l30.cancel_requested || 0) + " asked to cancel · " + canceling + " ending now", (l30.canceled ? "warn" : "")) +
      k("Upgrades / downgrades (30 d)", (l30.upgrade || 0) + " / " + (l30.downgrade || 0), "payment problems now: " + d.pastDue, d.pastDue ? "warn" : "") +
      k("AI comparisons this month", um.comparisons, ua.comparisons + " all time") +
      k("Document credits this month", (+um.credits).toLocaleString("en-US"), (+ua.credits).toLocaleString("en-US") + " all time · " + um.reuses + " free re-uses") +
      k("AI cost this month", usd(um.costUsd, um.costUsd < 1 ? 4 : 2), usd(ua.costUsd, 2) + " all time" + (d.mrr ? " · " + pct(um.costUsd / d.mrr) + " of MRR" : "")) +
      k("Storage", bytes(d.storage.planBytes + d.storage.quoteBytes), bytes(d.storage.planBytes) + " plans (" + d.storage.projects + " projects) · " + bytes(d.storage.quoteBytes) + " quotes (" + d.storage.quoteDocs + ")") +
      k("Failed document jobs", d.failed.length, d.stuck ? d.stuck + " stuck processing" : "none stuck", d.failed.length ? "warn" : "") +
      "</div>";
    h += '<div class="two"><section><h2>Subscribers by plan</h2>' + table(["Plan", "Subscribers", "Ending", "MRR"], d.subs.map(function (s) {
      var name = d.plans[s.tier] ? d.plans[s.tier].name + (s.plan === "year" ? " yearly ($" + (d.plans[s.tier].yearly || d.plans[s.tier].price * 10) + ")" : " ($" + d.plans[s.tier].price + ")") : s.tier === "legacy-year" ? "Original yearly ($499.99)" : "Original monthly ($49.99)";
      return [esc(name), s.n, s.canceling || 0, usd(s.mrr)];
    }), [0, 1, 1, 1]) + "</section>";
    h += "<section><h2>Subscription changes, last 30 days</h2>" + table(["Change", "Count", "All time"], Object.keys(NAMES).map(function (key) { return [esc(NAMES[key]), l30[key] || 0, all[key] || 0]; }), [0, 1, 1]) + "</section></div>";
    h += "<section><h2>Customer usage this month</h2>" + table(["Account", "Plan", "Credits", "Comparisons", "AI cost"], d.topOrgs.map(function (o) {
      return [esc(o.email || o.org_id), esc(o.tier), o.credits, o.comparisons, usd(o.costUsd, 4)];
    }), [0, 0, 1, 1, 1]) + "</section>";
    h += "<section><h2>Failed document processing</h2>" + table(["When", "Account", "File", "Error"], d.failed.map(function (f) {
      return [esc(day(f.updated_at)), esc(f.email || ""), esc(f.name) + " (" + esc(f.kind) + ")", '<span class="bad">' + esc(f.error || "") + "</span>"];
    })) + "</section>";
    h += "<section><h2>Recent subscription activity</h2>" + table(["When", "Account", "Change", "Plan", "Status"], d.recent.map(function (e) {
      return [esc(day(e.created_at)), esc(e.email || ""), esc(NAMES[e.type] || e.type), esc((e.tier_from || "original") + " → " + (e.tier_to || "original")), esc(e.status_from + " → " + e.status_to)];
    })) + "</section>";
    h += '<p style="color:var(--faint); font-size:12px">MRR counts active and past-due subscriptions at list price (yearly plans as 1/12 of the year). AI cost is estimated from the tokens Workers AI reports, at the model\'s list price.</p>';
    main.innerHTML = h;
  }
  document.getElementById("reload").addEventListener("click", load);
  load();
})();
