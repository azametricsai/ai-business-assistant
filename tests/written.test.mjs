import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSections } from "../scripts/build-corpus.mjs";
import { buildIndex } from "../src/search.js";
import { buildMessages, endpoint, parseReply, passagesFor, writeReply, ReplyError } from "../src/written.js";

const index = buildIndex(loadSections());

test("passages are the best sections, numbered from 1", () => {
  const p = passagesFor(index, "Do you take cash?");
  assert.ok(p.length >= 1 && p.length <= 3);
  assert.equal(p[0].n, 1);
  assert.equal(p[0].id, "service-terms#payment");
  assert.match(p[0].text, /cash/i);
});

test("the prompt holds the passages and the question, and asks for passage numbers", () => {
  const p = passagesFor(index, "How long is the warranty on a repair?");
  const [sys, user] = buildMessages("How long is the warranty on a repair?", p, "Harbourline");
  assert.match(sys.content, /ONLY the numbered passages/);
  assert.match(sys.content, /NOT_COVERED/);
  assert.match(user.content, /^Passages:/);
  assert.match(user.content, /\[1\] /);
  assert.match(user.content, /Question: How long is the warranty on a repair\?$/);
});

test("reply marks are kept when they point at a passage, dropped when they don't", () => {
  const p = [{ n: 1 }, { n: 2 }];
  const r = parseReply("We don't take cash [1]. Cards are fine [2, 5]. See also [7].", p);
  assert.equal(r.covered, true);
  assert.equal(r.text, "We don't take cash [1]. Cards are fine [2]. See also.");
  assert.deepEqual(r.cites, [1, 2]);
  assert.equal(parseReply("NOT_COVERED.", p).covered, false);
  assert.equal(parseReply("  ", p).covered, false);
});

test("only https addresses (or localhost) are used", () => {
  assert.equal(endpoint("https://api.openai.com/v1/"), "https://api.openai.com/v1/chat/completions");
  assert.equal(endpoint("http://localhost:11434/v1"), "http://localhost:11434/v1/chat/completions");
  assert.throws(() => endpoint("http://example.com/v1"), ReplyError);
  assert.throws(() => endpoint("javascript:alert(1)"), ReplyError);
});

test("the key goes only in the request to the chosen address", async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ model: "m-1", choices: [{ message: { content: "Cards only [1]." } }] }) };
  };
  const passages = passagesFor(index, "Do you take cash?");
  const r = await writeReply({ fetchFn, base: "https://api.example.test/v1", key: "sk-test", model: "m", question: "Do you take cash?", passages });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.example.test/v1/chat/completions");
  assert.equal(calls[0].init.headers.Authorization, "Bearer sk-test");
  assert.ok(!calls[0].init.body.includes("sk-test"), "key is not in the body");
  assert.deepEqual(r, { covered: true, text: "Cards only [1].", cites: [1], model: "m-1" });
});

test("errors come back as plain messages", async () => {
  const passages = [{ n: 1, docTitle: "A", heading: "B", text: "C" }];
  const base = { base: "https://x.test/v1", key: "k", model: "m", question: "q", passages };
  await assert.rejects(writeReply({ ...base, fetchFn: async () => ({ ok: false, status: 401 }) }), /key was refused/);
  await assert.rejects(writeReply({ ...base, fetchFn: async () => { throw new TypeError("Failed to fetch"); } }), /Could not reach/);
  await assert.rejects(writeReply({ ...base, fetchFn: async () => ({ ok: true, json: async () => ({}) }) }), /isn't a chat reply/);
  await assert.rejects(writeReply({ ...base, key: "" }), (e) => e.kind === "no-key");
});

test("a reply stopped half way says so instead of showing an error", async () => {
  const stop = new AbortController();
  const fetchFn = (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  });
  const p = writeReply({ fetchFn, base: "https://x.test/v1", key: "k", model: "m", question: "q",
    passages: [{ n: 1, docTitle: "A", heading: "B", text: "C" }], signal: stop.signal });
  stop.abort();
  await assert.rejects(p, (e) => e.kind === "aborted");
});
