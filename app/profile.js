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
  var SIDES = [["", "Not set"], ["right", "Right"], ["left", "Left"], ["both", "Both / no preference"]];
  var LEVELS = [["", "Not set"], ["beginner", "Beginner"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]];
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
    if (a != null) out.push(a + " yrs");
    if (p.dominant_side === "left" || p.dominant_side === "right") out.push(label(SIDES, p.dominant_side) + "-side dominant");
    if (p.experience) out.push(label(LEVELS, p.experience));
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
      h("div", { class: "row" }, hBox, h("label", { class: "f" }, "Weight", h("span", { class: "with-unit" }, wIn, wUnit), h("small", { class: "muted pf-hint", text: "A new weight is saved as today's weigh-in." }))),
      h("div", { class: "row" }, h("label", { class: "f" }, "Birth date", bdIn, ageOut), h("label", { class: "f" }, "Sex (optional)", sexSel)),
      h("div", { class: "row" }, h("label", { class: "f" }, "Dominant side", sideSel, h("small", { class: "muted pf-hint", text: "The hand or leg you'd naturally lead with." })),
        h("label", { class: "f" }, "Training experience", expSel, h("small", { class: "muted pf-hint", text: "Consistent training: under 1 year, 1 to 3 years, 3+ years." }))),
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

  window.MSPProfile = { card: card, summary: summary, units: units, bmi: bmi, category: category, age: age, fmtWeight: fmtWeight, fmtHeight: fmtHeight, weighIns: weighIns, CAVEAT: CAVEAT };
})();
