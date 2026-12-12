# Changelog

All notable changes to this project. Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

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
