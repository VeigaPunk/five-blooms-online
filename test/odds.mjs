// Five Blooms — odds check.
// Usage: node test/odds.mjs [rounds=200000]
//
// The theory side is computed here by exhaustive enumeration of all 7^5 = 16807 ordered beds
// with an independent ranker; logic.rankHand is only *checked against* it, never used for theory.
// The live side replays `rounds` headless rounds through replayRound with seeds
// five-blooms/v1:1:<i>:<(i*2654435761)>>>0>, first alternating a/b and houseRule off, then
// compares pooled roll/hand/winner rates. A fixed-triple cross-check pins the seed string, the
// SHA-256 and the first eight xoshiro128** words to The Sand Circle's rules (its logic.js, read
// only): the file named by $SAND_CIRCLE_LOGIC, else a sibling checkout at ../sand-circle/logic.js.
// With neither, that one check is skipped and says so.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as L from '../logic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAND_CIRCLE_PATH = process.env.SAND_CIRCLE_LOGIC
  ? path.resolve(process.env.SAND_CIRCLE_LOGIC)
  : path.resolve(ROOT, '..', 'sand-circle', 'logic.js');
if (process.env.SAND_CIRCLE_LOGIC && !existsSync(SAND_CIRCLE_PATH)) {
  console.error(`FAIL: SAND_CIRCLE_LOGIC names ${SAND_CIRCLE_PATH}, which does not exist`);
  process.exit(1);
}
const SandCircle = existsSync(SAND_CIRCLE_PATH) ? await import(pathToFileURL(SAND_CIRCLE_PATH).href) : null;

const rawRounds = Number(process.argv[2] ?? 200000);
if (!Number.isFinite(rawRounds) || rawRounds < 1) {
  console.error('usage: node test/odds.mjs [rounds=200000]');
  process.exit(2);
}
const ROUNDS = Math.floor(rawRounds);

for (const name of ['replayRound', 'rankHand', 'sha256hex', 'seedString', 'createRng', 'nextU32']) {
  if (typeof L[name] !== 'function') {
    console.error(`FAIL: logic.js does not export function ${name}`);
    process.exit(1);
  }
}
if (!L.config || !Array.isArray(L.config.colours) || !Array.isArray(L.config.hands)) {
  console.error('FAIL: logic.js does not export config.colours / config.hands');
  process.exit(1);
}

const HAND_NAMES = ['Nothing', 'One Pair', 'Two Pairs', 'Three Alike', 'Full Bed', 'Four Alike', 'Five Alike'];
const PLAN_COUNTS = [2520, 8400, 3150, 2100, 420, 210, 7]; // rank 0..6, plan.md ordered beds
const BEDS_TOTAL = 16807;
const FROST_P = 0.02;
const COLOUR_P = 1 / 7;

let failCount = 0;
const failedLabels = [];
function fail(label) { failCount += 1; failedLabels.push(label); }

function fmtP(value) {
  if (value !== 0 && Math.abs(value) < 0.001) return value.toExponential(3);
  return value.toFixed(6);
}

// PASS iff |observed - expected| <= 4 standard errors, SE from the expected proportion.
function proportion(label, observed, expected, n, detail = '') {
  if (!(n > 0) || !(expected > 0 && expected < 1)) {
    fail(label);
    console.log(`  ${label.padEnd(30)} obs ${fmtP(observed)}  exp ${fmtP(expected)}  z ${'n/a'.padStart(8)}  FAIL  (n=${n})`);
    return false;
  }
  const se = Math.sqrt(expected * (1 - expected) / n);
  const z = (observed - expected) / se;
  const ok = Math.abs(observed - expected) <= 4 * se + 1e-12;
  if (!ok) fail(label);
  console.log(`  ${label.padEnd(30)} obs ${fmtP(observed)}  exp ${fmtP(expected)}  z ${z.toFixed(3).padStart(8)}  ${ok ? 'PASS' : 'FAIL'}${detail}`);
  return ok;
}

