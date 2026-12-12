# Development log

The authoritative specification is `UNDERCOVER_IMPLEMENTATION_PROMPT.md`, kept outside the repo. This file
tracks the phase checklists, decisions, and the actual verification results. Every number here comes from
a command that was run; none are estimated.

## Environment (2026-12-11)
| Tool | Version | Notes |
|---|---|---|
| Node / npm | 24.15.0 / 11.12.1 | Capacitor 9 CLI requires Node >= 24 |
| Git | 2.55 | |
| JDK | Temurin 21.0.13 (installed to `%LOCALAPPDATA%\Programs\jdk`) | Capacitor 9 / AGP 9 compile with Java 21. JDK 17 and 23 are also present. |
| Android SDK | `%LOCALAPPDATA%\Android\Sdk`: platform-tools 37.0.3, platforms/android-37, build-tools/37.0.0 | Installed with the official cmdline-tools 24.0. The sdkmanager needs `TEMP`/`TMP` and `-Djdk.net.unixdomain.tmpdir` pointed at a short path, or it fails with "Unable to establish loopback connection". |

## Key decisions
- **Stack**: React 19.3, Vite 8.4, TypeScript 6.0.3 (typescript-eslint supports < 6.1), Tailwind 4.3, Vitest 5.1, Zod 4.6, Papa Parse 5.7, Capacitor 9.2.
- **Application ID**: `com.shurjo.undercover`. It must never change.
- **Word libraries**: every pair belongs to one library.
  - `masjv` "Community Classics": verified, MIT, enabled by default.
  - `originals` "Undercover Originals": AI-generated, opt-in.
  - Imports: each file becomes its own library.
- **Datasets**: MASJV is used. LusoByte (Portuguese, basic) and CK-Arena (licensing unclear, near-synonym benchmark pairs) are skipped; see `data/ATTRIBUTION.md`.

## Phase 1 checklist
- [x] Classic Undercover + optional Mr. White offline
- [x] Secret distribution, elimination, victory, quick rematch
- [x] Substantial legal dataset with counts and attribution
- [x] CSV/JSON import/export; malformed data cannot corrupt
- [x] Exact + conservative near-duplicate detection without false positives
- [x] No exact repeats before reset; word and concept cooldowns
- [x] Persistence across restarts (history, imports, settings, interrupted games)
- [x] Sessions: manual start/stop, archive, resume
- [x] Profiles, scoring, leaderboards, stats; exactly-once scoring
- [x] Standalone games and history resets don't alter session scores
- [x] Tests, simulations, lint, typecheck, build pass
- [x] Android debug APK built (`android/app/build/outputs/apk/debug/app-debug.apk`, 5.5 MB). **Device checks not done** (no phone or emulator connected). Release APK waits on the locally generated keystore.
- [x] CI/release workflows + build docs
- [x] Phase 1 checkpoint commit

## Phase 2 checklist
- [x] Lovers, Revenger, Mr. Meme, Ghost, Duelists
- [x] Chained eliminations, pending actions, victory ordering
- [x] Duelist scoring exactly once in sessions
- [x] Classic unchanged with roles off
- [x] All tests, simulations, builds rerun
- [x] Final debug APK and docs. A signed release APK and the V1.0.0 release wait on the locally generated keystore.

## Progress log
- Scaffold: configs, shared domain types (`src/**/types.ts`), seedable RNG, and the vendored MASJV source.
- Domain modules: engine, sessions, storage, words/io, selection (Sonnet agents after Codex Sol stalls), then the app layer and UI (Codex Astra).
- Dataset: MASJV 881 → 807 (73 exact and 1 near duplicate in the source). Originals 2,041 → 1,994 (45 exact and 2 near duplicates against MASJV). 2,801 bundled pairs.
- Libraries: Community Classics (verified, on by default), Undercover Originals (AI-generated, opt-in), one library per import. Per-library topic switches stored in `filters.excludedTopics`.
- Phase 1 gate (2026-12-11), automated:
  - `typecheck`, `lint`: clean. `vitest`: 179/179 across 16 files.
  - `simulate`: PASS, 0 exact repeats in every scenario. 807-pair bank exhausted at 807 with minimum word-reuse interval 23 (2 progressive relaxations). Skewed bank minimum interval 26. 50k bank ~14 ms per selection.
  - `bench` (median): DedupeIndex 10k 83 ms, 50k 429 ms; 10k-row import into a 40k bank 825 ms; selection index 50k 601 ms; `selectPair` at 50k 19.8 ms.
  - `build`: OK. `cap sync android` and `gradlew assembleDebug` (JDK 21, AGP 9.4.1): BUILD SUCCESSFUL.
- Phase 1 gate, browser end-to-end at 390×844 (Vite dev server):
  - Classic game: civilian win, +2 each.
  - Session game with Mr. White: wrong guess, then Undercover voted out, session totals shown.
  - Double tap on Play again creates one game.
  - Reload while a word is shown resumes the game face-down.
  - Abandon keeps the pair in history, 0 points.
  - End session, archive with tied ranks (1, 1, 1, 4, 4), player stats.
  - CSV import with BOM, quotes, a reversed duplicate, an empty cell and identical words: report 7 processed, 2 accepted, 3 exact duplicates, 2 invalid.
  - Topic switch persists and appears in the summary.
- Not verified: native Android behaviour (FLAG_SECURE / recent-apps preview, back button, native file picker and share sheet) needs a device.
- Phase 2 engine (Codex Astra; reviewed and merged). Roles are independent of faction. The single resolution queue works like this:
  - Automatic eliminations (Lovers) drain first, FIFO.
  - Interactive items follow in enqueue order: Mr. White guess, then Revenger pick.
  - The duel is settled once per vote sequence, then victory is checked.
  - Ghosts are excluded from victory counts but keep their faction for scoring.
  - Saved-game schema v2, with a v1 migration.
- Phase 2 UI (Codex Astra; partial run cut off by a usage limit, reviewed as complete against the brief, then merged):
  - Special roles setup (Off / All / Random) and role blocks on the reveal card.
  - Mr. Meme notice, Ghosts group and elimination causes.
  - Chain announcement sheets and the Revenger picker.
  - Duel outcome and adjustments on results; duelist scoring in sessions; role rules in Settings.
- Phase 2 gate (2026-12-11):
  - `typecheck` and `lint` clean; 205/205 tests across 20 files; `simulate` PASS; `build` OK; `assembleDebug` BUILD SUCCESSFUL (5.5 MB).
  - Browser end-to-end with 7 players, all roles on and Mr. White on:
    - Ghost voted out round 1 (still listed under Ghosts).
    - Revenger voted out round 2, picked Lover Arjun. A reload with the chain pending resumed on the announcement sheet.
    - Arjun's partner Priya (Mr. White) followed, then made a wrong guess.
    - Duelist Maya voted out round 3: Undercover wins, Leo +2 and Maya −2 for the duel.
- Not verified on a device: same native items as Phase 1.
