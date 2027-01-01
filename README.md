# AI Business Assistant

[![tests](https://github.com/azametricsai/ai-business-assistant/actions/workflows/tests.yml/badge.svg)](https://github.com/azametricsai/ai-business-assistant/actions/workflows/tests.yml)

Answers questions about a company's own documents, quoting the passage each answer comes from, and sorts incoming customer emails.

Work in progress. The sample documents are in [`content/`](content/): a made-up appliance repair company, **Harbourline Appliance Service (sample company)**. Nothing in them is real.

**Try it:** https://azametricsai.github.io/ai-business-assistant/

![The question page: a quoted answer with its source, and a question the documents don't cover](docs/screenshot.png)

![The inbox tab: trays with counts, the email list, and one email with the phrases that sorted it and the details pulled out](docs/screenshot-inbox.png)

## The page

- Type a question or pick one of the suggestions. The answer is the passage itself, with the question's words
  marked, a label for how much of the question the passage holds (close, partial or loose match) and a link to
  its source.
- The link opens the document beside the chat at that section, with the quoted sentences or table row marked, so
  the answer can be checked in its context. **Documents** opens them for browsing.
- A question the documents don't cover gets "Not in the documents" and the nearest sections, never a made-up reply.
- Light and dark, works on a phone, keyboard friendly. Questions stay in the browser: nothing is sent or stored.

`node scripts/build-site.mjs` builds the page into `_site/` (page + search code + corpus + evaluation score); the
`pages` workflow does the same on every push to `main` after the tests pass, and publishes it.

## How answers are found

No language model and no API key: the search runs on the reader's own device. (A model can be added by the
reader for a written reply on top, see [Your own API key](#your-own-api-key-optional); the quoted answer never
depends on it.)

1. Each `##` section of each document is one searchable passage (`src/text.js`). Words are lower-cased, filler words
   (the, is, how...) dropped and plural endings trimmed. A short list of look-alike words (cost / price / fee,
   cancel / cancellation, fridge / refrigerator) lets a question match the wording of the documents; a look-alike counts for less than the word typed.
2. The sections are ranked with BM25, a standard search formula: a word counts more when it is rare across the
   documents and when it appears in the section heading (`src/search.js`).
3. From the best section, the sentences, list items or table rows that share the most words with the question are
   quoted **word for word**, with a link to the section. Nothing is rewritten, so an answer can't say something the documents don't.
4. If the best section shares too little with the question, the answer is "not in the documents", with the closest sections to look at, rather than a guess.

```
npm run build   # content/*.md -> docs/corpus.json
npm test
npm run eval    # score on the evaluation set
```

## How well it answers

[`eval/questions.json`](eval/questions.json) holds 47 questions a customer might ask, written in everyday words
rather than the documents' wording, each with the section that answers it and a fact the quoted answer must
contain (a price, a time limit, a rule). Four of them are not covered by the documents at all; for those the right
answer is to say so.

| Check | Score |
|---|---:|
| Quote contains the key fact | **38 / 43 (88%)** |
| Declined when the documents don't cover it | **3 / 4 (75%)** |
| Right section overall | 42 / 47 (89%) |

The misses, kept in the set on purpose (`npm run eval` lists them):

- **Wrong section (4):** "What is your hourly labour rate?" lands on the warranty, which says "parts and labour"
  and "normal rates" (the labour section gives the price per 15 minutes, never per hour); "What info do you need
  to book a repair?" lands on privacy; "What do you charge to come out to Milton?" lands on the service-area FAQ (which
  names Milton but not the price); "Do I have to pay a deposit for parts?" lands on refunds, which talks about
  the deposit but not when it is taken.
- **Right section, wrong sentence quoted (1):** the complaints contact ("Who do I contact with a complaint?" quotes
  the Consumer Protection line, not the service manager).
- **Not declined (1):** "Do you sell new appliances?" is answered from the install FAQ.

"What if the technician is late?" used to land on the cancellation policy because of its "late-cancellation
fee"; that fee is about the customer cancelling late, so the search now reads it (and "late fee") as short notice,
and the question finds the arrival windows and the $25 credit. "Same-day" in the FAQ was split into two
words, so "Can you come today?" never reached its sentence; it is now read as one word. A test fails if a change makes these
scores worse.

## Your own API key (optional)

The **Written reply** card lets a reader connect a chat model with their own key: OpenAI, or any service with an
OpenAI-style `/chat/completions` address (for example a model running on their own computer at
`http://localhost:…/v1`). With a key connected, each new question also gets a short reply in plain words under
the quote, with numbered links back to the passages it used. The quote above it is unchanged and still comes
from the search alone.

- **What is sent:** the question and the top three passages from the search (at most about 1,800 characters
  each), to the address the reader chose, and nothing else. The prompt says to use only those passages, to number
  each fact, and to answer `NOT_COVERED` when they don't hold the answer, which the page shows as "found no answer".
  Numbers that don't point at a passage are dropped.
- **The key** is kept in a variable in that browser tab: not in local storage, not in a cookie, not in the
  address bar. Reloading or closing the tab, or **Forget the key**, removes it. It goes only in the request's
  `Authorization` header.
- **No key, no request.** The demo works without one, and the page says "No language model" unless a key is
  connected. Use is billed to the reader's own key. A service that doesn't allow requests from a web page will
  show "Could not reach the service".
- The reply is labelled with the model name the service sends back. There is no score for it in the evaluation
  above: that set measures the quotes, which are the same with or without a model.

Code: [`src/written.js`](src/written.js) (prompt, request, reply parsing), tests in
[`tests/written.test.mjs`](tests/written.test.mjs) with a stand-in service, so the tests never call a real one.

## Inbox sorter

[`src/inbox.js`](src/inbox.js) puts a customer email into one of four trays (**booking or job**, **complaint**,
**quote request**, **other**) and pulls out what a person would copy into the job system: name and email, phone,
invoice number (`HL-…`), appliance and brand, and any dates written in the email (as given, plus a full date).
It is plain rules: weighted phrases per tray, with the phrases that decided it kept next to every result so a wrong
call is easy to see. No language model. An email where nothing is clear goes to Other for a person to read, and an
unhappy customer who also asks for a visit goes to Complaint, because a person should answer that one first.

Sample emails, all made up: [`content/inbox/emails.json`](content/inbox/emails.json) (48, the ones the rules
were tuned on) and a held-out set, [`eval/inbox-holdout.json`](eval/inbox-holdout.json) (20), written after the
rules and not used to change them. `npm run eval:inbox` (add `-- --holdout` for the second set) lists every miss.

| | Tuning emails (48) | Held-out (20) |
|---|---:|---:|
| Right tray | 48 / 48 | **17 / 20 (85%)** |
| Name | 48 / 48 | 20 / 20 |
| Invoice number | 48 / 48 | 20 / 20 |
| Appliance and brand | 48 / 48 | 20 / 20 |
| Dates | 48 / 48 | 20 / 20 |

The held-out score is the one that counts. The first held-out set scored 6 / 16: the rules knew the phrases of
the first 32 emails and not much else ("what are your rates", "any openings", "can I change my visit", "nobody
showed up" all went to the wrong tray, and dates missed "Tuesday the 22nd" and the second day in
"December 22 or 23"). Those misses were used to widen the rules, so that set is now tuning data and a new one
was written. Its three misses go to Other, which is the safe side (a person reads Other):
"could someone look at it Wednesday the 30th" (no booking word), a complaint about a mess left behind (no
complaint word) and "is the technician still coming". The same person wrote the rules and the emails, so a real
inbox would score lower; Other is there for that.

### On the page

The **Inbox sorter** tab (`#inbox` opens it directly) sorts the 48 sample emails as the page loads:

- A tile per tray with its count; click one to show only that tray.
- The email list, newest first, and the open email with the phrases that decided its tray marked in the text, how
  sure the sort is (sure / likely / check by hand) and the scores of the other trays.
- The details pulled out for the job system: name, email, phone, invoice number, appliance and dates (as written,
  with the full date).
- **Table** shows the same emails as one row each; **Download CSV** saves the tray shown, same columns as `toCSV`.
- **Try an email of your own**: paste one and it is sorted the same way, in the page. Nothing is sent or kept.
- The held-out score (right tray, and details) is read from the build, so it always matches the code deployed.

## License

MIT
