# Five Blooms — build parts and frozen contract

Written for the first build, when the game was made in parallel parts, one writer per file. Rules in `design/plan.md` are authoritative; this file froze the interfaces between the parts. Paths are relative to the repository root.

## Milestones
| # | Milestone | Done when | Parts |
| --- | --- | --- | --- |
| M1 | Rules and fair dice provable in Node | `test/odds.mjs` passes on ≥200 000 rounds; `test/sim-local.mjs` reproduces the three simulate routes locally | rules, harness (waits on logic.js), renderer, audio, content (art/audio/content start early; file-disjoint) |
| M2 | Playable in browser | `client.js` integrated; headless Chromium smoke has no console errors; a review finds no contract break in `logic.js` | review (critic of logic.js against this contract), follow-ups to owners |
| M3 | Gates green | sync, validate, 3 simulate routes, playtest walk, cover | follow-ups to owners only for failures |
| M4 | Polish | polish pass; affected gates re-run; `verification.md` written | integration; narrow follow-ups |

## File map (one writer per file)
| File | Writer |
| --- | --- |
| `logic.js` | rules (only writer for the whole build) |
| `test/sim-local.mjs`, `test/sim-routes.json` | rules |
| `test/odds.mjs`, `test/replay.mjs` | harness |
| `src/render.js` | renderer |
| `src/audio.js` | audio |
| `src/content.js` | content |
| `src/layout.js`, `client.js`, `index.html`, `style.css`, `design/*` | integration |

All client files are browser ES modules with relative imports only (no CDN, npm or build step). `test/*.mjs` run under Node.

## logic.js contract
Named exports: `meta`, `setup`, `validateAction`, `applyAction`, `isGameOver`, `viewFor` (required) plus `config`, `rankHand`, `compareHands`, `sha256hex`, `replayRound`, `referenceRoute`, `summarize`. No `import`, `require`, default export, re-export, `Math.random`, `Date.now`, `TextEncoder`, `crypto` or any host object (it runs in a bare `vm` context with only JS built-ins; 50 ms per call).

`meta = { minPlayers: 1, maxPlayers: 1, tickRate: 10, serverTick: true }`. Every rule time is in ticks.

### config (exported)
```js
config = {
  colours: [ {id:'poppy',name:'Poppy',hex:'#e2413b'}, {id:'marigold',name:'Marigold',hex:'#f08a24'},
             {id:'buttercup',name:'Buttercup',hex:'#f4cf2c'}, {id:'mint',name:'Mint',hex:'#4cc38a'},
             {id:'cornflower',name:'Cornflower',hex:'#3f7fe0'}, {id:'violet',name:'Violet',hex:'#8a4fd8'},
             {id:'peony',name:'Peony',hex:'#f27fb2'} ],                 // index = colour value 0..6
  hands: ['Nothing','One Pair','Two Pairs','Three Alike','Full Bed','Four Alike','Five Alike'], // index = rank
  frost: { chance: 0.02 },
  sproutTicks: [12, 12, 14, 18, 24],   // breath before the bloom in slot i opens
  replantSproutTicks: 24,
  hostDelayTicks: 6,                   // solo host accepts / plants / decides this long after it may
  turnTicks: 80,                       // planting turn or replant decision left this long -> auto (wind sows / keep)
  idleTicks: 600,                      // stake, confirm or secrets stage with no input this long -> table closes
  startPurse: 100,
  hosts: [
    { id:'wren',   name:'Old Wren',         garden:'Allotment Gate', min:5,   max:25,   bank:150,   entry:0 },
    { id:'mabel',  name:'Mabel Thorn',      garden:'Kitchen Garden', min:20,  max:100,  bank:600,   entry:100 },
    { id:'ferrow', name:'Captain Ferrow',   garden:'Walled Garden',  min:50,  max:250,  bank:1500,  entry:250 },
    { id:'quill',  name:'Lady Quill',       garden:'Glasshouse',     min:150, max:750,  bank:4000,  entry:600 },
    { id:'warden', name:'The Night Warden', garden:'Moon Garden',    min:500, max:2500, bank:12000, entry:1500 } ],
  prngName: 'xoshiro128**', hashName: 'SHA-256', seedPrefix: 'five-blooms/v1', seedFormat: 'five-blooms/v1:round:secretA:secretB', prngKeyFormat: 'SHA-256(seed + "|rng"), first four 32-bit words',
}
```

