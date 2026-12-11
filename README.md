# Undercover

An offline, single-phone party game for Android, in the style of Undercover / Mr. White. Pass the phone around so
each player privately sees their secret word, give clues out loud, and vote out the impostors.

The app has three priorities:
- **Large, deduplicated word bank:** exact and near-duplicate pairs are removed.
- **No repeats:** a pair never comes back until you reset its history, and recently used words and concepts are kept on cooldown.
- **Persistent sessions:** competitive game nights with leaderboards and statistics.

There is no server, no account and no internet requirement after installation.

- Application ID: `com.shurjo.undercover`. It never changes, so updates install in place.
- License: MIT for the code. Bundled word data carries its own notices; see [`data/ATTRIBUTION.md`](data/ATTRIBUTION.md).

---

## Features
- **Classic Undercover**, with optional **Mr. White** players (off by default).
- **Private word distribution**: an explicit reveal and an explicit "hide & pass". Secrets hide when the app goes
  to the background, and Android's recent-apps preview is blocked on secret screens (`FLAG_SECURE` via
  `@capacitor/privacy-screen`).
- **Verbal discussion and voting**: the host records who was voted out. Mr. White gets one guess, which the host
  confirms.
- **Word libraries**: each pair belongs to a library, and you choose which libraries are in play.
  - **Community Classics ✓ Verified**: human-curated, MIT-licensed. On by default.
  - **Undercover Originals (AI-generated)**: opt-in.
  - **Imported libraries**: one per CSV/JSON file you import.

  With several libraries enabled, their pairs are pooled and shuffled together.
- **No-repeat selection with cooldowns**:
  - A played pair is never selected again until you reset its history.
  - Words from the last 25 played games, including plural and spelling variants, are excluded while alternatives exist.
  - Related concepts (e.g. dating apps) get a decaying penalty.
  - Categories are balanced.
- **Sessions**: start and stop a game night by hand. Each session has configurable scoring, a live leaderboard,
  game history and archives.
- **Player profiles and statistics**: per session and all-time; wins by faction, first eliminations and streaks.
- **Crash-safe storage**: atomic writes with backups. An interrupted game resumes exactly where it stopped.
  Scoring is exactly once.

## Rules (as implemented)
These are this app's chosen rules, not a claim about any commercial game.

- **Factions**
  - **Civilians** share the majority word.
  - **Undercover** players get a related but different word and are *not* told they are Undercover.
  - **Mr. White** gets no word and knows it.
- **Setup**
  - 3–20 players.
  - At least one Undercover or Mr. White. A game with only Mr. White players and no Undercover is allowed.
  - Civilians must be a strict majority at the start.
- **Each round** players give one clue each and then vote out loud. The host records the eliminated player and can
  optionally reveal their faction.
- **Mr. White**
  - When eliminated, a Mr. White gets one chance to guess the civilian word, and the host confirms it.
  - A correct guess wins immediately for Mr. White.
  - A Mr. White who is the sole survivor wins.
- **Civilians** win when every Undercover and Mr. White is out and at least one civilian survives.
- **Undercover** wins when the surviving Undercover players equal or outnumber the surviving civilians, but only once no Mr. White remains.
- **Draw** if nobody survives a complete elimination sequence.
- Victory is evaluated only after pending actions (Mr. White guesses) are resolved.
- **Abandoning** a game awards no points. If any secret word was already revealed, the pair still counts as played.

## Scoring (defaults; configurable per session before its first game)
| Outcome | Points |
|---|---:|
| Civilian victory | +2 |
| Undercover victory | +3 |
| Mr. White victory | +5 |
| Loss / draw / abandoned | 0 |

- Every member of the winning faction scores, including players eliminated earlier.
- A session's scoring locks when its first game starts.
- Completed games are immutable and never recalculated.
- Standalone games (played outside a session) show points but never count toward a session or all-time statistics.
- Tied points share a rank.
- "Eliminated first" counts only the first direct vote-out of a game.
- Win streaks are counted within a session. A game you sit out does not break your streak; a loss or a draw does.

## Word bank: import and export
There are exactly two ways to ingest words: **Import CSV** and **Import JSON**. See
[`docs/IMPORT_FORMAT.md`](docs/IMPORT_FORMAT.md) and the files in [`samples/`](samples/).

```csv
word_a,word_b,category,difficulty,concept_tags
Tinder,Hinge,Dating and relationships,medium,dating-apps
Hangover,Food poisoning,General,medium,
```

- **Validation and merging**
  - A missing category becomes General.
  - An unknown difficulty becomes `unrated`.
  - Exact and near duplicates are skipped, both within the file and against the bank, as are pairs you've already played.
  - Imports never overwrite existing pairs or history.
  - A file that is completely invalid changes nothing.
- **Import report**: counts of accepted, exact-duplicate, near-duplicate and invalid records. Skipped entries can be
  inspected; their words are hidden until you tap.
- **Export**: the whole bank, or one library, as CSV or JSON. Exports contain no player, session or history data.
- **Suggested workflow for more words**:
  1. Export the bank.
  2. Give the file to an LLM as examples and exclusions, and ask it for a new CSV.
  3. Import that CSV.

