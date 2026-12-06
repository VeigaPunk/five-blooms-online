// Five Blooms — live-machine vs replayRound cross-check.
// Usage: node test/replay.mjs
//
// Drives the real state machine exactly like a browser client: setup, sit, stake, two accepts,
// secret, plant/replant on the active side's turn, ticking at the declared rate. 2000 rounds mix
// solo (host acts through ticks) and duel (both sides sent by this script), houseRule on and off,
// all five hosts, uniform uint32 secrets from this harness's LCG and random replant choices. Every
// settled state is replayed from its revealed seed (five-blooms/v1:round:secretA:secretB) and
// compared roll-for-roll, bed-for-bed, hand-for-hand; seed string and fingerprint are rebuilt from
// the round number and integer secrets, and replayRound receives only the seed plus the public
// round inputs.
import { isDeepStrictEqual } from 'node:util';
import * as L from '../logic.js';

const ROUNDS = 2000;

for (const name of ['setup', 'applyAction', 'validateAction', 'replayRound', 'sha256hex', 'seedString']) {
  if (typeof L[name] !== 'function') {
    console.error(`FAIL: logic.js does not export function ${name}`);
    process.exit(1);
  }
}
if (!L.config || !Array.isArray(L.config.hosts) || !Array.isArray(L.config.colours)) {
  console.error('FAIL: logic.js does not export config.hosts / config.colours');
  process.exit(1);
}
const hosts = L.config.hosts;
const TICK_RATE = Number(L.meta?.tickRate) || 10;

// Plain seeded LCG for ctx.random, secrets and this harness's own choices (never Math.random).
let lcg = 0x5eed1234 >>> 0;
function nextLCG() {
  lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
  return lcg;
}
function random() { return nextLCG() / 4294967296; }
const ctx = { tick: 0, now: 0, random };
function setTick(tick) { ctx.tick = tick; ctx.now = tick * 1000 / TICK_RATE; }
setTick(0);

let state = L.setup(ctx, ['player-1']);
let selfId = typeof state?.selfId === 'string' ? state.selfId : 'player-1';

let baseline = null;      // purse.a + purse.b + pot fixed for the current round
let currentRound = -1;

const badRoundSet = new Set();
const issueSet = new Set();
const issueSamples = [];
function issue(key, message) {
  if (!issueSet.has(key)) {
    issueSet.add(key);
    if (issueSamples.length < 12) issueSamples.push(message);
  }
}
function failRound(round, key, message) {
  badRoundSet.add(round);
  issue(key, `round ${round}: ${message}`);
}

const counters = {
  settled: 0,
  solo: 0,
  duel: 0,
  frostRounds: 0,
  decisionRounds: 0,
  replantRounds: 0,
  nextRounds: 0,
  freshRounds: 0,
};

// ---------------------------------------------------------------------------------------------
// Guards around every state transition
// ---------------------------------------------------------------------------------------------
function checkCoins(where) {
  const purse = state.purse;
  const stake = state.stake;
  if (!purse || !stake) {
    issue('shape:coins', `${where}: state.purse/state.stake missing (round ${currentRound})`);
    badRoundSet.add(currentRound);
    return;
  }
  const fields = [['purse.a', purse.a], ['purse.b', purse.b], ['stake.a', stake.a], ['stake.b', stake.b], ['pot', state.pot]];
  for (const [name, value] of fields) {
    if (!Number.isInteger(value) || value < 0) {
      issue(`negative:${name}`, `${where}: ${name}=${value} (round ${currentRound}, tick ${ctx.tick})`);
      badRoundSet.add(currentRound);
    }
  }
  if (baseline !== null && Number.isInteger(purse.a) && Number.isInteger(purse.b) && Number.isInteger(state.pot)) {
    const total = purse.a + purse.b + state.pot;
    if (total !== baseline) {
      issue('coins:conservation', `${where}: purse.a+purse.b+pot=${total}, expected ${baseline} (round ${currentRound}, tick ${ctx.tick})`);
      badRoundSet.add(currentRound);
    }
  }
}