function hard(label, ok, detail = '') {
  if (!ok) fail(label);
  console.log(`  ${label.padEnd(30)} ${ok ? 'PASS' : 'FAIL'}${detail}`);
  return ok;
}

// ---------------------------------------------------------------------------------------------
// Independent ranker. Key = [rank, ...all five colours ordered by (group size desc, colour desc)],
// which is a canonical form: equal multisets -> equal keys, and lexicographic order equals the
// rules' tie-break (rank, then groups by size desc, then colour desc).
// ---------------------------------------------------------------------------------------------
function independentRank(colours) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < colours.length; i++) counts[colours[i]] += 1;
  const groups = [];
  for (let colour = 0; colour < 7; colour++) if (counts[colour] > 0) groups.push([colour, counts[colour]]);
  groups.sort((p, q) => (q[1] - p[1]) || (q[0] - p[0]));
  const n = groups.length;
  const top = n > 0 ? groups[0][1] : 0;
  let rank = 0;
  if (n === 0) rank = 0;
  else if (top === 5) rank = 6;                       // Five Alike
  else if (top === 4) rank = 5;                       // Four Alike
  else if (top === 3 && groups[1][1] === 2) rank = 4; // Full Bed
  else if (top === 3) rank = 3;                       // Three Alike
  else if (top === 2 && groups[1][1] === 2) rank = 2; // Two Pairs
  else if (top === 2) rank = 1;                       // One Pair
  else rank = 0;                                      // Nothing
  const key = [rank];
  for (let i = 0; i < groups.length; i++) {
    for (let k = 0; k < groups[i][1]; k++) key.push(groups[i][0]);
  }
  return { rank, key, groups };
}

function bedAt(index) {
  const colours = new Array(5);
  let x = index;
  for (let k = 0; k < 5; k++) { colours[k] = x % 7; x = Math.floor(x / 7); }
  return colours;
}

function pairCmp(p, q) { return (p[0] - q[0]) || (p[1] - q[1]); }

// ---------------------------------------------------------------------------------------------
// Exhaustive theory
// ---------------------------------------------------------------------------------------------
const enumCounts = new Array(7).fill(0);
const multisetCounts = new Map();
for (let bed = 0; bed < BEDS_TOTAL; bed++) {
  const colours = bedAt(bed);
  const mine = independentRank(colours);
  enumCounts[mine.rank] += 1;
  const canonical = colours.slice().sort((p, q) => p - q).join(',');
  multisetCounts.set(canonical, (multisetCounts.get(canonical) ?? 0) + 1);
}
let tieTheory = 0;
for (const count of multisetCounts.values()) tieTheory += (count / BEDS_TOTAL) ** 2;

console.log(`Five Blooms — odds harness: ${ROUNDS} rounds, seeds five-blooms/v1:1:<i>:<(i*2654435761)>>>0>, first alternating a/b, houseRule off`);
console.log(`Theory: exhaustive enumeration of 7^5 = ${BEDS_TOTAL} ordered beds with an independent ranker\n`);

console.log('Hand-rank theory (ordered beds, rank 6 high)');
let planOk = true;
for (let rank = 6; rank >= 0; rank--) {
  const ok = enumCounts[rank] === PLAN_COUNTS[rank];
  if (!ok) planOk = false;
  console.log(`  rank ${rank} ${HAND_NAMES[rank].padEnd(11)} beds ${String(enumCounts[rank]).padStart(5)}  plan ${String(PLAN_COUNTS[rank]).padStart(5)}  p ${fmtP(enumCounts[rank] / BEDS_TOTAL)}  ${ok ? 'PASS' : 'FAIL'}`);
}
hard('enumeration matches plan.md', planOk);

