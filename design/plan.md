# Five Blooms — plan

## Routing
- Track: **Fast** (single-screen 2D, `progression-rng`, procedural art and Web Audio only).
- 3C: `discrete-ui` (fixed 960×540 stage, mouse + keyboard, hot-seat keys).
- Core loop: `progression-rng` (staked chance game with a purse ladder).
- Runtime: `logic.js + simulate` for every rule, roll and payout; modular ESM client (`client.js`, `src/*.js`) for presentation.
- Lookup triggers: none (hand odds are computed in-plan below, no reference title).

## Genre authenticity
1. *First-glance identity*: two garden beds of five plots facing each other across a lawn, a host portrait at the far bed, a stake ticket with two wagers side by side, chunky outlined Flash-era buttons. It reads as a parlour gambling mini-game inside a browser adventure.
2. *Native fun engine*: the sweat of watching your own seeds open one at a time against a rival's bed, with the hand call-out climbing (pair → two pairs → three alike) as the fourth and fifth seeds breathe.
3. *Native outcome model*: one round = one staked bet with a win, loss or even split; the long arc is the purse ladder across five garden hosts with rising limits, host banks you can break, and win streaks.

Rejected cliché: casino felt, chips and neon. The medium is a sunlit allotment drawn in flat vector with thick dark outlines; coins are brass garden tokens.

## Pitch & signature twist
You and a rival plant five seeds each, alternating. Each seed sprouts for a breath and opens in one of seven colours; the five colours make a hand (five alike → nothing) and the best hand takes the pot. **Signature twist:** the dice are provably fair and the player can prove it — both sides seal a secret, a SHA-256 fingerprint of the combined seed is pinned to the table before the first seed goes in, and afterwards Verify replays the whole round from the revealed seed. Second twist: the rare **frost bloom** wipes that side's whole bed and forces a full replant, so a great hand can be lost on the fifth seed.

## Experience target & peak moment
"The player holds their breath because every seed is slower than the one before it, and the call-out tells them exactly what the next colour could make."
**Peak moment:** your fifth seed swells for its longest breath (2.4 s), the music thins to a heartbeat, the bloom bursts open and the call-out slams in (e.g. "FULL BED!") — or the seed opens white-blue, frost crackles across your bed and everything you built withers.

## Core loop (one round, about 30–45 s)
Choose a host table → set stakes (both wagers side by side) → first accept from both → "Are you sure?" second accept from both → each side seals a secret → fingerprint shown → alternate planting (Space / click) with sprout breath per seed → live hand call-outs → (house rule: one replant each) → settle, payout, streak → Verify or Next round.

## Rules (authoritative; implemented in `logic.js`)
- Seven colours, uniform: Poppy, Marigold, Buttercup, Mint, Cornflower, Violet, Peony (value 0–6 in that order, used only for tie-breaks).
- Each bloom draws from **xoshiro128\*\*** whose state is the first four 32-bit words of `SHA-256(seed + "|rng")`, where `seed = "five-blooms/v1:" + round + ":" + secretA + ":" + secretB` (the shape shared with The Sand Circle; secrets are whole numbers 0..4294967295). Draw 1: frost if `u1 / 2^32 < 0.02`. Draw 2 (only when not frost): colour = `floor(u2 * 7 / 2^32)`.
- Frost bloom: that side's whole bed is cleared and that side replants all five; alternation continues (a side whose bed is full is skipped). Frost is independent of colour, so final-bed colour odds stay uniform.
- Hands (rank high → low) with exact odds for five uniform draws of seven colours (7^5 = 16807 ordered beds):

| Rank | Hand | Ordered beds | Probability |
| --- | --- | ---: | ---: |
| 6 | Five Alike | 7 | 0.000416 |
| 5 | Four Alike | 210 | 0.012495 |
| 4 | Full Bed (3+2) | 420 | 0.024990 |
| 3 | Three Alike | 2100 | 0.124948 |
| 2 | Two Pairs | 3150 | 0.187422 |
| 1 | One Pair | 8400 | 0.499792 |
| 0 | Nothing | 2520 | 0.149938 |