function send(action) {
  let valid = false;
  try { valid = L.validateAction(state, selfId, action, ctx); }
  catch (error) { throw new Error(`validateAction threw for ${JSON.stringify(action)}: ${error.message}`); }
  if (valid !== true) throw new Error(`rejected ${JSON.stringify(action)} at stage=${state.stage} mode=${state.mode} tick=${ctx.tick}`);
  const next = L.applyAction(state, selfId, action, ctx);
  if (!next || typeof next !== 'object') throw new Error(`applyAction returned ${String(next)} for ${action.type}`);
  state = next;
  checkCoins(`after ${action.type}`);
}

function tick() {
  setTick(ctx.tick + 1);
  const next = L.applyAction(state, null, { type: 'tick' }, ctx);
  if (!next || typeof next !== 'object') throw new Error('tick returned an invalid state');
  state = next;
  checkCoins('after tick');
}

// ---------------------------------------------------------------------------------------------
// Choices for this harness (secrets, stakes, replant digs)
// ---------------------------------------------------------------------------------------------
// Uniform uint32 secrets from the harness LCG; the whole 0..4294967295 range is legal.
function makeSecret() {
  return nextLCG();
}

function chooseAmount(min, max) {
  if (max <= min) return min;
  const roll = random();
  if (roll < 0.15) return min;
  if (roll > 0.85) return max;
  return min + Math.floor(random() * (max - min + 1));
}

function chooseReplantSlot() {
  if (random() < 0.4) return -1;                    // keep
  return Math.floor(random() * 5);                  // dig this slot
}

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------
let tableIndex = 0;
let table = null;
let roundsLeft = 0;

function makeTable() {
  const mode = tableIndex % 2 === 0 ? 'solo' : 'duel';
  let host = Math.floor(random() * hosts.length);
  const houseRule = random() < 0.5;
  const previous = state.purse || {};
  let purseA = Number.isInteger(previous.a) ? previous.a : 4000;
  let purseB = Number.isInteger(previous.b) ? previous.b : 4000;
  if (purseA < 5) purseA = 100;                     // Old Wren's seed packet
  if (mode === 'solo') {
    while (host > 0 && purseA < hosts[host].entry) host -= 1;
    if (purseA < hosts[host].min) purseA = 100;
    purseB = hosts[host].bank;                      // hosts restock on the next visit
  } else {
    if (purseB < 5) purseB = 100;
    while (host > 0 && (purseA < hosts[host].min || purseB < hosts[host].min)) host -= 1;
    if (purseA < hosts[host].min) purseA = 100;
    if (purseB < hosts[host].min) purseB = 100;
  }
  const length = 2 + Math.floor(random() * 6);      // 2..7 rounds at this table
  tableIndex += 1;
  return { mode, host, houseRule, purseA, purseB, length };
}

// ---------------------------------------------------------------------------------------------
// Round phases
// ---------------------------------------------------------------------------------------------
function advanceAccepts() {
  let guard = 0;
  while (state.stage === 'stake' || state.stage === 'confirm') {
    if (++guard > 500) throw new Error(`accept stage stalled at ${state.stage} for 500 steps`);
    let acted = false;
    if (state.stage === 'stake') {
      if (!state.accept1.a) { send({ type: 'accept', side: 'a' }); acted = true; }
      if (state.mode === 'duel' && !state.accept1.b) { send({ type: 'accept', side: 'b' }); acted = true; }
    } else if (!state.accept2.a) { send({ type: 'accept', side: 'a' }); acted = true; }
    else if (state.mode === 'duel' && !state.accept2.b) { send({ type: 'accept', side: 'b' }); acted = true; }
    if (!acted) tick();
  }
  if (state.stage !== 'secrets') throw new Error(`expected secrets after accepts, got ${state.stage}`);
}

function sealSecrets(secretA, secretB) {
  let guard = 0;
  while (state.stage === 'secrets') {
    if (++guard > 50) throw new Error('secrets stage stalled for 50 steps');
    if (!state.secrets || state.secrets.a === null) send({ type: 'secret', side: 'a', value: secretA });
    else if (state.mode === 'duel' && state.secrets.b === null) send({ type: 'secret', side: 'b', value: secretB });
    else tick();
  }
  if (state.stage !== 'planting') throw new Error(`expected planting after secrets, got ${state.stage}`);
}

