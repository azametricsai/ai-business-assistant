import { buildIndex, answer } from "./src/search.js";
import { terms } from "./src/text.js";
import { initInbox } from "./inbox-page.js";
import { PROVIDERS, passagesFor, writeReply } from "./src/written.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const SUGGEST = [
  "How much is a service call?",
  "Is there a fee if I cancel at the last minute?",
  "How long is the warranty on a repair?",
  "Do you take cash?",
  "How much to replace a dryer belt?",
  "Will you pay for spoiled food when my fridge broke?",
  "Do you fix microwaves?",
  "Can you fix my car?",
];

const DOC_ORDER = ["price-list", "service-terms", "policies", "faq"];
const DOC_NOTE = {
  "price-list": "Fees, labour, fixed repair prices, Care Plan",
  "service-terms": "Booking, arrival windows, parts, payment",
  "policies": "Warranty, cancelling, refunds, privacy, safety",
  "faq": "Short answers to common questions",
};

let index, sections, docs;

/* ---------- theme ---------- */
const themeBtn = $("#theme");
function setThemeLabel() {
  const dark = document.documentElement.dataset.theme === "dark";
  themeBtn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
}
themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("aba-theme", next); } catch { /* private mode */ }
  setThemeLabel();
});
setThemeLabel();

/* ---------- rendering helpers ---------- */
function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

// Mark the words of a quote that the question matched on.
function markWords(text, matched) {
  const want = new Set(matched);
  return text.split(/(\s+)/).map((w) => {
    if (/^\s+$/.test(w)) return w;
    const t = terms(w);
    return t.length && t.some((x) => want.has(x)) ? `<mark>${esc(w)}</mark>` : esc(w);
  }).join("");
}

// The section bodies are plain text with markdown tables and lists; enough to show them as written.
function renderBody(body, highlight = []) {
  const hl = new Set(highlight);
  const out = [];
  for (const block of body.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines[0].startsWith("|")) {
      const cells = (l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(lines[0]);
      const rows = lines.slice(1).filter((l) => !/^\|[\s:|-]+\|$/.test(l)).map(cells);
      const isNum = (c) => /^\$?[\d.,]+%?$|^\$[\d.,]+ /.test(c);
      out.push(`<div class="tbl"><table><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
        rows.map((r) => {
          const text = r.map((c, i) => (i === 0 ? c : `${head[i]}: ${c}`)).join(", ");
          return `<tr${hl.has(text) ? ' class="hit"' : ""}>${r.map((c, i) => `<td${i && isNum(c) ? ' class="num"' : ""}>${esc(c)}</td>`).join("")}</tr>`;
        }).join("")}</tbody></table></div>`);
      continue;
    }
    if (lines.every((l) => /^[-*] /.test(l))) {
      out.push(`<ul>${lines.map((l) => { const t = l.slice(2); return `<li${hl.has(t) ? ' class="hit"' : ""}>${esc(t)}</li>`; }).join("")}</ul>`);
      continue;
    }
    let html = esc(lines.join(" "));
    for (const h of hl) {
      const e = esc(h);
      if (html.includes(e)) html = html.replace(e, `<mark class="hit">${e}</mark>`);
    }
    out.push(`<p>${html}</p>`);
  }
  return out.join("");
}

/* ---------- document viewer ---------- */
const viewer = $("#viewer");
let lastFocus = null;

