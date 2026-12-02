"use strict";
// Wait for load: Firefox finishes setting up browser elements only then.
window.addEventListener("load", () => {
/* =====================================================================
   0. Small helpers
   ===================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const stage = $("#stage"), shield = $("#shield"), hint = $("#hint");
const GAP = 8, MIN_W = 220, MIN_H = 140;
let shown = true;   // false while another tab is in front
const isShown = () => shown && document.visibilityState === "visible";
function tick() {
  const d = new Date();
  $("#clock").textContent = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) +
    " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
tick(); setInterval(tick, 15000);

/* =====================================================================
   1. Saved state (layout, floating windows, minimised, usage, custom panels)
   ===================================================================== */
const DEFAULT_LAYOUT = () => ({
  cols: [
    { w: 1,    items: [{ id: "wiki", h: 1 }, { id: "chat", h: 1 }] },
    { w: 1.25, items: [{ id: "yt", h: 1 },   { id: "x", h: 1 }] },
    { w: 1,    items: [{ id: "tech", h: 1 }] },
  ],
  floating: {},   // id -> {x, y, w, h, z}
  min: [],        // minimised panel ids
});
let st = Object.assign(DEFAULT_LAYOUT(), { auto: true, usage: {}, custom: [] });
try { Object.assign(st, JSON.parse(Services.prefs.getStringPref("workspace.layout", "{}"))); } catch (e) {}
let maxed = null;                       // not saved: a fresh tab starts un-maximised
const save = () => { try { Services.prefs.setStringPref("workspace.layout", JSON.stringify(st)); } catch (e) {} };
const ask = (text) => Services.prompt.confirm(window, "Workspace", text);
const openTab = (url) => { if (/^https?:/i.test(url)) window.browsingContext.topChromeWindow.openWebLinkIn(url, "tab"); };

/* =====================================================================
   2. Panel factory: builds the DOM for one panel and wires its buttons
   ===================================================================== */
const PANELS = {};   // id -> panel api

function makePanel(cfg) {
  const root = el("section", "panel"); root.dataset.id = cfg.id;
  const bar = el("div", "bar");
  const name = el("span", "name", cfg.icon + " " + cfg.name);
  name.title = "Drag the bar to move or attach this panel (floating: hold Shift to attach). Double-click to maximise.";
  const host = el("span", "host");   // always shows which site is really in the panel
  bar.append(name, host);
  let form = null;
  if (cfg.placeholder) {
    form = el("form"); const inp = el("input"); inp.name = "q"; inp.placeholder = cfg.placeholder; inp.autocomplete = "off";
    form.append(inp); bar.append(form);
  } else bar.append(el("span", "spacer"));
  const btn = (act, label, title) => {
    const b = el("button", "btn", label); b.dataset.act = act; b.title = title;
    bar.append(b); return b;
  };
  btn("prev", "‹", "Previous page");
  if (cfg.list) btn("back", "⟵", "Back to results");
  if (cfg.onFeed) btn("feed", "☰", "Latest headlines");
  if (cfg.home) btn("home", "⌂", "Home");
  btn("reload", "↻", "Refresh this panel");
  btn("open", "↗", "Open in a new tab");
  btn("min", "–", "Minimise (brings it back from the top bar)");
  btn("float", "⧉", "Float above the others / attach back");
  btn("max", "⤢", "Maximise / restore (Esc)");
  if (cfg.closable) btn("close", "✕", "Remove this panel");

  const body = el("div", "body");
  // A real content browser: the site is top-level, in its own process, with its normal cookies.
  const frame = document.createXULElement("browser");
  for (const [k, v] of Object.entries({ type: "content", remote: "true", maychangeremoteness: "true",
    messagemanagergroup: "browsers", nodefaultsrc: "true" })) frame.setAttribute(k, v);
  body.append(frame);
  let list = null;
  if (cfg.list) { list = el("div", "list hidden"); body.append(list); }
  root.append(bar, body);
  if (cfg.note) root.append(el("div", "note", cfg.note));
  root.append(el("div", "grip"));
  stage.append(root);

  let link = cfg.home || "";
  const listener = {
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    onLocationChange(wp, req, uri) {
      if (!wp.isTopLevel || uri.spec === "about:blank") return;
      link = uri.spec; host.title = uri.spec;
      host.textContent = uri.schemeIs("https") ? "🔒 " + uri.host : uri.spec;
    },
    onStateChange() {}, onProgressChange() {}, onStatusChange() {}, onSecurityChange() {}, onContentBlockingEvent() {},
  };
  const listen = () => { try { frame.addProgressListener(listener, Ci.nsIWebProgress.NOTIFY_LOCATION); } catch (e) {} };
  const api = {
    listener,          // keep a reference: Firefox only holds it weakly
    id: cfg.id, cfg, root, bar, frame, list, form,
    // trusted = an address you chose yourself (like typing it in the address bar).
    // Links taken from search results or feeds are loaded like an ordinary link instead.
    go(url, trusted = false) {
      if (!/^https?:\/\//i.test(url)) return;      // never load privileged addresses
      link = url; api.showFrame();
      frame.fixupAndLoadURIString(url, { triggeringPrincipal: trusted
        ? Services.scriptSecurityManager.getSystemPrincipal() : Services.scriptSecurityManager.createNullPrincipal({}) });
    },
    showFrame() { frame.classList.remove("hidden"); if (list) list.classList.add("hidden"); },
    showList() { if (list) { list.classList.remove("hidden"); frame.classList.add("hidden"); } },
    setOpen(url) { link = url; },
  };
  listen();
  frame.addEventListener("DidChangeBrowserRemoteness", () => { listen(); syncActive(); });
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "home") api.go(cfg.home, true);
    else if (act === "reload") { if (frame.classList.contains("hidden")) { if (form && form.q.value.trim()) form.requestSubmit(); else if (cfg.onFeed) cfg.onFeed(api); } else frame.reload(); }
    else if (act === "prev") { if (!frame.classList.contains("hidden") && frame.canGoBackIgnoringUserInteraction) frame.goBack(false); }
    else if (act === "open") openTab(link);
    else if (act === "back") api.showList();
    else if (act === "feed") cfg.onFeed(api);
    else if (act === "min") minimise(cfg.id);
    else if (act === "max") toggleMax(cfg.id);
    else if (act === "float") toggleFloat(cfg.id);
    else if (act === "close") removeCustom(cfg.id);
  });
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault(); const q = form.q.value.trim(); if (q) cfg.onSearch(q, api);
  });
  bar.addEventListener("dblclick", (e) => { if (!e.target.closest("input,button,a")) toggleMax(cfg.id); });
  bar.addEventListener("pointerdown", (e) => startPanelDrag(e, api));
  $(".grip", root).addEventListener("pointerdown", (e) => startResizeFloat(e, api));
  root.addEventListener("pointerdown", () => { if (st.floating[cfg.id]) raise(cfg.id); markActive(cfg.id); }, true);
  root.addEventListener("pointerenter", () => { hovered = cfg.id; });
  root.addEventListener("pointerleave", () => { if (hovered === cfg.id) hovered = null; });
  PANELS[cfg.id] = api;
  if (cfg.home) api.go(cfg.home, true);
  if (cfg.init) cfg.init(api);
  return api;
}