### Fair dice (exact)
- `seed = seedString(roundNo, secrets.a, secrets.b) = config.seedPrefix + ':' + roundNo + ':' + secrets.a + ':' + secrets.b` (same shape as The Sand Circle); `fingerprint = sha256hex(seed)` (lowercase hex, 64 chars). `sha256hex(str)` is pure JS, UTF-8 encodes by hand, must equal Node's `createHash('sha256')`.
- PRNG = xoshiro128\*\* via exported `createRng(seed)` / `nextU32(state)`: state = first four 32-bit words (big-endian hex) of `sha256hex(seed + '|rng')`; all-zero → `[1,0,0,0]`. Must produce the same words as The Sand Circle's `createRng` for the same string. `replayRound` reads the round number from the seed string itself.
- Each bloom (plant or replant) consumes, in order: `u1 = next()`; `frost = u1 / 4294967296 < config.frost.chance`; if not frost, `u2 = next()`, `colour = Math.floor(u2 * 7 / 4294967296)`. The roll is drawn **when the bloom opens** (at `openTick`), so pending seeds carry no hidden colour.
- Nothing else draws from the PRNG. `ctx.random()` is used only for the solo host's secret (`Math.floor(ctx.random() * 4294967296)`).

### State shape (JSON-serialisable; side ids are `'a'` = you / left player, `'b'` = host / right player)
```js
{
  selfId, players: { [selfId]: { id, connected: true, x: 0, z: 0 } },
  phase: 'playing' | 'win' | 'loss' | 'draw',      // win/loss/draw from side a's point of view; 'loss' also when closed
  stage: 'stake' | 'confirm' | 'secrets' | 'planting' | 'replant' | 'settled' | 'closed',
  result: null | 'win' | 'loss' | 'tie' | 'closed',
  winner: null | 'a' | 'b' | 'tie',
  tick, mode: 'solo' | 'duel', host: 0..4, houseRule: boolean, roundNo: 1..,
  purse: { a, b },            // b = host bank in solo, right player's purse in duel
  stake: { a, b }, pot,
  accept1: { a, b }, accept2: { a, b },   // booleans
  acceptAt: { a: null|tick, b: null|tick }, // solo host: tick at which the host will auto-accept
  idleSince,                  // last input tick in stake/confirm/secrets
  secrets: { a: null|string, b: null|string },
  seed: null|string, fingerprint: null|string,
  prng: null | [s0,s1,s2,s3],
  first: 'a'|'b', turn: null|'a'|'b', turnSince,
  beds: { a: [c|null x5], b: [c|null x5] },   // c = colour value 0..6
  pending: null | { side, slot, kind: 'plant'|'replant', plantTick, openTick, auto: boolean },
  replant: { a: 'unused'|'used'|'kept', b: ... }, replantTurn: null|'a'|'b',
  decisions: [ { side, slot } ],            // house-rule choices in order; slot -1 = keep
  rolls: [ { i, side, slot, kind, u1, u2, frost, colour } ],   // u2/colour null on frost
  hands: { a: null|Hand, b: null|Hand },    // set at settle
  payout: { a, b },                         // coins each side received at settle
  hostBroken: boolean,
  events: [ { id, kind, tick, ...payload } ], serial,   // last 40 events
}
Hand = { rank: 0..6, name, key: [rank, ...colours by (group size desc, colour desc)], groups: [[colour, count], ...] }
```

