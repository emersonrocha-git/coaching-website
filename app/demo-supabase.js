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
    var c1 = "demo-client-jamie", c2 = "demo-client-alex", db = { clients: [], workouts: [], workout_sets: [], routines: [], nutrition_targets: [], nutrition_logs: [], goals: [], form_videos: [], applications: [], messages: [], client_profiles: [], rig_demos: [] };
    db.clients.push({ id: c1, email: "client@demo.com", full_name: "Jamie Cruz (sample)", active: true, user_id: "client@demo.com", created_at: iso(40) });
    db.clients.push({ id: c2, email: "alex@demo.com", full_name: "Alex Morgan (sample)", active: true, user_id: null, created_at: iso(10) });
    [[28, 115, 155], [21, 125, 165], [14, 130, 175], [7, 135, 180], [2, 140, 185]].forEach(function (r, i) {
      var w = { id: uuid(), client_id: c1, performed_on: day(r[0]), title: i % 2 ? "Upper body" : "Lower body", notes: i === 4 ? "Best squat yet. Bar speed stayed fast on the last set." : null, created_at: iso(r[0]) };
      db.workouts.push(w);
      [["Back squat", r[2], 6], ["Back squat", r[2], 6], ["Romanian deadlift", r[1], 8], ["Bench press", r[1], 8], ["Barbell curl", 50 + i * 5, 10]].forEach(function (x, k) {
        db.workout_sets.push({ id: uuid(), workout_id: w.id, position: k, exercise: x[0], reps: x[2], weight: x[1], unit: "lb", rpe: k < 2 ? 7.5 : null });
      });
    });
    db.routines.push({ id: uuid(), client_id: c1, name: "Upper A (on your own)", body: "Incline DB press 3 × 10\nChest-supported row 3 × 12\nLateral raise 3 × 15\nCable curl 2 × 12", position: 0, updated_at: iso(5) });
    db.nutrition_targets.push({ client_id: c1, calories: 2700, protein_g: 180, carbs_g: 300, fat_g: 80, notes: "Protein at every meal. Carbs around training.", updated_at: iso(20) });
    [[6, 2600, 175, 168.2], [5, 2750, 185, 168.6], [3, 2650, 170, 169.0], [1, 2700, 182, 169.4]].forEach(function (n) {
      db.nutrition_logs.push({ id: uuid(), client_id: c1, logged_on: day(n[0]), calories: n[1], protein_g: n[2], bodyweight: n[3], bw_unit: "lb", notes: null, created_at: iso(n[0]) });
    });
    db.goals.push({ id: uuid(), client_id: c1, title: "Squat 225 for 5", start_value: 155, current_value: 185, target_value: 225, unit: "lb", due_on: day(-60), status: "active", updated_at: iso(2) });
    db.goals.push({ id: uuid(), client_id: c1, title: "Bodyweight to 175", start_value: 165, current_value: 169.4, target_value: 175, unit: "lb", due_on: day(-90), status: "active", updated_at: iso(1) });
    if (window.MSP_DEMO_TRACKING) db.form_videos.push({ id: uuid(), client_id: c1, storage_path: c1 + "/demo-curl.mp4", exercise: "Biceps curl", recorded_on: day(1), tracking: window.MSP_DEMO_TRACKING, load_kg: 9.072, status: "reviewed", coach_notes: "Neither rep reached full extension (139° and 152°). Let the arm go fully straight at the bottom before you curl, and drop the weight if you need to.", created_at: iso(1) });
    addProfileSamples(db);
    addLeadSamples(db);
    db.messages.push({ id: uuid(), client_id: c1, sender: "coach", body: "Great session today. Remember: 3 seconds on the way down.", created_at: iso(2, 18), read_at: iso(2, 19) });
    db.messages.push({ id: uuid(), client_id: c1, sender: "client", body: "Thanks! Can we move Thursday to Friday morning?", created_at: iso(0, 9), read_at: null });
    db.applications.push({ id: uuid(), created_at: iso(1), full_name: "Taylor Reed (sample)", email: "taylor@demo.com", focus: ["Build muscle & size", "Wider shoulders & V-taper"], goal: "Naturally thin, want to add 15 lb of muscle.", experience: "Some experience, on and off", plan: "Transformation", timezone: "America/New_York", call_times: ["Evenings"], status: "new", coach_notes: null });
    return db;
  }

  // Client details and single-arm sample sets (added in 1.22; older demo data in this browser gets them once).
  function addProfileSamples(db) {
    var c1 = "demo-client-jamie";
    db.client_profiles = db.client_profiles || [];
    db.client_profiles.push({ client_id: c1, height_cm: 177.8, birth_date: "1994-06-18", sex: null, dominant_side: "right", experience: "intermediate",
      injuries: "Left shoulder: old AC joint sprain (2022). No pain now; warm up well before overhead pressing.", units: "imperial", updated_at: iso(3) });
    if (!window.MSP_DEMO_TRACKING) return db;
    // 15 lb dumbbell, one arm at a time: the left vs right history shows an estimated strength per side
    [["left", 10, 118, 2], ["right", 13, 126, 2], ["left", 9, 112, 9], ["right", 11, 121, 9]].forEach(function (x) {
      var side = x[0], t = JSON.parse(JSON.stringify(window.MSP_DEMO_TRACKING)), work = { reps: x[1], rom: x[2], min: 160 - x[2], max: 160, end: 160, ecc_s: 1.4, con_s: 1, visibility: 88 }, rest = { reps: 0, rom: 4, visibility: 80 };
      t.exercise = "Single-arm dumbbell curl"; t.side = side;
      t.metrics = Object.assign({}, t.metrics, { reps: x[1], rom: x[2] });
      t.imbalance = { joint: "elbow", status: "unilateral", moving: side, left: side === "left" ? work : rest, right: side === "right" ? work : rest, flags: [],
        summary: "Only the " + side + " arm worked in this set, so it's measured on its own. Film the other arm too: each single-arm set is kept in the left vs right history." };
      t.findings = [t.imbalance.summary, x[1] + " reps counted on the " + side + " arm, range of motion " + x[2] + "°. (Sample set: the video is the demo curl.)"];
      db.form_videos.push({ id: uuid(), client_id: c1, storage_path: c1 + "/demo-single-" + side + "-" + x[3] + ".mp4", exercise: "Single-arm dumbbell curl", recorded_on: day(x[3]), tracking: t, load_kg: 6.804, status: "tracked", coach_notes: null, created_at: iso(x[3], side === "left" ? 17 : 18) });
    });
    return db;
  }

  // Free analysis leads from /rig/try, for the coach's leads list (added in 1.22, same as above).
  // Alex asked for one before becoming a client, so the list shows a lead who joined.
  function addLeadSamples(db) {
    db.rig_demos = (db.rig_demos || []).concat([
      { id: uuid(), email: "sam.lee@demo.com", created_at: iso(0, 9), used_at: iso(0, 10), exercise: "Biceps curl" },
      { id: uuid(), email: "priya@demo.com", created_at: iso(1, 19), used_at: null, exercise: null },
      { id: uuid(), email: "chris.b@demo.com", created_at: iso(3, 13), used_at: iso(3, 14), exercise: "Back squat" },
      { id: uuid(), email: "alex@demo.com", created_at: iso(12, 18), used_at: iso(12, 19), exercise: "Romanian deadlift" },
    ]);
    return db;
  }

  function load() {
    try { var x = JSON.parse(localStorage.getItem(KEY) || "null"); if (x && x.clients) {
      var older = !x.client_profiles || !x.rig_demos;
      if (!x.client_profiles) addProfileSamples(x);
      if (!x.rig_demos) addLeadSamples(x);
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
  ["eq", "is", "gt", "in"].forEach(function (k) { Q.prototype[k] = function (a, b) { this.f.push([a, b, k]); return this; }; });
  Q.prototype.order = function (k, o) { this.o = [k, !(o && o.ascending === false)]; return this; };
  Q.prototype.limit = function (n) { this.lim = n; return this; };
  Q.prototype.single = function () { this.one = true; return this; };
  Q.prototype.maybeSingle = function () { this.maybe = true; return this; };
  Q.prototype.then = function (res) { try { res(this.run()); } catch (e) { res({ data: null, error: { message: e.message } }); } };
  Q.prototype.run = function () {
    db = load(); db[this.t] = db[this.t] || [];
    var rows = db[this.t], f = this.f, self = this;
    var match = function (r) { return f.every(function (x) { var v = r[x[0]];
      if (x[2] === "is") return (v == null) === (x[1] == null); if (x[2] === "gt") return v > x[1]; if (x[2] === "in") return x[1].indexOf(v) >= 0; return String(v) === String(x[1]); }); };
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
      list.forEach(function (n) { var i = rows.findIndex(function (r) { return r[pk] === n[pk]; }); if (i >= 0) rows[i] = Object.assign(rows[i], n); else rows.push(n); });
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
      createSignedUrl: function (path) { return Promise.resolve({ data: { signedUrl: files[path] || "/img/curl-raw.mp4" }, error: null }); },
      remove: function () { return Promise.resolve({ data: [], error: null }); },
    }; } },
  };

  window.supabase = { createClient: function () { return client; } };
  window.MSP_CONFIG = { url: "https://demo.invalid", anonKey: "demo" };
  window.MSP_BASE = "/demo";
  window.MSPDemoReset = function () { try { localStorage.removeItem(KEY); localStorage.removeItem("msp-coach-client"); localStorage.removeItem("msp-coach-tab"); localStorage.removeItem("msp-client-tab"); } catch (e) {} setSession(null); location.href = "/demo/"; };
})();