/* =====================================================================
   3. Built-in panels
   ===================================================================== */
// ---- Wikipedia: search API in the panel, articles in the panel ----
const WIKI = "https://en.m.wikipedia.org/wiki/";
makePanel({
  id: "wiki", icon: "📚", name: "Wikipedia", home: WIKI + "Main_Page", placeholder: "Search Wikipedia…", list: true,
  async onSearch(q, p) {
    p.list.replaceChildren(el("div", "msg", "Searching…")); p.showList();
    try {
      const url = "https://en.wikipedia.org/w/api.php?" + new URLSearchParams({
        action: "query", format: "json", origin: "*", generator: "search", gsrsearch: q, gsrlimit: "20",
        prop: "pageimages|extracts", exintro: "1", explaintext: "1", exsentences: "2", exlimit: "max",
        piprop: "thumbnail", pithumbsize: "120", pilimit: "max" });
      const data = await (await fetch(url)).json();
      const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => a.index - b.index);
      p.list.replaceChildren();
      if (!pages.length) return p.list.append(el("div", "msg", "No results for “" + q + "”."));
      for (const pg of pages) {
        const it = el("div", "item");
        if (pg.thumbnail) { const img = el("img"); img.src = pg.thumbnail.source; img.width = 64; img.height = 64; it.append(img); }
        const txt = el("div"); txt.append(el("div", "t", pg.title), el("div", "s", pg.extract || ""));
        it.append(txt);
        it.onclick = () => p.go(WIKI + encodeURIComponent(pg.title.replace(/ /g, "_")));
        p.list.append(it);
      }
    } catch (err) { p.list.replaceChildren(el("div", "msg", "Wikipedia search failed: " + err.message)); }
  },
});

