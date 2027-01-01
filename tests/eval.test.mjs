import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadSections } from "../scripts/build-corpus.mjs";
import { evaluate } from "../scripts/evaluate.mjs";
import { buildIndex } from "../src/search.js";

// The scores in the README. A change to the search that makes them worse fails here.
test("evaluation set scores at least what the README says", () => {
  const { questions } = JSON.parse(readFileSync("eval/questions.json", "utf8"));
  const s = evaluate(questions, buildIndex(loadSections()));
  assert.ok(s.answerable_right >= 37, `answered ${s.answerable_right}/${s.answerable}`);
  assert.ok(s.declined_right >= 3, `declined ${s.declined_right}/${s.unanswerable}`);
});

test("every expected section exists", () => {
  const ids = new Set(loadSections().map((s) => s.id));
  for (const c of JSON.parse(readFileSync("eval/questions.json", "utf8")).questions) {
    if (c.section !== "none") assert.ok(ids.has(c.section), c.section);
  }
});