let rankAgree = 0;
let rankDisagree = 0;
const rankSamples = [];
for (let bed = 0; bed < BEDS_TOTAL; bed++) {
  const colours = bedAt(bed);
  const mine = independentRank(colours);
  const theirs = L.rankHand(colours.slice());
  let ok = !!theirs && theirs.rank === mine.rank && Array.isArray(theirs.key) && isDeepStrictEqual(theirs.key, mine.key);
  if (ok) {
    const theirsGroups = Array.isArray(theirs.groups)
      ? theirs.groups.map((pair) => (Array.isArray(pair) ? [pair[0], pair[1]] : [pair?.[0], pair?.[1]])).sort(pairCmp)
      : null;
    const mineGroups = mine.groups.map((pair) => pair.slice()).sort(pairCmp);
    ok = isDeepStrictEqual(theirsGroups, mineGroups);
  }
  if (ok) rankAgree += 1;
  else {
    rankDisagree += 1;
    if (rankSamples.length < 3) rankSamples.push({ colours, mine, theirs });
  }
}
hard('rankHand agrees on all beds', rankDisagree === 0, `  (${rankAgree}/${BEDS_TOTAL})`);
for (const sample of rankSamples) {
  console.log(`    bed ${JSON.stringify(sample.colours)} independent=${JSON.stringify(sample.mine)} logic=${JSON.stringify(sample.theirs)}`);
}

// ---------------------------------------------------------------------------------------------
// SHA-256 vs node:crypto on 1000 random ASCII strings
// ---------------------------------------------------------------------------------------------
const HASH_ROUNDS = 1000;
let hashAgree = 0;
let hashBad = 0;
for (let i = 0; i < HASH_ROUNDS; i++) {
  const length = randomBytes(1)[0] % 65; // 0..64 bytes
  const bytes = randomBytes(length);
  let text = '';
  for (let b = 0; b < bytes.length; b++) text += String.fromCharCode(32 + (bytes[b] % 95)); // printable ASCII
  let got = null;
  try { got = L.sha256hex(text); } catch (error) { got = `threw:${error.message}`; }
  const want = createHash('sha256').update(text, 'utf8').digest('hex');
  if (got === want) hashAgree += 1;
  else {
    hashBad += 1;
    if (hashBad <= 3) console.log(`  sha256 mismatch for ${JSON.stringify(text)}: got ${got} want ${want}`);
  }
}
hard('sha256hex vs node:crypto', hashBad === 0, `  (${hashAgree}/${HASH_ROUNDS})`);

// ---------------------------------------------------------------------------------------------
// Cross-game fair-dice compatibility with The Sand Circle (read-only reference module).
// Same seed-string shape, same SHA-256, same xoshiro128** stream for the same seed.
// ---------------------------------------------------------------------------------------------
const CROSS_ROUND = 7;
const CROSS_A = 123456789;
const CROSS_B = 4000000000;
if (!SandCircle) {
  const seed = L.seedString(CROSS_ROUND, CROSS_A, CROSS_B);
  hard('seed prefix is five-blooms/v1', seed === `five-blooms/v1:${CROSS_ROUND}:${CROSS_A}:${CROSS_B}`);
  console.log(`  cross-game check skipped: no Sand Circle rules at ${path.relative(process.cwd(), SAND_CIRCLE_PATH)}`
    + ' (put a sand-circle checkout next to this one, or set SAND_CIRCLE_LOGIC to its logic.js)');
} else try {
  const seed = L.seedString(CROSS_ROUND, CROSS_A, CROSS_B);
  const scSeed = SandCircle.seedString(CROSS_ROUND, CROSS_A, CROSS_B);
  const scPrefix = `${SandCircle.config.seedPrefix}:`;
  const swapped = scSeed.startsWith(scPrefix)
    ? 'five-blooms/v1' + scSeed.slice(SandCircle.config.seedPrefix.length)
    : null;
  hard('seed string matches Sand Circle', swapped === seed, `  (${JSON.stringify(seed)})`);
  hard('seed prefix is five-blooms/v1', seed === `five-blooms/v1:${CROSS_ROUND}:${CROSS_A}:${CROSS_B}`);

  const ours = L.createRng(seed);
  const theirs = SandCircle.createRng(seed);
  const words = [];
  let wordsOk = Array.isArray(ours) && ours.length === 4 && Array.isArray(theirs) && theirs.length === 4;
  for (let k = 0; k < 8; k++) {
    const oursWord = L.nextU32(ours);
    const theirsWord = SandCircle.nextU32(theirs);
    words.push(oursWord);
    if (oursWord !== theirsWord) wordsOk = false;
  }
  hard('cross-game xoshiro128** words', wordsOk, `  (${words.join(', ')})`);

  const ourHash = L.sha256hex(seed);
  hard('cross-game sha256', ourHash === SandCircle.sha256Hex(seed), `  (${ourHash.slice(0, 16)}…)`);
} catch (error) {
  hard('cross-game fair dice', false, `  threw: ${error.message}`);
}