// ---- YouTube: keyless search in the panel, plays on the watch page in the panel ----
const ytText = (r) => (r && (r.simpleText || (r.runs || []).map((x) => x.text).join(""))) || "";
makePanel({
  id: "yt", icon: "▶️", name: "YouTube", placeholder: "Search YouTube…", list: true,
  async onSearch(q, p) {
    p.setOpen("https://www.youtube.com/results?search_query=" + encodeURIComponent(q));
    p.list.replaceChildren(el("div", "msg", "Searching…")); p.showList();
    const vids = [];
    try {
      // YouTube's own search endpoint (no key). text/plain avoids a CORS preflight.
      const body = { context: { client: { clientName: "WEB", clientVersion: "2.20261201.00.00", hl: "en" } }, query: q };
      const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false",
        { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) });
      (function walk(o) {
        if (!o || typeof o !== "object") return;
        if (o.videoRenderer && o.videoRenderer.videoId) { vids.push(o.videoRenderer); return; }
        for (const k in o) walk(o[k]);
      })(await res.json());
    } catch (err) { console.warn("YouTube search failed", err); }
    if (!vids.length) return p.go("https://www.youtube.com/results?search_query=" + encodeURIComponent(q));
    const grid = el("div", "yt-grid");
    for (const v of vids) {
      const card = el("div", "vid"), th = el("div", "thumb"), img = el("img");
      img.loading = "lazy"; img.src = "https://i.ytimg.com/vi/" + v.videoId + "/mqdefault.jpg";
      th.append(img);
      const dur = ytText(v.lengthText); if (dur) th.append(el("span", "dur", dur));
      card.append(th, el("div", "t", ytText(v.title)),
        el("div", "s", [ytText(v.ownerText), ytText(v.shortViewCountText || v.viewCountText), ytText(v.publishedTimeText)].filter(Boolean).join(" · ")));
      card.onclick = () => p.go("https://www.youtube.com/watch?v=" + v.videoId);
      grid.append(card);
    }
    p.list.replaceChildren(grid);
  },
  init(p) {
    const box = el("div"); box.append(el("div", "msg", "Search above, or pick one:"));
    const chips = el("div", "chips");
    for (const c of ["Tech news", "Lo-fi music", "Coding tutorials", "Science explained", "Comedy", "Podcasts"]) {
      const b = el("button", "chipbtn", c);
      b.onclick = () => { p.form.q.value = c; p.form.requestSubmit(); };
      chips.append(b);
    }
    box.append(chips); p.list.replaceChildren(box); p.showList();
  },
});

