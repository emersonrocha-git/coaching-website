// Gym terms with a short, plain definition. glossify(root) underlines the first use of each term in a card or section
// (dotted, subtle) and shows the definition on hover, focus or tap, in one shared tooltip (#gloss-tip).
// glossObserve(root) does the same for content that is added later (the movement guide, the member tab).
// No dependencies. Styles: the .term / #gloss-tip rules in app/styles.css (copied into index.html and
// perfectform.html, which don't load that stylesheet).

// Term (shown in bold in the tooltip) → definition. One sentence, general audience.
export const GLOSSARY = {
  "ROM": "Range of motion: how far a joint moves during a rep, from start to finish.",
  "Range of motion": "How far a joint moves during a rep, from the start position to the end.",
  "Compound movement": "An exercise that moves two or more joints, so several muscles work at once.",
  "Full depth": "The lowest point a rep should reach for that movement, like thighs parallel in a squat.",
  "Full extension": "The point in a rep where the arm or leg is fully straight, under control.",
  "Flexion point": "The joint angle a rep must reach to count as full range, like 90° at the knee.",
  "Joint angle": "The angle at a joint, like the bend between your thigh and shin at the knee.",
  "Hinge": "Bending forward at the hips with a flat back, as in a deadlift.",
  "Lunge": "A split-stance exercise: one foot in front, you lower until your front thigh is about parallel and your back knee is near the floor.",
  "Horizontal push": "Pushing weight away from your chest, like a push-up or bench press.",
  "Vertical push": "Pushing weight straight up overhead, like a shoulder press.",
  "Horizontal pull": "Pulling weight toward your torso, like a row.",
  "Vertical pull": "Pulling from overhead down toward you, like a pull-up or lat pulldown.",
  "Side view": "Filming from your side, in profile, so the camera sees how far each joint bends.",
  "Stimulus": "The training signal a muscle gets from hard work, which pushes it to grow stronger.",
  "Physique": "The overall shape and look of your body, mostly from your muscle and body fat.",
  "Stretched position": "The point in a rep where the working muscle is at its longest, usually the bottom.",
  "Partial rep": "A rep that stops before full depth or full extension.",
  "Rep": "One repetition: one complete cycle of the movement, like one squat down and up.",
  "Parallel": "In a squat or lunge, the thigh is level with the floor.",
  "Hip crease": "The fold at the front of your hip, where your thigh meets your body as you bend.",
  "Torso": "Your body from your shoulders to your hips, without the arms and legs.",
  "Core": "The muscles around your middle, like your abs and lower back, that keep your spine steady.",
  "Brace": "Take a deep breath and tighten the muscles around your middle to keep your spine steady.",
  "Quads": "The quadriceps: four muscles on the front of the thigh that straighten the knee.",
  "Glutes": "Your buttock muscles. They straighten the hip, as when you stand up from a squat.",
  "Hamstrings": "The muscles on the back of the thigh. They bend the knee and straighten the hip.",
  "Lats": "The latissimus dorsi: wide muscles on the sides of your back that pull your arms down and back.",
  "Triceps": "The muscle on the back of the upper arm. It straightens the elbow.",
  "Biceps": "The muscle on the front of the upper arm. It bends the elbow.",
  "Upper back": "The muscles around your shoulder blades that pull your shoulders back and keep you upright.",
  "Lower back": "The muscles along your spine below the ribs. They keep your back straight as you bend.",
  "Deadlift": "Lifting a weight from the floor to standing by hinging at the hips, back flat.",
  "Romanian deadlift (RDL)": "A hinge from standing: knees slightly bent, hips push back as the weight lowers along your legs.",
  "Stiff-leg deadlift": "A hinge with your knees nearly straight, so the hamstrings stretch more.",
  "Good morning": "A hinge with a bar across your upper back: bend forward at the hips, then stand.",
  "Hip thrust": "With your upper back on a bench, you drive your hips up against a weight.",
  "Glute bridge": "Lying on your back with knees bent, you push your hips up off the floor.",
  "Lat pulldown": "A cable machine: you sit and pull a bar down to your upper chest.",
  "Dip": "Lowering and pressing your body up between two bars, using your arms.",
  "Row": "Pulling a weight toward your torso while your body stays still.",
};

