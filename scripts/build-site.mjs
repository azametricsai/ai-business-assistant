// node scripts/build-site.mjs [out]  ->  the Pages site: docs/ + src/ + a fresh corpus and evaluation score
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadSections } from "./build-corpus.mjs";
import { evaluate } from "./evaluate.mjs";
import { buildIndex } from "../src/search.js";
import { evaluateInbox } from "./evaluate-inbox.mjs";

export function buildSite(out = "_site") {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync("docs", out, { recursive: true });
  cpSync("src", join(out, "src"), { recursive: true });

  const sections = loadSections();
  const company = "Harbourline Appliance Service (sample company)";
  writeFileSync(join(out, "corpus.json"), JSON.stringify({ company, sections }) + "\n");

  const { questions } = JSON.parse(readFileSync("eval/questions.json", "utf8"));
  const s = evaluate(questions, buildIndex(sections));
  const score = {
    questions: s.total,
    answerable: s.answerable,
    answerable_right: s.answerable_right,
    unanswerable: s.unanswerable,
    declined_right: s.declined_right,
    section_right: s.section_right,
  };
  // inbox score on the held-out emails only (the ones the rules were not tuned on)
  const held = evaluateInbox(JSON.parse(readFileSync("eval/inbox-holdout.json", "utf8")).emails);
  score.inbox_holdout = { emails: held.total, tray_right: held.category_right, fields: held.fields };
  writeFileSync(join(out, "eval.json"), JSON.stringify(score) + "\n");

  // the inbox tab gets the sample emails without the answers a person wrote down
  const inbox = JSON.parse(readFileSync("content/inbox/emails.json", "utf8"));
  const emails = inbox.emails.map(({ id, from, subject, received, body }) => ({ id, from, subject, received, body }));
  writeFileSync(join(out, "inbox.json"), JSON.stringify({ note: "Sample emails for a made-up company.", emails }) + "\n");
  return { sections: sections.length, score };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] || "_site";
  const r = buildSite(out);
  console.log(`${r.sections} sections, key fact ${r.score.answerable_right}/${r.score.answerable} -> ${out}/`);
}