// ---- How-To Geek: full site + RSS headlines ----
const HTG = "https://www.howtogeek.com/";
async function loadFeed(p) {
  p.list.replaceChildren(el("div", "msg", "Loading headlines…")); p.showList();
  try {
    const xml = new DOMParser().parseFromString(await (await fetch(HTG + "feed/")).text(), "text/xml");
    p.list.replaceChildren();
    for (const item of [...xml.querySelectorAll("item")].slice(0, 30)) {
      const get = (n) => (item.getElementsByTagName(n)[0] || {}).textContent || "";
      const it = el("div", "item"), txt = el("div");
      const enc = item.getElementsByTagName("enclosure")[0];
      if (enc && enc.getAttribute("url")) { const img = el("img"); img.src = enc.getAttribute("url"); img.width = 96; img.height = 54; it.append(img); }
      const when = get("pubDate") ? new Date(get("pubDate")).toLocaleString() : "";
      const desc = new DOMParser().parseFromString(get("description"), "text/html").body.textContent.trim();
      txt.append(el("div", "t", get("title")), el("div", "s", (when ? when + " — " : "") + desc));
      it.append(txt);
      const link = get("link");
      it.onclick = () => link.startsWith("https://") && p.go(link);
      p.list.append(it);
    }
  } catch (err) { p.list.replaceChildren(el("div", "msg", "Could not load headlines: " + err.message)); }
}
makePanel({
  id: "tech", icon: "💻", name: "How-To Geek", home: HTG, placeholder: "Search How-To Geek…", list: true,
  onSearch: (q, p) => p.go(HTG + "search/?q=" + encodeURIComponent(q)),
  onFeed: (p) => p.list.classList.contains("hidden") ? loadFeed(p) : p.showFrame(),
});

// ---- ChatGPT and X ----
makePanel({ id: "chat", icon: "💬", name: "ChatGPT", home: "https://chatgpt.com/" });
makePanel({ id: "x", icon: "𝕏", name: "", home: "https://x.com/home", placeholder: "Search X…",
  onSearch: (q, p) => p.go("https://x.com/search?src=typed_query&q=" + encodeURIComponent(q)) });

/* =====================================================================
   4. Custom panels (any website)
   ===================================================================== */
function toUrl(v) {
  v = v.trim();
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[^\s]+\.[^\s]{2,}$/.test(v)) return "https://" + v;
  return "https://duckduckgo.com/?q=" + encodeURIComponent(v);
}
function makeCustom(c) {
  makePanel({
    id: c.id, icon: "🌐", name: c.name, home: c.url, closable: true, placeholder: "Address or search…",
    onSearch: (q, p) => p.go(toUrl(q), true),
  });
}
st.custom.forEach(makeCustom);

function addCustom(name, url) {
  const c = { id: "c" + Date.now().toString(36), name: name.trim() || "Panel", url: toUrl(url) };
  st.custom.push(c);
  makeCustom(c);
  // Put it in the column that has the fewest panels.
  const col = st.cols.slice().sort((a, b) => a.items.length - b.items.length)[0];
  if (col) col.items.push({ id: c.id, h: 1 }); else st.cols.push({ w: 1, items: [{ id: c.id, h: 1 }] });
  save(); layout();
}
function removeCustom(id) {
  const c = st.custom.find((x) => x.id === id);
  if (!c || !ask("Remove the “" + c.name + "” panel?")) return;
  st.custom = st.custom.filter((x) => x.id !== id);
  PANELS[id].root.remove(); delete PANELS[id]; delete st.usage[id];
  if (maxed === id) maxed = null;
  normalize(); save(); layout();
}
const dlg = $("#addDlg");
$("#addBtn").onclick = () => { $("#addName").value = ""; $("#addUrl").value = ""; dlg.showModal(); };
for (const [n, u] of [["GitHub", "github.com"], ["Reddit", "reddit.com"], ["Hacker News", "news.ycombinator.com"],
                      ["Google Translate", "translate.google.com"], ["The Verge", "theverge.com"], ["Spotify", "open.spotify.com"]]) {
  const b = el("button", "chipbtn", n); b.type = "button";
  b.onclick = () => { $("#addName").value = n; $("#addUrl").value = u; };
  $("#presets").append(b);
}
dlg.addEventListener("close", () => { if (dlg.returnValue === "ok") addCustom($("#addName").value, $("#addUrl").value); });

