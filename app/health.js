// Health data: steps, sleep, resting heart rate and active calories, one row per member per day (public.health_days,
// supabase/health.sql). A member types a day in, or imports an Apple Health export: app/apple-health.js reads the
// file on the device, so it is never uploaded and only the daily totals are saved. The coach sees the same trends,
// read-only. Weigh-ins stay in the Nutrition check-in.
//   MSPHealth.member(sb, clientId, { days, note, onChange })  the member's Health tab
//   MSPHealth.coach({ days, name, missing })                   the coach's Health tab
// days: health_days rows, newest first. Both return a fragment of cards.
(function () {
  "use strict";
  var M = window.MSP, h = M.h;

  function whole(v) { return Math.round(v).toLocaleString(); }
  function fmtSleep(v) { var m = Math.round(v * 60), hh = Math.floor(m / 60), mm = m % 60; return hh ? hh + "h" + (mm ? " " + mm + "m" : "") : mm + "m"; }
  // field: the label in the form. label: what stands under the number in the list of days (the tile's name, so it
  // fits a narrow phone). unit: after the number on the chart. num: how the number reads. int: whole numbers only.
  var METRICS = [
    { key: "steps", name: "Steps", short: "Steps", field: "Steps", label: "steps", unit: "", min: 0, max: 200000, int: true, ph: "8000", num: whole },
    { key: "sleep_hours", name: "Sleep", short: "Sleep", field: "Sleep (hours)", label: "sleep", unit: "", min: 0, max: 24, ph: "7.5", num: fmtSleep },
    { key: "resting_hr", name: "Resting heart rate", short: "Resting HR", field: "Resting heart rate (bpm)", label: "resting HR", unit: " bpm", min: 20, max: 250, int: true, ph: "58", num: whole },
    { key: "active_kcal", name: "Active calories", short: "Active cal", field: "Active calories (kcal)", label: "active cal", unit: " kcal", min: 0, max: 20000, int: true, ph: "450", num: whole },
  ];
  var SPANS = [[30, "30 days"], [90, "90 days"], [365, "12 months"]];
  // what is showing, kept while the page redraws after a save
  var picked = "steps", span = 90, showAll = false;

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function shift(iso, n) { var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function plural(n, one) { return n + " " + one + (n === 1 ? "" : "s"); }
  function confirmIt(msg) { try { return window.confirm(msg); } catch (e) { return true; } }
  // empties el and puts kids in, skipping what isn't there (Element.append would write the word "null")
  function put(el, kids) { M.clear(el); kids.forEach(function (k) { if (k) el.appendChild(k); }); return el; }

  // Many months of days make a line too jagged to read: one point per 7 days, counted back from today, each the
  // average of the days that have a number. pts: oldest first.
  function byWeek(pts, today) {
    var t0 = new Date(today + "T12:00:00").getTime(), sum = {}, n = {};
    pts.forEach(function (p) { var k = Math.floor(Math.round((t0 - new Date(p.date + "T12:00:00").getTime()) / 864e5) / 7); sum[k] = (sum[k] || 0) + p.value; n[k] = (n[k] || 0) + 1; });
    return Object.keys(sum).map(Number).sort(function (a, b) { return b - a; }).map(function (k) { var end = shift(today, -7 * k); return { date: end, value: sum[k] / n[k], label: "Week to " + M.fmtDate(end) }; });
  }

  // ---------- the week's averages (tap one to pick the trend) and the trend itself
  function overview(days) {
    var frag = document.createDocumentFragment();
    if (!days.length) return frag;
    var asOf = days[0].day, from = shift(asOf, -6);
    var week = days.filter(function (d) { return d.day >= from; });
    if (!days.some(function (d) { return d[picked] != null; })) picked = (METRICS.filter(function (m) { return days.some(function (d) { return d[m.key] != null; }); })[0] || METRICS[0]).key;
    var chart = h("section", { class: "card" });
    var sel = h("select", { class: "hl-span", "aria-label": "Period" }, SPANS.map(function (o) { return h("option", { value: o[0], selected: span === o[0], text: o[1] }); }));
    sel.addEventListener("change", function () { span = Number(sel.value); draw(); });
    var tiles = METRICS.map(function (m) {
      var vals = week.filter(function (d) { return d[m.key] != null; }).map(function (d) { return Number(d[m.key]); }), n = vals.length;
      var avg = n ? vals.reduce(function (a, b) { return a + b; }, 0) / n : null;
      var sub = (m.unit && n ? m.unit.trim() + " · " : "") + (n === 7 ? "daily average" : n ? "average of " + plural(n, "day") : "no data");
      return h("button", { class: "stat", type: "button", "data-metric": m.key, "aria-pressed": String(m.key === picked),
        onclick: function () { picked = m.key; tiles.forEach(function (t) { t.setAttribute("aria-pressed", String(t.getAttribute("data-metric") === picked)); }); draw(); } },
        h("span", { class: "eyebrow", text: m.short }), h("b", { text: avg == null ? "–" : m.num(avg) }), h("small", { class: "muted", text: sub }));
    });
    function draw() {
      var m = METRICS.filter(function (k) { return k.key === picked; })[0], start = shift(M.today(), 1 - span);
      var pts = days.filter(function (d) { return d.day >= start && d[m.key] != null; }).map(function (d) { return { date: d.day, value: Number(d[m.key]) }; }).reverse();
      var low = m.name.toLowerCase(), weekly = pts.length > 92;
      if (weekly) pts = byWeek(pts, M.today());
      put(chart, [h("div", { class: "card-head" }, h("h2", { text: m.name }), sel),
        M.lineChart(pts, { label: m.name + " over the last " + SPANS.filter(function (o) { return o[0] === span; })[0][1] + (weekly ? ", weekly averages" : ""), round: true, fmt: function (v) { return m.num(v) + m.unit; },
          empty: pts.length ? "One more day of " + low + " and the trend shows here." : "No " + low + " in this period." }),
        weekly ? h("p", { class: "muted hl-fine", text: "Each point is a week's average." }) : null]);
    }
    draw();
    frag.append(h("p", { class: "muted hl-week", text: "Averages for the 7 days to " + M.fmtDate(asOf) + ". Tap one to see its trend." }),
      h("div", { class: "stats hl-tiles", role: "group", "aria-label": "Trend to show" }, tiles), chart);
    return frag;
  }

  // ---------- days, newest first: the date, then the four numbers, each with what it is under it.
  // opts: onDelete(day) adds a Delete button; plain: show every row given (the import preview)
  function dayList(days, opts) {
    opts = opts || {};
    var rows = opts.plain || showAll ? days : days.slice(0, 14);
    var more = days.length > rows.length ? h("button", { class: "btn ghost small", type: "button", onclick: function () { showAll = true; box.replaceWith(dayList(days, opts)); } }, "Show all " + days.length + " days") : null;
    var box = h("div", { class: "hl-days" }, h("ul", { class: "hl-list" }, rows.map(function (d) {
      return h("li", { class: "hl-day" + (opts.onDelete ? " del" : "") }, h("b", { class: "hl-date", text: M.fmtDate(d.day) }),
        METRICS.map(function (m) { return h("span", { class: "hl-n" }, h("b", { class: "mono", text: d[m.key] == null ? "–" : m.num(Number(d[m.key])) }), h("small", { text: m.label })); }),
        opts.onDelete ? h("button", { class: "btn ghost small", type: "button", "aria-label": "Delete " + M.fmtDate(d.day), onclick: function () { opts.onDelete(d); } }, "Delete") : null);
    })), more ? h("div", { class: "actions" }, more) : null);
    return box;
  }

  // ---------- a day typed in. Picking a day that is already saved shows its numbers, to change them.
  function dayForm(sb, clientId, days, opts) {
    var byDay = {}; days.forEach(function (d) { byDay[d.day] = d; });
    var today = M.today();
    var date = h("input", { id: "hl-day", type: "date", value: today, max: today, min: "2000-01-01", required: true });
    var f = {}; METRICS.forEach(function (m) { f[m.key] = h("input", { id: "hl-" + m.key, type: "number", inputmode: m.int ? "numeric" : "decimal", min: m.min, max: m.max, step: m.int ? "1" : "0.01", placeholder: m.ph }); });
    var hint = h("p", { class: "muted hl-hint", role: "status" });
    function fill() {
      var r = byDay[date.value];
      METRICS.forEach(function (m) { f[m.key].value = r && r[m.key] != null ? String(Number(r[m.key])) : ""; });
      hint.textContent = r ? "Already saved for this day. Change any number and save." : "";
      hint.hidden = !r;
    }
    date.addEventListener("change", fill); fill();
    var btn = h("button", { class: "btn", type: "submit" }, "Save day");
    return h("form", { class: "card hl-form", novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      var day = date.value, row = { client_id: clientId, day: day, source: "manual" }, any = false, bad = null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > M.today() || day < "2000-01-01") return M.toast("Pick a day up to today.");
      METRICS.forEach(function (m) {
        var raw = f[m.key].value.trim(), v = raw === "" ? null : Number(raw);
        if (v != null && (!isFinite(v) || v < m.min || v > m.max || (m.int && v !== Math.round(v)))) bad = bad || m;
        row[m.key] = v == null ? null : m.int ? v : Math.round(v * 100) / 100; if (v != null) any = true;
      });
      if (bad) { f[bad.key].focus(); return M.toast(bad.name + ": " + (bad.int ? "a whole number" : "a number") + " from " + bad.min + " to " + bad.max.toLocaleString() + "."); }
      if (!any) return M.toast(byDay[day] ? "To clear a day, delete it in the list below." : "Enter at least one number.");
      btn.disabled = true;
      try { M.check(await sb.from("health_days").upsert(row, { onConflict: "client_id,day" })); M.toast("Day saved"); await opts.onChange(); }
      catch (ex) { btn.disabled = false; M.toast(ex.message); }
    } },
      h("div", { class: "card-head" }, h("h2", { text: "Log a day" }), h("span", { class: "muted", text: opts.note || "" })),
      h("label", { class: "f hl-when" }, "Date", date),
      h("div", { class: "row" }, METRICS.slice(0, 2).map(function (m) { return h("label", { class: "f" }, m.field, f[m.key]); })),
      h("div", { class: "row" }, METRICS.slice(2).map(function (m) { return h("label", { class: "f" }, m.field, f[m.key]); })),
      hint, h("div", { class: "actions" }, btn));
  }

  // ---------- Apple Health. A website can't read the Health app (Apple gives that only to iPhone apps), so the member
  // exports a copy and picks the file. It is read here in the browser; the daily totals are what gets saved.
  function importCard(sb, clientId, days, opts) {
    var saved = {}; days.forEach(function (d) { saved[d.day] = d; });
    var range = h("select", { id: "hl-range" }, SPANS.map(function (o) { return h("option", { value: o[0], selected: o[0] === 90, text: "Last " + o[1] }); }));
    var file = h("input", { id: "hl-file", type: "file", accept: ".zip,.xml,application/zip,application/x-zip-compressed,text/xml,application/xml", "aria-label": "Choose the export file" });
    var pick = h("label", { class: "btn file-btn" }, "Choose the export file", file);
    var out = h("div", { class: "hl-out" });
    var found = null, stopper = null;

    function say(msg, alert) { M.clear(out).append(h("p", { class: alert ? "error" : "muted", role: alert ? "alert" : "status", text: msg })); }
    function busy(on) { pick.hidden = on; range.disabled = on; }

    async function read(blob) {
      found = null; busy(true);
      var bar = h("i"), pct = h("span", { class: "mono", text: "0%" });
      stopper = typeof AbortController === "function" ? new AbortController() : null;
      put(out, [h("p", { class: "hl-reading", role: "status" }, "Reading the file on this device. Keep this page open. ", pct),
        h("div", { class: "progress", role: "progressbar", "aria-label": "Reading the export", "aria-valuemin": "0", "aria-valuemax": "100" }, bar),
        stopper ? h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () { stopper.abort(); } }, "Stop")) : null]);
      var mod;
      try { mod = await import("/app/apple-health.js"); } catch (ex) { busy(false); return say("The importer didn't load. Check your connection and try again.", true); }
      try {
        var today = M.today();
        var res = await mod.readAppleHealth(blob, { since: shift(today, -364), until: today, signal: stopper && stopper.signal,
          onProgress: function (p) { var n = Math.round(p * 100); bar.style.width = n + "%"; pct.textContent = n + "%"; } });
        // the day the file was made wasn't over yet: its steps and calories would read low
        var cut = false;
        res.days.forEach(function (d) { if (d.day === res.exported && (d.steps != null || d.active_kcal != null)) { d.steps = null; d.active_kcal = null; cut = true; } });
        found = { days: res.days.filter(function (d) { return METRICS.some(function (m) { return d[m.key] != null; }); }), sources: res.sources, cut: cut };
        busy(false); preview();
      } catch (ex) {
        busy(false);
        if (ex && ex.code === "stopped") return say("Stopped. Nothing was saved.");
        say(ex && ex.code ? ex.message : "This file couldn't be read on this device. Update your phone's software, or try from a computer.", true);
      }
    }

    function preview() {
      if (!found) return;
      var start = shift(M.today(), 1 - Number(range.value)), rows = found.days.filter(function (d) { return d.day >= start; });
      var label = range.options[range.selectedIndex].text.toLowerCase();
      if (!rows.length) return say(found.days.length ? "Nothing in the " + label + " of this file. Pick a longer period above." : "No steps, sleep, resting heart rate or active calories from the last 12 months in this file.", !found.days.length);
      var have = rows.filter(function (d) { return saved[d.day]; }).length;
      var counts = METRICS.map(function (m) { return m.name.toLowerCase() + " on " + rows.filter(function (d) { return d[m.key] != null; }).length; }).join(", ");
      var save = h("button", { class: "btn", type: "button", onclick: function () { store(rows, save); } }, "Save " + plural(rows.length, "day"));
      put(out, [
        h("p", { class: "hl-found", role: "status" }, h("b", { text: plural(rows.length, "day") + " found" }), " in the " + label + ": " + counts + "."),
        found.sources.length ? h("p", { class: "muted", text: "Recorded by " + found.sources.join(", ") + "." }) : null,
        dayList(rows.slice().reverse().slice(0, 5), { plain: true }),
        rows.length > 5 ? h("p", { class: "muted", text: "The 5 most recent days are shown." }) : null,
        have ? h("p", { class: "muted", text: plural(have, "day") + (have === 1 ? " is" : " are") + " already saved and will be updated. A number the file doesn't have for a day is kept." }) : null,
        found.cut ? h("p", { class: "muted", text: "Steps and active calories from the day the file was made are left out: that day wasn't over yet." }) : null,
        h("div", { class: "actions" }, save, h("button", { class: "btn ghost", type: "button", onclick: function () { found = null; M.clear(out); } }, "Cancel"))]);
    }

    async function store(rows, btn) {
      btn.disabled = true;
      try {
        // read the saved days again, so a number typed in on another device since this page loaded is kept too
        var old = {}; M.check(await sb.from("health_days").select("*").eq("client_id", clientId).gte("day", rows[0].day).lte("day", rows[rows.length - 1].day)).forEach(function (r) { old[r.day] = r; });
        var payload = rows.map(function (d) {
          var o = old[d.day] || {}, row = { client_id: clientId, day: d.day, source: "apple" };
          METRICS.forEach(function (m) { row[m.key] = d[m.key] != null ? d[m.key] : o[m.key] != null ? Number(o[m.key]) : null; });
          return row;
        });
        M.check(await sb.from("health_days").upsert(payload, { onConflict: "client_id,day" }));
        M.toast(plural(rows.length, "day") + " saved"); await opts.onChange();
      } catch (ex) { btn.disabled = false; M.toast(ex.message); }
    }

    file.addEventListener("change", function () { var f = file.files && file.files[0]; file.value = ""; if (f) read(f); });
    range.addEventListener("change", preview);
    var body = h("section", { class: "card" },
      h("p", { text: "A website can't read the Health app directly: Apple allows that only for iPhone apps. Your iPhone can give you a copy of your data, and this page reads it here on your device. The file isn't uploaded. Only the daily totals are saved." }),
      h("ol", { class: "steps-list" },
        h("li", null, "On your iPhone, open ", h("b", { text: "Health" }), " and tap your picture at the top."),
        h("li", null, "Tap ", h("b", { text: "Export All Health Data" }), ", then ", h("b", { text: "Export" }), ". It can take a few minutes."),
        h("li", null, "Choose ", h("b", { text: "Save to Files" }), ", then pick that file (export.zip) below.")),
      h("div", { class: "row" }, h("label", { class: "f" }, "Import", range)),
      h("div", { class: "actions" }, pick),
      out,
      h("p", { class: "muted hl-fine", text: "Steps, sleep, resting heart rate and active calories are read; weight stays in your Nutrition check-ins. When two devices recorded the same day, the one with more is used, so a total can differ a little from the Health app. To bring in newer days, export again and import the new file." }));
    return h("details", { class: "card fold hl-import", open: !days.some(function (d) { return d.source === "apple"; }) }, h("summary", { text: "Import from Apple Health" }), body);
  }

  // ---------- Connect Apple Health: an iPhone Shortcut reads the Health app and posts each day here
  // (api/health-sync.js). The member adds the Shortcut, pastes their private sync key once, and sets it to run daily.
  // Shown once the Shortcut's iCloud link is set (HEALTH_SHORTCUT_URL in Vercel); the demo shows a sample.
  var shortcutP = null;
  function shortcutUrl() {
    if (window.MSP_BASE === "/demo") return Promise.resolve("#demo");
    if (!shortcutP) shortcutP = fetch("/api/config").then(function (r) { return r.json(); }).then(function (c) { return (c && c.healthShortcut) || ""; }).catch(function () { return ""; });
    return shortcutP;
  }
  function connectCard(sb, days) {
    var slot = h("div");
    shortcutUrl().then(function (url) {
      if (!url) return;
      var demo = url === "#demo";
      var synced = days.filter(function (d) { return d.source === "apple"; }).map(function (d) { return d.updated_at || d.day; }).sort().pop();
      var msg = h("p", { class: "muted hl-fine", role: "status" });
      var copy = h("button", { class: "btn", type: "button" }, "Copy my sync key");
      copy.onclick = async function () {
        copy.disabled = true; msg.textContent = "";
        try {
          var key;
          if (demo) key = "demo-sync-key";
          else {
            var s = (await sb.auth.getSession()).data.session;
            var r = await fetch("/api/health-sync", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (s && s.access_token) }, body: JSON.stringify({ action: "key" }) });
            var j = await r.json().catch(function () { return {}; });
            if (!r.ok || !j.key) throw new Error(j.error || "That didn't work. Try again.");
            key = j.key;
          }
          try { await navigator.clipboard.writeText(key); msg.textContent = "Copied. Paste it when the Shortcut asks for your sync key. Keep it private: it adds health data to your profile."; }
          catch (e) { msg.textContent = "Your sync key: " + key; }
        } catch (ex) { msg.textContent = ex.message; }
        copy.disabled = false;
      };
      var add = h("a", { class: "btn btn-primary", href: demo ? "#" : url, target: "_blank", rel: "noopener" }, "Add the Shortcut");
      if (demo) add.onclick = function (e) { e.preventDefault(); msg.textContent = "In the demo nothing is installed. On the real site this opens the Shortcut on your iPhone."; };
      slot.replaceWith(h("section", { class: "card hl-connect" },
        h("p", { class: "eyebrow", text: "iPhone" }),
        h("h2", { text: "Connect Apple Health" }),
        h("ol", { class: "hl-steps" },
          h("li", { text: "On your iPhone, tap Copy my sync key, then Add the Shortcut. Paste the key when it asks." }),
          h("li", { text: "Run it once and tap Allow, so it can read Steps, Sleep, Resting Heart Rate and Active Energy." }),
          h("li", { text: "To sync every day: Shortcuts app › Automation › + › Time of Day (9 PM) › Run Immediately › Emerson Rocha Health." })),
        h("div", { class: "actions" }, copy, add),
        msg,
        h("p", { class: "muted hl-fine", text: synced ? "Last synced " + M.fmtDate(String(synced).slice(0, 10)) + "." : "Nothing synced yet." })));
    });
    return slot;
  }

  function member(sb, clientId, opts) {
    var days = opts.days || [], frag = document.createDocumentFragment();
    async function run(q, msg) { try { M.check(await q); M.toast(msg); await opts.onChange(); } catch (ex) { M.toast(ex.message); } }
    frag.append(overview(days), connectCard(sb, days), dayForm(sb, clientId, days, opts), importCard(sb, clientId, days, opts));
    if (days.length) frag.append(h("section", { class: "card" }, h("h2", { text: "Your days" }),
      dayList(days, { onDelete: function (d) { run(sb.from("health_days").delete().eq("client_id", clientId).eq("day", d.day), "Day deleted"); } }),
      h("p", { class: "hl-fine" }, h("button", { class: "linkish", type: "button", onclick: function () {
        if (confirmIt("Delete all " + plural(days.length, "day") + " of health data? This can't be undone.")) run(sb.from("health_days").delete().eq("client_id", clientId), "Health data deleted");
      } }, "Delete all my health data"))));
    return frag;
  }

  function coach(opts) {
    var days = opts.days || [], name = opts.name || "This client", frag = document.createDocumentFragment();
    if (opts.missing) { frag.append(h("section", { class: "card" }, h("h2", { text: "Health data" }), h("p", { class: "trial-note", role: "status", text: "Health data needs a one-time database update: run supabase/health.sql in the Supabase SQL editor. Until then, members don't see the Health tab." }))); return frag; }
    if (!days.length) { frag.append(h("div", { class: "empty", text: "No health data from " + name + " yet. They can connect Apple Health, import it, or type a day in, in their Health tab." })); return frag; }
    frag.append(overview(days), h("section", { class: "card" }, h("h2", { text: name + "'s days" }), dayList(days)));
    return frag;
  }

  window.MSPHealth = { member: member, coach: coach };
})();
