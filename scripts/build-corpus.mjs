// node scripts/build-corpus.mjs  ->  docs/corpus.json (every section of every document in content/)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "../src/text.js";

export function loadSections(dir = "content") {
  return readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md").sort()
    .flatMap((f) => parseDocument(f, readFileSync(join(dir, f), "utf8")));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sections = loadSections();
  writeFileSync("docs/corpus.json", JSON.stringify({ company: "Harbourline Appliance Service (sample company)", sections }, null, 1) + "\n");
  console.log(`${sections.length} sections -> docs/corpus.json`);
}