- Tie-break: compare rank, then the group colours ordered by (group size desc, colour value desc). Identical multisets are an exact tie: each side gets its own stake back ("Even beds").
- Winner takes the pot (both stakes). Coins are deducted into the pot at the second double-accept and never go negative.
- Turn order: first planter alternates each round (round 1: you). Planting is the only input; a turn left idle for 8 s is sown by the wind (auto-plant), so a round always finishes.
- House rule (set per table at the host row; in a new save it is off at Old Wren's Allotment Gate and on from Mabel Thorn up, and the player can switch it for each table): after both beds are full, each side in planting order may dig up one bloom and replant that slot, or keep. One replant per side per round. The replant draws the next roll from the same PRNG (frost possible). The rules are unchanged: `sit` still carries one `houseRule` boolean, so every simulate route and replay is as before. Old saves with the single switch on keep it on at every table.
- Idle: at the stake screen, 60 s without any stake/accept input closes the table — the round is void, no coins move, `isGameOver` reports `over: true, winners: []`.

## Hosts (rising limits)
| # | Host | Garden | Min | Max | Bank | Entry purse |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 0 | Old Wren | Allotment Gate | 5 | 25 | 150 | 0 |
| 1 | Mabel Thorn | Kitchen Garden | 20 | 100 | 600 | 100 |
| 2 | Captain Ferrow | Walled Garden | 50 | 250 | 1500 | 250 |
| 3 | Lady Quill | Glasshouse | 150 | 750 | 4000 | 600 |
| 4 | The Night Warden | Moon Garden | 500 | 2500 | 12000 | 1500 |

Solo hosts always match your stake (clamped to their limits and bank) and accept 0.6 s after you. Breaking a host's bank (bank below the table minimum) earns that host's rosette; the host restocks next visit. Purse starts at 100; a purse below 5 gets Old Wren's seed packet (refill to 100, counted).

## Outcome model
Each round is one `logic.js` game: `isGameOver` is over at settle (winners `[selfId]` when side A wins) or when the table closes. The client starts the next round with the `next` action. Long-term progress (purse, host banks, rosettes, streaks, best purse, per-table house rules) is saved in `localStorage` under `arcade.five-blooms.save`. A round with coins in the pot is also kept under `arcade.five-blooms.round` after every event, so a reload puts the player back in the same round (same seed and rolls) instead of losing the stake; it is removed at settle or close. A crash record, if any, is kept under `arcade.five-blooms.crash`.

## Modes
- Solo against the garden hosts.
- Two players, same screen (hot-seat keys: Left A/D/W, Right ←/→/↑; mouse works for both). Purses for Left and Right persist separately.
- **Not built:** two-device room play (out of scope for this pass).

## Hard invariants (Hard Fails → `runSelfTests()` + harness)
1. **Hand order**: Five Alike > Four Alike > Full Bed > Three Alike > Two Pairs > One Pair > Nothing, and the tie-break is a strict total order except identical multisets.
2. **Ties split**: identical multisets settle as a tie and each side's purse returns to its pre-round value.
3. **Accepts reset**: any stake change (either side) clears all four accepts and returns to the stake stage.
4. **Coins never negative**: purses, stakes and pot are non-negative integers at every step; total coins are conserved through a round.
5. **Replay equals original**: `replayRound({seed, first, houseRule, decisions})` reproduces every roll, both beds, both hands and the winner; `sha256hex(seed)` equals the fingerprint shown before planting.

## Config levers (top of `logic.js`)
`sproutTicks` (breath per slot, default 12,12,14,18,24 at 10 Hz), `frost.chance` (0.02), `turnTicks` (80 = 8 s auto-sow), `idleTicks` (600), host `min/max/bank/entry`.

## Decisions taken without asking (and why)
- Logic tick rate 10 Hz; the brief's 0.6 s "game tick" is the host think delay and the garden beat. Sprout breaths are multiples of 0.6 s on slots 1–2 so the rhythm reads as the era's slow tick.
- Tie-break by colour value: plain same-rank ties would be ~32 % of rounds and flatten the suspense; exact ties remain possible and split the pot.
- Frost clears the whole bed (not one slot): "forces that side to replant" read literally, and it makes the fifth seed dangerous.
- Secrets: the client pre-fills a random whole number 0..4294967295 per side (crypto RNG); players may type their own. The host's secret is one `ctx.random()` draw scaled to the same range; only the bloom rolls are restricted to the named PRNG. (Format aligned with The Sand Circle on the parent's request; it replaced the earlier `secretA:secretB` alphanumeric seed.)
- Unequal stakes are allowed in two-player mode (both must accept twice); solo hosts always match.
- The Skill's provider discovery and sign-in steps are skipped: the user's scope authorises only ElevenLabs within the contract ceiling; visuals are procedural (`procedural (user scope)`).

## Brief changes
- Review round (M2): solo `next` now re-matches the host stake; the view hides raw PRNG draws until settle (otherwise a house-rule player could solve the generator state and see the next bloom); the plant event's field is `seedKind`.
- Trust boundary: everything runs in the player's own browser, so the fair-dice check proves the round followed its seed and nobody altered rolls afterwards; it does not hide the host's secret from someone reading memory in developer tools. Recorded rather than engineered around, since stakes are play coins.
- Planting presses made during the rival's breath are buffered for 0.9 s so a quick player never loses an input.
- ElevenLabs: no paid calls this pass. Headless gates cannot judge audible quality, so "clearly better than the synth" cannot be established by the lead; the synthesized set ships and the calls remain available to the user.
- Polish pass (2026-12-06): the replant house rule became a per-table setting, on by default from the second host so most rounds after the first table carry a keep-or-replant choice, while Old Wren's table keeps the pure game for a first round (the brief's "if you want one" stays true: every table has its switch). Rejected: per-host accept delay and replant temperament in `logic.js`; it would make the published odds host-dependent and change simulate outcomes, so host personality stays in art, light and ambience.

## Follow-up opportunities
- Two-device room play.
- ElevenLabs signature sounds (bloom burst, frost crackle, win jingle) if the synthesized set is judged weaker.
- A per-host rosette cabinet screen.