function openDoc(docId, sectionId, highlight = []) {
  const d = docs.get(docId);
  if (!d) return;
  lastFocus = document.activeElement;
  $("#v-meta").textContent = `Sample document · updated ${fmtDate(d.updated)}`;
  $("#v-title").textContent = d.title;
  $("#v-toc").innerHTML = d.sections.map((s) =>
    `<a href="#${esc(s.id)}" data-sec="${esc(s.id)}"${s.id === sectionId ? ' aria-current="true"' : ""}>${esc(s.heading)}</a>`).join("");
  $("#v-body").innerHTML = d.sections.map((s) =>
    `<section id="sec-${esc(s.id.replace("#", "--"))}" class="${s.id === sectionId ? "current" : ""}">
       <h3>${esc(s.heading)}</h3>${renderBody(s.body, s.id === sectionId ? highlight : [])}</section>`).join("");
  viewer.hidden = false;
  document.body.classList.add("locked");
  requestAnimationFrame(() => {
    viewer.classList.add("open");
    const target = sectionId ? $(`#sec-${CSS.escape(sectionId.replace("#", "--"))}`) : null;
    const body = $("#v-body");
    body.scrollTop = target ? target.offsetTop - body.offsetTop - 8 : 0;
    $(".panel [data-close]").focus({ preventScroll: true });
  });
  if (sectionId) history.replaceState(null, "", `#${sectionId}`);
}

