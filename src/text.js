// Turns the markdown documents into sections, and text into search terms.
// Shared by the page (docs/) and the Node scripts and tests, so it has no dependencies.

const STOP = new Set(`a an and are as at be but by can do does for from has have how i if in into is it its
me my of on or our so than that the their them then there these they this to too us was we were what when
where which who why will with you your yours am been being did doing just any much many some get got
would could should may might also about only very long`.split(/\s+/).filter(Boolean));

// A short list of words customers use for the same thing. Kept small on purpose: every entry
// here is a word that appears in real questions but not in the documents.
const SAME = [
  ["price", "cost", "costs", "charge", "fee", "fees", "much", "extra"],
  ["cancel", "cancellation", "cancelling", "canceling", "cancelled"],
  ["refund", "refunds", "money", "back"],
  ["warranty", "guarantee", "guaranteed", "covered"],
  ["fridge", "refrigerator", "freezer"],
  ["washer", "washing"],
  ["visit", "appointment", "booking", "book", "technician"],
  ["reschedule", "move", "change"],
  ["area", "serve", "travel", "city", "town"],
  ["soon", "today", "quickly", "fast", "wait", "sameday"],
  ["late", "miss", "delay", "delayed"],
  ["labour", "labor", "hourly", "hour"],
  ["membership", "member", "plan", "subscription"],
  ["payment", "pay", "card", "cash", "cheque", "check", "etransfer"],
  ["privacy", "data", "information", "personal"],
  ["install", "installation", "hookup"],
  ["spoiled", "spoil", "lost", "liable", "liability", "responsible", "damage"],
  ["arrive", "arrival", "take"],
  ["pet", "dog", "cat"],
  ["info", "information", "detail", "details"],
  ["own", "myself", "yourself"],
  ["supply", "buy", "provide", "bring"],
  ["diagnosis", "diagnostic", "diagnose", "inspection", "assessment"],
];

export function stem(w) {
  if (w.length <= 3 || /^\$?\d/.test(w)) return w;
  let s = w;
  if (s.endsWith("ies") && s.length > 4) s = s.slice(0, -3) + "y";
  else if (s.endsWith("ing") && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith("ed") && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith("es") && /(ch|sh|x|ss)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  // cancelled / cancelling / cancel, stopped / stop: one ending letter, not two
  if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1);
  return s;
}

export function terms(text) {
  const words = text.toLowerCase().replace(/[’']/g, "").replace(/e-transfer/g, "etransfer")
    .replace(/\bsame[\s-]day\b/g, "sameday")
    .replace(/\blast[\s-]+minute\b/g, "short notice")
    // "late-cancellation fee" is about the customer cancelling late, not about anyone arriving late
    .replace(/\blate[\s-]+cancell?ation\b/g, "short notice cancellation")
    .replace(/\blate\s+(fees?|charges?)\b/g, "short notice $1")
    .match(/\$?\d+(?:[.,]\d+)?|[a-z]+/g) || [];
  return words.filter((w) => !STOP.has(w)).map(stem);
}

const SAME_STEMS = SAME.map((group) => new Set(group.map(stem)));

// The word itself and the words that count as the same thing.
export function alike(t) {
  const out = new Set([t]);
  for (const g of SAME_STEMS) if (g.has(t)) for (const o of g) out.add(o);
  return out;
}

// Query terms plus their look-alikes. Look-alikes count for less than the word typed.
export function queryTerms(text) {
  const out = new Map();
  for (const t of terms(text)) {
    out.set(t, Math.max(out.get(t) || 0, 1));
    for (const g of SAME_STEMS) if (g.has(t)) for (const o of g) if (!out.has(o)) out.set(o, 0.4);
  }
  return out;
}

export function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function frontMatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return [{}, md];
  const meta = Object.fromEntries(m[1].split("\n").map((l) => l.split(/:\s*/, 2)).filter((p) => p.length === 2));
  return [meta, md.slice(m[0].length)];
}

// Pieces a quote can be made from: sentences of paragraphs, list items, and table rows
// (a row is turned into "Header: value" text so it reads on its own).
export function pieces(body) {
  const out = [];
  let header = null;
  for (const block of body.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines[0].startsWith("|")) {
      const cells = (l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      header = cells(lines[0]);
      for (const l of lines.slice(1)) {
        if (/^\|[\s:|-]+\|$/.test(l)) continue;
        const row = cells(l);
        out.push({ kind: "row", text: row.map((c, i) => (i === 0 ? c : `${header[i]}: ${c}`)).join(", ") });
      }
      continue;
    }
    if (lines.every((l) => /^[-*] /.test(l))) {
      for (const l of lines) out.push({ kind: "item", text: l.slice(2) });
      continue;
    }
    const para = lines.join(" ");
    // A sentence ends at . ! or ? followed by a space and a capital, so "$14.99" and "e.g. a" stay whole.
    for (const s of para.split(/(?<=[.!?])\s+(?=[A-Z(])/)) {
      const t = s.trim();
      if (t) out.push({ kind: "sentence", text: t });
    }
  }
  return out;
}

const plain = (s) => s.replace(/\*\*|__|\*|`/g, "");

export function parseDocument(name, md) {
  const [meta, body] = frontMatter(md);
  const doc = name.replace(/\.md$/, "");
  const sections = [];
  let docTitle = meta.title || doc;
  let current = null;
  for (const line of body.split("\n")) {
    if (line.startsWith("# ")) { docTitle = meta.title || line.slice(2).trim(); continue; }
    if (line.startsWith("## ")) {
      const heading = line.slice(3).trim();
      current = { id: `${doc}#${slug(heading)}`, doc, docTitle, updated: meta.updated || null, heading, body: "" };
      sections.push(current);
      continue;
    }
    if (current) current.body += line + "\n";
  }
  for (const s of sections) {
    s.body = plain(s.body.trim());
    s.pieces = pieces(s.body);
  }
  return sections;
}
