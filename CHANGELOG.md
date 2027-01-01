# Changelog

## Unreleased (planned as 1.0.0)

### Sample documents
- **Harbourline Appliance Service (sample company)**, a made-up appliance repair business: price list, service
  terms, policies and FAQ in `content/`, 31 sections, labelled as sample everywhere.

### Questions about the documents
- Search that runs in the browser, no model and no API key: sections from the markdown, BM25 with the heading
  counting for more, a short look-alike word list, re-ranking by how much of the question a section holds.
- The answer is quoted word for word from the best section, with the question's words marked, a close / partial /
  loose match label and a link to the source; "Not in the documents" with the nearest sections when the
  documents don't cover it.
- Document viewer beside the chat that opens at the quoted section with the sentence or table row marked;
  `#doc#section` links open it directly.
- Wording fixes found while checking the page: "diagnostic fee" finds the service call fee, "last minute" reads
  as short notice, the late-cancellation fee no longer answers "What if the technician is late?", and "same-day" is
  read as one word so "Can you come today?" quotes the same-day sentence.
- Evaluation set of 47 questions (4 not covered) with the section and key fact expected; `npm run eval` lists the
  misses, the README shows the score, and a test fails if it drops.

### Inbox sorter
- Sorts customer emails into booking or job, complaint, quote request and other, keeping the phrases that decided
  each one; unclear emails go to Other.
- Pulls out name, email, phone, invoice number, appliance and brand, and dates (as written and as a full date).
- 48 tuning emails and a separate held-out set of 20 that was scored once and not used to change the rules
  (17 of 20 right tray, details 20 of 20); both scores in the README.
- Inbox tab on the page: tray tiles with counts, email list, reader with the deciding phrases marked, table view,
  CSV download of the tray shown (formula-safe), and a box to try an email of your own.

### Written reply (optional)
- Connect an OpenAI-style chat service with your own key for a short written reply under the quote, citing the
  numbered passages it used. The key stays in the page's memory only, is sent only to the chosen service, and
  "Forget the key" drops it and any reply still on its way. Without a key nothing is sent anywhere.

### Project
- Node tests and GitHub Actions: tests on every push; the pages workflow builds the site and publishes it to
  GitHub Pages.
- Light and dark themes, works on phones, keyboard friendly; tab icon and link preview.