### Actions (`applyAction(state, selfId, action, ctx)`; all others rejected by `validateAction`)
| Action | Valid when | Effect |
| --- | --- | --- |
| `{type:'sit', mode, host, purseA, purseB, houseRule}` | stage `stake` (no second accept yet), `settled`, `closed`; purses integers 0..1e9; both purses ≥ host.min; solo also purseA ≥ host.entry | fresh round 1 at that table: stakes = host.min each, accepts cleared, `first:'a'`, stage `stake`, result null, phase `playing` |
| `{type:'stake', side, amount}` | stage `stake` or `confirm`; solo: side must be `a`; integer, `host.min ≤ amount ≤ min(host.max, purse[side])` | sets stake; solo also sets `stake.b = clamp(amount, host.min, min(host.max, purse.b))`; clears all accepts and acceptAt; stage → `stake`; `idleSince = tick` |
| `{type:'accept', side}` | stage `stake` and `!accept1[side]`, or stage `confirm` and `!accept2[side]`; solo: side `a` only | sets the accept for the current stage; solo schedules `acceptAt.b = tick + hostDelayTicks`; both first accepts → stage `confirm`; both second accepts → purses pay stakes into `pot`, stage `secrets` (solo: host secret set immediately) |
| `{type:'decline', side}` | stage `confirm` | clears all accepts, stage → `stake` |
| `{type:'secret', side, value}` | stage `secrets`, `secrets[side] === null`, `Number.isInteger(value) && 0 <= value <= 4294967295 && !Object.is(value, -0)`; solo: side `a` only | stores `value + 0`; when both present: seed, fingerprint, prng set; stage `planting`, `turn = first`, `turnSince = tick` |
| `{type:'plant', side}` | stage `planting`, `turn === side`, `pending === null`; solo: side `a` only | next empty slot of `beds[side]` gets a pending seed, `openTick = tick + sproutTicks[slot]` |
| `{type:'replant', side, slot}` | stage `replant`, `replantTurn === side`, `pending === null`, slot integer −1..4; solo: side `a` only | slot −1: `replant[side]='kept'`; else clear that slot, `replant[side]='used'`, pending replant with `replantSproutTicks`; push decision |
| `{type:'next'}` | stage `settled`, `!hostBroken`, both purses ≥ host.min | round + 1, `first` flips, stakes clamped to what each side can afford (≥ min); solo: `stake.b` re-matched to `stake.a` exactly as the `stake` action does; accepts cleared, stage `stake` |
| `{type:'tick'}` with `playerId === null` | always | see tick order |

`membership` actions from the runtime are accepted and ignored.

### Tick order (`applyAction(state, null, {type:'tick'}, ctx)`)
1. `state.tick = ctx.tick`. Stages `settled`/`closed` do nothing else.
2. `stake`/`confirm`: solo host accepts when `acceptAt.b !== null && tick ≥ acceptAt.b`. `stake`/`confirm`/`secrets`: if `tick − idleSince ≥ idleTicks` → refund pot to stakers, stage `closed`, result `closed`, phase `loss`, event `closed`.
3. `pending` with `tick ≥ openTick` opens: draw the roll, log it. Frost → event `frost`, clear `beds[side]` entirely (if the frost came from a replant, `replant[side]` stays `used`). Otherwise place the colour, event `bloom` with the partial hand of that bed. Then advance.
4. Advance: if either bed has an empty slot → stage `planting`, `turn = other(lastSide)` if the other bed has room else `lastSide`, `turnSince = tick`, event `turn`. Else if `houseRule` and a side (checked in order `first`, then the other) has `replant === 'unused'` → stage `replant`, `replantTurn` = that side, `turnSince = tick`, event `replantTurn`. Else settle.
5. `planting` with no pending: solo host plants when `turn === 'b' && tick − turnSince ≥ hostDelayTicks`; any side plants automatically (event `plant` with `auto: true`) when `tick − turnSince ≥ turnTicks`.
6. `replant` with no pending: solo host decides when `tick − turnSince ≥ hostDelayTicks` (policy below); any side keeps automatically when `tick − turnSince ≥ turnTicks`.
7. Settle: `hands` via `rankHand`; `compareHands(a,b)` > 0 → a wins pot, < 0 → b wins pot, 0 → each side gets its own stake back; `payout`, purses updated, `pot = 0`, `winner`, `result`/`phase` from side a, `hostBroken = mode==='solo' && purse.b < host.min`, stage `settled`, events `settle` then (if broken) `hostBroken`.