// ---------------------------------------------------------------------------------------------
// Live replay rounds
// ---------------------------------------------------------------------------------------------
const colourCounts = new Array(7).fill(0);
const handCounts = new Array(7).fill(0);
const wins = { a: 0, b: 0, tie: 0 };
let rollsTotal = 0;
let frostTotal = 0;
let nonFrostTotal = 0;
let completedRounds = 0;
let threwRounds = 0;
let badBedRounds = 0;
let badRollShape = 0;
let badHands = 0;
let otherWinners = 0;
const roundErrors = [];
const startedAt = Date.now();

for (let i = 0; i < ROUNDS; i++) {
  const secretA = i;
  const secretB = (i * 2654435761) >>> 0;
  const seed = L.seedString(1, secretA, secretB);
  const first = i % 2 === 0 ? 'a' : 'b';
  let out;
  try {
    out = L.replayRound({ seed, first, houseRule: false, decisions: [] });
  } catch (error) {
    threwRounds += 1;
    if (roundErrors.length < 5) roundErrors.push(`round ${i} threw: ${error.message}`);
    continue;
  }
  if (!out || !Array.isArray(out.rolls) || !out.beds || !out.hands) {
    threwRounds += 1;
    if (roundErrors.length < 5) roundErrors.push(`round ${i} returned an invalid shape`);
    continue;
  }
  completedRounds += 1;

  let bedsOk = true;
  for (const side of ['a', 'b']) {
    const bed = out.beds[side];
    if (!Array.isArray(bed) || bed.length !== 5 || !bed.every((c) => Number.isInteger(c) && c >= 0 && c < 7)) bedsOk = false;
  }
  if (!bedsOk) badBedRounds += 1;

  for (const roll of out.rolls) {
    rollsTotal += 1;
    const shapeOk = roll && (roll.side === 'a' || roll.side === 'b') &&
      Number.isInteger(roll.slot) && roll.slot >= 0 && roll.slot <= 4 &&
      (roll.kind === 'plant' || roll.kind === 'replant');
    if (!shapeOk) { badRollShape += 1; continue; }
    if (roll.frost === true) {
      frostTotal += 1;
      if (roll.colour !== null || roll.u2 !== null) badRollShape += 1;
    } else if (roll.frost === false) {
      nonFrostTotal += 1;
      if (Number.isInteger(roll.colour) && roll.colour >= 0 && roll.colour < 7) colourCounts[roll.colour] += 1;
      else badRollShape += 1;
    } else {
      badRollShape += 1;
    }
  }

  for (const side of ['a', 'b']) {
    const hand = out.hands[side];
    if (hand && Number.isInteger(hand.rank) && hand.rank >= 0 && hand.rank <= 6) handCounts[hand.rank] += 1;
    else badHands += 1;
  }

  if (out.winner === 'a' || out.winner === 'b' || out.winner === 'tie') wins[out.winner] += 1;
  else otherWinners += 1;
}
const elapsedMs = Date.now() - startedAt;