function playToSettle() {
  let guard = 0;
  while (state.stage !== 'settled' && state.stage !== 'closed') {
    if (++guard > 20000) throw new Error(`round stalled at stage ${state.stage}, tick ${ctx.tick}`);
    if (state.stage === 'planting') {
      if (state.pending === null && state.turn && (state.turn === 'a' || state.mode === 'duel')) {
        send({ type: 'plant', side: state.turn });
      } else tick();
    } else if (state.stage === 'replant') {
      if (state.pending === null && state.replantTurn && (state.replantTurn === 'a' || state.mode === 'duel')) {
        send({ type: 'replant', side: state.replantTurn, slot: chooseReplantSlot() });
      } else tick();
    } else {
      tick();
    }
  }
  if (state.stage !== 'settled') throw new Error('table closed before the round settled');
}

// ---------------------------------------------------------------------------------------------
// Settled-state replay comparison
// ---------------------------------------------------------------------------------------------
function verifySettled(round) {
  const settled = state;
  if (typeof settled.seed !== 'string' || settled.seed.length === 0) {
    failRound(round, `seed:${round}`, 'settled state has no seed');
    return;
  }
  if (typeof settled.fingerprint !== 'string') {
    failRound(round, `fingerprint:${round}`, 'settled state has no fingerprint');
    return;
  }
  const roundNo = settled.roundNo;
  const secretA = settled.secrets?.a;
  const secretB = settled.secrets?.b;
  const uint32 = (value) => Number.isInteger(value) && value >= 0 && value <= 4294967295 && !Object.is(value, -0);
  if (!Number.isInteger(roundNo) || roundNo < 1) {
    failRound(round, `roundNo:${round}`, `settled roundNo=${String(roundNo)} is not a positive integer`);
    return;
  }
  if (!uint32(secretA) || !uint32(secretB)) {
    failRound(round, `secret:${round}`, `settled secrets a=${String(secretA)} b=${String(secretB)} are not uint32 integers`);
    return;
  }
  const expectedSeed = L.seedString(roundNo, secretA, secretB);
  if (settled.seed !== expectedSeed) {
    failRound(round, `seed:${round}`, `state.seed=${settled.seed} != seedString(${roundNo}, ${secretA}, ${secretB})=${expectedSeed}`);
  }
  const hash = L.sha256hex(settled.seed);
  if (hash !== settled.fingerprint) {
    failRound(round, `fingerprint:${round}`, `sha256hex(seed)=${hash} != state.fingerprint=${settled.fingerprint}`);
  }

  // replayRound receives only the revealed seed and the public round inputs: the round number,
  // the secrets and the PRNG key must all be derived from the seed string alone.
  const replayInput = {
    seed: settled.seed,
    first: settled.first,
    houseRule: settled.houseRule,
    decisions: settled.decisions,
  };
  let replayed;
  try {
    replayed = L.replayRound(replayInput);
  } catch (error) {
    failRound(round, `replay-threw:${round}`, `replayRound threw: ${error.message}`);
    return;
  }
  if (!replayed || typeof replayed !== 'object') {
    failRound(round, `replay-shape:${round}`, 'replayRound returned no result');
    return;
  }

  if (replayed.fingerprint !== settled.fingerprint) {
    failRound(round, `replay-fingerprint:${round}`, `replay fingerprint ${replayed.fingerprint} != state ${settled.fingerprint}`);
  }
  if (!isDeepStrictEqual(replayed.rolls, settled.rolls)) {
    const liveRolls = Array.isArray(settled.rolls) ? settled.rolls : [];
    const replayRolls = Array.isArray(replayed.rolls) ? replayed.rolls : [];
    const shared = Math.min(liveRolls.length, replayRolls.length);
    let at = -1;
    for (let i = 0; i < shared; i++) {
      if (!isDeepStrictEqual(liveRolls[i], replayRolls[i])) { at = i; break; }
    }
    failRound(round, `rolls:${round}`,
      `rolls differ at index ${at} (live ${liveRolls.length}, replay ${replayRolls.length});` +
      ` live=${JSON.stringify(liveRolls[at])} replay=${JSON.stringify(replayRolls[at])}`);
  }
  if (!isDeepStrictEqual(replayed.beds, settled.beds)) {
    failRound(round, `beds:${round}`, `beds differ; live=${JSON.stringify(settled.beds)} replay=${JSON.stringify(replayed.beds)}`);
  }
  if (!isDeepStrictEqual(replayed.hands, settled.hands)) {
    failRound(round, `hands:${round}`, `hands differ; live=${JSON.stringify(settled.hands)} replay=${JSON.stringify(replayed.hands)}`);
  }
  if (replayed.winner !== settled.winner) {
    failRound(round, `winner:${round}`, `winner differs; live=${settled.winner} replay=${replayed.winner}`);
  }
}