/* =====================================================================
   5. Layout engine
   Docked panels live in columns: st.cols = [{w, items:[{id,h}]}].
   Width of a column ∝ w × usage factor, height of a panel ∝ h × usage factor.
   Panels are only ever MOVED with CSS (left/top/width/height), never
   re-parented in the DOM, because moving a browser in the DOM reloads it.
   ===================================================================== */
function normalize() {
  const ids = Object.keys(PANELS), seen = new Set();
  for (const id of Object.keys(st.floating)) { if (!ids.includes(id)) delete st.floating[id]; else seen.add(id); }
  for (const c of st.cols) c.items = c.items.filter((it) => ids.includes(it.id) && !seen.has(it.id) && seen.add(it.id));
  st.cols = st.cols.filter((c) => c.items.length);
  for (const id of ids) if (!seen.has(id)) {
    const col = st.cols.slice().sort((a, b) => a.items.length - b.items.length)[0];
    if (col) col.items.push({ id, h: 1 }); else st.cols.push({ w: 1, items: [{ id, h: 1 }] });
  }
  st.min = st.min.filter((id) => ids.includes(id));
}

const factor = {};     // id -> smoothed auto-size factor (1 = neutral)
const F = (id) => (st.auto ? (factor[id] || 1) : 1);
let rects = {};        // id -> {x,y,w,h} of every visible docked panel (for drag & drop)
let colGeom = [];      // visible columns with pixel geometry (for splitters)

function place(p, r) {
  const s = p.root.style;
  s.left = r.x + "px"; s.top = r.y + "px"; s.width = r.w + "px"; s.height = r.h + "px";
}

function layout() {
  normalize();
  const W = stage.clientWidth, H = stage.clientHeight;
  stage.querySelectorAll(".split").forEach((s) => s.remove());
  rects = {}; colGeom = [];

  const vis = st.cols.map((c) => ({ c, items: c.items.filter((it) => !st.min.includes(it.id)) })).filter((v) => v.items.length);
  const colWeight = (v) => v.c.w * Math.max(...v.items.map((it) => F(it.id)));
  const totalW = vis.reduce((s, v) => s + colWeight(v), 0);
  const availW = W - GAP * Math.max(0, vis.length - 1);
  let x = 0;
  vis.forEach((v, ci) => {
    const cw = availW * colWeight(v) / totalW;
    const totalH = v.items.reduce((s, it) => s + it.h * F(it.id), 0);
    const availH = H - GAP * (v.items.length - 1);
    let y = 0; const g = { v, x, w: cw, items: [] };
    for (const it of v.items) {
      const ih = availH * it.h * F(it.id) / totalH;
      rects[it.id] = { x, y, w: cw, h: ih };
      g.items.push({ it, y, h: ih });
      y += ih + GAP;
    }
    colGeom.push(g);
    x += cw + GAP;
  });

  for (const [id, p] of Object.entries(PANELS)) {
    const fl = st.floating[id];
    p.root.classList.toggle("gone", st.min.includes(id));
    p.root.classList.toggle("floating", !!fl && maxed !== id);
    p.root.classList.toggle("max", maxed === id);
    $("[data-act=float]", p.bar).textContent = fl ? "📌" : "⧉";
    $("[data-act=float]", p.bar).title = fl ? "Attach back into the layout" : "Float above the others";
    if (maxed === id) place(p, { x: 0, y: 0, w: W, h: H });
    else if (fl) {
      fl.w = clamp(fl.w, MIN_W, W); fl.h = clamp(fl.h, MIN_H, H);
      fl.x = clamp(fl.x, 0, W - fl.w); fl.y = clamp(fl.y, 0, H - fl.h);
      place(p, fl); p.root.style.zIndex = 40 + (fl.z || 0);
    } else if (rects[id]) { place(p, rects[id]); p.root.style.zIndex = ""; }
  }
  drawSplitters();
  renderDock();
  syncActive();
}

