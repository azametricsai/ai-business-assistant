# AI Business Assistant

[![tests](https://github.com/azametricsai/ai-business-assistant/actions/workflows/tests.yml/badge.svg)](https://github.com/azametricsai/ai-business-assistant/actions/workflows/tests.yml)

Answers questions about a company's own documents, quoting the passage each answer comes from, and sorts incoming customer emails.

Work in progress. The sample documents are in [`content/`](content/): a made-up appliance repair company, **Harbourline Appliance Service (sample company)**. Nothing in them is real.

## How answers are found

No language model and no API key: the search runs on the reader's own device.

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
| Quote contains the key fact | **36 / 43 (84%)** |
| Declined when the documents don't cover it | **3 / 4 (75%)** |
| Right section overall | 41 / 47 (87%) |

The misses, kept in the set on purpose (`npm run eval` lists them):

- **Wrong section (5):** "What is your hourly labour rate?" lands on the warranty, which says "parts and labour"
  often; "What if the technician is late?" lands on the cancellation policy; "What info do you need to book a
  repair?" lands on privacy; "What do you charge to come out to Milton?" lands on the service-area FAQ (which
  names Milton but not the price); "Do I have to pay a deposit for parts?" lands on refunds, which talks about
  the deposit but not when it is taken.
- **Right section, wrong sentence quoted (2):** the complaints contact and same-day visits.
- **Not declined (1):** "Do you sell new appliances?" is answered from the install FAQ.

A test fails if a change makes these
scores worse.

## License

MIT
