# Changelog

All notable changes to this project. Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

## [1.0.3] - 2026-12-11
- Libraries may share pairs. Importing a file always creates a full library with its own toggle; pairs already in other libraries are stored once and shared.
- Games pool the switched-on libraries and deal each pair once; play history stays per pair.
- New imports start switched on, and the import report explains what was added.
- Undercover Originals now lists all 2,041 of its pairs (47 shared with Community Classics).

## [1.0.2] - 2026-12-11
- Change special roles from inside a session game (discussion and results); changes apply from the next game.
- Hold to reveal shortened to 0.4 seconds.
- Deal new words: redeal the same table with a fresh pair, unscored.

## [1.0.1] - 2026-12-11
- Special roles start switched off; pick the ones you want. Roles the table is too small for are disabled. "Surprise me" optionally uses a random subset each game.
- Change special roles from the session screen; changes apply from the next game.
- Release build fix (first release published as 1.0.1; the 1.0.0 tag never produced a release).

## [1.0.0] - 2026-12-11
First release: an offline Undercover / Mr. White party game for Android.

### Phase 2
- Special roles: Lovers, Revenger, Ghost, Duelists (+2/−2, configurable per session) and Mr. Meme. They can be switched off, all on, or chosen at random, with feasibility notes.
- Deterministic chained eliminations that resume after a restart; elimination causes are shown throughout.

### Phase 1 (v1.0.0-phase1)
- Classic Undercover with optional Mr. White, hold-to-reveal private cards, eliminations, Mr. White guess, draws, abandon and rematch.
- 2,801 bundled pairs in two libraries (Community Classics, verified, MIT; Undercover Originals, AI-generated, opt-in), with per-library topic switches.
- CSV/JSON import as separate libraries, with exact and conservative near-duplicate detection and an import report; CSV/JSON export.
- No-repeat selection with word and concept cooldowns and category balancing.
- Profiles, sessions, exactly-once scoring, leaderboards and player statistics.
- Crash-safe storage with backups and migrations; offline Android build via Capacitor.