/* ---------- splitters (drag to resize docked panels) ---------- */
function drawSplitters() {
  colGeom.forEach((g, ci) => {
    const next = colGeom[ci + 1];
    if (next) {
      const s = el("div", "split v");
      Object.assign(s.style, { left: (g.x + g.w) + "px", top: 0, width: GAP + "px", height: "100%" });
      s.addEventListener("pointerdown", (e) => dragSplit(e, s, "v", g, next));
      stage.append(s);
    }
    g.items.forEach((row, ri) => {
      const below = g.items[ri + 1]; if (!below) return;
      const s = el("div", "split h");
      Object.assign(s.style, { left: g.x + "px", top: (row.y + row.h) + "px", width: g.w + "px", height: GAP + "px" });
      s.addEventListener("pointerdown", (e) => dragSplit(e, s, "h", row, below));
      stage.append(s);
    });
  });
}
function withShield(cursor, onMove, onUp) {
  shield.style.display = "block"; shield.style.cursor = cursor; stage.classList.add("instant");
  const move = (e) => onMove(e);
  const up = (e) => {
    shield.style.display = "none"; stage.classList.remove("instant");
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
    onUp && onUp(e);
  };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
}
function dragSplit(e, s, dir, a, b) {
  e.preventDefault(); s.classList.add("live");
  const start = dir === "v" ? e.clientX : e.clientY;
  const pa = dir === "v" ? a.w : a.h, pb = dir === "v" ? b.w : b.h;           // pixel sizes at start
  const objA = dir === "v" ? a.v.c : a.it, objB = dir === "v" ? b.v.c : b.it;  // weights we change
  const key = dir === "v" ? "w" : "h", wa = objA[key], wb = objB[key];
  const min = dir === "v" ? MIN_W : MIN_H;
  withShield(dir === "v" ? "col-resize" : "row-resize", (ev) => {
    const d = clamp((dir === "v" ? ev.clientX : ev.clientY) - start, min - pa, pb - min);
    // Pixel size ∝ weight, so scale each weight by its pixel ratio (the pair's total stays the same).
    objA[key] = wa * (pa + d) / pa; objB[key] = wb * (pb - d) / pb;
    layout();
  }, () => { save(); });
}

/* =====================================================================
   6. Minimise / maximise / float / attach (drag & drop)
   ===================================================================== */
function renderDock() {
  const dock = $("#dock"); dock.replaceChildren();
  for (const id of st.min) {
    const p = PANELS[id]; if (!p) continue;
    const b = el("button", "chipbtn", p.cfg.icon + " " + (p.cfg.name || "X"));
    b.title = "Bring back"; b.onclick = () => { st.min = st.min.filter((m) => m !== id); save(); layout(); markActive(id); };
    dock.append(b);
  }
}
function minimise(id) { if (!st.min.includes(id)) st.min.push(id); if (maxed === id) maxed = null; save(); layout(); }
function toggleMax(id) { maxed = maxed === id ? null : id; layout(); }
let zTop = 1;
function raise(id) { const f = st.floating[id]; if (f) { f.z = ++zTop; PANELS[id].root.style.zIndex = 40 + f.z; } }
function toggleFloat(id) {
  if (st.floating[id]) { delete st.floating[id]; }          // attach back: normalize() re-adds it to a column
  else {
    const r = rects[id] || { x: 60, y: 60, w: 600, h: 400 };
    for (const c of st.cols) c.items = c.items.filter((it) => it.id !== id);
    st.floating[id] = { x: r.x + 30, y: r.y + 30, w: Math.max(420, r.w * 0.85), h: Math.max(300, r.h * 0.85), z: ++zTop };
  }
  if (maxed === id) maxed = null;
  save(); layout();
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && maxed) { maxed = null; layout(); } });
window.addEventListener("resize", () => layout());

/* Drag a panel by its bar.
   - Floating panel: moves freely. Hold Shift while dropping it on a panel to attach it there.
   - Docked panel: drop on another panel's left/right/top/bottom edge to attach it there,
     on the middle to swap places, or on empty space to make it float. */
