// Apple Health export, read on this device. The Health app's "Export All Health Data" makes export.zip, with
// apple_health_export/export.xml inside (often hundreds of MB, one line per sample). This reads it as a stream:
// nothing is uploaded and the file is never held in memory whole. Out comes one row per day:
//
//   readAppleHealth(file, { since, until, onProgress(0..1), signal })
//     -> { days: [{ day, steps, sleep_hours, resting_hr, active_kcal }], records, sources, exported, file }
//
// file: the export.zip, or the export.xml from inside it. since / until: "YYYY-MM-DD" (days outside are skipped).
// exported: the day the file was made (that day's steps and energy are not a full day's).
// Two devices often record the same thing (an iPhone and a Watch both count steps), and the file holds both, so a
// day's steps, active energy and sleep are taken from the one source with the most that day. The Health app merges
// sources minute by minute, so its own totals can be a little higher. Days with an Apple Watch carry Apple's own
// merged active energy (ActivitySummary), which is used when it is there.
// No dependencies. Loaded only when a member picks a file (app/health.js).

const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true);
const u64 = (v, o) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 4294967296;
const fail = (code, message) => Object.assign(new Error(message), { code });
const SHORT = "This file couldn't be read to the end. Export it again from the Health app and choose the new file.";

/* ---------- zip: the list of files, from the directory at its end ---------- */
async function zipEntries(file) {
  const size = file.size, len = Math.min(size, 65557 + 20); // the end record, its comment, and the zip64 locator before it
  const tail = new DataView(await file.slice(size - len).arrayBuffer());
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50 && i + 22 + u16(tail, i + 20) === tail.byteLength) { e = i; break; }
  if (e < 0) throw fail("zip", "This zip file can't be read.");
  let cdSize = u32(tail, e + 12), cdOff = u32(tail, e + 16);
  if (u16(tail, e + 10) === 0xFFFF || cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF) { // zip64 (a file over 4 GB)
    const l = e - 20;
    if (l < 0 || u32(tail, l) !== 0x07064b50) throw fail("zip", "This zip file can't be read.");
    const at = u64(tail, l + 8), z = new DataView(await file.slice(at, at + 56).arrayBuffer());
    if (z.byteLength < 56 || u32(z, 0) !== 0x06064b50) throw fail("zip", "This zip file can't be read.");
    cdSize = u64(z, 40); cdOff = u64(z, 48);
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer()), dec = new TextDecoder(), out = [];
  for (let p = 0; p + 46 <= cd.byteLength && u32(cd, p) === 0x02014b50;) {
    const nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32);
    let comp = u32(cd, p + 20), raw = u32(cd, p + 24), off = u32(cd, p + 42);
    // zip64: the real sizes sit in extra field 1, in this order, only for the fields that are all ones
    for (let x = p + 46 + nl, xe = x + xl; x + 4 <= xe; x += 4 + u16(cd, x + 2)) {
      if (u16(cd, x) !== 1) continue;
      let q = x + 4;
      if (raw === 0xFFFFFFFF) { raw = u64(cd, q); q += 8; }
      if (comp === 0xFFFFFFFF) { comp = u64(cd, q); q += 8; }
      if (off === 0xFFFFFFFF) off = u64(cd, q);
    }
    out.push({ name: dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl)), method: u16(cd, p + 10), comp, raw, off });
    p += 46 + nl + xl + cl;
  }
  return out;
}
// The records file: export.xml, or, where a phone in another language names it differently, the largest .xml that
// isn't the clinical document (export_cda.xml).
function pickExport(entries) {
  const xml = entries.filter((e) => /\.xml$/i.test(e.name) && !/(^|\/)\._|__MACOSX/.test(e.name));
  return xml.find((e) => /(^|\/)export\.xml$/i.test(e.name)) || xml.filter((e) => !/cda/i.test(e.name)).sort((a, b) => b.raw - a.raw)[0] || null;
}
// counts the bytes that pass, for the progress bar
const counter = (onBytes) => new TransformStream({ transform(chunk, ctl) { onBytes(chunk.byteLength); ctl.enqueue(chunk); } });
async function textSource(file, onBytes) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4B && head[2] === 3 && head[3] === 4;
  if (!isZip) return { stream: file.stream().pipeThrough(counter(onBytes)), total: file.size, raw: 0, name: file.name || "export.xml" };
  const en = pickExport(await zipEntries(file));
  if (!en) throw fail("noexport", "There's no export.xml in this zip. Choose the export.zip that the Health app made.");
  const lh = new DataView(await file.slice(en.off, en.off + 30).arrayBuffer());
  if (lh.byteLength < 30 || u32(lh, 0) !== 0x04034b50) throw fail("zip", "This zip file can't be read.");
  const start = en.off + 30 + u16(lh, 26) + u16(lh, 28);
  let stream = file.slice(start, start + en.comp).stream().pipeThrough(counter(onBytes));
  if (en.method === 8) {
    let inflate;
    try { inflate = new DecompressionStream("deflate-raw"); } catch (x) { throw fail("old", "This browser can't open zip files. Update your phone's software, or unzip the file and choose export.xml."); }
    stream = stream.pipeThrough(inflate);
  } else if (en.method !== 0) throw fail("zip", "This zip file uses a compression this page can't read. Unzip it and choose export.xml.");
  return { stream, total: en.comp, raw: en.raw, name: en.name };
}