function closeDoc() {
  viewer.classList.remove("open");
  document.body.classList.remove("locked");
  setTimeout(() => { viewer.hidden = true; }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
  history.replaceState(null, "", location.pathname + location.search);
  if (lastFocus) lastFocus.focus({ preventScroll: true });
}

viewer.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeDoc();
  const a = e.target.closest("[data-sec]");
  if (a) {
    e.preventDefault();
    const target = $(`#sec-${CSS.escape(a.dataset.sec.replace("#", "--"))}`);
    const body = $("#v-body");
    body.scrollTo({ top: target.offsetTop - body.offsetTop - 8, behavior: "smooth" });
    for (const x of viewer.querySelectorAll("[data-sec]")) x.toggleAttribute("aria-current", x === a);
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !viewer.hidden) closeDoc();
  if (e.key === "Tab" && !viewer.hidden) {
    const f = [...viewer.querySelectorAll("button, a, [tabindex='0']")].filter((x) => x.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
});

/* ---------- questions and answers ---------- */
const thread = $("#thread");

function sourceLink(s, quote = []) {
  return `<button type="button" class="src" data-doc="${esc(s.doc)}" data-id="${esc(s.id)}" data-q='${esc(JSON.stringify(quote))}'>
    <span class="doc-chip ${esc(s.doc)}">${esc(s.docTitle)}</span><span>${esc(s.heading)}</span></button>`;
}

const STRENGTH = {
  strong: ["Close match", "The passage holds all the key words of the question."],
  fair: ["Partial match", "The passage holds most of the question's key words."],
  weak: ["Loose match", "Only some of the question's words are in the passage: check the source."],
};

function renderAnswer(q, a) {
  const li = document.createElement("li");
  li.className = "turn";
  let html = `<p class="q"><span>${esc(q)}</span></p>`;
  if (a.found) {
    const [label, hint] = STRENGTH[a.strength];
    html += `<article class="a">
      <div class="a-head"><span class="pill ${a.strength}" title="${esc(hint)}">${label}</span>
        <span class="muted small">Quoted from the documents</span></div>
      <blockquote>${a.quote.map((t) => `<p>${markWords(t, a.matched)}</p>`).join("")}</blockquote>
      <div class="from"><span class="muted small">Source</span>${sourceLink(a.section, a.quote)}</div>
      ${a.related.length ? `<details class="more"><summary>Other sections that may help</summary>
        <div class="rel">${a.related.map((s) => sourceLink(s)).join("")}</div></details>` : ""}
    </article>`;
  } else {
    html += `<article class="a none">
      <div class="a-head"><span class="pill none">Not in the documents</span></div>
      <p>The documents don't answer this, so there is no quote to give. ${a.related.length
        ? "These sections are the closest:" : "Try asking with other words, or browse the documents."}</p>
      ${a.related.length ? `<div class="rel">${a.related.map((s) => sourceLink(s)).join("")}</div>` : ""}
    </article>`;
  }
  if (conn) html += `<div class="written" aria-live="polite"><p class="w-head"><span class="pill model">Written reply</span>
    <span class="muted small">Writing with ${esc(conn.model)}…</span></p></div>`;
  li.innerHTML = html;
  thread.append(li);
  if (conn) fillReply(li.querySelector(".written"), q);
  li.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

thread.addEventListener("click", (e) => {
  const b = e.target.closest(".src, .cite");
  if (b) openDoc(b.dataset.doc, b.dataset.id, JSON.parse(b.dataset.q || "[]"));
});

/* ---------- optional written reply (reader's own key, this tab only) ---------- */
let conn = null;
const PRIVACY = $("#privacy").textContent;   // { provider, base, model, key } — never written to storage

async function fillReply(box, q) {
  const passages = passagesFor(index, q);
  const who = conn;
  if (!passages.length) {
    box.querySelector(".w-head .muted").textContent = "Nothing in the documents to write from, so nothing was sent.";
    return;
  }
  try {
    const r = await writeReply({ base: who.base, key: who.key, model: who.model, question: q, passages,
      company: "Harbourline Appliance Service (a sample company)", signal: who.stop.signal });
    const byN = new Map(passages.map((p) => [p.n, p]));
    if (!r.covered) {
      box.innerHTML = `<p class="w-head"><span class="pill model">Written reply</span>
        <span class="muted small">${esc(r.model)} found no answer in the top passages.</span></p>`;
      return;
    }
    const body = esc(r.text).replace(/\s?\[(\d+(?:, \d+)*)\]/g, (m, list) => list.split(", ").map((n) => {
      const p = byN.get(Number(n));
      return `<button type="button" class="cite" data-doc="${esc(p.doc)}" data-id="${esc(p.id)}" title="${esc(p.docTitle)}: ${esc(p.heading)}">${n}</button>`;
    }).join(""));
    box.innerHTML = `<p class="w-head"><span class="pill model">Written reply</span>
        <span class="muted small">by ${esc(r.model)}, from the passages below. Check it against the quote.</span></p>
      <p class="w-text">${body}</p>
      <ol class="w-src">${passages.map((p) => `<li${r.cites.includes(p.n) ? "" : ' class="unused"'}>${sourceLink(p)}</li>`).join("")}</ol>`;
  } catch (e) {
    const why = e && e.kind === "aborted" ? "Stopped: the key was forgotten before the reply came back." : (e.message || "Something went wrong.");
    box.innerHTML = `<p class="w-head"><span class="pill ${e && e.kind === "aborted" ? "none" : "weak"}">No written reply</span>
      <span class="muted small">${esc(why)}</span></p>`;
  }
}

const keyForm = $("#key-form");
$("#k-provider").innerHTML = Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
function providerChanged() {
  const p = PROVIDERS[$("#k-provider").value];
  $("#k-base-row").hidden = $("#k-provider").value !== "custom";
  $("#k-base").required = $("#k-provider").value === "custom";
  $("#k-model").value = p.model;
  $("#k-model").placeholder = p.model || "model name";
}
$("#k-provider").addEventListener("change", providerChanged);
providerChanged();
function showKeyForm(open) {
  keyForm.hidden = !open;
  $("#key-open").hidden = open;
  $("#key-open").setAttribute("aria-expanded", open);
  if (open) $("#k-key").focus();
}
$("#key-open").addEventListener("click", () => showKeyForm(true));
$("#key-cancel").addEventListener("click", () => { $("#k-key").value = ""; showKeyForm(false); $("#key-open").focus(); });
keyForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const provider = $("#k-provider").value;
  const base = provider === "custom" ? $("#k-base").value.trim() : PROVIDERS[provider].base;
  conn = { provider, base, model: $("#k-model").value.trim(), key: $("#k-key").value.trim(), stop: new AbortController() };
  $("#k-key").value = "";
  let host = base;
  try { host = new URL(base).host; } catch { /* shown as typed */ }
  $("#key-what").textContent = `${conn.model} at ${host}`;
  $("#key-off").hidden = true;
  $("#key-on").hidden = false;
  $("#privacy").textContent = `Your key is connected: each new question and its top passages are also sent to ${host} for the written reply. Sample documents for a made-up company.`;
  $("#key-forget").focus();
});
$("#key-forget").addEventListener("click", () => {
  if (conn) conn.stop.abort();   // any reply still on its way is dropped, not shown later
  conn = null;
  $("#privacy").textContent = PRIVACY;
  showKeyForm(false);
  $("#key-on").hidden = true;
  $("#key-off").hidden = false;
  $("#key-open").focus();
});