// Other words that show the same definition. Each term also matches itself; plurals ("reps") match too.
export const ALIASES = {
  "ROM": ["ROM"],
  "Compound movement": ["compound movement", "compound exercise", "compound lift"],
  "Full depth": ["full depth"],
  "Flexion point": ["flexion point", "optimal flexion point"],
  "Hinge": ["hinge", "hinging"],
  "Brace": ["brace", "braced", "bracing"],
  "Quads": ["quads", "quadriceps"],
  "Romanian deadlift (RDL)": ["Romanian deadlift", "Romanian", "RDL"],
  "Stiff-leg deadlift": ["stiff-leg deadlift", "stiff-legged deadlift"],
  "Rep": ["rep"],
};
// Case matters for these (so "rom" or "rdl" inside other text never match).
const CASED = new Set(["ROM", "RDL"]);
// Words used on almost every line: underlined once per page, not once per paragraph.
const ONCE_PER_PAGE = new Set(["Rep", "Side view", "Torso", "Parallel", "Core", "Full depth"]);

// Never wrap inside these.
const SKIP = "a, button, label, select, option, input, textarea, summary, h1, h2, h3, h4, .mg-eg, code, pre, svg, script, style, noscript, [role=tab], [contenteditable], [data-no-gloss], [aria-hidden=true], .term, #gloss-tip";
// The card or section a term is counted in (first use per box), so a term is underlined once per card, not per line.
// A card counts as one box even when it has asides or sections inside.
const CARD = ".mg, .card, .feat, .step, details";
const BLOCK = CARD + ", article, aside, section, dialog, form";
const boxOf = (el, root) => (el && (el.closest(CARD) || el.closest(BLOCK))) || root;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
let RE = null; const ALIAS_TO = new Map();
function matcher() {
  if (RE) return RE;
  const list = [];
  Object.keys(GLOSSARY).forEach((term) => {
    (ALIASES[term] || [term]).forEach((a) => { list.push(a); ALIAS_TO.set(CASED.has(a) ? a : a.toLowerCase(), term); });
  });
  list.sort((a, b) => b.length - a.length);
  // words may be split by a space, a non-breaking space or a hyphen ("full-depth"); optional plural.
  // Case is checked in termOf (ROM and RDL must be in capitals).
  RE = new RegExp("(?<![\\w-])(" + list.map((a) => a.split(/[\s-]+/).map(esc).join("[\\s\\u00a0-]+")).join("|") + ")(?:e?s)?(?![\\w-])", "gi");
  return RE;
}
function termOf(word) {
  const w = word.replace(/[\s\u00a0-]+/g, " ");
  if (ALIAS_TO.has(w)) return ALIAS_TO.get(w);
  const lw = w.toLowerCase().replace(/-/g, " ");
  for (const [a, t] of ALIAS_TO) if (!CASED.has(a) && a.replace(/-/g, " ") === lw) return t;
  return null;
}

/* ---------- tooltip ---------- */
let tip = null, current = null, via = "", lastPointer = 0, raf = 0;
function ensureTip() {
  if (tip && tip.isConnected) return tip;
  tip = document.getElementById("gloss-tip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "gloss-tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true;
    document.body.appendChild(tip);
  }
  if (!ensureTip.wired) wire();
  return tip;
}
function place() {
  if (!current || !tip || tip.hidden) return;
  if (!current.isConnected) return hide();
  const r = current.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, gap = 8, edge = 12;
  tip.style.maxWidth = Math.min(280, vw - edge * 2) + "px";
  tip.style.left = "0px"; tip.style.top = "0px";
  const w = tip.offsetWidth, h = tip.offsetHeight;
  const left = Math.max(edge, Math.min(r.left + r.width / 2 - w / 2, vw - w - edge));
  let top = r.bottom + gap;
  if (top + h > vh - gap && r.top - gap - h >= gap) top = r.top - gap - h;
  top = Math.max(gap, Math.min(top, vh - h - gap));
  tip.style.left = Math.round(left) + "px"; tip.style.top = Math.round(top) + "px";
}
function show(t, how) {
  const term = t.dataset.term, def = GLOSSARY[term]; if (!def) return;
  ensureTip();
  if (current && current !== t) current.removeAttribute("aria-expanded");
  current = t; via = how || ""; t.setAttribute("aria-expanded", "true");
  tip.textContent = "";
  const b = document.createElement("b"); b.textContent = term;
  tip.append(b, " ", def);
  tip.hidden = false;
  place();
}
function hide() {
  if (current) current.removeAttribute("aria-expanded");
  current = null; via = ""; if (tip) tip.hidden = true;
}
const termAt = (n) => (n && n.nodeType === 1 && n.closest ? n.closest(".term") : null);
function wire() {
  ensureTip.wired = true;
  // mouse: hover shows, leaving hides
  document.addEventListener("pointerover", (e) => { if (e.pointerType !== "mouse") return; const t = termAt(e.target); if (t && t !== current) show(t, "hover"); });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType !== "mouse" || !current) return;
    const t = termAt(e.target); if (t && t === current && !t.contains(e.relatedTarget)) hide();
  });
  // touch and pen: a tap opens or closes the term; a tap anywhere else closes it
  document.addEventListener("pointerdown", (e) => {
    lastPointer = Date.now();
    const t = termAt(e.target);
    if (!t && current) hide();
  }, true);
  document.addEventListener("click", (e) => {
    const t = termAt(e.target); if (!t) return;
    e.preventDefault();
    // a second tap closes it (a tap on a term that is only open from hovering keeps it open)
    if (current === t && via === "tap" && e.pointerType && e.pointerType !== "mouse") hide(); else show(t, e.pointerType === "mouse" ? "hover" : "tap");
  });
  // keyboard: focus shows, Enter or Space toggles, Escape closes
  document.addEventListener("focusin", (e) => { const t = termAt(e.target); if (t && Date.now() - lastPointer > 400) show(t, "key"); });
  document.addEventListener("focusout", (e) => { const t = termAt(e.target); if (t && t === current) hide(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && current) { hide(); return; }
    const t = termAt(e.target);
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (current === t) hide(); else show(t, "key"); }
  });
  const follow = () => { if (!current || raf) return; raf = requestAnimationFrame(() => { raf = 0; place(); }); };
  window.addEventListener("scroll", follow, { passive: true, capture: true });
  window.addEventListener("resize", follow, { passive: true });
}