/* ---------- the records ---------- */
// one opening tag of a sample this page keeps, or of a day's activity summary
const TAG = /<(?:Record type="HK(?:QuantityTypeIdentifier(StepCount|RestingHeartRate|ActiveEnergyBurned)|CategoryTypeIdentifier(SleepAnalysis))"|(ActivitySummary) )[^>]*>/g;
const attr = (tag, name) => { const i = tag.indexOf(" " + name + '="'); if (i < 0) return null; const s = i + name.length + 3, e = tag.indexOf('"', s); return e < 0 ? null : tag.slice(s, e); };
const kcal = (v, unit) => (/^kj$/i.test(unit || "") ? v / 4.184 : v); // "Cal" and "kcal" are the same thing
// "2026-01-01 08:00:00 -0500" -> [the instant, the clock time as written] in ms
function when(s) {
  if (!s || s.length < 19) return null;
  const wall = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19));
  if (!isFinite(wall)) return null;
  const off = s.length >= 25 ? (s.charAt(20) === "-" ? -1 : 1) * (+s.slice(21, 23) * 60 + +s.slice(23, 25)) : 0;
  return [wall - (isFinite(off) ? off : 0) * 60000, wall];
}
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const unescapeXml = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (m, d, x, n) => d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[n.toLowerCase()]);
// total length of a set of intervals, overlaps counted once
function span(list) {
  list.sort((a, b) => a[0] - b[0]);
  let sum = 0, s = null, e = null;
  for (const [a, b] of list) { if (e == null || a > e) { if (e != null) sum += e - s; s = a; e = b; } else if (b > e) e = b; }
  return e == null ? 0 : sum + e - s;
}
const top = (bySource) => { let m = 0; for (const k in bySource) if (bySource[k] > m) m = bySource[k]; return m; };