// ---------------------------------------------------------------------------------------------
// 2000 rounds
// ---------------------------------------------------------------------------------------------
for (let round = 0; round < ROUNDS; round++) {
  currentRound = round;
  try {
    baseline = null;
    let continued = false;

    if (table && roundsLeft > 0 && state.stage === 'settled' && !state.hostBroken) {
      if (L.validateAction(state, selfId, { type: 'next' }, ctx) === true) {
        send({ type: 'next' });
        roundsLeft -= 1;
        continued = true;
        counters.nextRounds += 1;
      }
    }

    if (!continued) {
      table = makeTable();
      roundsLeft = table.length - 1;
      if (state.stage !== 'stake' && state.stage !== 'settled' && state.stage !== 'closed') {
        state = L.setup(ctx, [selfId]);
      }
      send({ type: 'sit', mode: table.mode, host: table.host, purseA: table.purseA, purseB: table.purseB, houseRule: table.houseRule });
      counters.freshRounds += 1;
    }
    if (state.stage !== 'stake') throw new Error(`expected stake after sit/next, got ${state.stage}`);
    baseline = state.purse.a + state.purse.b + state.pot;

    const secretA = makeSecret();
    const secretB = makeSecret();
    const hostConfig = hosts[state.host];

    // Stake both wagers. Solo sends the player's side only; the host matches automatically.
    const maxA = Math.min(hostConfig.max, state.purse.a);
    if (maxA < hostConfig.min) throw new Error(`purse.a ${state.purse.a} below host min ${hostConfig.min}`);
    send({ type: 'stake', side: 'a', amount: chooseAmount(hostConfig.min, maxA) });
    if (state.mode === 'duel') {
      const maxB = Math.min(hostConfig.max, state.purse.b);
      if (maxB < hostConfig.min) throw new Error(`purse.b ${state.purse.b} below host min ${hostConfig.min}`);
      send({ type: 'stake', side: 'b', amount: chooseAmount(hostConfig.min, maxB) });
    }

    advanceAccepts();
    sealSecrets(secretA, secretB);
    playToSettle();

    if (state.stage !== 'settled') throw new Error(`round ended in stage ${state.stage}`);

    counters.settled += 1;
    if (state.mode === 'solo') counters.solo += 1;
    else if (state.mode === 'duel') counters.duel += 1;
    const rolls = Array.isArray(state.rolls) ? state.rolls : [];
    const decisions = Array.isArray(state.decisions) ? state.decisions : [];
    if (rolls.some((roll) => roll && roll.frost === true)) counters.frostRounds += 1;
    if (decisions.length > 0) counters.decisionRounds += 1;
    if (decisions.some((decision) => decision && Number.isInteger(decision.slot) && decision.slot >= 0)) counters.replantRounds += 1;

    verifySettled(round);
  } catch (error) {
    failRound(round, `round:${round}`, error.message);
    table = null;
    roundsLeft = 0;
    baseline = null;
    try { state = L.setup(ctx, [selfId]); } catch { /* leave state for the next round's recovery */ }
  }
}

// ---------------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------------
console.log('Five Blooms — live replay harness');
console.log(`rounds requested ${ROUNDS}, settled ${counters.settled}`);
console.log(`modes: solo ${counters.solo}, duel ${counters.duel}`);
console.log(`rounds started with next: ${counters.nextRounds}; fresh sit: ${counters.freshRounds}`);
console.log(`frost rounds: ${counters.frostRounds}`);
console.log(`replant rounds: ${counters.replantRounds} (rounds with any house-rule decision: ${counters.decisionRounds})`);
console.log(`mismatched rounds: ${badRoundSet.size}; distinct issues: ${issueSet.size}`);
for (const sample of issueSamples) console.log(`  ${sample}`);

if (badRoundSet.size > 0 || issueSet.size > 0) {
  console.log('RESULT: FAIL');
  process.exit(1);
}
console.log('RESULT: PASS — every settled round replays exactly; purses non-negative and coins conserved');
process.exit(0);
