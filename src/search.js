// BM25 over document sections, then the best sentences of the best section as the answer.
// Everything runs on the reader's device; nothing is sent anywhere.
import { queryTerms, terms } from "./text.js";

const K1 = 1.2;
const B = 0.75;
const HEADING_WEIGHT = 3;   // a word in a heading says more about a section than one in its text

export function buildIndex(sections) {
  const docs = sections.map((s) => {
    const tf = new Map();
    const add = (t, w) => tf.set(t, (tf.get(t) || 0) + w);
    for (const t of terms(s.body)) add(t, 1);
    for (const t of terms(s.heading)) add(t, HEADING_WEIGHT);
    let len = 0;
    for (const v of tf.values()) len += v;
    return { section: s, tf, len };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avg = docs.reduce((a, d) => a + d.len, 0) / Math.max(docs.length, 1);
  const idf = (t) => {
    const n = df.get(t) || 0;
    return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
  };
  return { docs, idf, avg };
}

export function rank(index, question, limit = 5) {
  const q = queryTerms(question);
  const scored = index.docs.map((d) => {
    let score = 0;
    const matched = [];
    for (const [t, w] of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      score += w * index.idf(t) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / index.avg));
      if (w === 1) matched.push(t);
    }
    return { section: d.section, score, matched };
  });
  return scored.filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

function pieceScore(index, q, text) {
  const seen = new Set(terms(text));
  let s = 0;
  for (const [t, w] of q) if (seen.has(t)) s += w * index.idf(t);
  return s;
}

// Below this the best section shares too little with the question to be a fair answer.
export const MIN_SCORE = 2.5;

export function answer(index, question) {
  const hits = rank(index, question);
  if (!hits.length || hits[0].score < MIN_SCORE || !hits[0].matched.length) {
    return { found: false, related: hits.slice(0, 3).map((h) => h.section) };
  }
  const top = hits[0];
  const q = queryTerms(question);
  const scored = top.section.pieces.map((p, i) => ({ ...p, i, score: pieceScore(index, q, p.text) }));
  const best = Math.max(...scored.map((p) => p.score));
  // Keep the best piece and any close to it, in document order, at most three.
  let quote = scored.filter((p) => p.score > 0 && p.score >= best * 0.6)
    .sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.i - b.i);
  if (!quote.length) quote = scored.slice(0, 2);
  const strength = top.score >= 8 ? "strong" : top.score >= 4.5 ? "fair" : "weak";
  return {
    found: true,
    section: top.section,
    quote: quote.map((p) => p.text),
    score: Number(top.score.toFixed(2)),
    strength,
    matched: top.matched,
    related: hits.slice(1, 4).map((h) => h.section),
  };
}
