// Optional: a written reply from a chat model the reader connects with their own API key.
//
// The quoted answer from search.js is always shown; this only adds a short reply in plain words, built
// from the same passages and pointing back to them as [1], [2]... The key is passed in by the page,
// kept in memory for the visit and sent only to the address the reader picked. Without a key nothing
// here runs and no request is made.
import { rank } from "./search.js";

export const PROVIDERS = {
  openai: { label: "OpenAI", base: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  custom: { label: "Other (OpenAI-compatible)", base: "", model: "" },
};

export const NOT_COVERED = "NOT_COVERED";
const MAX_PASSAGES = 3;
const MAX_CHARS = 1800;   // per passage, so one long table can't crowd out the others

// The sections a reply may use: the best few for the question, in rank order.
export function passagesFor(index, question, n = MAX_PASSAGES) {
  return rank(index, question, n).map((h, i) => ({
    n: i + 1,
    id: h.section.id,
    doc: h.section.doc,
    docTitle: h.section.docTitle,
    heading: h.section.heading,
    text: h.section.body.length > MAX_CHARS ? h.section.body.slice(0, MAX_CHARS) + " ..." : h.section.body,
  }));
}

export function buildMessages(question, passages, company = "the company") {
  const system = [
    `You answer customer questions for ${company} using ONLY the numbered passages from its documents.`,
    "Reply in two to four short sentences in plain words. After each fact, put the passage number in brackets, like [1].",
    "Do not add prices, times, rules or promises that are not in the passages.",
    `If the passages do not answer the question, reply with exactly ${NOT_COVERED} and nothing else.`,
  ].join(" ");
  const ctx = passages.map((p) => `[${p.n}] ${p.docTitle} > ${p.heading}\n${p.text}`).join("\n\n");
  return [
    { role: "system", content: system },
    { role: "user", content: `Passages:\n\n${ctx}\n\nQuestion: ${question}` },
  ];
}

// Pull the [n] marks out of a reply; numbers that don't match a passage are dropped from the text.
export function parseReply(text, passages) {
  const raw = String(text || "").trim();
  if (!raw || raw.replace(/[^A-Z_]/g, "") === NOT_COVERED) return { covered: false, text: "", cites: [] };
  const known = new Set(passages.map((p) => p.n));
  const cites = new Set();
  const clean = raw.replace(/\s*\[(\d+(?:\s*,\s*\d+)*)\]/g, (m, list) => {
    const ok = list.split(",").map((x) => Number(x.trim())).filter((x) => known.has(x));
    ok.forEach((x) => cites.add(x));
    return ok.length ? ` [${ok.join(", ")}]` : "";
  });
  return { covered: true, text: clean, cites: [...cites].sort((a, b) => a - b) };
}

export function endpoint(base) {
  const b = String(base || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s/]+/i.test(b) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(b)) {
    throw new ReplyError("bad-url", "The address must start with https:// (or http://localhost for a model on this computer).");
  }
  return b.endsWith("/chat/completions") ? b : `${b}/chat/completions`;
}

export class ReplyError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const STATUS = {
  400: "The service turned the request down (400). Check the model name.",
  401: "The key was refused (401). Check it and try again.",
  403: "This key isn't allowed to use that model (403).",
  404: "Nothing found at that address or model (404).",
  429: "Too many requests or no credit left on the key (429).",
};

export async function writeReply({ fetchFn = fetch, base, key, model, question, passages, company, signal }) {
  if (!key) throw new ReplyError("no-key", "No key entered.");
  if (!model) throw new ReplyError("no-model", "Enter a model name.");
  let res;
  try {
    res = await fetchFn(endpoint(base), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0, max_tokens: 300, messages: buildMessages(question, passages, company) }),
      signal,
    });
  } catch (e) {
    if (e instanceof ReplyError) throw e;
    if (e && e.name === "AbortError") throw new ReplyError("aborted", "Stopped.");
    throw new ReplyError("network", "Could not reach the service. It may not allow requests from a web page.");
  }
  if (!res.ok) throw new ReplyError("http", STATUS[res.status] || `The service answered with an error (${res.status}).`);
  let data;
  try { data = await res.json(); } catch { throw new ReplyError("format", "The service sent back something that isn't a chat reply."); }
  const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (typeof text !== "string") throw new ReplyError("format", "The service sent back something that isn't a chat reply.");
  return { ...parseReply(text, passages), model: data.model || model };
}
