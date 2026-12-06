# Five Blooms

Stake play coins with a garden host, take turns planting five seeds, and let the best bed of blooms take the pot, with dice you can check after every round.

**[Play in the browser](https://veigapunk.github.io/five-blooms-online/)** · **[Download the Android app (APK)](https://github.com/VeigaPunk/five-blooms-online/releases/latest/download/five-blooms.apk)** · [Latest release](https://github.com/VeigaPunk/five-blooms-online/releases/latest)

![A round at the Kitchen Garden: both beds in bloom, the pot on the lawn and the seed's fingerprint on the ticket between them](docs/table.webp)

## How to play

1. Choose **Play Solo** and pick a garden. Five hosts keep five gardens with rising stakes; the bigger tables open as your purse grows.
2. Set your stake with **−** and **+** and press **Accept**. The host matches it. Press **Accept** again on the "Are you sure?" ticket to put both stakes in the pot. Changing a stake clears every accept.
3. Take turns planting. Each seed takes a breath to sprout and opens in one of seven colours: Poppy, Marigold, Buttercup, Mint, Cornflower, Violet and Peony. The fourth and fifth seeds breathe longest.
4. Your five colours make a hand: **Five Alike**, **Four Alike**, **Full Bed** (three and two), **Three Alike**, **Two Pairs**, **One Pair** or **Nothing**. The better hand takes the pot. With the same hand, higher colours win (Peony high, Poppy low); identical beds split the pot.
5. A rare **frost bloom** withers that whole bed, and it has to be planted again from scratch.

**House rule.** Each garden has its own switch under the garden cards: off at the first garden, on at the others. With it on, once both beds are full each side may dig up one bloom and plant it again, or keep the bed. The stake panel says which way the table plays before you put a coin in.

![The five gardens and their hosts, from the Allotment Gate to the Moon Garden](docs/gardens.webp)

**Two Players** puts two people on one screen, Left and Right, each with their own buttons and keys.

It plays with a mouse, a keyboard or a touch screen. On a phone, hold it sideways; tap a garden to choose it and tap it again to sit, tap your own bed (or **Plant**) to sow, and tap a bloom to replant it. On a keyboard, **How to Play** lists the keys.

The coins are play coins that exist only in your browser or on your phone. Nothing is bought, sold or paid out. Your purse, streaks and settings are saved on your device, and a round that is still in the ground when the page closes is waiting for you when you come back.

## Checking that a round was fair

The host cannot pick its colours, and neither can you. Here is how you can see that for yourself.

1. **Before the first seed**, both sides put in a secret whole number (yours is in the box under your stake; the dice button picks a new random one, or type your own). The game joins the round number and both secrets into one line of text, the *seed*, for example `five-blooms/v1:1:123:456`.
2. The seed stays hidden during the round, but its **fingerprint** is shown on the ticket between the beds before anyone plants (tap the ticket to read all 64 characters). The fingerprint is the seed's SHA-256 hash: it pins the seed down without giving it away, so the seed cannot be swapped later without the fingerprint changing.
3. **Every colour and every frost comes from the seed and nothing else.** The seed is fed to a fixed, published number generator (xoshiro128\*\*, keyed by `SHA-256(seed + "|rng")`); each bloom takes the next numbers from it in planting order. No clock, no hidden coin flip.
4. **After the round**, the seed is revealed. Press **Verify** (or tap the ticket). The game hashes the revealed seed and compares it with the fingerprint it showed you before planting, then replays the whole round from the seed and the keep-or-replant choices, roll by roll, and lists every draw. "✓ Replayed from the seed … match" means the round you watched is exactly the round that seed produces.

You do not have to trust the Verify screen either. Write down or screenshot the fingerprint before planting; after the round, select the seed on Verify, copy it and hash it yourself:

```sh
printf '%s' 'five-blooms/v1:1:123:456' | sha256sum
```

The result must equal the fingerprint you kept. To replay the round outside the game, from a copy of this repository (use the seed, who planted first, whether the house rule was on, and the choices, all shown on Verify):

```sh
node -e "import('./logic.js').then(L => console.log(L.replayRound({ seed: 'five-blooms/v1:1:123:456', first: 'a', houseRule: false, decisions: [] })))"
```

Over many rounds each side wins about half the time; `test/odds.mjs` checks the colour odds, hand frequencies and win rates over hundreds of thousands of rounds against the exact numbers.

One honest limit: the whole game runs on your own device, so someone reading the page's memory with developer tools could see the host's secret early. That cannot change the dice once the fingerprint is shown; it only spoils the surprise.

The seed format is the same as in The Sand Circle, a sibling game, so the same check works for both.

## Running it yourself

There is no build step and no server code. Serve the folder with any static file server and open it:

```sh
python3 -m http.server 8080
# http://localhost:8080/
```

## The checks

Run from the repository root with Node 20 or newer:

```sh
node test/odds.mjs 200000   # colour odds, hand frequencies, win rates, SHA-256, fair-dice format
node test/replay.mjs        # 2000 live rounds replayed exactly from their seeds; coins conserved
node test/sim-local.mjs     # three fixed routes through the rules: two settled wins and an idle table
node test/run.mjs           # all of the above in one pass, exits non-zero on any drift
```

`test/odds.mjs` also compares the seed format and the dice with The Sand Circle's rules when they are available: put a `sand-circle` checkout next to this one (`../sand-circle/logic.js`) or set `SAND_CIRCLE_LOGIC` to its `logic.js`. Without either it prints "cross-game check skipped" and checks everything else.

In the browser, `window.__omGame.runSelfTests()` runs five rule checks on the page. `test/smoke.mjs` walks a first session headlessly with Playwright and Chromium.

## Android app

**[Download five-blooms.apk](https://github.com/VeigaPunk/five-blooms-online/releases/latest/download/five-blooms.apk)**: one tap on the phone downloads the app (about 126 KB) from the [latest release](https://github.com/VeigaPunk/five-blooms-online/releases/latest); open the file to install it. Nothing has to be built and no computer is needed. It needs Android 8.0 or later. The app is not in the Play Store, so Android asks you to allow installs from your browser the first time; the [download page](https://veigapunk.github.io/five-blooms-online/app/) walks through it and lists the signing certificate's fingerprint for anyone who wants to check the file.

The app is the same game full-screen in landscape. It asks for no permissions and works offline. The Back button closes How to Play, Verify or the "Are you sure?" ticket and steps back from the gardens; on the title, or while seeds are in the ground, it puts the app in the background and the round waits for you.

Building it yourself is only for people changing the app. `android/` is the small native wrapper. `tools/build-apk.sh` builds the signed release APK; it needs JDK 17 or newer, the Android SDK (platform 36 and build-tools) and a signing key described at the top of that script. Only the game files tracked by git are packed into the APK. `tools/release-apk.sh` publishes the built APK as the latest release of the public repository (`--dry-run` shows what it would do).

## Credits and third-party

- Everything you see is drawn in code (`src/render.js`): the gardens, the seven blooms, the five hosts and the gardeners. The launcher icon is an original vector drawing in the same style.
- Everything you hear is synthesised in the browser with Web Audio (`src/audio.js`): the music, the garden ambience and every sound effect.
- Text uses the fonts already on your device. There are no third-party files, libraries, images, sounds or fonts in this repository; `design/assets.csv` lists every asset and where it comes from.