function dropTarget(px, py, selfId) {
  for (const [id, r] of Object.entries(rects)) {
    if (id === selfId || px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) continue;
    const fx = (px - r.x) / r.w, fy = (py - r.y) / r.h;
    let zone;
    if (fx < 0.22) zone = "left"; else if (fx > 0.78) zone = "right";
    else if (fy < 0.3) zone = "top"; else if (fy > 0.7) zone = "bottom"; else zone = "swap";
    return { id, zone, r };
  }
  return null;
}
function showHint(t, floatRect) {
  if (!t && !floatRect) { hint.style.display = "none"; return; }
  let r, label;
  if (t) {
    const { r: R, zone } = t;
    r = zone === "left" ? { x: R.x, y: R.y, w: R.w / 2, h: R.h } : zone === "right" ? { x: R.x + R.w / 2, y: R.y, w: R.w / 2, h: R.h }
      : zone === "top" ? { x: R.x, y: R.y, w: R.w, h: R.h / 2 } : zone === "bottom" ? { x: R.x, y: R.y + R.h / 2, w: R.w, h: R.h / 2 } : R;
    label = zone === "swap" ? "Swap places" : "Attach " + zone;
  } else { r = floatRect; label = "Float here"; }
  Object.assign(hint.style, { display: "block", left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
  $("span", hint).textContent = label;
}
function startPanelDrag(e, p) {
  if (e.button !== 0 || e.target.closest("input,button,a,form") || maxed === p.id) return;
  const id = p.id, sr = stage.getBoundingClientRect();
  const sx = e.clientX, sy = e.clientY;
  const fl = st.floating[id], start = fl ? { ...fl } : { ...(rects[id] || { x: 0, y: 0, w: 500, h: 350 }) };
  let dragging = false, target = null, floatAt = null;
  withShield("grabbing", (ev) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!dragging && Math.hypot(dx, dy) < 6) return;
    if (!dragging) { dragging = true; p.root.classList.add("dragging"); }
    const px = ev.clientX - sr.left, py = ev.clientY - sr.top;
    // Floating windows move freely; hold Shift to attach one into the layout.
    target = (!fl || ev.shiftKey) ? dropTarget(px, py, id) : null;
    if (fl) { fl.x = start.x + dx; fl.y = start.y + dy; place(p, fl); showHint(target, null); }
    else {
      floatAt = target ? null : { x: start.x + dx, y: start.y + dy, w: Math.max(420, start.w * 0.85), h: Math.max(300, start.h * 0.85) };
      showHint(target, floatAt);
    }
  }, () => {
    p.root.classList.remove("dragging"); showHint(null);
    if (!dragging) return;
    if (target) attach(id, target);
    else if (!fl && floatAt) { for (const c of st.cols) c.items = c.items.filter((it) => it.id !== id); st.floating[id] = { ...floatAt, z: ++zTop }; }
    save(); layout();
  });
}
function attach(id, { id: tid, zone }) {
  const find = (x) => { for (const c of st.cols) { const i = c.items.findIndex((it) => it.id === x); if (i >= 0) return { c, i }; } return null; };
  if (zone === "swap") {
    const a = find(id), b = find(tid);
    if (a && b) { const t = a.c.items[a.i]; a.c.items[a.i] = b.c.items[b.i]; b.c.items[b.i] = t; return; }
  }
  delete st.floating[id];
  for (const c of st.cols) c.items = c.items.filter((it) => it.id !== id);
  const t = find(tid); if (!t) return;
  if (zone === "top" || zone === "bottom" || zone === "swap") {
    t.c.items.splice(zone === "bottom" ? t.i + 1 : t.i, 0, { id, h: t.c.items[t.i].h });
  } else {
    const ci = st.cols.indexOf(t.c);
    st.cols.splice(zone === "right" ? ci + 1 : ci, 0, { w: t.c.w, items: [{ id, h: 1 }] });
  }
}
function startResizeFloat(e, p) {
  const fl = st.floating[p.id]; if (!fl) return;
  e.preventDefault(); e.stopPropagation();
  const sx = e.clientX, sy = e.clientY, w0 = fl.w, h0 = fl.h;
  withShield("nwse-resize", (ev) => { fl.w = Math.max(MIN_W, w0 + ev.clientX - sx); fl.h = Math.max(MIN_H, h0 + ev.clientY - sy); place(p, fl); }, save);
}
$("#resetBtn").onclick = () => {
  if (!ask("Put every panel back in its starting place? (Your added panels are kept.)")) return;
  Object.assign(st, DEFAULT_LAYOUT()); maxed = null; for (const k in factor) delete factor[k]; save(); layout();
};