The app itself never calls an LLM.

## Sessions
1. Home → **Start session**. Name it (blank becomes a dated name) and adjust scoring if you like.
2. Play games. Setup shows whether a game is for the session or standalone.
3. The session survives app restarts and has no timeout. Players can join or leave between games.
4. **End session** archives the session and shows the final standings. You can't end a session while one of its
   games is in progress.
5. **Session history** lists archived sessions. Deleting one (with confirmation) removes its contribution to
   statistics but never touches word history.

## Development
Requirements: Node ≥ 24 and npm. For Android you also need JDK 21 and the Android SDK (platform 37, build-tools 37).

```powershell
npm ci
npm run dev          # browser dev server (uses localStorage)
npm run verify       # typecheck + lint + tests + production build
npm run simulate     # selection simulations -> reports/simulation.json
npm run bench        # performance benchmarks -> reports/bench.json
npm run dataset      # rebuild src/assets/wordbank.json from data/source
```

Project layout:
```
src/core/        rng + pure game engine (assign, engine, resolution queue, victory)
src/words/       normalization, pair ids, variants/aliases, dedupe, concepts, bank/libraries
src/io/          CSV/JSON parsing, importer, exporter
src/selection/   played history, selection/cooldowns, simulations
src/sessions/    profiles, sessions, scoring, statistics
src/storage/     atomic document store, adapters (Capacitor FS, browser, memory), migrations
src/app/         app service (orchestration, persistence ordering, recovery), platform services
src/ui/          React screens
scripts/         dev-only: dataset preparation, simulations, benchmarks, versioning
data/source/     vendored word sources + licenses
```

## Android: build, install and update
```powershell
npm ci
npm run build
npx cap sync android
cd android
./gradlew.bat assembleDebug      # -> android/app/build/outputs/apk/debug/app-debug.apk
./gradlew.bat assembleRelease    # signed release -> android/app/build/outputs/apk/release/app-release.apk
```
Install the APK by copying it to the phone and opening it (allow "install unknown apps" for your file manager), or
connect the phone over USB and run `adb install -r <apk>`.

> **Windows note:** if `sdkmanager` or Gradle fails with *"Unable to establish loopback connection"*, set
> `TEMP`/`TMP` to a short path (e.g. `C:\tmp\jsock`) and pass `-Djdk.net.unixdomain.tmpdir=C:\tmp\jsock`.
> See DEVELOPMENT.md.

### Debug vs release signing: read before installing
Android only updates an app in place when the new APK is signed with the **same key**. A debug-signed APK
can't be upgraded by a release-signed one, and the only way around that is uninstalling, which **deletes your
imported words, sessions and scores**. For any build you intend to keep using, sign it with the release key that
future GitHub releases will also use.

### Release signing
1. Create a keystore once and keep it **outside** the repository. Back it up somewhere safe; if you lose it,
   future updates can't install over the app.
   ```powershell
   keytool -genkeypair -v -keystore "$env:USERPROFILE\.android-keys\undercover-release.jks" -alias undercover -keyalg RSA -keysize 4096 -validity 36500
   ```
2. For local release builds, create `android/keystore.properties` (it is gitignored):
   ```properties
   storeFile=C:/Users/<you>/.android-keys/undercover-release.jks
   storePassword=...
   keyAlias=undercover
   keyPassword=...
   ```
   Alternatively, set the environment variables `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.
   `assembleRelease` fails with a clear message if signing isn't configured. It never produces an unsigned
   "release".
3. For GitHub releases, add these repository secrets: `ANDROID_KEYSTORE_BASE64` (the output of
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("...\undercover-release.jks"))`), `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.

## Versioning and releases
- `package.json` `version` is the single source of truth. Android `versionName` equals it, and `versionCode` is
  derived from it: `major*1000000 + minor*10000 + patch*100 + n`, where n is 1–29 for alpha, 31–59 for beta, 61–89
  for rc and 99 for stable. Each successive build therefore has a higher code (`node scripts/version.mjs code`).
- To bump: `npm run version:set -- 1.0.1`, commit, then tag `v1.0.1`.
- **CI** (`.github/workflows/ci.yml`) runs on pushes and PRs: typecheck, lint, tests, simulations, build, and a debug APK artifact.
- **Release** (`.github/workflows/release.yml`) runs on `v*.*.*` tags.
  1. Validates that the tag matches the version.
  2. Runs all checks.
  3. Builds and signs the APK with the secrets above, failing if any are missing.
  4. Verifies the signature with `apksigner`.
  5. Writes `SHA256SUMS.txt`.
  6. Publishes `Undercover-vX.Y.Z.apk` as a GitHub Release.

  Pushing tags is up to you. Nothing is published to Google Play.

## Known limitations
- Concept similarity is limited to the curated groups in `src/words/concepts.ts` plus optional import tags. It does
  not understand every relationship between words.
- Near-duplicate detection is deliberately conservative, so some trivial variants may slip through.
- Secret-screen protection depends on Android honouring `FLAG_SECURE`. Screenshots taken by other devices or
  accessibility tools can't be prevented.
- MASJV pairs are unrated for difficulty.
- There is no full backup or restore of profiles and sessions yet (see ROADMAP).
