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
- [ ] Classic Undercover + optional Mr. White offline
- [ ] Secret distribution, elimination, victory, quick rematch
- [ ] Substantial legal dataset with counts and attribution
- [ ] CSV/JSON import/export; malformed data cannot corrupt
- [ ] Exact + conservative near-duplicate detection without false positives
- [ ] No exact repeats before reset; word and concept cooldowns
- [ ] Persistence across restarts (history, imports, settings, interrupted games)
- [ ] Sessions: manual start/stop, archive, resume
- [ ] Profiles, scoring, leaderboards, stats; exactly-once scoring
- [ ] Standalone games and history resets don't alter session scores
- [ ] Tests, simulations, lint, typecheck, build pass
- [ ] Android APK built; device checks if available
- [ ] CI/release workflows + build docs
- [ ] Phase 1 checkpoint commit

## Phase 2 checklist
- [ ] Lovers, Revenger, Mr. Meme, Ghost, Duelists
- [ ] Chained eliminations, pending actions, victory ordering
- [ ] Duelist scoring exactly once in sessions
- [ ] Classic unchanged with roles off
- [ ] All tests, simulations, builds rerun
- [ ] Final APK, docs, V1.0.0 checkpoint

## Progress log
- Scaffold: configs, shared domain types (`src/**/types.ts`), seedable RNG, and the vendored MASJV source.