export async function readAppleHealth(file, opts = {}) {
  const since = opts.since || "0000-00-00", until = opts.until || "9999-99-99";
  const inRange = (day) => day >= since && day <= until;
  let read = 0, total = 1;
  const src = await textSource(file, (n) => { read += n; });
  total = src.total || 1;
  const steps = {}, energy = {}, summary = {}, rhr = {}, sleep = {}, sources = new Set();
  let records = 0, sawHealth = false, exported = null, headLeft = 8192;
  const add = (map, day, source, v) => { const d = map[day] || (map[day] = {}); d[source] = (d[source] || 0) + v; };

  function scan(text) {
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(text))) {
      const tag = m[0];
      if (m[3]) { // a day's summary (Apple Watch): Apple's own merged active energy
        const day = attr(tag, "dateComponents"), v = parseFloat(attr(tag, "activeEnergyBurned"));
        if (day && inRange(day) && v > 0) { summary[day] = kcal(v, attr(tag, "activeEnergyBurnedUnit")); records++; }
        continue;
      }
      const start = attr(tag, "startDate"); if (!start) continue;
      const source = attr(tag, "sourceName") || "";
      if (m[2]) { // sleep: a stretch asleep (or in bed), counted to the day it ends on (evenings from 18:00 belong to the next day)
        const a = when(start), b = when(attr(tag, "endDate")), v = attr(tag, "value") || "";
        if (!a || !b || b[0] <= a[0] || b[0] - a[0] > 864e5) continue;
        const kind = v.indexOf("Asleep") >= 0 ? "asleep" : v.indexOf("InBed") >= 0 ? "inbed" : null; if (!kind) continue;
        const day = iso(a[1] + 6 * 36e5); if (!inRange(day)) continue;
        const d = sleep[day] || (sleep[day] = {}), s = d[source] || (d[source] = { asleep: [], inbed: [] });
        s[kind].push([a[0], b[0]]); sources.add(source); records++;
        continue;
      }
      const day = start.slice(0, 10); if (!inRange(day)) continue;
      const v = parseFloat(attr(tag, "value")); if (!(v >= 0)) continue;
      if (m[1] === "StepCount") add(steps, day, source, v);
      else if (m[1] === "ActiveEnergyBurned") add(energy, day, source, kcal(v, attr(tag, "unit")));
      else { const r = rhr[day] || (rhr[day] = [0, 0]); r[0] += v; r[1]++; }
      sources.add(source); records++;
    }
  }

  const reader = src.stream.getReader(), dec = new TextDecoder("utf-8");
  let carry = "", last = Date.now(), bytes = 0;
  try {
    for (;;) {
      if (opts.signal && opts.signal.aborted) throw fail("stopped", "Stopped.");
      const { done, value } = await reader.read();
      if (!done) bytes += value.byteLength;
      let text = carry + (done ? dec.decode() : dec.decode(value, { stream: true }));
      if (!sawHealth && text.indexOf("<HealthData") >= 0) sawHealth = true;
      // a tag cut off by the end of this piece waits for the next one
      const lt = text.lastIndexOf("<");
      if (!done && lt >= 0 && text.indexOf(">", lt) < 0) { carry = text.slice(lt); text = text.slice(0, lt); } else carry = "";
      // the day the file was made stands right after the opening tag
      if (exported === null && sawHealth) { const m = /<ExportDate value="(\d{4}-\d{2}-\d{2})/.exec(text); if (m) exported = m[1]; else if ((headLeft -= text.length) <= 0) exported = ""; }
      scan(text);
      if (done) break;
      // let the page draw (and the Stop button work) between pieces
      if (Date.now() - last > 60) { if (opts.onProgress) opts.onProgress(Math.min(1, read / total)); await new Promise((r) => setTimeout(r, 0)); last = Date.now(); }
    }
  } catch (x) {
    try { await reader.cancel(); } catch (y) {}
    if (x && x.code) throw x;
    throw fail("read", SHORT);
  }
  // A damaged zip can unpack without an error but come out short: its directory says how long the file should be.
  // (Compared in 32 bits, since some zip writers store only that much of a size over 4 GB.)
  if (src.raw > 0 && bytes % 4294967296 !== src.raw % 4294967296) throw fail("read", SHORT);
  if (!sawHealth) throw fail("nothealth", "This isn't an Apple Health export. In the Health app, tap your picture, then Export All Health Data, and choose that file.");
  if (opts.onProgress) opts.onProgress(1);

  const all = new Set([...Object.keys(steps), ...Object.keys(energy), ...Object.keys(summary), ...Object.keys(rhr), ...Object.keys(sleep)]);
  const days = [...all].sort().map((day) => {
    const row = { day, steps: null, sleep_hours: null, resting_hr: null, active_kcal: null };
    if (steps[day]) row.steps = Math.min(200000, Math.round(top(steps[day])));
    const en = summary[day] || (energy[day] ? top(energy[day]) : 0);
    if (en > 0) row.active_kcal = Math.min(20000, Math.round(en));
    if (rhr[day]) { const v = Math.round(rhr[day][0] / rhr[day][1]); if (v >= 20 && v <= 250) row.resting_hr = v; }
    if (sleep[day]) {
      let asleep = 0, inbed = 0;
      for (const k in sleep[day]) { asleep = Math.max(asleep, span(sleep[day][k].asleep)); inbed = Math.max(inbed, span(sleep[day][k].inbed)); }
      const ms = asleep || inbed; // a phone without a Watch only knows the time in bed
      if (ms > 0) row.sleep_hours = Math.min(24, Math.round(ms / 36e5 * 100) / 100);
    }
    return row;
  }).filter((r) => r.steps != null || r.sleep_hours != null || r.resting_hr != null || r.active_kcal != null);
  return { days, records, sources: [...sources].filter(Boolean).map(unescapeXml).sort(), exported: exported || null, file: src.name };
}
