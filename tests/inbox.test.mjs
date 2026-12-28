import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classify, extract, sortEmail, toCSV } from "../src/inbox.js";
import { evaluateInbox } from "../scripts/evaluate-inbox.mjs";

const load = (p) => JSON.parse(readFileSync(p, "utf8")).emails;

test("details come out of a plain booking email", () => {
  const d = extract({
    from: "Priya Raman <priya.raman@example.com>", received: "2026-12-01T08:12", subject: "Washer",
    body: "Our front load washer (LG) stopped draining. Thursday Dec 3 or Friday, December 4th works.\nThanks,\nPriya\n905 555-0142",
  });
  assert.equal(d.name, "Priya Raman");
  assert.equal(d.email, "priya.raman@example.com");
  assert.equal(d.product, "LG washer");
  assert.deepEqual(d.dates, [{ text: "Dec 3", iso: "2026-12-03" }, { text: "December 4", iso: "2026-12-04" }]);
  assert.equal(d.phone, "905-555-0142");
  assert.equal(d.order, "");
});

test("invoice numbers are tidied, and January in a December email is next year", () => {
  const d = extract({ from: "a@example.com", received: "2026-12-24T09:00", subject: "", body: "Re hl 20431: can we move Jan 5?" });
  assert.equal(d.order, "HL-20431");
  assert.deepEqual(d.dates, [{ text: "Jan 5", iso: "2027-01-05" }]);
});

test("dates: a second day after 'or', and a weekday with no month", () => {
  const two = extract({ received: "2026-12-19T10:00", body: "Prefer December 22 or 23, or else Jan 4th - 5th." });
  assert.deepEqual(two.dates.map((d) => d.iso), ["2026-12-22", "2026-12-23", "2027-01-04", "2027-01-05"]);
  const bare = extract({ received: "2026-12-19T10:00", body: "could someone come Tuesday the 22nd?" });
  assert.deepEqual(bare.dates, [{ text: "Dec 22", iso: "2026-12-22" }]);
  const past = extract({ received: "2026-12-28T10:00", body: "Monday the 4th works" });
  assert.deepEqual(past.dates, [{ text: "Jan 4", iso: "2027-01-04" }], "a day already past is next month");
});

test("'not acceptable' with a space counts as a complaint", () => {
  assert.ok(classify("", "This is not acceptable.").scores.complaint >= 3);
});

test("a dishwasher is not a washer, an over-the-range microwave is not a range", () => {
  assert.equal(extract({ body: "the Bosch dishwasher leaks" }).product, "Bosch dishwasher");
  assert.equal(extract({ body: "my over-the-range microwave (Whirlpool)" }).product, "Whirlpool microwave");
  assert.equal(extract({ body: "the GE gas range igniter" }).product, "GE range");
  assert.equal(extract({ body: "general question" }).product, "", "'ge' inside a word is not the brand");
});

test("name falls back to the sign-off when the sender has no display name", () => {
  assert.equal(extract({ from: "tom@example.com", body: "Hi\n\nRegards,\nTom Baird" }).name, "Tom Baird");
});

test("an angry customer asking for a visit is a complaint, and nothing clear goes to Other", () => {
  const c = classify("Fridge still warm", "This is not acceptable, I'm very disappointed. Book someone this week at no charge.");
  assert.equal(c.category, "complaint");
  assert.ok(c.why.length >= 2);
  assert.equal(classify("Hello", "Just checking in.").category, "other");
});

test("CSV is safe to open in a spreadsheet", () => {
  const email = { received: "2026-12-01T08:12", subject: "=HYPERLINK(\"x\")", from: "A <a@example.com>", body: "book a visit" };
  const csv = toCSV([{ email, sorted: sortEmail(email) }]);
  assert.match(csv.split("\n")[1], /,"'=HYPERLINK\(""x""\)"$/);
});

// The numbers in the README. The held-out set is the honest one; the sample inbox is what the rules were written on.
test("inbox scores at least what the README says", () => {
  const dev = evaluateInbox(load("content/inbox/emails.json"));
  assert.ok(dev.category_right >= 47, `sample inbox ${dev.category_right}/${dev.total}`);
  const hold = evaluateInbox(load("eval/inbox-holdout.json"));
  assert.ok(hold.category_right >= 17, `held-out ${hold.category_right}/${hold.total}`);
  assert.ok(hold.fields.order === hold.total);
});

test("site ships the sample emails without the expected answers", async () => {
  const { buildSite } = await import("../scripts/build-site.mjs");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const out = mkdtempSync(join(tmpdir(), "aba-site-"));
  buildSite(out);
  const { emails } = JSON.parse(readFileSync(join(out, "inbox.json"), "utf8"));
  const src = JSON.parse(readFileSync("content/inbox/emails.json", "utf8")).emails;
  assert.equal(emails.length, src.length);
  assert.ok(emails.every((e) => !("expect" in e) && e.body && e.subject && e.received));
});