function ask(q) {
  q = q.trim();
  if (!q || !index) return;
  $("#intro").classList.add("asked");
  renderAnswer(q, answer(index, q));
}

$("#ask").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#q");
  ask(input.value);
  input.value = "";
});

$("#suggest").innerHTML = SUGGEST.map((s) => `<button type="button" class="chip">${esc(s)}</button>`).join("");
$("#suggest").addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (b) ask(b.textContent);
});

$("#open-docs").addEventListener("click", () => openDoc(DOC_ORDER[0]));


/* ---------- tabs ---------- */
const TABS = { ask: [$("#tab-ask"), $("#view-ask")], inbox: [$("#tab-inbox"), $("#view-inbox")] };
let inboxReady = null;
function showTab(name, focus = false) {
  for (const [k, [tab, view]] of Object.entries(TABS)) {
    const on = k === name;
    tab.setAttribute("aria-selected", on);
    tab.tabIndex = on ? 0 : -1;
    view.hidden = !on;
  }
  if (focus) TABS[name][0].focus();
  if (name === "inbox" && !inboxReady) {
    inboxReady = initInbox().catch(() => {
      $("#reader").innerHTML = `<div class="empty"><p>The sample emails could not be loaded. Refresh the page to try again.</p></div>`;
    });
  }
  if (name === "inbox") history.replaceState(null, "", "#inbox");
  else if (location.hash === "#inbox") history.replaceState(null, "", location.pathname + location.search);
}
for (const [k, [tab]] of Object.entries(TABS)) tab.addEventListener("click", () => showTab(k));
$(".tabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  showTab(TABS.ask[0].getAttribute("aria-selected") === "true" ? "inbox" : "ask", true);
});
if (location.hash === "#inbox") showTab("inbox");

/* ---------- load ---------- */
async function load() {
  const corpus = await fetch("corpus.json").then((r) => r.json());
  sections = corpus.sections;
  index = buildIndex(sections);
  docs = new Map();
  for (const s of sections) {
    if (!docs.has(s.doc)) docs.set(s.doc, { id: s.doc, title: s.docTitle, updated: s.updated, sections: [] });
    docs.get(s.doc).sections.push(s);
  }
  $("#doc-list").innerHTML = DOC_ORDER.filter((d) => docs.has(d)).map((id) => {
    const d = docs.get(id);
    return `<li><button type="button" data-doc="${id}"><span class="doc-chip ${id}">${esc(d.title)}</span>
      <span class="muted small">${esc(DOC_NOTE[id] || "")} · ${d.sections.length} sections</span></button></li>`;
  }).join("");
  $("#doc-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-doc]");
    if (b) openDoc(b.dataset.doc);
  });

  // A link to a section (#price-list#labour) opens it.
  const h = decodeURIComponent(location.hash.slice(1));
  const hit = sections.find((s) => s.id === h);
  if (hit) openDoc(hit.doc, hit.id);

  try {
    const s = await fetch("eval.json").then((r) => (r.ok ? r.json() : null));
    if (s) {
      const pct = (a, b) => Math.round((a / b) * 100);
      $("#s-fact").textContent = `${s.answerable_right} / ${s.answerable}`;
      $("#s-fact-bar").style.width = pct(s.answerable_right, s.answerable) + "%";
      $("#s-decl").textContent = `${s.declined_right} / ${s.unanswerable}`;
      $("#s-decl-bar").style.width = pct(s.declined_right, s.unanswerable) + "%";
      $("#score-card").hidden = false;
    }
  } catch { /* score card stays hidden */ }
}

load().catch(() => {
  thread.innerHTML = `<li class="turn"><article class="a none"><p>The documents could not be loaded. Refresh the page to try again.</p></article></li>`;
});
