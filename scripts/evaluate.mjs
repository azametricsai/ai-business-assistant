// node scripts/evaluate.mjs [--json]
// Asks every question in eval/questions.json and checks the answer against the expected section and phrase.
import { readFileSync, writeFileSync } from "node:fs";
import { loadSections } from "./build-corpus.mjs";
import { buildIndex, answer } from "../src/search.js";

export function evaluate(questions, index) {
  const results = questions.map((c) => {
    const a = answer(index, c.q);
    const got = a.found ? a.section.id : "none";
    const sectionOk = got === c.section;
    const quoteOk = c.section === "none" ? !a.found : sectionOk && a.quote.join(" ").includes(c.must);
    return { q: c.q, expected: c.section, got, sectionOk, quoteOk, strength: a.strength || null };
  });
  const answerable = results.filter((r) => r.expected !== "none");
  const unanswerable = results.filter((r) => r.expected === "none");
  return {
    total: results.length,
    section_right: results.filter((r) => r.sectionOk).length,
    quote_right: results.filter((r) => r.quoteOk).length,
    answerable: answerable.length,
    answerable_right: answerable.filter((r) => r.quoteOk).length,
    unanswerable: unanswerable.length,
    declined_right: unanswerable.filter((r) => r.quoteOk).length,
    misses: results.filter((r) => !r.quoteOk),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { questions } = JSON.parse(readFileSync("eval/questions.json", "utf8"));
  const s = evaluate(questions, buildIndex(loadSections()));
  const pct = (a, b) => `${a}/${b} (${Math.round((a / b) * 100)}%)`;
  console.log(`right section:            ${pct(s.section_right, s.total)}`);
  console.log(`answer has the key fact:  ${pct(s.answerable_right, s.answerable)}`);
  console.log(`declined when not covered: ${pct(s.declined_right, s.unanswerable)}`);
  for (const m of s.misses) console.log(`  miss: "${m.q}" expected ${m.expected}, got ${m.got}`);
  if (process.argv.includes("--json")) writeFileSync("eval/results.json", JSON.stringify(s, null, 1) + "\n");
}
