# Five Blooms (The Sand Circle is a sibling game; its stake screen and fair-dice passages apply here): user brief

Verbatim passages from the user's idea sketch. This is the source of intent; do not edit it.

### Core: slices of a browser-era online adventure

The big click-to-play online worlds of the 2000s were really dozens of small games sharing one character sheet. Several of those loops stand alone well as single-player games. What carries the feel is a slow, steady game tick of about 0.6 seconds, click-to-walk on a tile grid, a right-click menu of actions, a small fixed pack, experience numbers floating up, and a level-up jingle. A fixed tick also makes every one of these fully deterministic, which is what the simulation tool wants.

**Lead picks for this group.** Both are single-player against computer rivals, and the stakes are play coins that exist only inside the game.

- **The Sand Circle** (staked boxing match you watch). Two players put up play coins, both confirm, and then nobody touches anything: two identical bare-fisted fighters trade blows on the 0.6 second tick until one drops. The whole game is the dice.
  - **The match.** Both fighters have the same health, accuracy and maximum hit. On every tick both swing at once, so there is no first-strike edge. Each swing shows a damage number over the target, including the zeros, with health bars above both heads. If both fall on the same tick, they replay a sudden-death round. Winner takes the pot.
  - **The stake screen.** Both wagers side by side, a first accept and then a second "are you sure" accept from each player. Any change to a stake resets both accepts.
  - **Fair and checkable dice.** Before the fight each player contributes a secret number, and the game shows a fingerprint of the combined seed. After the fight it reveals the seed and the full roll log, and a Verify button replays the fight from that seed to show the same result. Over many fights each side wins half, and the tool's simulation can prove that.
  - **Suspense.** Since nobody can act, the feel is everything: the slow tick, a long run of zeros, a crowd that gets louder as health drops, music that thins out when someone is nearly down.
  - **How two real people play.** On the same screen, each confirming with their own key, is the simple route and works today. For two devices, the local room starter lets a second person join by link and the server runs the fight for both to watch; that works for people who can reach your machine, and it is the less-travelled path, so the agent will ask before going there. Online play through a published link is not possible.
  - **Alone.** A ladder of named computer rivals who each bet differently: one only takes small stakes, one doubles after a loss, one walks away on a streak.
  - Fit: fully automatic, seeded, tick-based combat is as deterministic as a game gets, so this is small to build and easy to verify.
- **Five Blooms** (five-plant hand game). You and a rival each plant five seeds in a row, one at a time, taking turns. Each seed takes a breath to sprout and opens in one of seven colours. The five colours form a hand: five alike, four alike, full bed, three alike, two pairs, one pair, or nothing. Best hand takes the pot, and a rare frost bloom forces that side to replant. The whole game is the suspense of the fourth and fifth flower. A row of garden hosts offers tables with rising limits, and the game tracks your streaks. Fit: tiny, done in an evening, and simulation can confirm the colour odds and hand frequencies are fair. It is pure chance by design; an optional house rule of one replant per round adds a decision if you want one. The same stake screen, fair-dice check and two-player options apply here.

You mostly played multiplayer, so here is what is and is not possible. I read this from the game skill, `shared/game-contract.ts` and the co-op kit's notes, and did not run it.

- **New games are authored as single-player.** There is no matchmaking, ranking, accounts or online play through a published link.
- **Bots work well.** The simulation and playtest tools accept one to four players, so computer opponents can be balance-tested like any other rule.
- **Same-screen play is just a normal game to the tool.** Two players on one keyboard or hot-seat turns are fine, and were a browser-era staple. Gamepads would need your own testing, because the automated playtest only drives keyboard, mouse and touch.
- **Real rooms exist, but only locally.** There is a premade 3D co-op starter in `templates/game-kits/coop-3d/` for one to four players joined by a `?room=` link. It works for people who can reach your machine. Hosted share links do not run rooms.

## What carries the feel of that era (applies to every game)

The mechanics are easy to copy. The feel comes from details worth putting in the brief every time:

- A small fixed stage, such as 640 by 480 or 550 by 400, scaled up crisply instead of a fluid full-window layout.
- A fixed 60 Hz timestep, input handled on the same frame, and a restart that takes well under a second.
- A title screen with Play and Instructions, a short preloader bar, and a medal or rank screen at the end.
- Flat vector shapes with thick outlines, or low-resolution pixel art with nearest-neighbour scaling. Ask for the `pixel` or `minimal` style when creating the game.
- Synthesized bleeps, noise bursts and a short looping tune. This is what the Web Audio fallback does by default, so the zero-key path is the authentic one here.
- An upgrade shop between rounds and a local high-score table saved in the browser.
