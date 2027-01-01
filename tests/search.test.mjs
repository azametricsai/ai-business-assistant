import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSections } from "../scripts/build-corpus.mjs";
import { buildIndex, answer, rank } from "../src/search.js";
import { parseDocument, pieces, terms, stem } from "../src/text.js";

const sections = loadSections();
const index = buildIndex(sections);

test("every document is split into its sections", () => {
  const docs = new Set(sections.map((s) => s.doc));
  assert.deepEqual([...docs].sort(), ["faq", "policies", "price-list", "service-terms"]);
  assert.ok(sections.length >= 25);
  assert.equal(new Set(sections.map((s) => s.id)).size, sections.length, "section ids are unique");
  for (const s of sections) assert.ok(s.pieces.length, `${s.id} has text`);
});

test("prices and abbreviations stay inside one sentence", () => {
  const out = pieces("The plan is $14.99 per month. Parts arrive in 2.5 days on average. Done.");
  assert.deepEqual(out.map((p) => p.text), ["The plan is $14.99 per month.", "Parts arrive in 2.5 days on average.", "Done."]);
});

test("table rows read on their own", () => {
  const out = pieces("| Repair | Price |\n|---|---|\n| Dryer belt | $189 |");
  assert.deepEqual(out, [{ kind: "row", text: "Dryer belt, Price: $189" }]);
});

test("front matter gives the title and date", () => {
  const [s] = parseDocument("x.md", "---\ntitle: Things\nupdated: 2026-01-02\n---\n# Ignored\n\n## One part\n\nHello **there**.\n");
  assert.equal(s.docTitle, "Things");
  assert.equal(s.updated, "2026-01-02");
  assert.equal(s.id, "x#one-part");
  assert.equal(s.body, "Hello there.");
});

test("terms drop filler words and plural endings", () => {
  assert.deepEqual(terms("How much are the dryer belts?"), ["dryer", "belt"]);
  assert.equal(stem("cancelling"), stem("cancel"));
  assert.equal(stem("cancelled"), "cancel");
  assert.equal(stem("$89"), "$89");
});

test("answers quote the right section", () => {
  const cases = {
    "Do you take cash?": ["service-terms#payment", /do not accept cash/],
    "Can I cancel my appointment the day before?": ["policies#cancelling-or-moving-a-visit", /24 hours/],
    "How much is the care plan for a year?": ["price-list#care-plan-membership", /\$149 per year/],
    "do you fix countertop microwaves": ["faq#do-you-fix-microwaves", /Countertop/],
    "I smell gas, what should I do?": ["policies#safety", /leave the home/],
    "How much is the diagnostic fee?": ["price-list#service-call-fee", /diagnosis/],
  };
  for (const [q, [id, re]] of Object.entries(cases)) {
    const a = answer(index, q);
    assert.ok(a.found, q);
    assert.equal(a.section.id, id, q);
    assert.match(a.quote.join(" "), re, q);
  }
});

test("a question the documents don't cover gets no made-up answer", () => {
  for (const q of ["What is the capital of France?", "Who won the game last night?", "hello"]) {
    assert.equal(answer(index, q).found, false, q);
  }
});

test("quotes are copied word for word from the document", () => {
  const a = answer(index, "What does the warranty not cover?");
  const raw = readFileSync(`content/${a.section.doc}.md`, "utf8").replace(/\*\*/g, "").replace(/\s+/g, " ");
  for (const q of a.quote) assert.ok(raw.includes(q), q);
});

test("ranking returns the best first and at most the limit", () => {
  const hits = rank(index, "dryer vent cleaning price", 3);
  assert.equal(hits.length, 3);
  assert.ok(hits[0].score >= hits[1].score && hits[1].score >= hits[2].score);
});

test("docs/corpus.json is up to date", () => {
  const built = JSON.parse(readFileSync("docs/corpus.json", "utf8"));
  assert.deepEqual(built.sections, JSON.parse(JSON.stringify(sections)));
});

test("match label follows how much of the question the passage holds", () => {
  const ix = buildIndex(loadSections());
  const cash = answer(ix, "Do you take cash?");
  assert.ok(cash.found && cash.cover >= 0.6);
  const call = answer(ix, "How much is a service call?");
  assert.equal(call.strength, "strong");
});

test("'last minute' reads as short notice, so the cancel question isn't a loose match", () => {
  const a = answer(index, "Is there a fee if I cancel at the last minute?");
  assert.equal(a.section.id, "policies#cancelling-or-moving-a-visit");
  assert.notEqual(a.strength, "weak");
  assert.match(a.quote.join(" "), /\$45/);
});

test("a late technician is not the late-cancellation fee", () => {
  const a = answer(index, "What if the technician is late?");
  assert.equal(a.section.id, "service-terms#arrival-windows");
  assert.match(a.quote.join(" "), /\$25 credit/);
  const fee = answer(index, "Is there a late fee?");
  assert.equal(fee.section.id, "policies#cancelling-or-moving-a-visit");
});

test("same-day is one word, so 'today' finds it", () => {
  const a = answer(index, "Can you come today?");
  assert.equal(a.section.id, "faq#how-soon-can-you-come");
  assert.match(a.quote.join(" "), /same-day/);
});
