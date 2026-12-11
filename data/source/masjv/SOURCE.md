# MASJV/undercover-game word list

- Upstream: https://github.com/MASJV/undercover-game
- File: `words.json` (vendored verbatim)
- Revision: `f6401081721c74ccc131e551ffeea4f0e0b0fd38`
- License: MIT (see `LICENSE` in this folder, copyright Jaiveer Trivedi). The upstream repository has a single
  MIT license covering the whole repository, including `words.json`; no separate data license is declared.
- Content: 881 English pairs in 7 groups (Desi Blend, American Culture, World Landmarks, Nations,
  Places & Spaces, Movies & Tech, Actors & Characters). Each entry has `c` (civilian), `m` (undercover)
  and short hints `cd`/`md`; hints are not used by this app.
- Preparation: see `scripts/prepare-dataset.ts`. The pairs are normalized, deduplicated and quality-filtered,
  their categories are mapped to this app's categories, and they ship as the **Community Classics** (verified)
  library.
