// Client details: height, birth date, sex, dominant side, training experience, injuries and preferred units,
// with BMI from the latest weigh-in. Weigh-ins are nutrition_logs rows with a bodyweight, so the daily
// check-ins, the bodyweight chart and this card read the same numbers. Heights are stored in cm; weigh-ins keep
// the unit they were entered in. Used on the coach's Details tab and in the member's Account tab.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;
  var LB = 0.45359237, IN = 2.54;
  var CAVEAT = "BMI is a rough screening number from height and weight only. It can't tell muscle from fat, so muscular people often read as overweight. Take it as a light suggestion, not a verdict.";
  // WHO adult categories (upper bound, label, range)
  var CATS = [[18.5, "Underweight", "below 18.5"], [25, "Normal weight", "18.5 to 24.9"], [30, "Overweight", "25 to 29.9"],
    [35, "Obesity class I", "30 to 34.9"], [40, "Obesity class II", "35 to 39.9"], [Infinity, "Obesity class III", "40 and above"]];
  var SIDES = [["", "Not set"], ["right", "Right"], ["left", "Left"], ["both", "Both"]];
  // experience is stored as a level but asked as years of consistent training, so nobody has to guess what "intermediate" means
  var LEVELS = [["", "Not set"], ["beginner", "Under 1 year"], ["intermediate", "1 to 3 years"], ["advanced", "3+ years"]];
  var SEXES = [["", "Rather not say"], ["female", "Female"], ["male", "Male"], ["other", "Other"]];

  function r1(x) { return Math.round(x * 10) / 10; }
  function kgOf(v, unit) { return v == null ? null : unit === "kg" ? Number(v) : Number(v) * LB; }
  function label(list, v) { var x = list.find(function (o) { return o[0] === v; }); return x ? x[1] : ""; }

  // Preferred units: the saved choice, else the unit of the latest weigh-in, else imperial (the app's lb default).
  function units(profile, logs) {
    if (profile && profile.units) return profile.units;
    var l = (logs || []).find(function (x) { return x.bodyweight != null; });
    return l && l.bw_unit === "kg" ? "metric" : "imperial";
  }
  function fmtWeight(kg, u) { return kg == null ? "–" : u === "metric" ? M.fmtNum(kg) + " kg" : M.fmtNum(kg / LB) + " lb"; }
  function ftIn(cm) { var t = cm / IN, ft = Math.floor(t / 12), inch = Math.round((t - ft * 12) * 2) / 2; if (inch >= 12) { ft++; inch -= 12; } return [ft, inch]; }
  function fmtHeight(cm, u) { if (cm == null) return "–"; if (u === "metric") return M.fmtNum(cm) + " cm"; var f = ftIn(cm); return f[0] + " ft " + M.fmtNum(f[1]) + " in"; }
  function age(bd) {
    if (!bd) return null;
    var b = new Date(bd + "T12:00:00"), n = new Date(); if (isNaN(b)) return null;
    var a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a;
  }
  function bmi(kg, cm) { if (!kg || !cm) return null; var m = cm / 100; return r1(kg / (m * m)); }
  function category(b) { for (var i = 0; i < CATS.length; i++) if (b < CATS[i][0]) return { i: i, label: CATS[i][1], range: CATS[i][2] }; return null; }

  // Weigh-ins newest first (same day: the latest entry first).
  function weighIns(logs) {
    return (logs || []).filter(function (l) { return l.bodyweight != null; })
      .map(function (l) { return { id: l.id, date: l.logged_on, kg: kgOf(l.bodyweight, l.bw_unit), raw: l }; })
      .sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(b.raw.created_at || "").localeCompare(String(a.raw.created_at || "")); });
  }
  function onlyWeight(l) { return l.calories == null && l.protein_g == null && !l.notes; }

  // One line for the coach's header: the details that matter when planning a session (BMI is left out on
  // purpose; it only appears next to its caveat).
  function summary(profile, logs) {
    var p = profile || {}, u = units(profile, logs), w = weighIns(logs)[0], a = age(p.birth_date), out = [];
    if (p.height_cm != null) out.push(fmtHeight(Number(p.height_cm), u));
    if (w) out.push(fmtWeight(w.kg, u));
    if (a) out.push(a + " yrs"); // a birth date within the last year gives 0: not an age worth showing
    if (p.dominant_side === "left" || p.dominant_side === "right") out.push(label(SIDES, p.dominant_side) + "-side dominant");
    if (p.experience) out.push(label(LEVELS, p.experience) + " training");
    if (p.injuries) out.push("Injuries noted");
    return out.join(" · ");
  }

  // Greyscale BMI scale from 15 to 40 with a marker.
  function scale(b) {
    var lo = 15, hi = 40, stops = [15, 18.5, 25, 30, 35, 40], pos = (Math.min(hi, Math.max(lo, b)) - lo) / (hi - lo) * 100;
    var bar = h("div", { class: "bmi-scale", role: "img", "aria-label": "BMI " + b.toFixed(1) + " on a scale from 15 to 40" });
    for (var i = 0; i < stops.length - 1; i++) bar.appendChild(h("span", { class: "bmi-seg s" + i, style: "width:" + ((stops[i + 1] - stops[i]) / (hi - lo) * 100) + "%" }));
    bar.appendChild(h("i", { class: "bmi-mark", style: "left:" + pos + "%" }));
    var ticks = h("div", { class: "bmi-ticks", "aria-hidden": "true" }, [18.5, 25, 30, 35].map(function (t) { return h("span", { style: "left:" + ((t - lo) / (hi - lo) * 100) + "%", text: String(t) }); }));
    return h("div", { class: "bmi-scale-wrap" }, bar, ticks);
  }

  // Small weight trend: one point per day (the latest entry that day), oldest to newest.
  function spark(points, u) {
    var W = 280, H = 56, P = 6, NS = "http://www.w3.org/2000/svg";
    function s(tag, a) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
    var vs = points.map(function (p) { return p.kg; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (hi - lo < 1) { var mid = (hi + lo) / 2; lo = mid - 0.5; hi = mid + 0.5; }
    var x = function (i) { return P + (points.length === 1 ? (W - 2 * P) / 2 : i / (points.length - 1) * (W - 2 * P)); };
    var y = function (v) { return P + (hi - v) / (hi - lo) * (H - 2 * P); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, class: "spark", role: "img", "aria-label": "Weight trend from " + fmtWeight(vs[0], u) + " to " + fmtWeight(vs[vs.length - 1], u) });
    svg.appendChild(s("polyline", { points: points.map(function (p, i) { return x(i).toFixed(1) + "," + y(p.kg).toFixed(1); }).join(" "), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    points.forEach(function (p, i) { svg.appendChild(s("circle", { cx: x(i), cy: y(p.kg), r: i === points.length - 1 ? 4 : 2.5, fill: i === points.length - 1 ? "var(--ink)" : "var(--muted)" })); });
    return svg;
  }

  function unitWrap(input, unit) { return h("span", { class: "with-unit" }, input, h("span", { class: "unit", "aria-hidden": "true", text: unit })); }
  function confirmIt(msg) { try { return window.confirm(msg); } catch (e) { return true; } }

  // opts: profile (row or null), logs (nutrition_logs, newest first), coach (bool), name (first name),
  //       note (who can see it), missing (the client_profiles table isn't set up yet), onSaved()
  function card(sb, clientId, opts) {
    opts = opts || {};
    var p = opts.profile || {}, u = units(opts.profile, opts.logs), all = weighIns(opts.logs), last = all[0] || null;
    var st = { cm: p.height_cm != null ? Number(p.height_cm) : null, kg: last ? last.kg : null, kgTouched: false };

    // ---------- form
    var segBtns = {};
    var seg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Units" }, [["metric", "Metric", "cm · kg"], ["imperial", "Imperial", "ft · lb"]].map(function (o) {
      return (segBtns[o[0]] = h("button", { type: "button", role: "radio", "data-units": o[0], onclick: function () { if (u === o[0]) return; u = o[0]; showVals(); live(); } }, h("b", { text: o[1] }), h("small", { text: o[2] })));
    }));
    var cmIn = h("input", { id: "pf-cm", type: "number", inputmode: "decimal", step: "0.1", min: "50", max: "260", "aria-label": "Height in centimetres" });
    var ftInp = h("input", { id: "pf-ft", type: "number", inputmode: "numeric", step: "1", min: "1", max: "8", "aria-label": "Height, feet" });
    var inInp = h("input", { id: "pf-in", type: "number", inputmode: "decimal", step: "0.5", min: "0", max: "11.5", "aria-label": "Height, inches" });
    var wIn = h("input", { id: "pf-weight", type: "number", inputmode: "decimal", step: "0.1", min: "0" });
    var wUnit = h("span", { class: "unit", "aria-hidden": "true" });
    var hBox = h("div", { class: "pf-group", role: "group", "aria-label": "Height" });
    var bdIn = h("input", { id: "pf-birth", type: "date", max: M.today(), min: "1900-01-01", value: p.birth_date || "" });
    var ageOut = h("small", { class: "muted pf-hint", "aria-live": "polite" });
    function sel(id, list, v) { return h("select", { id: id }, list.map(function (o) { return h("option", { value: o[0], selected: (v || "") === o[0], text: o[1] }); })); }
    var sexSel = sel("pf-sex", SEXES, p.sex), sideSel = sel("pf-side", SIDES, p.dominant_side), expSel = sel("pf-exp", LEVELS, p.experience);
    var inj = h("textarea", { id: "pf-injuries", maxlength: "2000", placeholder: "Old injuries, surgeries, pain, anything to train around. Leave blank if none." });
    inj.value = p.injuries || "";

    function showVals() {
      Object.keys(segBtns).forEach(function (k) { segBtns[k].setAttribute("aria-checked", String(k === u)); });
      clear(hBox).appendChild(h("span", { class: "pf-label", text: "Height" }));
      if (u === "metric") { cmIn.value = st.cm == null ? "" : r1(st.cm); hBox.appendChild(unitWrap(cmIn, "cm")); }
      else { var f = st.cm == null ? null : ftIn(st.cm); ftInp.value = f ? f[0] : ""; inInp.value = f ? f[1] : ""; hBox.appendChild(h("div", { class: "ftin" }, unitWrap(ftInp, "ft"), unitWrap(inInp, "in"))); }
      wIn.value = st.kg == null ? "" : r1(u === "metric" ? st.kg : st.kg / LB);
      wUnit.textContent = u === "metric" ? "kg" : "lb";
      wIn.setAttribute("aria-label", "Weight in " + (u === "metric" ? "kilograms" : "pounds"));
      wDateUnit.textContent = wUnit.textContent;
    }
    cmIn.addEventListener("input", function () { st.cm = M.num(cmIn.value); live(); });
    function readFtIn() { var f = M.num(ftInp.value), i = M.num(inInp.value); st.cm = f == null && i == null ? null : ((f || 0) * 12 + (i || 0)) * IN; live(); }
    ftInp.addEventListener("input", readFtIn); inInp.addEventListener("input", readFtIn);
    wIn.addEventListener("input", function () { var n = M.num(wIn.value); st.kg = n == null ? null : u === "metric" ? n : n * LB; st.kgTouched = true; live(); });
    bdIn.addEventListener("input", live);

    // ---------- BMI panel (updates as you type)
    var panel = h("aside", { class: "bmi", "aria-label": "Body mass index" });
    function live() {
      var a = age(bdIn.value), b = bmi(st.kg, st.cm);
      ageOut.textContent = a == null ? "" : a < 0 ? "Check the date" : a + " years old";
      clear(panel).appendChild(h("p", { class: "eyebrow", text: "BMI · body mass index" }));
      if (b == null) panel.appendChild(h("p", { class: "muted", text: "Add height and weight to see BMI." }));
      else {
        var c = a != null && a < 20 ? null : category(b); // WHO and CDC use BMI-for-age charts up to 19
        panel.appendChild(h("div", { class: "bmi-read" }, h("b", { class: "bmi-num", text: b.toFixed(1) }),
          h("span", { class: "bmi-cat" }, h("span", { text: c ? c.label : "No adult category" }), h("small", { class: "muted", text: c ? "WHO adult range " + c.range : "Under 20" }))));
        if (c) panel.appendChild(scale(b));
        else panel.appendChild(h("p", { class: "muted", text: "Under 20, BMI is read against age- and sex-specific growth charts, so no adult category is shown." }));
        panel.appendChild(h("p", { class: "muted mono bmi-from", text: "From " + fmtHeight(st.cm, u) + " and " + fmtWeight(st.kg, u) +
          (st.kgTouched ? " (not saved yet)" : last ? ", weighed " + M.fmtDate(last.date) : "") + (c && a == null ? ". Adult ranges; add a birth date to confirm they apply." : "") }));
      }
      panel.appendChild(h("p", { class: "bmi-caveat", text: CAVEAT }));
    }

    var saveBtn = h("button", { class: "btn", type: "submit", disabled: !!opts.missing }, "Save details");
    var form = h("form", { class: "pf-form", novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      if (opts.missing) return M.toast("Client details need a one-time database update first.");
      var cm = st.cm, kg = st.kg, bd = bdIn.value || null;
      if (cm != null && (cm < 50 || cm > 260)) return M.toast(u === "metric" ? "Check the height: centimetres, between 50 and 260." : "Check the height: feet and inches, e.g. 5 ft 10 in.");
      if (kg != null && (kg < 20 || kg > 400)) return M.toast("Check the weight: " + (u === "metric" ? "20 to 400 kg." : "45 to 880 lb."));
      if (bd && (bd > M.today() || bd < "1900-01-01")) return M.toast("Check the birth date.");
      saveBtn.disabled = true;
      try {
        M.check(await sb.from("client_profiles").upsert({ client_id: clientId, height_cm: cm == null ? null : Math.round(cm * 100) / 100, birth_date: bd,
          sex: sexSel.value || null, dominant_side: sideSel.value || null, experience: expSel.value || null, injuries: inj.value.trim() || null, units: u,
          updated_at: new Date().toISOString() }, { onConflict: "client_id" }));
        // a new weight is saved as today's weigh-in, so it also shows in check-ins and the bodyweight chart
        if (st.kgTouched && kg != null && !(last && last.date === M.today() && Math.abs(last.kg - kg) < 0.05)) await logWeight(kg, M.today());
        M.toast("Details saved");
        opts.onSaved && opts.onSaved();
      } catch (ex) { saveBtn.disabled = false; M.toast("Couldn't save: " + ex.message); }
    } },
      h("div", { class: "pf-group" }, h("span", { class: "pf-label", text: "Units" }), seg),
      h("div", { class: "row pair" }, hBox, h("label", { class: "f" }, "Weight", h("span", { class: "with-unit" }, wIn, wUnit))),
      h("div", { class: "row" }, h("label", { class: "f" }, "Birth date", bdIn, ageOut), h("label", { class: "f" }, "Sex", sexSel)),
      h("div", { class: "row" }, h("label", { class: "f" }, "Dominant side", sideSel), h("label", { class: "f" }, "Years training", expSel)),
      h("label", { class: "f" }, "Injuries and limitations", inj),
      h("div", { class: "actions" }, saveBtn, p.updated_at ? h("span", { class: "muted mono pf-hint", text: "Updated " + M.fmtDate(String(p.updated_at).slice(0, 10)) }) : null));

    // ---------- weigh-ins
    async function logWeight(kg, date) {
      var unit = u === "metric" ? "kg" : "lb", val = r1(unit === "kg" ? kg : kg / LB);
      // one weight-only entry per day: add the new one, then remove the old weight-only ones for that day
      var old = all.filter(function (w) { return w.date === date && onlyWeight(w.raw); });
      M.check(await sb.from("nutrition_logs").insert({ client_id: clientId, logged_on: date, bodyweight: val, bw_unit: unit }));
      for (var i = 0; i < old.length; i++) M.check(await sb.from("nutrition_logs").delete().eq("id", old[i].id));
    }
    var wDate = h("input", { id: "wi-date", type: "date", value: M.today(), max: M.today(), "aria-label": "Weigh-in date" });
    var wVal = h("input", { id: "wi-weight", type: "number", inputmode: "decimal", step: "0.1", min: "0", placeholder: "Weight", "aria-label": "Weigh-in weight" });
    var wDateUnit = h("span", { class: "unit", "aria-hidden": "true" });
    var addBtn = h("button", { class: "btn small", type: "submit" }, "Add weigh-in");
    var addForm = h("form", { class: "wi-add", novalidate: true, onsubmit: async function (e) {
      e.preventDefault();
      var n = M.num(wVal.value), kg = n == null ? null : u === "metric" ? n : n * LB;
      if (kg == null || kg < 20 || kg > 400) return M.toast("Enter a weight in " + (u === "metric" ? "kg." : "lb."));
      if (!wDate.value || wDate.value > M.today()) return M.toast("Pick the date of the weigh-in.");
      addBtn.disabled = true;
      try { await logWeight(kg, wDate.value); M.toast("Weigh-in added"); opts.onSaved && opts.onSaved(); }
      catch (ex) { addBtn.disabled = false; M.toast("Couldn't add it: " + ex.message); }
    } }, wDate, h("span", { class: "with-unit" }, wVal, wDateUnit), addBtn);

    var days = {}, trend = [];
    all.forEach(function (w) { if (!days[w.date]) { days[w.date] = 1; trend.push(w); } });
    trend = trend.slice(0, 12).reverse();
    var wiHead = h("div", { class: "card-head" }, h("h3", { text: "Weigh-ins" }),
      trend.length > 1 ? h("span", { class: "muted mono", text: (function () {
        var d = trend[trend.length - 1].kg - trend[0].kg, v = u === "metric" ? d : d / LB;
        return (Math.abs(v) < 0.05 ? "No change" : (v > 0 ? "+" : "−") + M.fmtNum(Math.abs(v)) + (u === "metric" ? " kg" : " lb")) + " since " + M.fmtDate(trend[0].date);
      })() }) : null);
    var cm0 = p.height_cm != null ? Number(p.height_cm) : null;
    var rows = all.slice(0, 6).map(function (w) {
      var b = bmi(w.kg, cm0);
      return h("tr", null, h("td", { text: M.fmtDate(w.date) }), h("td", { class: "mono", text: fmtWeight(w.kg, u) }), h("td", { class: "mono", text: b == null ? "–" : b.toFixed(1) }),
        h("td", null, onlyWeight(w.raw) ? h("button", { class: "btn ghost small", type: "button", "aria-label": "Remove the " + M.fmtDate(w.date) + " weigh-in", onclick: async function (e) {
          if (!confirmIt("Remove the " + M.fmtDate(w.date) + " weigh-in?")) return;
          e.currentTarget.disabled = true;
          try { M.check(await sb.from("nutrition_logs").delete().eq("id", w.id)); M.toast("Weigh-in removed"); opts.onSaved && opts.onSaved(); } catch (ex) { M.toast(ex.message); }
        } }, "Remove") : h("span", { class: "muted pf-hint", text: "Check-in" })));
    });
    var weigh = h("div", { class: "wi" }, wiHead,
      trend.length > 1 ? spark(trend, u) : null,
      addForm,
      rows.length ? h("div", { class: "table-scroll" }, h("table", { class: "sets wi-table" },
        h("thead", null, h("tr", null, ["Date", "Weight", "BMI", ""].map(function (t) { return h("th", { text: t }); }))), h("tbody", null, rows)))
        : h("p", { class: "muted", text: "No weigh-ins yet. Add one above, or log bodyweight in a nutrition check-in." }),
      rows.length ? h("p", { class: "muted pf-hint", text: "Bodyweight from nutrition check-ins shows here too. BMI per weigh-in uses the saved height." }) : null);

    var who = opts.coach ? (opts.name ? opts.name + "'s" : "Client") + " details" : "Your details";
    var el = h("section", { class: "card profile-card" },
      h("div", { class: "card-head" }, h("h2", { text: who }), h("span", { class: "muted", text: opts.note || "" })),
      opts.missing ? h("p", { class: "trial-note", role: "status", text: opts.coach
        ? "Client details need a one-time database update: run supabase/profile.sql in the Supabase SQL editor. Weigh-ins and BMI already work from check-ins."
        : "Saving details isn't available yet. Weigh-ins and BMI already work." }) : null,
      h("div", { class: "pf-layout" }, form, panel),
      weigh);
    showVals(); live();
    return el;
  }


  // First-time questionnaire: one question per screen, then opts.onDone(). Height, weight, birth date and
  // years training are required (the starting point); sex, dominant side and injuries can be skipped.
  // opts: profile, logs, onDone()
  function onboard(sb, clientId, opts) {
    opts = opts || {};
    var p = opts.profile || {}, all = weighIns(opts.logs), last = all[0] || null;
    var a = { u: units(opts.profile, opts.logs), cm: p.height_cm != null ? Number(p.height_cm) : null, kg: last ? last.kg : null, kgNew: false,
      bd: p.birth_date || "", sex: p.sex || "", side: p.dominant_side || "", exp: p.experience || "", inj: p.injuries || "" };
    var steps = [intro, body, born, years, lead, injuries], i = 0, cur = null, busy = false;
    var bar = h("i"), prog = h("div", { class: "ob-prog", "aria-hidden": "true" }, bar);
    var count = h("span", { class: "eyebrow ob-count" });
    var stage = h("div", { class: "ob-stage" });
    var back = h("button", { class: "btn ghost", type: "button", onclick: function () { if (i > 0) go(i - 1); } }, "Back");
    var next = h("button", { class: "btn", type: "submit" });
    var form = h("form", { class: "card ob", novalidate: true, onsubmit: function (e) { e.preventDefault(); advance(); } },
      h("div", { class: "ob-top" }, prog, count), stage, h("div", { class: "ob-nav" }, back, next));

    function head(title, sub) { return [h("h1", { class: "ob-q", text: title }), sub ? h("p", { class: "muted ob-sub", text: sub }) : null]; }
    // big tap targets; picking one moves on by itself when auto is set
    function choices(list, get, set, auto, cls) {
      var box = h("div", { class: "ob-choices " + (cls || ""), role: "radiogroup" });
      list.forEach(function (o) {
        var b = h("button", { type: "button", role: "radio", class: "ob-choice", "aria-checked": String(get() === o[0]), onclick: function () {
          set(o[0]); box.querySelectorAll(".ob-choice").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); });
          syncNext(); if (auto) setTimeout(function () { if (cur && cur.box === box) advance(); }, 280);
        } }, h("b", { text: o[1] }), o[2] ? h("small", { text: o[2] }) : null);
        box.appendChild(b);
      });
      return box;
    }

    function intro() {
      return { next: "Let's start", el: h("div", null, h("p", { class: "eyebrow", text: "Welcome" }),
        h("h1", { class: "ob-hero", text: "Let's set your starting point." }),
        h("p", { class: "ob-lead", text: "Five quick questions, about a minute. Everything you log from here on is measured against today." }),
        h("p", { class: "muted ob-sub", text: "Only you and Emerson can see your answers." })) };
    }
    function body() {
      var segBtns = {}, hBox = h("div", { class: "ob-fields" });
      var seg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Units" }, [["imperial", "Imperial", "ft · lb"], ["metric", "Metric", "cm · kg"]].map(function (o) {
        return (segBtns[o[0]] = h("button", { type: "button", role: "radio", onclick: function () { a.u = o[0]; draw(); } }, h("b", { text: o[1] }), h("small", { text: o[2] })));
      }));
      function num(id, label, step, val, on) { var x = h("input", { id: id, type: "number", inputmode: "decimal", step: step, min: "0", "aria-label": label, value: val == null ? "" : val }); x.addEventListener("input", function () { on(M.num(x.value)); }); return x; }
      function draw() {
        Object.keys(segBtns).forEach(function (k) { segBtns[k].setAttribute("aria-checked", String(k === a.u)); });
        clear(hBox);
        var hgt;
        if (a.u === "metric") hgt = unitWrap(num("ob-cm", "Height in centimetres", "0.1", a.cm == null ? null : r1(a.cm), function (v) { a.cm = v; }), "cm");
        else {
          var f = a.cm == null ? null : ftIn(a.cm), ft = f ? f[0] : null, inch = f ? f[1] : null;
          function setFt() { a.cm = ft == null && inch == null ? null : ((ft || 0) * 12 + (inch || 0)) * IN; }
          hgt = h("div", { class: "ftin" }, unitWrap(num("ob-ft", "Height, feet", "1", ft, function (v) { ft = v; setFt(); }), "ft"), unitWrap(num("ob-in", "Height, inches", "0.5", inch, function (v) { inch = v; setFt(); }), "in"));
        }
        var w = num("ob-weight", "Weight in " + (a.u === "metric" ? "kilograms" : "pounds"), "0.1", a.kg == null ? null : r1(a.u === "metric" ? a.kg : a.kg / LB), function (v) { a.kg = v == null ? null : a.u === "metric" ? v : v * LB; a.kgNew = true; });
        hBox.append(h("div", { class: "pf-group" }, h("span", { class: "pf-label", text: "Height" }), hgt), h("label", { class: "f" }, "Weight", unitWrap(w, a.u === "metric" ? "kg" : "lb")));
      }
      draw();
      return { el: h("div", null, head("Your height and weight", "Your weight today becomes your first weigh-in."), seg, hBox), check: function () {
        if (a.cm == null || a.cm < 50 || a.cm > 260) return a.u === "metric" ? "Add your height in centimetres." : "Add your height in feet and inches.";
        if (a.kg == null || a.kg < 20 || a.kg > 400) return "Add your weight in " + (a.u === "metric" ? "kg." : "lb.");
      } };
    }
    function born() {
      var d = h("input", { id: "ob-birth", type: "date", max: M.today(), min: "1900-01-01", value: a.bd, "aria-label": "Birth date" });
      var out = h("p", { class: "ob-age mono", "aria-live": "polite" });
      function show() { var y = age(a.bd); out.textContent = y == null ? "" : y < 0 ? "Check the date" : y + " years old"; }
      d.addEventListener("input", function () { a.bd = d.value; show(); }); show();
      return { el: h("div", null, head("When were you born?"), d, out,
        h("div", { class: "pf-group ob-opt" }, h("span", { class: "pf-label", text: "Sex (optional)" }), choices(SEXES.slice(1).concat([["", "Rather not say"]]), function () { return a.sex; }, function (v) { a.sex = v; }, false, "chips"))),
        check: function () { if (!a.bd || a.bd > M.today() || a.bd < "1900-01-01") return "Add your birth date."; } };
    }
    function years() {
      return { el: h("div", null, head("How long have you trained consistently?"), choices(LEVELS.slice(1).map(function (o, k) { return [o[0], o[1], ["New, or back after a long break", "Regular training, still building", "Years of steady lifting"][k]]; }), function () { return a.exp; }, function (v) { a.exp = v; }, true)),
        check: function () { if (!a.exp) return "Pick how long you've trained."; } };
    }
    function lead() {
      return { optional: function () { return !a.side; }, el: h("div", null, head("Which side do you lead with?", "The hand or leg you'd naturally use first."),
        choices(SIDES.slice(1), function () { return a.side; }, function (v) { a.side = v; }, true, "row3")) };
    }
    function injuries() {
      var t = h("textarea", { id: "ob-injuries", maxlength: "2000", placeholder: "e.g. Left knee surgery in 2021, tight lower back" }); t.value = a.inj;
      t.addEventListener("input", function () { a.inj = t.value; syncNext(); });
      return { optional: function () { return !a.inj.trim(); }, last: true, el: h("div", null, head("Anything to train around?", "Old injuries, surgeries or pain. Leave it blank if there's nothing."), t) };
    }

    function syncNext() {
      if (!cur) return;
      next.textContent = cur.next || (cur.last ? (cur.optional && cur.optional() ? "Nothing to add, finish" : "Finish") : cur.optional && cur.optional() ? "Skip" : "Next");
    }
    function go(n) {
      i = n; cur = steps[i]();
      cur.box = cur.el.querySelector(".ob-choices");
      clear(stage).appendChild(cur.el); cur.el.classList.add("ob-in");
      bar.style.width = (i / (steps.length - 1) * 100) + "%";
      count.textContent = i ? i + " of " + (steps.length - 1) : "";
      back.hidden = i === 0; syncNext();
      var f = cur.el.querySelector("input:not([type=date]), textarea"); if (f && i) try { f.focus({ preventScroll: true }); } catch (e) {}
    }
    function advance() {
      if (busy || !cur) return;
      var err = cur.check && cur.check(); if (err) { form.classList.remove("shake"); void form.offsetWidth; form.classList.add("shake"); return M.toast(err); }
      if (i < steps.length - 1) return go(i + 1);
      finish();
    }
    async function finish() {
      busy = true; next.disabled = back.disabled = true; next.textContent = "Saving";
      try {
        M.check(await sb.from("client_profiles").upsert({ client_id: clientId, height_cm: Math.round(a.cm * 100) / 100, birth_date: a.bd, sex: a.sex || null,
          dominant_side: a.side || null, experience: a.exp, injuries: a.inj.trim() || null, units: a.u, updated_at: new Date().toISOString() }, { onConflict: "client_id" }));
        if (!last || (a.kgNew && Math.abs(last.kg - a.kg) >= 0.05)) {
          var unit = a.u === "metric" ? "kg" : "lb", today = M.today();
          var old = all.filter(function (w) { return w.date === today && onlyWeight(w.raw); });
          M.check(await sb.from("nutrition_logs").insert({ client_id: clientId, logged_on: today, bodyweight: r1(unit === "kg" ? a.kg : a.kg / LB), bw_unit: unit }));
          for (var k = 0; k < old.length; k++) M.check(await sb.from("nutrition_logs").delete().eq("id", old[k].id));
        }
        opts.onDone && opts.onDone();
      } catch (ex) { busy = false; next.disabled = back.disabled = false; syncNext(); M.toast("Couldn't save: " + ex.message); }
    }
    go(0);
    return form;
  }

  // The starting point is set once height, weight, birth date and years training are in.
  function complete(profile, logs) { var p = profile || {}; return p.height_cm != null && !!p.birth_date && !!p.experience && weighIns(logs).length > 0; }

  window.MSPProfile = { card: card, onboard: onboard, complete: complete, summary: summary, units: units, bmi: bmi, category: category, age: age, fmtWeight: fmtWeight, fmtHeight: fmtHeight, weighIns: weighIns, CAVEAT: CAVEAT };
})();
