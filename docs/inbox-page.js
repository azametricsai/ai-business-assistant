// Inbox tab: sorts the sample emails with src/inbox.js and shows trays, the list and one email at a time.
import { CATEGORIES, sortEmail, toCSV } from "./src/inbox.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const TRAY_NOTE = {
  order: "New visits, changes, follow-ups",
  complaint: "Needs a person first",
  quote: "Price questions before booking",
  other: "Everything else, read by hand",
};
const SURE = {
  clear: ["Sure", "Strong phrases for this tray and little for any other."],
  likely: ["Likely", "This tray scored highest, but not by much."],
  check: ["Check by hand", "Two trays scored about the same, or nothing scored at all."],
};

let rows = [];          // { email, sorted }
let tray = "all";
let openId = null;
let view = "list";

// Mark every phrase that decided the tray. The rules match on lower case with curly quotes made straight,
// which keeps every index the same as in the original text.
function markPhrases(text, phrases) {
  const low = text.toLowerCase().replace(/’/g, "'");
  const spans = [];
  for (const p of phrases) {
    if (!p) continue;
    let i = low.indexOf(p);
    while (i >= 0) { spans.push([i, i + p.length]); i = low.indexOf(p, i + p.length); }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];   // "someone come" + "come out" overlap: one mark over both
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]); else merged.push(sp.slice());
  }
  let out = "", at = 0;
  for (const [a, b] of merged) {
    out += esc(text.slice(at, a)) + `<mark>${esc(text.slice(a, b))}</mark>`;
    at = b;
  }
  return out + esc(text.slice(at));
}

const when = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};
const day = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const sender = (from) => (from.match(/^\s*"?([^"<]*?)"?\s*</) || [, from])[1] || from;
const pill = (cat) => `<span class="tray-pill t-${cat}">${esc(CATEGORIES[cat])}</span>`;

function shown() {
  return rows.filter((r) => tray === "all" || r.sorted.category === tray);
}

function renderTrays() {
  const count = (c) => rows.filter((r) => r.sorted.category === c).length;
  const tiles = [["all", "All emails", rows.length, "Sample inbox, Dec 2026"]]
    .concat(Object.keys(CATEGORIES).map((c) => [c, CATEGORIES[c], count(c), TRAY_NOTE[c]]));
  $("#trays").innerHTML = tiles.map(([c, label, n, note]) =>
    `<button type="button" class="tray t-${c}" data-tray="${c}" aria-pressed="${tray === c}">
       <span class="tray-label">${esc(label)}</span><b>${n}</b><span class="muted small">${esc(note)}</span></button>`).join("");
}

function renderList() {
  const list = shown();
  $("#list-count").textContent = `${list.length} email${list.length === 1 ? "" : "s"}${tray === "all" ? ", newest first" : ` in ${CATEGORIES[tray]}`}`;
  if (view === "table") renderTable();
  $("#mails").innerHTML = list.map(({ email, sorted }) =>
    `<li><button type="button" class="mail-row${email.id === openId ? " on" : ""}" data-id="${esc(email.id)}" aria-current="${email.id === openId}">
       <span class="mr-top"><b>${esc(sender(email.from))}</b><time class="muted small">${esc(when(email.received))}</time></span>
       <span class="mr-subj">${esc(email.subject)}</span>
       <span class="mr-meta">${pill(sorted.category)}${sorted.sure === "check" ? '<span class="sure check">Check by hand</span>' : ""}</span>
     </button></li>`).join("");
}

function detail(label, value, hint = "") {
  return `<div><dt>${esc(label)}</dt><dd>${value ? value : '<span class="muted">not in the email</span>'}${hint ? ` <span class="muted small">${esc(hint)}</span>` : ""}</dd></div>`;
}

function emailHTML({ email, sorted }, back = true) {
  const d = sorted.details;
  const [sureLabel, sureHint] = SURE[sorted.sure];
  const others = Object.entries(sorted.scores).filter(([c, v]) => c !== sorted.category && v > 0)
    .sort((a, b) => b[1] - a[1]).map(([c, v]) => `${CATEGORIES[c]} ${v}`).join(", ");
  return `
    ${back ? '<button type="button" class="ghost back" data-back>← All emails</button>' : ""}
    <header class="rd-head">
      <h3>${email.subject ? markPhrases(email.subject, sorted.why) : '<span class="muted">(no subject)</span>'}</h3>
      ${email.from ? `<p class="muted small">${esc(email.from)} · ${esc(when(email.received))}</p>` : ""}
    </header>
    <div class="verdict">
      <div class="v-main">${pill(sorted.category)}<span class="sure ${sorted.sure}" title="${esc(sureHint)}">${sureLabel}</span></div>
      <p class="small">${sorted.why.length
        ? `Decided by: ${sorted.why.map((w) => `<code>${esc(w)}</code>`).join(" ")}`
        : "No phrase for any tray, so it goes to Other for a person to read."}</p>
      <p class="muted small">Score ${sorted.scores[sorted.category]}${others ? ` · next: ${esc(others)}` : " · no other tray scored"}. ${esc(sureHint)}</p>
    </div>
    <div class="body">${markPhrases(email.body, sorted.why).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("")}</div>
    <h4>Pulled out for the job system</h4>
    <dl class="details">
      ${detail("Name", esc(d.name))}
      ${detail("Email", esc(d.email))}
      ${detail("Phone", esc(d.phone))}
      ${detail("Invoice", esc(d.order))}
      ${detail("Appliance", esc(d.product))}
      ${detail("Dates", d.dates.map((x) => `${esc(x.text)} <span class="muted small">(${esc(day(x.iso))})</span>`).join("<br>"))}
    </dl>`;
}

