# Five Blooms — verification (checks that actually ran, 2026-12-01)

Workspace game `31445e2e-413c-4443-804b-50d7f106402b`. Node from fnm (v24.21.0). Headless only; no user browser touched. These checks ran while the game lived in a `five-blooms/` folder of a larger repository, hence `node five-blooms/test/…`; in this repository the same scripts run from the root as `node test/…`.

## Rules and fair dice (Node)
- `node five-blooms/test/odds.mjs 200000` → exit 0, `RESULT: PASS`. Tolerance: every proportion within 4 standard errors; colour chi-square fails only if p < 0.001.
  - Theory by exhaustive enumeration of 7^5 = 16807 beds with an independent ranker: 7 / 210 / 420 / 2100 / 3150 / 8400 / 2520, equal to plan.md. `rankHand` agrees on 16807/16807 beds. `sha256hex` equals node:crypto on 1000/1000 strings.
  - Colours over 2 083 561 non-frost rolls: z from −2.37 (Mint) to +2.24 (Violet); chi-square(6) = 9.977, p = 0.126.
  - Final hands over 400 000 beds: Five Alike 3.825e-4 (exp 4.165e-4, z −1.05) · Four Alike 0.012395 (0.012495) · Full Bed 0.024848 (0.024990) · Three Alike 0.125828 (0.124948, z 1.68) · Two Pairs 0.186965 (0.187422) · One Pair 0.500325 (0.499792) · Nothing 0.149257 (0.149938).
  - Frost per roll 0.020090 (exp 0.02, z 0.94), 42 717 of 2 126 278 rolls.
  - Side a wins 0.500130, side b 0.496440, ties 0.003430 (theory 0.003357); side a among decided rounds 0.501851 (z 1.65).
- `node five-blooms/test/replay.mjs` → exit 0: 2000 live rounds (solo 1156, duel 844; 387 with frost; 820 with a replant) all replayed exactly by `replayRound` (rolls, beds, hands, winner, fingerprint); purses non-negative and coins conserved at every step.
- Adversarial review (critic lane) of logic.js: 0 P0, 3 P1, 2 P2; all five fixed by the rules lane, repro scripts re-run (`stake` now re-matched on `next`; view no longer exposes raw draws before settle — state recovery attempt now fails; plant event uses `seedKind`; first `turn` and host `stake` events emitted). 400 000-step bare-vm fuzz: max 0.25 ms per call, events ≤ 40.

## Gates
- `validate`: passed, no diagnostics (last run after the final sync).
- `simulate` (seed `game-simulation`, maxTicks 2500):
  - reference (`referenceRoute`, secret `Bloom1`): over, winners `["player-1"]`, tick 208; One Pair beats One Pair on colour; purse 100 → 110.
  - house-rule round (`test/sim-routes.json` → `houseRule`): over, winners `["player-1"]`, tick 262; decisions `[{a, slot 0}, {b, slot 0}]`; Two Pairs beats One Pair.
  - idle: over, winners `[]`, tick 600, stage `closed`, purses unchanged (100 / 150).
  - weak/losing variants (same route, secrets Bloom2–Bloom5): all over with winners `[]`, side b wins, purse 100 → 90 (Bloom3 includes a frost, tick 264).
- `playtest` (1 client, 52 s, explicit keyboard script: table choice ← →, Enter sit, ↑ stake, Enter accept, Enter accept again, Space plants, V verify): 9/9 assertions passed (playerCount, phase, movement skipped at threshold 0, no horizontal overflow at 390×844, and all five self-tests). No console errors, no failed requests, fps estimate 60. Final state: screen `verify`, stage `settled`. Contact sheet: `assets/playtests/test-0ae14216-…-sheet-936953b1.png` (hosts, stake, confirm, planting, result, verify).
- `runSelfTests()` in that playtest: handRankingOrder (6>5>4>3>2>1>0, Peony pair beats Poppy pair) · tieSplitsPot (seed `ta10:tb10` → tie, purses 100/100) · acceptsResetOnStakeChange · coinsNeverNegative (60 rounds, 24 256 checks, 0 violations) · replayEqualsOriginal (24/24).
- `capture_cover`: `assets/cover.png`, mid-round table (round 1, three blooms per bed, fingerprint ticket). Inspected.
- Local headless Chromium (Playwright, `/usr/bin/chromium`): solo walk to Verify and two-player house-rule walk (Left replants slot 2, Right keeps) both settle with "✓ Replayed from the seed … match" and no console errors.

## Not verified
- Audio quality and mix (headless cannot judge sound); feel, pacing and fun are for the user.
- Real touch devices and real GPUs.
- Two-device room play: not built in this pass.

## Known gaps (P2)
1. The result card covers the stems of both beds (bloom heads stay visible); a "peek" toggle could hide it.
2. The secret input accepts typing, but there is no on-screen explanation of what a good secret is beyond the label.
3. The fair-dice check proves the round followed its seed; it cannot hide the host's secret from someone reading memory in developer tools (everything runs locally).
4. Host rosettes are counted but there is no cabinet screen to show them off.

