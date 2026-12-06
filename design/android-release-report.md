# Five Blooms 1.0.0: web and Android release report

Everything below ran on 2026-12-06 against the committed tree, headless only (Chromium 155 through Playwright 1.64,
Node v24.23.0), with the site served by a plain static server at the sub-path `/five-blooms-online/`, and the
Android checks on the emulator `medium_phone` (Android 16, 2400×1080, `emulator-5554`).

## Rules (unchanged)

The rules, the fair-dice seed format, the dice stream and the odds are untouched in this release.

- `node test/odds.mjs 200000` → `RESULT: PASS`; output identical to the run before this release's changes except the
  elapsed-time line. With a `sand-circle` checkout next to this one the cross-game check ran and passed (same seed
  string, same SHA-256, the same first eight xoshiro128** words: 2281064808, 4023151922, 174206297, 3307580612,
  2994507678, 3109465261, 4110357993, 3092410083). Without one it printed "cross-game check skipped" and passed the
  rest; with `SAND_CIRCLE_LOGIC` naming a missing file it exited 1.
- `node test/replay.mjs` → 2000 rounds, 0 mismatches, `RESULT: PASS` (output byte-identical to before).
- `node test/sim-local.mjs` → reference win at tick 208, house-rule win at tick 262, idle table closed at tick 600
  (byte-identical to before). `node test/run.mjs` → `RESULT: PASS`.

## Web

- `node test/smoke.mjs --url http://127.0.0.1:4306/five-blooms-online/` → at 960×540 and 390×844: `runSelfTests()`
  5/5, a first session to the result card and a matching Verify, 0 console errors, 0 failed requests. `RESULT: PASS`.
- Touch-only walk (scratch Playwright script, touch events only, at 844×390 and 390×844): the title, How to Play and
  the sound button; a first tap on a garden chooses it without sitting and shows its house-rule switch, which was
  turned off at Kitchen Garden and on at Allotment Gate and saved per table; a second tap sits; − / + and both
  Accepts; the dice button draws a new secret; planting by the Plant button and by tapping the bed; replanting by
  tapping a bloom (recorded as slot 2); the fingerprint ticket mid-round; Verify ("✓ Replayed from the seed … match"),
  Next Round, Leave table and Back; then a Two Players round by touch at Kitchen Garden to a matching Verify. Prompts
  read as taps (no key names) on a touch screen. 0 console errors, 0 failed requests, `RESULT: PASS`.
- The download page `app/` at 390×844 and 1280×800: download link, certificate, link back to the game, no
  horizontal overflow, 0 console errors, 0 failed requests. The title's "Android app" link opens it; the link is
  hidden under a workspace-style `/api/games/…/play/` path.
- OpenGame workspace: the sync payload (`node tools/sync-game.mjs`, 20 files) carries no `android/`, `app/` or
  `README.md`. After syncing it, `test/smoke.mjs` against the workspace play URL passed at both sizes with 0 console
  errors and 0 failed requests, and the "Android app" link was hidden there.
- The game loads no media: art is drawn and sound synthesised in code, so there is nothing under `/motion-api/`.

## Android build

- `tools/build-apk.sh` → `five-blooms-1.0.0.apk`, 124 794 bytes, SHA-256
  `72bebed089accd90a43a1726b01b6566eec2f4b316cacb8fc3bd371ee5abba97`, certificate SHA-256
  `764166d60887c5bc1816a0ead92a8d53e13cae09b8e987004425690ac9dd7de6`. A second build from the same tree gave the
  same SHA-256.
- `apksigner verify --min-sdk-version 26`: verifies (v2 and v3 schemes).
- `aapt2 dump badging`: package `io.github.veigapunk.fiveblooms`, versionCode 1, versionName 1.0.0, minSdk 26,
  targetSdk 36, compileSdk 36. `aapt2 dump permissions`: none.
- `assets/` = exactly the 8 git-tracked runtime files (`index.html`, `client.js`, `logic.js`, `style.css`, `src/*`),
  byte for byte.

## Device

- `device-smoke.sh` → `RESULT: PASS`: installed, launched, alive after 12 s and after a tap, no fatal exception or
  ANR, 0 WebView console error lines. The launch screenshot shows the title full-screen in landscape without the
  keyboard line or the "Android app" link; the tap landed on Play Solo and opened the garden row with the tap prompt.
- Back, audio and storage (`adb`, under the emulator lock): Back on the garden row returned to the title; Back on the
  title sent the app to the launcher with its process still alive. The app's AAudio stream was `stopped` while the
  app was in the background and `started` again on return. Sound turned off, app force-stopped and relaunched: still
  off.

## Release

- The site was published to the public repository's `main` and served by GitHub Pages at
  https://veigapunk.github.io/five-blooms-online/. The APK was rebuilt from that `main` (same SHA-256 as above) and
  `device-smoke.sh` passed again on it.
- `tools/release-apk.sh --dry-run` printed the plan (tag `v1.0.0`, asset `five-blooms.apk`, latest, not a
  prerelease) with no refusal; the real run created release `v1.0.0`. Afterwards a dry run refused because the tag
  exists, and a dry run on an APK signed with another key refused on the certificate.
- After publishing: the latest-download URL answered 302 → 302 → HTTP 200 and the downloaded file's SHA-256 equals
  the built APK; the site, `app/` and the latest-release page answered 200; `gh release view` shows one asset,
  `five-blooms.apk`, not a draft or prerelease, marked Latest; the public README renders the three header links.
- Headless Chromium against the Pages site: `test/smoke.mjs` at 960×540 and 390×844 passed (0 console errors, 0 failed
  requests); the touch-only walk passed at 844×390 and 390×844 (0 console errors, 0 failed requests); `app/` at phone
  and desktop sizes passed.

## Not checked

- A real phone: touch feel, sound through a speaker (the emulator's streams were observed, not heard), Android 8–15.
- The soft keyboard over the secret-number field on a device (the root pads itself by the keyboard's height as in
  Bluff Harbour's wrapper; not exercised here).
