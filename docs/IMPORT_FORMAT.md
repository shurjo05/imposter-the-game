# Importing and exporting word pairs

Pairs can be imported from a CSV or JSON file. Every accepted pair goes into a new
library named after the file (you can rename it), which you can toggle or remove as a
whole. Example files: `samples/sample-pairs.csv`, `samples/sample-pairs.json`.

## Fields

| Field | Required | Notes |
| --- | --- | --- |
| `word_a`, `word_b` | yes | Up to 80 characters each. Must differ after normalization. |
| `category` | no | Blank or missing becomes "General". |
| `difficulty` | no | `easy`, `medium`, `hard` (any case). Anything else becomes `unrated`. |
| `concept_tags` | no | Narrow kebab-case tags, e.g. `dating-apps`. CSV: separated by `;`. JSON: an array or a `;` string. |
| `library` | no | Ignored on import (present in exports). |

## CSV

- First row is a header; names are case-insensitive. `word_a` and `word_b` columns are
  required, otherwise the whole file is rejected.
- UTF-8, with or without a BOM. LF, CRLF and CR line endings. Quote fields containing
  commas, quotes or newlines; escape a quote as `""`. Blank lines are ignored.

## JSON

Either an array of records, or an object with a `pairs` array (the export format
`{ "format": "undercover-wordbank", "version": 1, "pairs": [...] }` works too).
Malformed records are reported one by one and do not stop the import.

## Duplicate rules

- Words are compared after normalization: Unicode NFKC, lower case, trimmed,
  curly quotes and dash variants unified, trailing periods removed. Meaningful
  punctuation stays, so `C++`, `C#` and `C` are different words.
- Order does not matter: Cat/Dog equals Dog/Cat.
- Every file becomes its own library, and a library may contain pairs that other libraries
  also have. A pair that is already in your bank (exactly, or as a near duplicate) is not
  copied: the stored pair is added to the new library, keeping its id and play history.
  The report counts these as "Already in other libraries".
- When a game is dealt, the switched-on libraries are pooled and each pair appears once, so a
  pair in several libraries is no more likely to come up and is never dealt twice. Playing it
  through any library marks it as played everywhere.
- Within one file, a repeated pair (exact or near) is skipped ("Repeated in this file").
- A near duplicate has BOTH words equal modulo plurals, UK/US spelling (aeroplane/airplane),
  spacing (ice-cream, ice cream), or a one-letter typo in a long word. Sharing just one word
  (Coffee/Tea vs Coffee/Espresso) is fine.
- A played pair that is no longer in any library is not re-added.
- Deleting a library removes only its membership; pairs still in another library stay.

## Limits

5 MB of text and 50,000 records per file; beyond either the whole import is rejected.
A file with zero usable pairs creates no library.

## Exporting

Export produces CSV (RFC 4180, CRLF, no BOM) or JSON with columns
`word_a, word_b, category, difficulty, concept_tags, library`. No profiles, history or
sessions are included. Re-importing an export creates a new library that shares the same stored pairs.

## Workflow with an LLM

1. Export your bank (or a library) as CSV or JSON.
2. Give the file to an LLM: "These are my existing pairs. Do not repeat or lightly rephrase
   them. Use them as style examples."
3. Ask for new pairs in the same CSV or JSON format, with the `category`, `difficulty`
   and narrow `concept_tags` filled in. Two words per pair that are similar but clearly
   different things.
4. Import the result. The report tells you how many were accepted and why the rest were skipped.