/* ---------- wrapping ---------- */
function skipped(node, root) {
  for (let n = node.parentElement; n && n !== root.parentElement; n = n.parentElement) if (n.matches(SKIP)) return true;
  return false;
}
// Wrap the first use of each term in each block under root. Safe to call again: wrapped words are skipped.
export function glossify(root, opts = {}) {
  root = root || document.body;
  if (!root || !root.ownerDocument) return 0;
  const re = matcher(), doc = root.ownerDocument;
  const texts = [];
  const walk = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim().length > 2 && !skipped(n, root) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  while (walk.nextNode()) texts.push(walk.currentNode);
  const seen = new Map(); // block → Set of terms already wrapped in it
  const have = (block) => {
    if (!seen.has(block)) seen.set(block, new Set(Array.from(block.querySelectorAll(".term")).filter((t) => boxOf(t.parentElement, root) === block).map((t) => t.dataset.term)));
    return seen.get(block);
  };
  let n = 0;
  texts.forEach((node) => {
    let text = node;
    const block = boxOf(node.parentElement, root);
    re.lastIndex = 0;
    let m;
    while (text && (m = re.exec(text.nodeValue))) {
      const term = termOf(m[1]);
      if (!term) continue;
      // "range of motion (ROM)": one underline, on ROM
      if (term === "Range of motion" && /^\s*\(ROM\b/.test(text.nodeValue.slice(m.index + m[0].length) + (text.nextSibling ? text.nextSibling.textContent : ""))) continue;
      const inBlock = have(block);
      if (inBlock.has(term)) continue;
      if (ONCE_PER_PAGE.has(term) && doc.querySelector('.term[data-term="' + term + '"]')) continue;
      const word = text.splitText(m.index);
      const rest = word.splitText(m[0].length);
      const span = doc.createElement("span");
      span.className = "term"; span.tabIndex = 0;
      span.setAttribute("role", "button"); span.setAttribute("aria-describedby", "gloss-tip"); span.dataset.term = term;
      word.replaceWith(span); span.appendChild(word);
      inBlock.add(term); n++;
      text = rest; re.lastIndex = 0;
    }
  });
  if (n || opts.tip !== false) ensureTip();
  return n;
}

// Run glossify on root now and again (debounced) whenever content is added under it. Its own wrapping is ignored.
export function glossObserve(root, opts = {}) {
  root = root || document.body;
  if (!root) return { disconnect() {} };
  let timer = 0;
  const cfg = { childList: true, subtree: true };
  // Only new text outside skipped parts counts (a live HUD or an SVG redrawn every frame doesn't).
  const counts = (r) => !(r.target.nodeType === 1 && r.target.closest(SKIP)) &&
    Array.from(r.addedNodes).some((a) => a.nodeType === 3 ? a.nodeValue.trim() : a.nodeType === 1 && !a.matches(SKIP));
  const mo = new MutationObserver((list) => {
    if (!timer && list.some(counts)) timer = setTimeout(run, opts.delay || 120);
  });
  function run() {
    clearTimeout(timer); timer = 0;
    mo.disconnect();
    try { glossify(root, opts); } finally { mo.takeRecords(); mo.observe(root, cfg); }
  }
  run();
  return { run, disconnect() { clearTimeout(timer); mo.disconnect(); } };
}