Host replant policy (solo, deterministic): if its hand already beats side a's full bed (compareHands > 0 when a is full) → keep. Otherwise, if the hand has a singleton colour (count 1) → replant the slot holding the lowest-valued singleton. Otherwise keep.

### Helpers
- `rankHand(colours)` accepts 0..5 colour values (partial beds for call-outs) and returns `Hand`. Full Bed needs 3+2; Two Pairs 2+2; with fewer than 5 colours the same group rules apply.
- `compareHands(h1, h2)` compares `key` arrays lexicographically; returns −1, 0 or 1.
- `replayRound({ seed, first, houseRule, decisions })` replays a round headlessly through the same internal resolve/advance code (immediate plants, decisions consumed in order, default keep) and returns `{ fingerprint, rolls, beds: {a,b}, hands: {a,b}, winner }` where `rolls` has the same entry shape as `state.rolls`.
- `referenceRoute(0)` returns a solo route on host 0 (purse 100, bank 150, stake 10) that ends in `settled` with side a winning under `simulate`'s seed `'game-simulation'`.
- `summarize(state)` returns `{ stage, result, winner, tick, roundNo, purse, pot, beds, hands: names, rolls: rolls.length, frosts, decisions, fingerprint }` (well under 32 KiB).

### isGameOver / viewFor
- `isGameOver` → `{ over: stage === 'settled' || stage === 'closed', winners: winner === 'a' ? [selfId] : [] }`.
- `viewFor(state)` returns a deep copy plus `rules: config`, `tickRate`, `live: { a: rankHand(non-null beds.a), b: ... }`, with `prng` removed and, until stage `settled`, `secrets` replaced by `{ a: sealed?, b: sealed? }` booleans, `seed` set to null and every `rolls[i].u1`/`u2` set to null (raw draws would expose the PRNG state before a house-rule decision). Fingerprint is always visible once set.

### Events the client consumes (`state.events`, each `{ id, kind, tick, ... }`)
`sit {host, mode}`, `stake {side, amount}` (also emitted for the solo host's matching stake), `acceptsReset {}`, `accept {side, level}`, `confirm {}`, `committed {pot}`, `secret {side}`, `fingerprint {fingerprint}`, `turn {side}` (also for the first turn when planting starts), `plant {side, slot, seedKind: 'plant'|'replant', openTick, sproutTicks, auto}`, `bloom {side, slot, colour, hand: {rank, name}}`, `frost {side, slot}`, `replantTurn {side}`, `keep {side}`, `settle {winner, hands: {a: {rank,name}, b: {rank,name}}, pot, payout}`, `hostBroken {host}`, `closed {}`, `round {roundNo}`. Payload fields never reuse the name `kind` (the event's own type).

## src/render.js contract (renderer)
```js
import { STAGE, SLOT_X, BED_Y, PLOT, BLOOM_RISE, BLOOM_R, PORTRAIT, BOOTH_X, BOOTH_PORTRAIT, bloomPoint } from './layout.js';
export function createRenderer(canvas) // -> renderer
renderer.frame(scene, dt)    // draw one frame; dt seconds since last frame. Starts with g.setTransform(k,0,0,k,0,0), k = canvas.width / 960.
renderer.burst(x, y, hex, n = 12)   // petal particles at stage coords
renderer.frost(side)               // frost crackle across that bed (ice shards + overlay that fades ~1.2 s)
renderer.shake(amount)             // amount in stage px, decays
renderer.confetti()                // big win: falling petals across the stage ~2 s
scene = {
  screen: 'title' | 'hosts' | 'table' | 'verify' | 'howto',
  time,                                // seconds, monotonic
  colours,                             // config.colours
  host,                                // table host index 0..4 (also night palette when 4)
  hosts: { selected: 0..4, locked: [bool x5], cleared: [bool x5] },   // hosts screen
  mode: 'solo' | 'duel',
  beds: { a: Slot[5], b: Slot[5] },
  turn: null | 'a' | 'b',
  tension: 0..1,                       // 4th/5th seed suspense: deepen vignette, hush the sway
  mood: { a: 'idle'|'pleased'|'cross', b: ... },
  highlight: { a: [bool x5], b: [bool x5] },   // blooms that form the hand's groups (glow ring)
  replantPick: null | { side, slot },  // hover target in replant stage (dig cursor)
}
Slot = null | { kind: 'seed', progress: 0..1, replant: bool } | { kind: 'bloom', colour, age } | { kind: 'wilt', colour, age }
```
Draws: sky + lawn + path backdrop per screen (title: whole meadow with swaying blooms; hosts: path with five booths and host busts at `BOOTH_X`, locked booths shuttered, cleared booths with a rosette; table: two beds with five loam plots each, host bust (`PORTRAIT.b`) or right-player gardener in duel, left gardener at `PORTRAIT.a`, turn glow on the active bed, seed → sprout → bud swelling with a breathing wobble as `progress` → 1, bloom pop with the petal shape for that colour, highlight rings, wilt for frost-cleared blooms; verify/howto: dimmed table backdrop). Portrait function also exported: `drawPortrait(g, who, x, y, w, h, mood, time)` with `who` = 0..4 host index | `'left'` | `'right'`. Colour petal shapes: Poppy round, Marigold star, Buttercup cup, Mint bell, Cornflower spike, Violet fan, Peony heart. No text rendering except numbers is needed (DOM owns copy).

