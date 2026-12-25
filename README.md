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
```

## License

MIT
