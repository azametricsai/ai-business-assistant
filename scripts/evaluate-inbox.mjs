// node scripts/evaluate-inbox.mjs [--holdout] [--json]
// Sorts every sample email in content/inbox/emails.json and compares tray and details with what a person wrote down.
import { readFileSync, writeFileSync } from "node:fs";
import { CATEGORIES, sortEmail } from "../src/inbox.js";

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

export function evaluateInbox(emails) {
  const cats = Object.keys(CATEGORIES);
  const confusion = Object.fromEntries(cats.map((c) => [c, Object.fromEntries(cats.map((d) => [d, 0]))]));
  const fields = { name: 0, order: 0, product: 0, dates: 0 };
  const misses = [];
  for (const e of emails) {
    const s = sortEmail(e);
    const x = e.expect;
    confusion[x.category][s.category]++;
    const got = {
      name: same(s.details.name, x.name), order: same(s.details.order, x.order), product: same(s.details.product, x.product),
      dates: s.details.dates.map((d) => d.text).join("|") === x.dates.join("|"),
    };
    for (const k in fields) fields[k] += got[k];
    const wrong = Object.keys(got).filter((k) => !got[k]);
    if (s.category !== x.category || wrong.length) {
      misses.push({ id: e.id, subject: e.subject, expected: x.category, got: s.category, why: s.why, fields: wrong });
    }
  }
  return {
    total: emails.length,
    category_right: cats.reduce((a, c) => a + confusion[c][c], 0),
    fields,
    confusion,
    misses,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const hold = process.argv.includes("--holdout");
  const { emails } = JSON.parse(readFileSync(hold ? "eval/inbox-holdout.json" : "content/inbox/emails.json", "utf8"));
  console.log(hold ? "held-out emails (never used to set the rules)" : "sample inbox (the rules were written against these)");
  const r = evaluateInbox(emails);
  const pct = (a) => `${a}/${r.total} (${Math.round((a / r.total) * 100)}%)`;
  console.log(`right tray:   ${pct(r.category_right)}`);
  for (const [k, v] of Object.entries(r.fields)) console.log(`${(k + ":").padEnd(13)} ${pct(v)}`);
  console.log("expected \\ sorted as: " + Object.keys(CATEGORIES).join(" "));
  for (const [c, row] of Object.entries(r.confusion)) console.log(`  ${c.padEnd(10)} ${Object.values(row).join("  ")}`);
  for (const m of r.misses) console.log(`  ${m.id} "${m.subject}": ${m.expected} -> ${m.got} [${m.why.join(", ")}]${m.fields.length ? ` fields: ${m.fields.join(", ")}` : ""}`);
  if (process.argv.includes("--json")) writeFileSync(hold ? "eval/inbox-holdout-results.json" : "eval/inbox-results.json", JSON.stringify(r, null, 1) + "\n");
}