## Fair-dice format aligned with The Sand Circle (follow-up, 2026-12-01)
Seed is now `five-blooms/v1:<round>:<secretA>:<secretB>` with whole-number secrets 0..4294967295; dice state = first four 32-bit words of SHA-256(seed + "|rng"). Re-run after the change:
- `node five-blooms/test/odds.mjs 200000` → exit 0, RESULT PASS (colour chi-square p = 0.241; side a among decided 0.49938). Cross-game check against `sand-circle/logic.js` (read-only) for round 7, A 123456789, B 4000000000: seed string matches Sand Circle's `seedString` with the prefix swapped, SHA-256 agrees, first eight `nextU32` words identical (2281064808, 4023151922, 174206297, 3307580612, 2994507678, 3109465261, 4110357993, 3092410083).
- `node five-blooms/test/replay.mjs` → exit 0, 2000 rounds, 0 mismatches; `replayRound` receives only {seed, first, houseRule, decisions} and reads the round from the seed.
- validate passed (no diagnostics or warnings). simulate: reference (secret 1) win at tick 208 (Full Bed vs One Pair); house-rule route (secret 2) win at tick 262 with decisions [{a,0},{b,0}]; idle closed at tick 600, winners [].
- playtest walk through Verify: 9/9 assertions incl. five self-tests (tie seed `five-blooms/v1:1:1073:2073`), no console errors, fps 60, final seed `five-blooms/v1:1:887259440:1993855299`.
- Local headless solo and two-player house-rule walks: Verify reports a match, no console errors.

## Concept-polish pass (2026-12-06, local only)
On a polish branch. `logic.js` is untouched; everything below is client, art, audio and dev tooling. Node v24.23.0 (fnm), Playwright 1.64.0 (global) driving `/usr/bin/chromium` 155 headless, game served from the working copy on 127.0.0.1:4306. The OpenGame gates (validate, simulate, playtest, cover) were not run in this pass; they were run after integration.

Rules (run before the first edit and again after the last):
- `node five-blooms/test/odds.mjs 200000` → exit 0, `RESULT: PASS`; output identical to the pre-pass baseline except the elapsed-time line.
- `node five-blooms/test/replay.mjs` → exit 0, 2000 rounds settled, 0 mismatches.
- `node five-blooms/test/sim-local.mjs` → output byte-identical to the baseline: reference win tick 208 (Full Bed vs One Pair), houseRule win tick 262 (decisions a0, b0), idle closed tick 600.
- New `node five-blooms/test/run.mjs` (one gate: odds at 40 000 rounds, replay, and the three simulate routes compared field by field with their recorded beds, decisions and fingerprints) → `RESULT: PASS`. It exits 1 on any drift, so `git bisect run` can use it.

Browser (`node five-blooms/test/smoke.mjs --hosts`, dev-only, never loaded by the game): at 960×540 and 390×844 the page loads, `runSelfTests()` 5/5, a keyboard-only first session (Enter, Enter, Enter, Enter, Space…) reaches the result card and Verify reports "✓ Replayed from the seed … match", 0 console errors, 0 failed requests; all five host tables captured mid-round with 0 console errors.

Targeted headless checks (a scratch script; its evidence was kept outside the repository):
- Per-table house rule: a fresh save has the switch off at Allotment Gate and on at the other four (pills on the cards; footer label names the garden). At Kitchen Garden the round reached the replant stage, the hover ring and trowel marked the hovered bloom, the player replanted slot 2, and Verify matched with decisions `[a slot 1, b slot 4]`. Old save `{houseRule: true}` → on at all five tables; old save `{houseRule: false}` → per-table defaults.
- First run: the How to Play button carries a "New? Start here" tag until How to Play has been opened once; the stake panel shows a three-step coach (stake & Accept, Accept again, Plant) that follows the stage and is hidden after the first settled round. The How to Play sheet fits (scrollHeight = clientHeight 484).
- Resume: a reload during planting (4 rolls made, purse 95 saved) returned straight to the table in the same round (same fingerprint, same beds, pot 10); the round then settled, Verify matched, and the stored round was cleared.
- Crash report: a thrown error showed the toast, stored the record under `arcade.five-blooms.crash`, appeared in `getStats().crash`, and the frame loop kept running (fps 61).
- Quality governor at device pixel ratio 3: under a 12× CPU throttle the backing scale stepped 3 → 1 within 9 s and the table ran at 35 fps (an earlier build whose governor counted frames instead of time stayed at scale 3 and 8 fps for the same 9 s); 12.5 s after the throttle was removed the scale rose to 1.5.
- Reduced motion (`reducedMotion: 'reduce'`): no coin flights, no butterflies, HUD purse final at settle; 0 console errors.
- Focus: Tab reaches the host cards; the dashed focus ring and the selection follow the arrow keys; cards carry an aria-label.
- Two players at Kitchen Garden (house rule on): keyboard-only walk (W / ↑ accepts, plants, Left replants slot 3, Right keeps) settled and Verify matched with decisions `[a slot 2, b keep]`; 0 console errors.
- Ambience level (OfflineAudioContext through the real graph, wind bed after its 1 s fade-in): RMS −45 (Allotment Gate) to −61 dBFS (Glasshouse), peaks −34 to −51 dBFS; for scale, one bloom sound peaks at −29 dBFS. The sparse life sounds (birds, bee, pigeon, drips, crickets, owl) were not measured because they are scheduled by a timer the offline render does not advance.
- Looked at: five table backdrops, light shafts, contact and cast shadows (2× crops), seed drop (25 ms frames), stake-in and payout token flights, plant and replant hover rings, coach strip, resume, crash toast, focus ring.

### Not verified in this pass
- How the ambience, the coin clinks timed to the tokens, and the overall mix sound; feel and fun.
- Real phones and real GPUs (the governor was exercised only with Chrome's CPU throttle).
- Screen-reader output of the new `aria-live` status line (the text was read back from the DOM, not heard).