function renderReader() {
  const r = rows.find((x) => x.email.id === openId);
  $("#reader").innerHTML = r ? emailHTML(r) : `<div class="empty"><p>No emails in this tray.</p></div>`;
}

function renderTable() {
  const list = shown();
  const dash = '<span class="muted">–</span>';
  $("#inbox-table").innerHTML = `<thead><tr><th>Received</th><th>Tray</th><th>Name</th><th>Phone</th><th>Invoice</th><th>Appliance</th><th>Dates</th><th>Decided by</th></tr></thead><tbody>${
    list.map(({ email, sorted }) => { const d = sorted.details; return `<tr data-id="${esc(email.id)}" tabindex="0" title="${esc(email.subject)}">
      <td class="nowrap" data-label="Received">${esc(when(email.received))}</td><td class="tray-cell">${pill(sorted.category)}</td>
      <td class="name" data-label="Name">${esc(d.name) || dash}</td>
      <td class="nowrap" data-label="Phone">${esc(d.phone) || dash}</td><td class="nowrap" data-label="Invoice">${esc(d.order) || dash}</td>
      <td data-label="Appliance">${esc(d.product) || dash}</td>
      <td class="nowrap" data-label="Dates">${d.dates.map((x) => esc(x.iso)).join("<br>") || dash}</td>
      <td class="why" data-label="Decided by">${sorted.why.map((w) => `<code>${esc(w)}</code>`).join(" ") || dash}</td></tr>`; }).join("")}</tbody>`;
}

function setView(v) {
  view = v;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
  $("#mail-view").hidden = v !== "list";
  $("#table-view").hidden = v !== "table";
  if (v === "table") renderTable();
}

function download() {
  const csv = toCSV(shown());
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `inbox-${tray}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function open(id, focus) {
  openId = id;
  renderList();
  renderReader();
  if (focus) {
    const host = $("#reader");
    host.focus({ preventScroll: true });
    if (matchMedia("(max-width: 900px)").matches) host.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

export async function initInbox() {
  const data = await fetch("inbox.json").then((r) => r.json());
  rows = data.emails.slice().sort((a, b) => b.received.localeCompare(a.received)).map((email) => ({ email, sorted: sortEmail(email) }));
  openId = rows[0]?.email.id ?? null;
  fetch("eval.json").then((r) => (r.ok ? r.json() : null)).then((s) => {
    const h = s && s.inbox_holdout;
    if (!h) return;
    const el = $("#inbox-score");
    el.innerHTML = `<b>${h.tray_right} of ${h.emails}</b> right tray on emails written after the rules and never used to tune them
      <span class="muted">Details right: name ${h.fields.name}/${h.emails}, invoice ${h.fields.order}/${h.emails}, dates ${h.fields.dates}/${h.emails}</span>`;
    el.hidden = false;
  }).catch(() => {});
  renderTrays();
  renderList();
  renderReader();

  $("#trays").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tray]");
    if (!b) return;
    tray = b.dataset.tray;
    const list = shown();
    if (!list.some((r) => r.email.id === openId)) openId = list[0]?.email.id ?? null;
    renderTrays(); renderList(); renderReader();
  });
  $("#mails").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    if (b) open(b.dataset.id, true);
  });
  $("#mails").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const btns = [...$("#mails").querySelectorAll("[data-id]")];
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    open(next.dataset.id, false);
    $(`#mails [data-id="${CSS.escape(next.dataset.id)}"]`).focus();
  });
  for (const b of document.querySelectorAll("[data-view]")) b.addEventListener("click", () => setView(b.dataset.view));
  $("#inbox-csv").addEventListener("click", download);
  const fromTable = (tr) => { setView("list"); open(tr.dataset.id, true); };
  $("#inbox-table").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) fromTable(tr); });
  $("#inbox-table").addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr && e.key === "Enter") fromTable(tr); });

  $("#own-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = { id: "own", from: "", subject: $("#own-subject").value.trim(), body: $("#own-body").value.trim(),
      received: new Date().toISOString().slice(0, 16) };
    if (!email.body) return;
    const out = $("#own-result");
    out.innerHTML = emailHTML({ email, sorted: sortEmail(email) }, false);
    out.hidden = false;
  });
  $("#own-clear").addEventListener("click", () => {
    $("#own-form").reset(); $("#own-result").hidden = true; $("#own-body").focus();
  });

  $("#reader").addEventListener("click", (e) => {
    if (!e.target.closest("[data-back]")) return;
    const b = $(`#mails [data-id="${CSS.escape(openId)}"]`);
    if (b) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); }
  });
}
