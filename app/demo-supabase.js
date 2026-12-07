// DEMO ONLY. A stand-in for Supabase that keeps sample data in this browser (localStorage).
// Used by the /demo pages so the dashboard and portal can be tried without a real account.
// Nothing here talks to the real database.
(function () {
  "use strict";
  var KEY = "msp-demo-db-v2", SKEY = "msp-demo-session";
  function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); }
  function iso(daysAgo, h) { var d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h || 12, 0, 0, 0); return d.toISOString(); }
  function day(daysAgo) { return iso(daysAgo).slice(0, 10); }

  function seed() {
    var c1 = "demo-client-jamie", c2 = "demo-client-alex", db = { clients: [], workouts: [], workout_sets: [], routines: [], nutrition_targets: [], nutrition_logs: [], goals: [], form_videos: [], applications: [], messages: [], client_profiles: [], rig_demos: [], health_days: [] };
    db.clients.push({ id: c1, email: "client@demo.com", full_name: "Jamie Cruz (sample)", active: true, user_id: "client@demo.com", created_at: iso(40) });
    db.clients.push({ id: c2, email: "alex@demo.com", full_name: "Alex Morgan (sample)", active: true, user_id: null, created_at: iso(10) });
    [[28, 115, 155], [21, 125, 165], [14, 130, 175], [7, 135, 180], [2, 140, 185]].forEach(function (r, i) {
      var w = { id: uuid(), client_id: c1, performed_on: day(r[0]), title: i % 2 ? "Upper body" : "Lower body", notes: i === 4 ? "Best squat yet. Bar speed stayed fast on the last set." : null, created_at: iso(r[0]) };
      db.workouts.push(w);
      [["Back squat", r[2], 6], ["Back squat", r[2], 6], ["Romanian deadlift", r[1], 8], ["Bench press", r[1], 8], ["Barbell curl", 50 + i * 5, 10]].forEach(function (x, k) {
        db.workout_sets.push({ id: uuid(), workout_id: w.id, position: k, exercise: x[0], reps: x[2], weight: x[1], unit: "lb", rpe: k < 2 ? 7.5 : null });
      });
    });
    db.routines.push({ id: uuid(), client_id: c1, name: "Upper A (on your own)", body: "#routine v1\n{\"items\": [{\"name\": \"Incline dumbbell press\", \"sets\": 3, \"reps\": \"8-10\", \"load\": \"45 lb\", \"rest\": 90, \"note\": \"Elbows about 45° from the body\"}, {\"name\": \"Chest-supported row\", \"sets\": 3, \"reps\": \"10-12\", \"load\": \"40 lb\", \"rest\": 90, \"note\": \"Pause one second at the top\"}, {\"name\": \"Lateral raise\", \"sets\": 3, \"reps\": \"12-15\", \"load\": \"15 lb\", \"rest\": 60, \"note\": \"\"}, {\"name\": \"Cable curl\", \"sets\": 2, \"reps\": \"10-12\", \"load\": \"30 lb\", \"rest\": 60, \"note\": \"\"}], \"notes\": \"Do this on the days you train on your own. When every set hits the top of the range, go up 5 lb next time.\"}", position: 0, updated_at: iso(5) });
    db.nutrition_targets.push({ client_id: c1, calories: 2700, protein_g: 180, carbs_g: 300, fat_g: 80, notes: "Protein at every meal. Carbs around training.", updated_at: iso(20) });
    [[6, 2600, 175, 168.2], [5, 2750, 185, 168.6], [3, 2650, 170, 169.0], [1, 2700, 182, 169.4]].forEach(function (n) {
      db.nutrition_logs.push({ id: uuid(), client_id: c1, logged_on: day(n[0]), calories: n[1], protein_g: n[2], bodyweight: n[3], bw_unit: "lb", notes: null, created_at: iso(n[0]) });
    });
    db.goals.push({ id: uuid(), client_id: c1, title: "Squat 225 for 5", start_value: 155, current_value: 185, target_value: 225, unit: "lb", due_on: day(-60), status: "active", updated_at: iso(2) });
    db.goals.push({ id: uuid(), client_id: c1, title: "Bodyweight to 175", start_value: 165, current_value: 169.4, target_value: 175, unit: "lb", due_on: day(-90), status: "active", updated_at: iso(1) });
    addProfileSamples(db);
    addLeadSamples(db);
    addHealthSamples(db);
    db.messages.push({ id: uuid(), client_id: c1, sender: "coach", body: "Great session today. Remember: 3 seconds on the way down.", created_at: iso(2, 18), read_at: iso(2, 19) });
    db.messages.push({ id: uuid(), client_id: c1, sender: "client", body: "Thanks! Can we move Thursday to Friday morning?", created_at: iso(0, 9), read_at: null });
    db.applications.push({ id: uuid(), created_at: iso(1), full_name: "Taylor Reed (sample)", email: "taylor@demo.com", focus: ["Build muscle & size", "Wider shoulders & V-taper"], goal: "Naturally thin, want to add 15 lb of muscle.", experience: "Some experience, on and off", plan: "Transformation", timezone: "America/New_York", call_times: ["Evenings"], status: "new", coach_notes: null });
    return db;
  }

  // Client details (added in 1.22; older demo data in this browser gets them once).
  function addProfileSamples(db) {
    var c1 = "demo-client-jamie";
    db.client_profiles = db.client_profiles || [];
    db.client_profiles.push({ client_id: c1, height_cm: 177.8, birth_date: "1994-06-18", sex: null, dominant_side: "right", experience: "intermediate",
      injuries: "Left shoulder: old AC joint sprain (2022). No pain now; warm up well before overhead pressing.", units: "imperial", updated_at: iso(3) });
    return db;
  }

  // Free analysis leads from /rig/try, for the coach's leads list (added in 1.22, same as above).
  // Alex asked for one before becoming a client, so the list shows a lead who joined.
  function addLeadSamples(db) {
    db.rig_demos = (db.rig_demos || []).concat([
      { id: uuid(), email: "sam.lee@demo.com", created_at: iso(0, 9), used_at: iso(0, 10), exercise: "Horizontal pull" },
      { id: uuid(), email: "priya@demo.com", created_at: iso(1, 19), used_at: null, exercise: null },
      { id: uuid(), email: "chris.b@demo.com", created_at: iso(3, 13), used_at: iso(3, 14), exercise: "Squat" },
      { id: uuid(), email: "alex@demo.com", created_at: iso(12, 18), used_at: iso(12, 19), exercise: "Hinge" },
    ]);
    return db;
  }

  // Four weeks of health days for Jamie, as an Apple Health import leaves them (added in 1.27, same as above).
  // The numbers follow a fixed pattern, so the demo looks the same every time.
  function addHealthSamples(db) {
    db.health_days = db.health_days || [];
    for (var i = 28; i >= 1; i--) {
      var w = (i * 7) % 13;
      db.health_days.push({ client_id: "demo-client-jamie", day: day(i), steps: 6400 + w * 410 + (i % 7 === 2 ? 3200 : 0), sleep_hours: Math.round((6.4 + (w % 7) * 0.27) * 100) / 100,
        resting_hr: 55 + (w % 5), active_kcal: 360 + w * 22, source: "apple", updated_at: iso(0) });
    }
    return db;
  }

  function load() {
    try { var x = JSON.parse(localStorage.getItem(KEY) || "null"); if (x && x.clients) {
      var older = !x.client_profiles || !x.rig_demos || !x.health_days;
      // the single-arm left/right sample sets were removed in 1.23, the sample curl in 1.26
      if (x.form_videos) { var n = x.form_videos.length; x.form_videos = x.form_videos.filter(function (v) { return !/demo-single-(left|right)-|\/demo-curl\.mp4$/.test(v.storage_path || ""); }); if (x.form_videos.length !== n) older = true; }
      if (!x.client_profiles) addProfileSamples(x);
      if (!x.rig_demos) addLeadSamples(x);
      if (!x.health_days) addHealthSamples(x);
      // the curl, back squat and RDL lead samples were renamed to the 7 movements in 1.26
      var ren = { "Biceps curl": "Horizontal pull", "Back squat": "Squat", "Romanian deadlift": "Hinge" };
      (x.rig_demos || []).forEach(function (r) { if (ren[r.exercise]) { r.exercise = ren[r.exercise]; older = true; } });
      if (older) save(x);
      return x;
    } } catch (e) {}
    var d = seed(); save(d);
    try { localStorage.setItem("msp-coach-client", JSON.stringify("demo-client-jamie")); localStorage.setItem("msp-coach-tab", JSON.stringify("history")); } catch (e) {}
    return d;
  }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
  var db = load(), files = {};
  function session() { try { return JSON.parse(sessionStorage.getItem(SKEY) || "null"); } catch (e) { return null; } }
  function setSession(s) { try { if (s) sessionStorage.setItem(SKEY, JSON.stringify(s)); else sessionStorage.removeItem(SKEY); } catch (e) {} }
  function role() { var s = session(); return s && /^coach@/.test(s.user.email) ? "coach" : "client"; }

  function Q(t) { this.t = t; this.f = []; this.op = "select"; this.sel = "*"; }
  Q.prototype.select = function (x) { if (this.op === "select") this.sel = x || "*"; return this; };
  Q.prototype.insert = function (p) { this.op = "insert"; this.payload = p; return this; };
  Q.prototype.upsert = function (p) { this.op = "upsert"; this.payload = p; return this; };
  Q.prototype.update = function (p) { this.op = "update"; this.payload = p; return this; };
  Q.prototype.delete = function () { this.op = "delete"; return this; };
  ["eq", "is", "gt", "gte", "lte", "in"].forEach(function (k) { Q.prototype[k] = function (a, b) { this.f.push([a, b, k]); return this; }; });
  Q.prototype.order = function (k, o) { this.o = [k, !(o && o.ascending === false)]; return this; };
  Q.prototype.limit = function (n) { this.lim = n; return this; };
  Q.prototype.single = function () { this.one = true; return this; };
  Q.prototype.maybeSingle = function () { this.maybe = true; return this; };
  Q.prototype.then = function (res) { try { res(this.run()); } catch (e) { res({ data: null, error: { message: e.message } }); } };
  Q.prototype.run = function () {
    db = load(); db[this.t] = db[this.t] || [];
    var rows = db[this.t], f = this.f, self = this;
    var match = function (r) { return f.every(function (x) { var v = r[x[0]];
      if (x[2] === "is") return (v == null) === (x[1] == null); if (x[2] === "gt") return v > x[1]; if (x[2] === "gte") return v >= x[1]; if (x[2] === "lte") return v <= x[1]; if (x[2] === "in") return x[1].indexOf(v) >= 0; return String(v) === String(x[1]); }); };
    // a demo client only sees their own records
    var scope = function (r) {
      if (role() === "coach") return true;
      var me = db.clients.find(function (c) { return c.user_id === session().user.email; });
      if (!me) return false;
      if (self.t === "clients") return r.id === me.id;
      if (self.t === "workout_sets") return db.workouts.some(function (w) { return w.id === r.workout_id && w.client_id === me.id; });
      if (self.t === "habit_checks") return (db.habits || []).some(function (x) { return x.id === r.habit_id && x.client_id === me.id; });
      if (self.t === "applications" || self.t === "rig_demos") return false;
      return r.client_id === me.id;
    };
    var now = new Date().toISOString();
    if (this.op === "insert" || this.op === "upsert") {
      var list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(function (p) {
        return Object.assign({ id: uuid(), created_at: now, updated_at: now }, self.t === "goals" ? { status: "active" } : {}, self.t === "clients" ? { active: true } : {}, p);
      });
      if (this.t === "clients" && list.some(function (n) { return rows.some(function (r) { return r.email === n.email; }); })) throw new Error("duplicate key value violates unique constraint");
      var pk = this.t === "nutrition_targets" || this.t === "client_profiles" ? "client_id" : "id";
      // health days are one row per client per day
      var same = this.t === "health_days" ? function (r, n) { return r.client_id === n.client_id && r.day === n.day; } : function (r, n) { return r[pk] === n[pk]; };
      list.forEach(function (n) { var i = rows.findIndex(function (r) { return same(r, n); }); if (i >= 0) rows[i] = Object.assign(rows[i], n); else rows.push(n); });
      save(db); return { data: this.one ? list[0] : list, error: null };
    }
    if (this.op === "update") { var p = this.payload; rows.filter(match).filter(scope).forEach(function (r) { Object.assign(r, p); }); save(db); return { data: null, error: null }; }
    if (this.op === "delete") {
      db[this.t] = rows.filter(function (r) { return !(match(r) && scope(r)); });
      if (this.t === "workouts") db.workout_sets = db.workout_sets.filter(function (s) { return db.workouts.some(function (w) { return w.id === s.workout_id; }); });
      save(db); return { data: null, error: null };
    }
    var out = rows.filter(match).filter(scope).map(function (r) { return Object.assign({}, r); });
    if (/habit_checks/.test(this.sel)) out.forEach(function (x) { x.habit_checks = (db.habit_checks || []).filter(function (c) { return c.habit_id === x.id; }); });
    if (/workout_sets/.test(this.sel)) out.forEach(function (w) { w.workout_sets = db.workout_sets.filter(function (s) { return s.workout_id === w.id; }); });
    if (this.o) { var k = this.o[0], asc = this.o[1]; out.sort(function (a, b) { return (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1); }); }
    if (this.lim) out = out.slice(0, this.lim);
    if (this.one) return { data: out[0] || null, error: out[0] ? null : { message: "Not found" } };
    if (this.maybe) return { data: out[0] || null, error: null };
    return { data: out, error: null };
  };

  var client = {
    from: function (t) { return new Q(t); },
    rpc: function (name) {
      var s = session(); if (!s) return Promise.resolve({ data: null, error: null });
      if (name === "is_coach") return Promise.resolve({ data: role() === "coach", error: null });
      var c = load().clients.find(function (x) { return x.email === s.user.email; });
      if (c && !c.user_id) { db = load(); db.clients.forEach(function (x) { if (x.id === c.id) x.user_id = s.user.email; }); save(db); }
      return Promise.resolve({ data: c ? c.id : null, error: null });
    },
    channel: function () {
      var cbs = [], ch = { on: function (a, b, cb) { cbs.push(cb); return ch; }, subscribe: function () {
        var known = {}; (load().messages || []).forEach(function (m) { known[m.id] = 1; });
        window.addEventListener("storage", function (e) { if (e.key !== KEY) return; (load().messages || []).forEach(function (m) { if (!known[m.id]) { known[m.id] = 1; cbs.forEach(function (cb) { cb({ new: m }); }); } }); });
        return ch; } };
      return ch;
    },
    removeChannel: function () {},
    auth: {
      getSession: function () { return Promise.resolve({ data: { session: session() } }); },
      signInWithPassword: function (o) { if (!o.email || !o.password) return Promise.resolve({ data: {}, error: { message: "Invalid login credentials" } }); var s = { user: { email: o.email, id: o.email }, aal: "aal1" }; setSession(s); return Promise.resolve({ data: { session: s }, error: null }); },
      signUp: function () { return Promise.resolve({ data: { session: null, user: { identities: [{}] } }, error: null }); },
      resetPasswordForEmail: function () { return Promise.resolve({ data: {}, error: null }); },
      updateUser: function () { return Promise.resolve({ data: {}, error: null }); },
      signInWithOAuth: function () { return Promise.resolve({ data: {}, error: { message: "Google isn't available in the demo." } }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      signOut: function () { setSession(null); return Promise.resolve({}); },
      mfa: {
        getAuthenticatorAssuranceLevel: function () { var s = session(); return Promise.resolve({ data: { currentLevel: s ? s.aal : null, nextLevel: "aal2" }, error: null }); },
        listFactors: function () { var f = [{ id: "demo-factor", status: "verified" }]; return Promise.resolve({ data: { totp: f, all: f }, error: null }); },
        enroll: function () { return Promise.resolve({ data: null, error: { message: "Not needed in the demo." } }); },
        challengeAndVerify: function (o) { if (o.code !== "123456") return Promise.resolve({ data: null, error: { message: "Invalid code" } }); var s = session(); s.aal = "aal2"; setSession(s); return Promise.resolve({ data: {}, error: null }); },
      },
    },
    storage: { from: function () { return {
      upload: function (path, f) { files[path] = URL.createObjectURL(f); return Promise.resolve({ data: { path: path }, error: null }); },
      createSignedUrl: function (path) { return Promise.resolve(files[path] ? { data: { signedUrl: files[path] }, error: null } : { data: null, error: { message: "This demo only keeps a video until you reload the page. Upload it again to see it." } }); },
      remove: function () { return Promise.resolve({ data: [], error: null }); },
    }; } },
  };

  window.supabase = { createClient: function () { return client; } };
  window.MSP_CONFIG = { url: "https://demo.invalid", anonKey: "demo" };
  window.MSP_BASE = "/demo";
  // No banner: the code box itself says the demo code.
  function hint() { document.querySelectorAll('input[autocomplete="one-time-code"]').forEach(function (i) { if (i.placeholder !== "Demo code: 123456") i.placeholder = "Demo code: 123456"; }); }
  document.addEventListener("DOMContentLoaded", function () { hint(); new MutationObserver(hint).observe(document.body, { childList: true, subtree: true }); });
  window.MSPDemoReset = function () { try { localStorage.removeItem(KEY); localStorage.removeItem("msp-coach-client"); localStorage.removeItem("msp-coach-tab"); localStorage.removeItem("msp-client-tab"); } catch (e) {} setSession(null); location.href = "/demo/"; };
})();