/* =====================================================================
   7. Auto-size by usage
   Every second the panel you are using (keyboard focus inside it) earns 1 point,
   a panel the mouse is resting on earns 0.25. Points fade with a 20-minute
   half-life, so the layout follows what you use NOW. Every 3 s each panel's
   size factor eases toward (its points ÷ average points)^0.5, kept between
   0.6× and 1.8×, plus a 1.25× boost for the panel you used in the last 15 s.
   ===================================================================== */
let hovered = null, active = null, activeAt = 0;
function markActive(id) {
  active = id; activeAt = Date.now();
  for (const p of Object.values(PANELS)) p.root.classList.toggle("active", p.id === id);
}
const DECAY = Math.pow(0.5, 1 / 1200);
// Sites like X focus their own login box on load; only count focus once a person is actually here.
let personHere = false;
document.addEventListener("pointerover", () => { personHere = true; }, { once: true });
setInterval(() => {
  if (document.visibilityState !== "visible" || !personHere) return;
  for (const k in st.usage) st.usage[k] *= DECAY;
  const ae = document.activeElement, sec = ae && ae.closest && ae.closest(".panel");
  if (sec && document.hasFocus()) {
    const id = sec.dataset.id; st.usage[id] = (st.usage[id] || 0) + 1;
    if (active !== id || Date.now() - activeAt > 5000) markActive(id);
  } else if (hovered) st.usage[hovered] = (st.usage[hovered] || 0) + 0.25;
}, 1000);
setInterval(() => {
  if (!st.auto || document.visibilityState !== "visible" || shield.style.display === "block") return;
  const ids = Object.keys(rects); if (!ids.length) return;
  const K = 30;   // smoothing constant: small differences in points barely matter
  const avg = ids.reduce((s, id) => s + (st.usage[id] || 0), 0) / ids.length;
  let changed = false;
  for (const id of ids) {
    let target = clamp(Math.sqrt(((st.usage[id] || 0) + K) / (avg + K)), 0.6, 1.8);
    if (id === active && Date.now() - activeAt < 15000) target *= 1.25;
    const cur = factor[id] || 1, next = cur + (target - cur) * 0.35;
    if (Math.abs(next - cur) > 0.01) { factor[id] = next; changed = true; }
  }
  if (changed) layout();
}, 3000);
setInterval(() => { if (document.visibilityState === "visible") save(); }, 10000);
const autoBtn = $("#autoBtn");
function paintAuto() { autoBtn.textContent = "Auto-size: " + (st.auto ? "on" : "off"); autoBtn.classList.toggle("on", st.auto); }
autoBtn.onclick = () => { st.auto = !st.auto; paintAuto(); save(); layout(); };
paintAuto();

layout();

/* =====================================================================
   8. Only run panels while this tab is in front
   ===================================================================== */
function syncActive() {
  const on = isShown();
  for (const p of Object.values(PANELS)) { try { p.frame.docShellIsActive = on && !st.min.includes(p.id); } catch (e) {} }
}
document.addEventListener("visibilitychange", syncActive);
window.workspaceShown = (on) => { if (!on && shown) save(); shown = on; syncActive(); };   // called by the helper
syncActive();
}, { once: true });