console.log(`\nRounds: completed ${completedRounds}/${ROUNDS}, threw ${threwRounds}, beds incomplete ${badBedRounds}` +
  `, roll-shape issues ${badRollShape}, hand issues ${badHands}, other winners ${otherWinners}  (${elapsedMs} ms)`);
for (const message of roundErrors) console.log(`  ${message}`);
hard('all rounds completed', threwRounds === 0 && completedRounds === ROUNDS);
hard('both beds always full', badBedRounds === 0 && badHands === 0);
hard('roll entries well formed', badRollShape === 0);
hard('winner always a/b/tie', otherWinners === 0);

console.log(`\nColours over ${nonFrostTotal} non-frost rolls (${rollsTotal} rolls, ${frostTotal} frost)`);
for (let colour = 0; colour < 7; colour++) {
  const meta = L.config.colours[colour];
  const label = `colour ${colour} ${meta?.name ?? meta?.id ?? '?'}`;
  proportion(label, colourCounts[colour] / nonFrostTotal, COLOUR_P, nonFrostTotal,
    `  (${colourCounts[colour]}/${nonFrostTotal})`);
}

// Chi-square goodness of fit, 6 dof, even-dof closed-form upper tail.
let chi2 = 0;
const expectedPerColour = nonFrostTotal / 7;
for (let colour = 0; colour < 7; colour++) {
  const delta = colourCounts[colour] - expectedPerColour;
  chi2 += (delta * delta) / expectedPerColour;
}
function chiSquareUpperTail(x, dof) {
  if (!(x > 0)) return 1;
  const half = dof / 2;
  let term = 1;
  let sum = 1;
  for (let i = 1; i < half; i++) { term *= (x / 2) / i; sum += term; }
  return Math.min(1, Math.exp(-x / 2) * sum);
}
const chiP = chiSquareUpperTail(chi2, 6);
const chiOk = chiP >= 0.001;
if (!chiOk) fail('colour chi-square');
console.log(`  chi-square (6 dof) = ${chi2.toFixed(3)}, p = ${chiP.toExponential(3)}  ${chiOk ? 'PASS' : 'FAIL'}  (FAIL iff p < 0.001)`);

console.log(`\nFinal hands, both sides pooled (n = ${2 * ROUNDS})`);
for (let rank = 6; rank >= 0; rank--) {
  const expected = enumCounts[rank] / BEDS_TOTAL;
  proportion(`rank ${rank} ${HAND_NAMES[rank]}`, handCounts[rank] / (2 * ROUNDS), expected, 2 * ROUNDS,
    `  (${handCounts[rank]}/${2 * ROUNDS})`);
}

console.log('\nFrost');
proportion('frost per roll', frostTotal / rollsTotal, FROST_P, rollsTotal, `  (${frostTotal}/${rollsTotal})`);

console.log('\nSettlement');
const expectedSide = (1 - tieTheory) / 2;
proportion('side a wins', wins.a / ROUNDS, expectedSide, ROUNDS, `  (${wins.a}/${ROUNDS})`);
proportion('side b wins', wins.b / ROUNDS, expectedSide, ROUNDS, `  (${wins.b}/${ROUNDS})`);
proportion('ties', wins.tie / ROUNDS, tieTheory, ROUNDS, `  (${wins.tie}/${ROUNDS}, theory ${tieTheory.toExponential(4)})`);
const decided = wins.a + wins.b;
if (decided > 0) proportion('side a among decided', wins.a / decided, 0.5, decided, `  (${wins.a}/${decided})`);
else fail('side a among decided');

// ---------------------------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------------------------
console.log('');
if (failCount > 0) {
  console.log(`RESULT: FAIL (${failCount} failing check${failCount === 1 ? '' : 's'})`);
  for (const label of failedLabels) console.log(`  FAILED: ${label}`);
  process.exit(1);
}
console.log('RESULT: PASS — all odds, rank, hash and settlement checks within 4 SE');
process.exit(0);
