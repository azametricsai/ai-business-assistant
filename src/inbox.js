// Inbox sorter: puts a customer email in one of four trays and pulls out the details a person
// would copy into the job system. Plain rules (weighted phrases and patterns), no language model;
// every decision lists the phrases that made it, so a wrong one is easy to see and fix.
// Runs the same in the browser and in Node.

export const CATEGORIES = {
  order: "Booking or job",
  complaint: "Complaint",
  quote: "Quote request",
  other: "Other",
};

// [pattern, weight]. Weights: 3 = says it outright, 2 = strong hint, 1 = leans that way.
const RULES = {
  complaint: [
    [/\bcomplain\w*/, 3], [/\b(not|un)acceptable\b/, 3], [/\bdisappoint\w*/, 3], [/\bupset\b/, 3],
    [/\bfrustrat\w*/, 3], [/\bterrible\b|\bawful\b|\bhorrible\b/, 3], [/\brude\b/, 3], [/\bnot impressed\b/, 3],
    [/\bunhappy\b/, 3], [/\bcharged twice\b|\bdouble charged\b/, 3], [/\bmoney back\b/, 3],
    [/\bapolog(y|ise|ize)\b/, 2], [/\brefund\w*\b/, 2], [/\bstill waiting\b/, 2], [/\bsecond time i\b/, 2],
    [/\bnobody (has )?(called|replied|got back)\b/, 2], [/\bscratched|damaged|broke our\b/, 2],
    [/\b(failed|broke|stopped working) again\b|\bdidn'?t last\b/, 2], [/\bno call\b|\bwithout (calling|cleaning)\b/, 2],
    [/\bat no charge\b|\bfree of charge\b/, 2], [/\bhours? late\b/, 2], [/\bnot cold\b.*\bafter\b|\bafter your visit\b/, 1],
  ],
  quote: [
    [/\bquote\b/, 3], [/\bestimate\b/, 3], [/\bhow much\b/, 3], [/\bwhat (would|does|will) (it|that|this) cost\b/, 3],
    [/\bballpark\b/, 3], [/\bprice\b|\bpricing\b/, 2], [/\bcost\b/, 2], [/\bcharge to\b|\bdo you charge\b/, 2],
    [/\bbefore (i|we) (book|pay)\b/, 1], [/\bworth (fixing|repairing)\b/, 1],
  ],
  order: [
    [/\bbook\b|\bbooking\b/, 3], [/\bschedule\b/, 3], [/\breschedule\b/, 3], [/\bappointment\b/, 2],
    [/\bcancel (my|the|our) (visit|appointment|booking)\b/, 3], [/\bmove it to\b/, 2],
    [/\bsend (someone|a tech\w*)\b/, 3], [/\bcome (out|by|over)\b/, 2], [/\bwarranty (visit|claim)\b/, 3],
    [/\bsecond visit\b/, 2], [/\bwhen is\b/, 1], [/\bvisit\b/, 1], [/\bany (day|time)\b|\bi'?m free\b|\bhome all day\b/, 1],
    [/\bas soon as you can\b/, 1], [/\bpart (had to be |was )?ordered\b/, 2],
  ],
  other: [
    [/\bhiring\b|\bresume\b|\bjob opening\b/, 4], [/\bcopy of (the |my )?invoice\b|\binvoice copy\b/, 4],
    [/\bmailing list\b|\bunsubscribe\b/, 4], [/\bservice agreement\b|\bpartnership\b|\bmeeting\b/, 3],
    [/\bthanks to\b|\bgreat service\b|\bwanted to say thanks\b/, 4], [/\bare you open\b|\bhours\?/, 3],
    [/\bcare plan\b|\bmembership\b/, 3], [/\binsurance\b/, 1],
  ],
};
const MIN_SCORE = 2;  // below this nothing is clear enough, so it goes to Other for a person to read

export function classify(subject, body) {
  const text = `${subject}\n${body}`.toLowerCase().replace(/[’]/g, "'");
  const scores = {}, why = {};
  for (const [cat, rules] of Object.entries(RULES)) {
    scores[cat] = 0; why[cat] = [];
    for (const [re, w] of rules) {
      const m = text.match(re);
      if (m) { scores[cat] += w; why[cat].push(m[0]); }
    }
  }
  const ranked = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
  let [best, second] = ranked;
  // An unhappy customer who also asks for a visit is still a complaint: it needs a person first.
  if (best === "order" && scores.complaint >= 5) [best, second] = ["complaint", "order"];
  if (scores[best] < MIN_SCORE) best = "other";
  const margin = scores[best] - (best === ranked[0] ? scores[second] : scores[ranked[0]]);
  const sure = scores[best] >= 5 && margin >= 3 ? "clear" : margin >= 1 ? "likely" : "check";
  return { category: best, sure, scores, why: why[best] };
}

// ---------- details ----------
const BRANDS = ["Whirlpool", "Maytag", "KitchenAid", "GE", "Frigidaire", "Electrolux", "LG", "Samsung", "Bosch", "Miele", "Kenmore"];
const APPLIANCES = [
  ["dishwasher", /\bdish ?washers?\b/],
  ["microwave", /\bmicrowaves?\b/],
  ["washer", /\b(washer|washing machine|front ?load(er)?|top ?load(er)?)s?\b/],
  ["dryer", /\bdryers?\b/],
  ["freezer", /\bfreezers?\b/],
  ["fridge", /\b(fridge|refrigerator)s?\b/],
  ["oven", /\b(wall )?ovens?\b/],
  ["range", /\b(gas |electric )?(range|stove|cooktop)s?\b/],
];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_RE = /\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,? )?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?) (\d{1,2})(?:st|nd|rd|th)?\b/gi;