## src/audio.js contract (audio)
```js
export function createAudio() // -> audio
audio.unlock()                // create/resume AudioContext on first gesture
audio.setMuted(bool); audio.muted
audio.sfx(name, opts)         // names below; unknown names ignored
audio.music(name)             // 'title' | 'garden' | 'night' | 'off'  (one loop at a time, no stacking)
audio.setTension(0..1)        // thins the loop to a heartbeat near 1
```
SFX names: `click`, `hover`, `coin` (opts `{count}`), `stakeUp`, `stakeDown`, `accept` (opts `{level}`), `acceptsReset`, `confirm`, `seal`, `plant`, `sprout` (opts `{seconds, slot}` — a rising breath lasting `seconds`, heartbeat under it on slots 3–4), `bloom` (opts `{colour, slot}` — pitch steps with colour), `callout` (opts `{rank}` — bigger for higher ranks), `frost`, `turn`, `win`, `lose`, `tie`, `jackpot`, `verifyOk`, `verifyFail`, `hostBroken`, `closed`. Buses: sfx ≈ −12 dBFS, music ≈ −20 dBFS, master compressor; music ducks under `callout`, `frost`, `win`, `jackpot`. Look-ahead scheduler on `ctx.currentTime` for the loop; suspend on `visibilitychange` hidden.

## src/content.js contract (content)
```js
export const HOST_TEXT = [ { greeting: [3 strings], winLine: [3], loseLine: [3], tieLine: [2], broken: string, bio: string, style: string }, ... x5 ]  // index = config.hosts index
export const CALLOUTS = { 0: [..], 1: [..], ..., 6: [..] }     // 2-3 short shouted call-outs per rank, e.g. 'A PAIR!'
export const TEASES = { 3: [..], 4: [..] }                      // lines while the 4th / 5th seed breathes, e.g. 'One more for a full bed...'
export const RANKS = [ { min: 0, title: 'Seedling' }, ... ]     // 6 purse-based gardener titles for the result screen
export const WIND_LINES = [..], FROST_LINES = [..], CLOSED_LINES = [..]
```
Plain English, original, short (≤ 48 chars per line), cosy-cheeky tone. No references to real games or people.

## Checks per part
- Rules: `node test/sim-local.mjs` (mirrors the runtime: bare vm, LCG `ctx.random` seeded from `sha256('game-simulation').readUInt32LE()`, tick then route actions per tick) prints reference → settled win, house-rule route → settled with a decision, idle → closed before tick 2500.
- Harness: `node test/odds.mjs 200000` and `node test/replay.mjs` exit 0.
- Renderer: `node --check src/render.js` and a headless render smoke (`/usr/bin/chromium --headless` screenshot of a throwaway page importing render.js) with no console errors.
- Audio: `node --check src/audio.js` plus a stubbed-AudioContext Node smoke calling every sfx name.
- Content: `node -e` import check of array lengths and line lengths.
