// TerraTakeoff 1.9.0 (1.20: + api for quotes.js) — the account and data client for the TerraTakeoff Cloudflare Worker (replaces supabase-js).
// It offers the same calls the app already makes (window.supabase.createClient → auth / from / rpc / storage),
// so the app code didn't need to change. Sessions are bearer tokens kept in this browser's localStorage.
(function () {
  "use strict";
  var KEY = "tt.session";

  function createClient(apiBase) {
    var base = String(apiBase).replace(/\/+$/, "");
    var session = null, listeners = [], ready, firstEvent = "INITIAL_SESSION";

    function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
    function save(s) { session = s; try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) {} }
    function emit(ev) { listeners.slice().forEach(function (cb) { try { cb(ev, session); } catch (e) { console.error(e); } }); }

    async function call(path, body, method) {
      var h = {"Content-Type": "application/json"};
      if (session && session.access_token) h.Authorization = "Bearer " + session.access_token;
      var r;
      try {
        r = await fetch(base + path, {method: method || "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
      } catch (e) { return {data: null, error: {message: "Failed to fetch", status: 0}}; }
      var j = {};
      try { j = await r.json(); } catch (e) {}
      if (!r.ok || j.error) {
        var err = j.error || {};
        return {data: null, count: null, error: {message: err.message || ("HTTP " + r.status), code: err.code || String(r.status), status: r.status}};
      }
      return {data: j.data === undefined ? null : j.data, count: j.count === undefined ? null : j.count, error: null};
    }
    function fromHash() {
      var h = new URLSearchParams(location.hash.replace(/^#/, ""));
      return {token: h.get("tt_token"), type: h.get("type"), err: h.get("error_description")};
    }
    function tidyUrl() {
      try { if (/tt_token=|error_description=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }

    ready = (async function () {
      var back = fromHash();
      if (back.token) {   // came back from an email link or Google
        session = {access_token: back.token};
        var r = await call("/auth/user", undefined, "GET");
        if (r.error) save(null);
        else {
          save({access_token: back.token, token_type: "bearer", user: r.data.user, kind: r.data.kind});
          firstEvent = back.type === "recovery" ? "PASSWORD_RECOVERY" : "SIGNED_IN";
        }
        setTimeout(tidyUrl, 1500);   // the app reads type / error_description from the address first
      } else {
        session = load();
        if (session) {
          var u = await call("/auth/user", undefined, "GET");
          if (u.error && (u.error.status === 401)) save(null);
          else if (u.data && u.data.user) save(Object.assign({}, session, {user: u.data.user, kind: u.data.kind}));
          // offline: keep the stored session; the app shows its own connection errors
        }
        if (back.err) setTimeout(tidyUrl, 1500);
      }
    })();

    // signed out in another tab
    window.addEventListener("storage", function (e) {
      if (e.key === KEY && !e.newValue && session) { session = null; emit("SIGNED_OUT"); }
    });

    var auth = {
      async getSession() { await ready; return {data: {session: session}, error: null}; },
      async getUser() { await ready; return {data: {user: session && session.user}, error: null}; },
      onAuthStateChange(cb) {
        listeners.push(cb);
        ready.then(function () { setTimeout(function () { cb(firstEvent, session); }, 0); });
        return {data: {subscription: {unsubscribe: function () { listeners = listeners.filter(function (x) { return x !== cb; }); }}}};
      },
      async signInWithPassword(o) {
        await ready;
        var r = await call("/auth/signin", {email: o.email, password: o.password});
        if (r.error) return {data: {}, error: r.error};
        save(r.data.session); emit("SIGNED_IN");
        return {data: {session: session, user: session.user}, error: null};
      },
      async signUp(o) {
        await ready;
        var opt = o.options || {};
        var r = await call("/auth/signup", {email: o.email, password: o.password, data: opt.data || {}, redirectTo: opt.emailRedirectTo});
        if (r.error) return {data: {}, error: r.error};
        if (r.data.session) { save(r.data.session); emit("SIGNED_IN"); }
        return {data: {user: r.data.user, session: r.data.session || null}, error: null};
      },
      async resetPasswordForEmail(email, o) {
        var r = await call("/auth/recover", {email: email, redirectTo: o && o.redirectTo});
        return {data: {}, error: r.error};
      },
      async resend(o) {
        var r = await call("/auth/resend", {email: o.email, redirectTo: o.options && o.options.emailRedirectTo});
        return {data: {}, error: r.error};
      },
      async updateUser(o) {
        await ready;
        var r = await call("/auth/update", o);
        if (r.error) return {data: {}, error: r.error};
        if (r.data.session) save(r.data.session);
        else if (session) save(Object.assign({}, session, {user: r.data.user}));
        emit("USER_UPDATED");
        return {data: {user: r.data.user}, error: null};
      },
      async signInWithOAuth(o) {
        var opt = o.options || {}, q = new URLSearchParams({redirect_to: opt.redirectTo || location.href});
        if (opt.queryParams && opt.queryParams.prompt) q.set("prompt", opt.queryParams.prompt);
        location.assign(base + "/auth/" + o.provider + "?" + q.toString());
        return {data: {}, error: null};
      },
      async signOut() {
        await ready;
        if (session) await call("/auth/signout", {});
        save(null); emit("SIGNED_OUT");
        return {error: null};
      }
    };

    function query(table) {
      var q = {table: table, op: "select", select: "*", eq: {}};
      var b = {
        select: function (cols, opt) { if (q.op === "select") { q.select = cols || "*"; if (opt && opt.head) q.head = true; if (opt && opt.count) q.count = opt.count; } return b; },
        eq: function (col, val) { q.eq[col] = val; return b; },
        order: function (col, o) { q.order = col + "." + (o && o.ascending === false ? "desc" : "asc"); return b; },
        limit: function (n) { q.limit = n; return b; },
        maybeSingle: function () { q.single = true; return b; },
        single: function () { q.single = true; return b; },
        upsert: function (v) { q.op = "upsert"; q.values = v; return b; },
        update: function (v) { q.op = "update"; q.values = v; return b; },
        delete: function () { q.op = "delete"; return b; },
        then: function (res, rej) { return ready.then(function () { return call("/db", q); }).then(res, rej); }
      };
      return b;
    }

    var noStore = {
      download: async function () { return {data: null, error: {message: "Object not found", status: 404}}; },
      upload: async function () { return {data: null, error: {message: "Plans are stored through the files service"}}; },
      list: async function () { return {data: [], error: null}; },
      remove: async function () { return {data: [], error: null}; }
    };

    return {
      auth: auth,
      from: query,
      rpc: function (name) { return ready.then(function () { return call("/rpc/" + name, {}); }); },
      storage: {from: function () { return noStore; }},
      // 1.20: for the quote comparison and team screens (quotes.js), which call /api/quotes/… and /api/org/… directly
      api: {base: base, token: function () { return session && session.access_token; }, ready: function () { return ready; }}
    };
  }

  window.supabase = {createClient: createClient};
})();