function firstAt(text, re) {
  const m = re.exec(text);
  return m ? m.index : -1;
}

export function extract(email) {
  const { from = "", subject = "", body = "", received = "" } = email;
  const text = `${subject}\n${body}`;
  const out = { name: "", email: "", order: "", product: "", dates: [], phone: "" };

  const hdr = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (hdr) { out.name = hdr[1].trim(); out.email = hdr[2].trim(); } else if (/@/.test(from)) out.email = from.trim();
  if (!out.name) {
    // the line under the sign-off: "Thanks,\nPriya Raman"
    const sign = body.match(/(?:thanks|thank you|regards|best|cheers|merci)[^\n]*\n+\s*(?:- )?([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+)+)\s*$/im);
    if (sign) out.name = sign[1];
  }

  const order = text.match(/\bHL-?\s?(\d{4,6})\b/i);
  if (order) out.order = `HL-${order[1]}`;

  // over-the-range is a kind of microwave, not a range
  const plain = text.replace(/over[- ]the[- ]range/gi, "built-in");
  let kind = "", at = Infinity;
  for (const [name, re] of APPLIANCES) {
    const i = firstAt(plain.toLowerCase(), re);
    if (i >= 0 && i < at) { kind = name; at = i; }
  }
  let brand = "", bAt = Infinity;
  for (const b of BRANDS) {
    const i = firstAt(plain, new RegExp(`\\b${b}\\b`, b === "GE" || b === "LG" ? "" : "i"));
    if (i >= 0 && i < bAt) { brand = b; bAt = i; }
  }
  if (kind) out.product = brand ? `${brand} ${kind}` : kind;

  const year = Number(received.slice(0, 4)) || new Date().getFullYear();
  const recvMonth = Number(received.slice(5, 7)) || 1;
  const seen = new Set();
  for (const m of body.matchAll(DATE_RE)) {
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const day = Number(m[2]);
    if (mon < 0 || day < 1 || day > 31) continue;
    const label = `${m[1].replace(/\.$/, "")} ${day}`;
    if (seen.has(label)) continue;
    seen.add(label);
    // a December email that says "Jan 4" means next year
    const y = mon + 1 < recvMonth - 6 ? year + 1 : year;
    out.dates.push({ text: label, iso: `${y}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` });
  }

  const phone = body.match(/\(?\b(\d{3})\)?[-. ]?(\d{3})[-. ](\d{4})\b/);
  if (phone) out.phone = `${phone[1]}-${phone[2]}-${phone[3]}`;
  return out;
}

export function sortEmail(email) {
  return { id: email.id, ...classify(email.subject || "", email.body || ""), details: extract(email) };
}

// ---------- CSV ----------
const cell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;            // keep spreadsheets from running it as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCSV(rows) {
  const head = ["received", "category", "sure", "name", "email", "phone", "order", "product", "dates", "subject"];
  const lines = rows.map(({ email, sorted }) => [
    email.received, CATEGORIES[sorted.category], sorted.sure, sorted.details.name, sorted.details.email,
    sorted.details.phone, sorted.details.order, sorted.details.product,
    sorted.details.dates.map((d) => d.iso).join(" "), email.subject,
  ].map(cell).join(","));
  return [head.join(","), ...lines].join("\n") + "\n";
}
