// Five Blooms — rules, provably fair dice and round state machine.
// Runs in the openmotion simulate runtime: a bare vm context with JS built-ins only, no imports,
// no Math.random / Date.now / TextEncoder / crypto. Every export is a plain declaration so the
// runtime's `export` stripping leaves valid script code.

export const meta = { minPlayers: 1, maxPlayers: 1, tickRate: 10, serverTick: true };

export const config = {
  colours: [
    { id: 'poppy', name: 'Poppy', hex: '#e2413b' },
    { id: 'marigold', name: 'Marigold', hex: '#f08a24' },
    { id: 'buttercup', name: 'Buttercup', hex: '#f4cf2c' },
    { id: 'mint', name: 'Mint', hex: '#4cc38a' },
    { id: 'cornflower', name: 'Cornflower', hex: '#3f7fe0' },
    { id: 'violet', name: 'Violet', hex: '#8a4fd8' },
    { id: 'peony', name: 'Peony', hex: '#f27fb2' },
  ],
  hands: ['Nothing', 'One Pair', 'Two Pairs', 'Three Alike', 'Full Bed', 'Four Alike', 'Five Alike'],
  frost: { chance: 0.02 },
  sproutTicks: [12, 12, 14, 18, 24],        // breath before the bloom in slot i opens
  replantSproutTicks: 24,
  hostDelayTicks: 6,                        // solo host accepts / plants / decides this long after it may
  turnTicks: 80,                            // planting turn or replant decision left this long -> auto (wind sows / keep)
  idleTicks: 600,                           // stake, confirm or secrets stage with no input this long -> table closes
  startPurse: 100,
  hosts: [
    { id: 'wren', name: 'Old Wren', garden: 'Allotment Gate', min: 5, max: 25, bank: 150, entry: 0 },
    { id: 'mabel', name: 'Mabel Thorn', garden: 'Kitchen Garden', min: 20, max: 100, bank: 600, entry: 100 },
    { id: 'ferrow', name: 'Captain Ferrow', garden: 'Walled Garden', min: 50, max: 250, bank: 1500, entry: 250 },
    { id: 'quill', name: 'Lady Quill', garden: 'Glasshouse', min: 150, max: 750, bank: 4000, entry: 600 },
    { id: 'warden', name: 'The Night Warden', garden: 'Moon Garden', min: 500, max: 2500, bank: 12000, entry: 1500 },
  ],
  prngName: 'xoshiro128**',
  hashName: 'SHA-256',
  seedPrefix: 'five-blooms/v1',
  seedFormat: 'five-blooms/v1:round:secretA:secretB',
  prngKeyFormat: 'SHA-256(seed + "|rng"), first four 32-bit words',
};

// The solo reference round's player secret: chosen by searching with test/sim-local.mjs so that side a
// beats the host's fixed "game-simulation" secret. See test/sim-routes.json for the same round with the
// house rule on. Secrets are whole numbers 0..4294967295.
const REFERENCE_SECRET = 1;

const OTHER = { a: 'b', b: 'a' };

function emptyBed() {
  return [null, null, null, null, null];
}

function firstEmpty(bed) {
  for (let i = 0; i < bed.length; i++) if (bed[i] === null) return i;
  return -1;
}

function bedColours(bed) {
  const out = [];
  for (let i = 0; i < bed.length; i++) if (bed[i] !== null) out.push(bed[i]);
  return out;
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

// ---------------------------------------------------------------------------------------------
// SHA-256 (pure JS, hand-written UTF-8). Must equal node:crypto's createHash('sha256') output.
// ---------------------------------------------------------------------------------------------

const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function utf8Bytes(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const low = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i++;
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) bytes.push(0xe0 | (code >>> 12), 0x80 | ((code >>> 6) & 0x3f), 0x80 | (code & 0x3f));
    else bytes.push(0xf0 | (code >>> 18), 0x80 | ((code >>> 12) & 0x3f), 0x80 | ((code >>> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return bytes;
}

export function sha256hex(text) {
  const bytes = utf8Bytes(String(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, 0);
  bytes.push((bitLength >>> 24) & 255, (bitLength >>> 16) & 255, (bitLength >>> 8) & 255, bitLength & 255);

  let h0 = 0x6a09e667 | 0;
  let h1 = 0xbb67ae85 | 0;
  let h2 = 0x3c6ef372 | 0;
  let h3 = 0xa54ff53a | 0;
  let h4 = 0x510e527f | 0;
  let h5 = 0x9b05688c | 0;
  let h6 = 0x1f83d9ab | 0;
  let h7 = 0x5be0cd19 | 0;
  const w = new Array(64);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = rotr32(x, 7) ^ rotr32(x, 18) ^ (x >>> 3);
      const s1 = rotr32(y, 17) ^ rotr32(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const big1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + big1 + ch + SHA_K[i] + w[i]) | 0;
      const big0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (big0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  const words = [h0, h1, h2, h3, h4, h5, h6, h7];
  let hex = '';
  for (let i = 0; i < words.length; i++) hex += (words[i] >>> 0).toString(16).padStart(8, '0');
  return hex;
}

// ---------------------------------------------------------------------------------------------
// Fair dice: xoshiro128** keyed by SHA-256(seed + "|rng"), first four 32-bit words big-endian.
// ---------------------------------------------------------------------------------------------

export function seedString(roundNo, secretA, secretB) {
  return `${config.seedPrefix}:${roundNo}:${secretA}:${secretB}`;
}

function rotl32(x, k) {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

export function createRng(seed) {
  const hex = sha256hex(String(seed) + '|rng');
  const state = [
    parseInt(hex.slice(0, 8), 16) >>> 0,
    parseInt(hex.slice(8, 16), 16) >>> 0,
    parseInt(hex.slice(16, 24), 16) >>> 0,
    parseInt(hex.slice(24, 32), 16) >>> 0,
  ];
  if ((state[0] | state[1] | state[2] | state[3]) === 0) return [1, 0, 0, 0];
  return state;
}

// xoshiro128** next(), returning a uint32. Advances the four-word state in place.
export function nextU32(rngState) {
  const s = rngState;
  const result = Math.imul(rotl32(Math.imul(s[1], 5), 7), 9) >>> 0;
  const t = (s[1] << 9) >>> 0;
  s[2] = (s[2] ^ s[0]) >>> 0;
  s[3] = (s[3] ^ s[1]) >>> 0;
  s[1] = (s[1] ^ s[2]) >>> 0;
  s[0] = (s[0] ^ s[3]) >>> 0;
  s[2] = (s[2] ^ t) >>> 0;
  s[3] = rotl32(s[3], 11);
  return result;
}

function hostSecret(ctx) {
  return Math.floor(ctx.random() * 4294967296);
}

// ---------------------------------------------------------------------------------------------
// Hands. rankHand accepts any 0..5 colour values (partial beds are used for live call-outs).
// ---------------------------------------------------------------------------------------------

export function rankHand(colours) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const list = Array.isArray(colours) ? colours : [];
  for (let i = 0; i < list.length; i++) {
    const colour = list[i];
    if (Number.isInteger(colour) && colour >= 0 && colour < 7) counts[colour]++;
  }
  const groups = [];
  for (let colour = 0; colour < 7; colour++) if (counts[colour] > 0) groups.push([colour, counts[colour]]);
  groups.sort(function (left, right) {
    return (right[1] - left[1]) || (right[0] - left[0]);
  });

  const sizes = [];
  for (let i = 0; i < groups.length; i++) sizes.push(groups[i][1]);
  let rank = 0;
  if (sizes.length === 0) rank = 0;
  else if (sizes[0] === 5) rank = 6;
  else if (sizes[0] === 4) rank = 5;
  else if (sizes[0] === 3 && sizes[1] === 2) rank = 4;
  else if (sizes[0] === 3) rank = 3;
  else if (sizes[0] === 2 && sizes[1] === 2) rank = 2;
  else if (sizes[0] === 2) rank = 1;
  else rank = 0;

  const key = [rank];
  for (let i = 0; i < groups.length; i++) {
    for (let n = 0; n < groups[i][1]; n++) key.push(groups[i][0]);
  }
  return { rank, name: config.hands[rank], key, groups };
}

export function compareHands(left, right) {
  const a = left && Array.isArray(left.key) ? left.key : [];
  const b = right && Array.isArray(right.key) ? right.key : [];
  const size = Math.max(a.length, b.length);
  for (let i = 0; i < size; i++) {
    const x = i < a.length ? a[i] : -1;
    const y = i < b.length ? b[i] : -1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// Events (last 40 kept; ids are monotonic for the client's event cursor).
// ---------------------------------------------------------------------------------------------

function event(state, kind, payload) {
  const entry = { id: ++state.serial, kind, tick: state.tick };
  if (payload) Object.assign(entry, payload);
  state.events.push(entry);
  if (state.events.length > 40) state.events.shift();
}

// ---------------------------------------------------------------------------------------------
// State construction
// ---------------------------------------------------------------------------------------------

export function setup(ctx, players) {
  const selfId = (players && players[0]) || 'player-1';
  const host = config.hosts[0];
  const state = {
    selfId,
    players: {},
    phase: 'playing',
    stage: 'stake',
    result: null,
    winner: null,
    tick: ctx.tick,
    mode: 'solo',
    host: 0,
    houseRule: false,
    roundNo: 1,
    purse: { a: config.startPurse, b: host.bank },
    stake: { a: host.min, b: host.min },
    pot: 0,
    accept1: { a: false, b: false },
    accept2: { a: false, b: false },
    acceptAt: { a: null, b: null },
    idleSince: ctx.tick,
    secrets: { a: null, b: null },
    seed: null,
    fingerprint: null,
    prng: null,
    first: 'a',
    turn: null,
    turnSince: null,
    beds: { a: emptyBed(), b: emptyBed() },
    pending: null,
    replant: { a: 'unused', b: 'unused' },
    replantTurn: null,
    decisions: [],
    rolls: [],
    hands: { a: null, b: null },
    payout: { a: 0, b: 0 },
    hostBroken: false,
    events: [],
    serial: 0,
  };
  state.players[selfId] = { id: selfId, connected: true, x: 0, z: 0 };
  return state;
}

function sit(state, ctx, action) {
  const host = action.host;
  const table = config.hosts[host];
  state.mode = action.mode;
  state.host = host;
  state.houseRule = action.houseRule === true;
  state.purse = { a: action.purseA, b: action.purseB };
  state.stake = { a: table.min, b: table.min };
  state.pot = 0;
  state.accept1 = { a: false, b: false };
  state.accept2 = { a: false, b: false };
  state.acceptAt = { a: null, b: null };
  state.idleSince = ctx.tick;
  state.secrets = { a: null, b: null };
  state.seed = null;
  state.fingerprint = null;
  state.prng = null;
  state.roundNo = 1;
  state.first = 'a';
  state.turn = null;
  state.turnSince = null;
  state.beds = { a: emptyBed(), b: emptyBed() };
  state.pending = null;
  state.replant = { a: 'unused', b: 'unused' };
  state.replantTurn = null;
  state.decisions = [];
  state.rolls = [];
  state.hands = { a: null, b: null };
  state.payout = { a: 0, b: 0 };
  state.hostBroken = false;
  state.winner = null;
  state.result = null;
  state.phase = 'playing';
  state.stage = 'stake';
  event(state, 'sit', { host, mode: state.mode });
}

// ---------------------------------------------------------------------------------------------
// Round transitions shared by the live tick loop and replayRound.
// ---------------------------------------------------------------------------------------------

function advance(state, ctx, lastSide) {
  const beds = state.beds;
  if (firstEmpty(beds.a) >= 0 || firstEmpty(beds.b) >= 0) {
    const other = OTHER[lastSide];
    const turn = firstEmpty(beds[other]) >= 0 ? other : lastSide;
    state.stage = 'planting';
    state.turn = turn;
    state.turnSince = state.tick;
    event(state, 'turn', { side: turn });
    return;
  }
  if (state.houseRule) {
    const order = state.first === 'a' ? ['a', 'b'] : ['b', 'a'];
    for (let i = 0; i < order.length; i++) {
      const side = order[i];
      if (state.replant[side] === 'unused') {
        state.stage = 'replant';
        state.replantTurn = side;
        state.turnSince = state.tick;
        event(state, 'replantTurn', { side });
        return;
      }
    }
  }
  settle(state, ctx);
}

function settle(state, ctx) {
  state.pending = null;
  state.turn = null;
  state.replantTurn = null;
  const handA = rankHand(bedColours(state.beds.a));
  const handB = rankHand(bedColours(state.beds.b));
  state.hands = { a: handA, b: handB };
  const comparison = compareHands(handA, handB);
  const pot = state.pot;
  if (comparison > 0) {
    state.winner = 'a';
    state.payout = { a: pot, b: 0 };
    state.result = 'win';
    state.phase = 'win';
  } else if (comparison < 0) {
    state.winner = 'b';
    state.payout = { a: 0, b: pot };
    state.result = 'loss';
    state.phase = 'loss';
  } else {
    state.winner = 'tie';
    state.payout = { a: state.stake.a, b: state.stake.b };
    state.result = 'tie';
    state.phase = 'draw';
  }
  state.purse.a += state.payout.a;
  state.purse.b += state.payout.b;
  state.pot = 0;
  state.stage = 'settled';
  state.hostBroken = state.mode === 'solo' && state.purse.b < config.hosts[state.host].min;
  event(state, 'settle', {
    winner: state.winner,
    hands: {
      a: { rank: handA.rank, name: handA.name },
      b: { rank: handB.rank, name: handB.name },
    },
    pot,
    payout: { a: state.payout.a, b: state.payout.b },
  });
  if (state.hostBroken) event(state, 'hostBroken', { host: state.host });
}

function resolvePending(state, ctx) {
  const pending = state.pending;
  state.pending = null;
  const u1 = nextU32(state.prng);
  const frost = u1 / 4294967296 < config.frost.chance;
  let u2 = null;
  let colour = null;
  if (!frost) {
    u2 = nextU32(state.prng);
    colour = Math.floor(u2 * 7 / 4294967296);
  }
  state.rolls.push({
    i: state.rolls.length,
    side: pending.side,
    slot: pending.slot,
    kind: pending.kind,
    u1,
    u2,
    frost,
    colour,
  });
  if (frost) {
    state.beds[pending.side] = emptyBed();
    event(state, 'frost', { side: pending.side, slot: pending.slot });
  } else {
    state.beds[pending.side][pending.slot] = colour;
    const hand = rankHand(bedColours(state.beds[pending.side]));
    event(state, 'bloom', {
      side: pending.side,
      slot: pending.slot,
      colour,
      hand: { rank: hand.rank, name: hand.name },
    });
  }
  advance(state, ctx, pending.side);
}

function plantSeed(state, ctx, side, auto) {
  const slot = firstEmpty(state.beds[side]);
  if (slot < 0) return;
  const openTick = ctx.tick + config.sproutTicks[slot];
  state.pending = {
    side,
    slot,
    kind: 'plant',
    plantTick: ctx.tick,
    openTick,
    auto: auto === true,
  };
  event(state, 'plant', {
    side,
    slot,
    seedKind: 'plant',
    openTick,
    sproutTicks: config.sproutTicks[slot],
    auto: auto === true,
  });
}

function chooseReplant(state, ctx, side, slot) {
  state.decisions.push({ side, slot });
  if (slot === -1) {
    state.replant[side] = 'kept';
    event(state, 'keep', { side });
    advance(state, ctx, side);
    return;
  }
  state.replant[side] = 'used';
  state.beds[side][slot] = null;
  const openTick = ctx.tick + config.replantSproutTicks;
  state.pending = {
    side,
    slot,
    kind: 'replant',
    plantTick: ctx.tick,
    openTick,
    auto: false,
  };
  event(state, 'plant', {
    side,
    slot,
    seedKind: 'replant',
    openTick,
    sproutTicks: config.replantSproutTicks,
    auto: false,
  });
}

// Solo host policy: keep a hand that already beats a's full bed, otherwise dig the lowest singleton.
function hostReplantPolicy(state) {
  const side = state.replantTurn;
  const mine = bedColours(state.beds[side]);
  const mineHand = rankHand(mine);
  if (firstEmpty(state.beds.a) < 0) {
    const theirs = rankHand(bedColours(state.beds.a));
    if (compareHands(mineHand, theirs) > 0) return -1;
  }
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < mine.length; i++) counts[mine[i]]++;
  for (let colour = 0; colour < 7; colour++) {
    if (counts[colour] === 1) {
      const bed = state.beds[side];
      for (let slot = 0; slot < bed.length; slot++) if (bed[slot] === colour) return slot;
    }
  }
  return -1;
}

function closeTable(state, ctx) {
  if (state.pot > 0) {
    state.purse.a += state.stake.a;
    state.purse.b += state.stake.b;
    state.pot = 0;
  }
  state.pending = null;
  state.turn = null;
  state.replantTurn = null;
  state.stage = 'closed';
  state.result = 'closed';
  state.phase = 'loss';
  state.winner = null;
  state.idleSince = ctx.tick;
  event(state, 'closed', {});
}

function commit(state, ctx) {
  state.purse.a -= state.stake.a;
  state.purse.b -= state.stake.b;
  state.pot = state.stake.a + state.stake.b;
  state.stage = 'secrets';
  state.acceptAt = { a: null, b: null };
  state.idleSince = ctx.tick;
  event(state, 'committed', { pot: state.pot });
  if (state.mode === 'solo') {
    state.secrets.b = hostSecret(ctx);
    event(state, 'secret', { side: 'b' });
  }
}

function beginPlanting(state, ctx) {
  const seed = seedString(state.roundNo, state.secrets.a, state.secrets.b);
  state.seed = seed;
  state.fingerprint = sha256hex(seed);
  state.prng = createRng(seed);
  state.stage = 'planting';
  state.turn = state.first;
  state.turnSince = ctx.tick;
  state.idleSince = ctx.tick;
  event(state, 'fingerprint', { fingerprint: state.fingerprint });
  event(state, 'turn', { side: state.first });
}

// Host accepts the current level. Returns true if it acted.
function hostAccept(state, ctx) {
  if (state.stage === 'stake' && !state.accept1.b) {
    state.accept1.b = true;
    state.acceptAt.b = null;
    event(state, 'accept', { side: 'b', level: 1 });
    if (state.accept1.a && state.accept1.b) {
      state.stage = 'confirm';
      event(state, 'confirm', {});
    }
    return true;
  }
  if (state.stage === 'confirm' && !state.accept2.b) {
    state.accept2.b = true;
    state.acceptAt.b = null;
    event(state, 'accept', { side: 'b', level: 2 });
    if (state.accept2.a && state.accept2.b) commit(state, ctx);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Tick order
// ---------------------------------------------------------------------------------------------

function onTick(state, ctx) {
  state.tick = ctx.tick;
  if (state.stage === 'settled' || state.stage === 'closed') return state;

  if (
    (state.stage === 'stake' || state.stage === 'confirm') &&
    state.mode === 'solo' &&
    state.acceptAt.b !== null &&
    ctx.tick >= state.acceptAt.b
  ) {
    hostAccept(state, ctx);
  }

  if (
    (state.stage === 'stake' || state.stage === 'confirm' || state.stage === 'secrets') &&
    ctx.tick - state.idleSince >= config.idleTicks
  ) {
    closeTable(state, ctx);
    return state;
  }

  if (state.pending !== null && ctx.tick >= state.pending.openTick) {
    resolvePending(state, ctx);
  }

  if (state.stage === 'planting' && state.pending === null) {
    if (state.mode === 'solo' && state.turn === 'b' && ctx.tick - state.turnSince >= config.hostDelayTicks) {
      plantSeed(state, ctx, 'b', false);
    } else if (ctx.tick - state.turnSince >= config.turnTicks) {
      plantSeed(state, ctx, state.turn, true);
    }
  }

  if (state.stage === 'replant' && state.pending === null) {
    if (state.mode === 'solo' && state.replantTurn === 'b' && ctx.tick - state.turnSince >= config.hostDelayTicks) {
      chooseReplant(state, ctx, 'b', hostReplantPolicy(state));
    } else if (ctx.tick - state.turnSince >= config.turnTicks) {
      chooseReplant(state, ctx, state.replantTurn, -1);
    }
  }

  return state;
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

function validSide(state, side) {
  if (side !== 'a' && side !== 'b') return false;
  return state.mode === 'duel' || side === 'a';
}

export function validateAction(state, playerId, action, ctx) {
  if (!state || !action || typeof action !== 'object') return false;
  if (action.type === 'membership') return true;
  if (action.type === 'tick') return playerId === null;
  if (playerId === null) return false;
  if (!state.players || !state.players[playerId]) return false;

  const side = action.side;
  switch (action.type) {
    case 'sit': {
      const host = action.host;
      if (!Number.isInteger(host) || host < 0 || host >= config.hosts.length) return false;
      if (action.mode !== 'solo' && action.mode !== 'duel') return false;
      if (!Number.isInteger(action.purseA) || action.purseA < 0 || action.purseA > 1000000000) return false;
      if (!Number.isInteger(action.purseB) || action.purseB < 0 || action.purseB > 1000000000) return false;
      if (action.houseRule !== undefined && typeof action.houseRule !== 'boolean') return false;
      const table = config.hosts[host];
      if (action.purseA < table.min || action.purseB < table.min) return false;
      if (action.mode === 'solo' && action.purseA < table.entry) return false;
      if (state.stage === 'stake') return !state.accept2.a && !state.accept2.b;
      return state.stage === 'settled' || state.stage === 'closed';
    }
    case 'stake': {
      if (state.stage !== 'stake' && state.stage !== 'confirm') return false;
      if (!validSide(state, side)) return false;
      if (!Number.isInteger(action.amount)) return false;
      const table = config.hosts[state.host];
      return action.amount >= table.min && action.amount <= Math.min(table.max, state.purse[side]);
    }
    case 'accept': {
      if (!validSide(state, side)) return false;
      if (state.stage === 'stake') return !state.accept1[side];
      if (state.stage === 'confirm') return !state.accept2[side];
      return false;
    }
    case 'decline': {
      if (state.stage !== 'confirm') return false;
      return validSide(state, side);
    }
    case 'secret': {
      if (state.stage !== 'secrets') return false;
      if (!validSide(state, side)) return false;
      if (state.secrets[side] !== null) return false;
      const value = action.value;
      return Number.isInteger(value) && value >= 0 && value <= 4294967295 && !Object.is(value, -0);
    }
    case 'plant': {
      if (state.stage !== 'planting' || state.pending !== null) return false;
      if (!validSide(state, side)) return false;
      if (state.turn !== side) return false;
      return firstEmpty(state.beds[side]) >= 0;
    }
    case 'replant': {
      if (state.stage !== 'replant' || state.pending !== null) return false;
      if (!validSide(state, side)) return false;
      if (state.replantTurn !== side) return false;
      return Number.isInteger(action.slot) && action.slot >= -1 && action.slot <= 4;
    }
    case 'next': {
      if (state.stage !== 'settled' || state.hostBroken) return false;
      const table = config.hosts[state.host];
      return state.purse.a >= table.min && state.purse.b >= table.min;
    }
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

export function applyAction(state, playerId, action, ctx) {
  if (!state || !action || typeof action !== 'object') return state;
  if (action.type === 'membership') return state;
  if (action.type === 'tick') {
    if (playerId !== null) return state;
    return onTick(state, ctx);
  }
  if (playerId === null) return state;
  if (!validateAction(state, playerId, action, ctx)) return state;

  const side = action.side;
  switch (action.type) {
    case 'sit': {
      sit(state, ctx, action);
      break;
    }
    case 'stake': {
      const hadAccepts = state.accept1.a || state.accept1.b || state.accept2.a || state.accept2.b || state.acceptAt.a !== null || state.acceptAt.b !== null;
      if (hadAccepts) event(state, 'acceptsReset', {});
      const table = config.hosts[state.host];
      state.stake[side] = action.amount;
      if (state.mode === 'solo') state.stake.b = clamp(action.amount, table.min, Math.min(table.max, state.purse.b));
      state.accept1 = { a: false, b: false };
      state.accept2 = { a: false, b: false };
      state.acceptAt = { a: null, b: null };
      state.stage = 'stake';
      state.idleSince = ctx.tick;
      event(state, 'stake', { side, amount: action.amount });
      if (state.mode === 'solo') event(state, 'stake', { side: 'b', amount: state.stake.b });
      break;
    }
    case 'accept': {
      const level = state.stage === 'stake' ? 1 : 2;
      if (level === 1) state.accept1[side] = true;
      else state.accept2[side] = true;
      state.idleSince = ctx.tick;
      if (state.mode === 'solo') state.acceptAt.b = ctx.tick + config.hostDelayTicks;
      event(state, 'accept', { side, level });
      if (level === 1 && state.accept1.a && state.accept1.b) {
        state.stage = 'confirm';
        event(state, 'confirm', {});
      } else if (level === 2 && state.accept2.a && state.accept2.b) {
        commit(state, ctx);
      }
      break;
    }
    case 'decline': {
      state.accept1 = { a: false, b: false };
      state.accept2 = { a: false, b: false };
      state.acceptAt = { a: null, b: null };
      state.stage = 'stake';
      state.idleSince = ctx.tick;
      event(state, 'acceptsReset', {});
      break;
    }
    case 'secret': {
      state.secrets[side] = action.value + 0;
      state.idleSince = ctx.tick;
      event(state, 'secret', { side });
      if (state.secrets.a !== null && state.secrets.b !== null) beginPlanting(state, ctx);
      break;
    }
    case 'plant': {
      plantSeed(state, ctx, side, false);
      break;
    }
    case 'replant': {
      chooseReplant(state, ctx, side, action.slot);
      break;
    }
    case 'next': {
      const table = config.hosts[state.host];
      state.roundNo += 1;
      state.first = OTHER[state.first];
      state.stake.a = clamp(state.stake.a, table.min, Math.min(table.max, state.purse.a));
      if (state.mode === 'solo') state.stake.b = clamp(state.stake.a, table.min, Math.min(table.max, state.purse.b));
      else state.stake.b = clamp(state.stake.b, table.min, Math.min(table.max, state.purse.b));
      state.accept1 = { a: false, b: false };
      state.accept2 = { a: false, b: false };
      state.acceptAt = { a: null, b: null };
      state.secrets = { a: null, b: null };
      state.seed = null;
      state.fingerprint = null;
      state.prng = null;
      state.turn = null;
      state.turnSince = null;
      state.beds = { a: emptyBed(), b: emptyBed() };
      state.pending = null;
      state.replant = { a: 'unused', b: 'unused' };
      state.replantTurn = null;
      state.decisions = [];
      state.rolls = [];
      state.hands = { a: null, b: null };
      state.payout = { a: 0, b: 0 };
      state.pot = 0;
      state.winner = null;
      state.result = null;
      state.phase = 'playing';
      state.stage = 'stake';
      state.idleSince = ctx.tick;
      state.hostBroken = false;
      event(state, 'round', { roundNo: state.roundNo });
      if (state.mode === 'solo') event(state, 'stake', { side: 'b', amount: state.stake.b });
      break;
    }
    default:
      return state;
  }
  return state;
}

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------

export function isGameOver(state, ctx) {
  const over = state.stage === 'settled' || state.stage === 'closed';
  return { over, winners: state.winner === 'a' ? [state.selfId] : [] };
}

export function viewFor(state, playerId, ctx) {
  const view = JSON.parse(JSON.stringify(state));
  delete view.prng;
  if (state.stage !== 'settled') {
    view.secrets = { a: state.secrets.a !== null, b: state.secrets.b !== null };
    view.seed = null;
    for (let i = 0; i < view.rolls.length; i++) {
      view.rolls[i].u1 = null;
      view.rolls[i].u2 = null;
    }
  }
  view.rules = config;
  view.tickRate = meta.tickRate;
  view.live = {
    a: rankHand(bedColours(state.beds.a)),
    b: rankHand(bedColours(state.beds.b)),
  };
  return view;
}

export function summarize(state) {
  const hands = state.hands || { a: null, b: null };
  const decisions = [];
  for (let i = 0; i < state.decisions.length; i++) {
    decisions.push({ side: state.decisions[i].side, slot: state.decisions[i].slot });
  }
  let frosts = 0;
  for (let i = 0; i < state.rolls.length; i++) if (state.rolls[i].frost) frosts++;
  return {
    stage: state.stage,
    result: state.result,
    winner: state.winner,
    tick: state.tick,
    roundNo: state.roundNo,
    purse: { a: state.purse.a, b: state.purse.b },
    pot: state.pot,
    beds: { a: state.beds.a.slice(), b: state.beds.b.slice() },
    hands: { a: hands.a ? hands.a.name : null, b: hands.b ? hands.b.name : null },
    rolls: state.rolls.length,
    frosts,
    decisions,
    fingerprint: state.fingerprint,
  };
}

// ---------------------------------------------------------------------------------------------
// Headless replay — same resolve/advance code as the live machine; plants resolve immediately and
// house-rule decisions are consumed in order (default keep).
// ---------------------------------------------------------------------------------------------

// The revealed seed is the whole `prefix:round:secretA:secretB` string, so a replay reads the round
// number straight from it and needs nothing from the live state.
function roundNoFromSeed(seed) {
  const parts = typeof seed === 'string' ? seed.split(':') : [];
  if (parts.length < 4 || parts[0] !== config.seedPrefix) return 1;
  if (!/^\d+$/.test(parts[1])) return 1;
  return Number(parts[1]);
}

function replayState(seed, first, houseRule) {
  return {
    selfId: 'replay',
    players: {},
    phase: 'playing',
    stage: 'planting',
    result: null,
    winner: null,
    tick: 0,
    mode: 'duel',
    host: 0,
    houseRule,
    roundNo: roundNoFromSeed(seed),
    purse: { a: 0, b: 0 },
    stake: { a: 0, b: 0 },
    pot: 0,
    accept1: { a: false, b: false },
    accept2: { a: false, b: false },
    acceptAt: { a: null, b: null },
    idleSince: 0,
    secrets: { a: null, b: null },
    seed,
    fingerprint: sha256hex(seed),
    prng: createRng(seed),
    first,
    turn: first,
    turnSince: 0,
    beds: { a: emptyBed(), b: emptyBed() },
    pending: null,
    replant: { a: 'unused', b: 'unused' },
    replantTurn: null,
    decisions: [],
    rolls: [],
    hands: { a: null, b: null },
    payout: { a: 0, b: 0 },
    hostBroken: false,
    events: [],
    serial: 0,
  };
}

export function replayRound(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seed = typeof opts.seed === 'string' ? opts.seed : '';
  const first = opts.first === 'b' ? 'b' : 'a';
  const houseRule = opts.houseRule === true;
  const queue = [];
  if (Array.isArray(opts.decisions)) {
    for (let i = 0; i < opts.decisions.length; i++) {
      const decision = opts.decisions[i];
      if (!decision || typeof decision !== 'object') continue;
      const side = decision.side === 'b' ? 'b' : 'a';
      const slot = Number.isInteger(decision.slot) ? decision.slot : -1;
      queue.push({ side, slot });
    }
  }

  const state = replayState(seed, first, houseRule);
  const ctx = { tick: 0, now: 0 };
  let guard = 0;
  while (guard++ < 500) {
    if (state.stage === 'settled' || state.stage === 'closed') break;
    if (state.stage === 'planting') {
      const slot = firstEmpty(state.beds[state.turn]);
      if (slot < 0) {
        advance(state, ctx, state.turn);
        continue;
      }
      const side = state.turn;
      state.pending = { side, slot, kind: 'plant', plantTick: 0, openTick: 0, auto: false };
      resolvePending(state, ctx);
    } else if (state.stage === 'replant') {
      const side = state.replantTurn;
      const decision = queue.shift();
      const slot = decision && decision.side === side && decision.slot >= -1 && decision.slot <= 4 ? decision.slot : -1;
      chooseReplant(state, ctx, side, slot);
      if (state.pending !== null) resolvePending(state, ctx);
    } else {
      break;
    }
  }

  return {
    fingerprint: sha256hex(seed),
    rolls: state.rolls,
    beds: state.beds,
    hands: state.hands,
    winner: state.winner,
  };
}

export function referenceRoute(playerIndex) {
  if (playerIndex !== 0) return [];
  const secret = REFERENCE_SECRET;
  return [
    { fromTick: 1, toTick: 1, action: { type: 'sit', mode: 'solo', host: 0, purseA: 100, purseB: 150, houseRule: false } },
    { fromTick: 2, toTick: 2, action: { type: 'stake', side: 'a', amount: 10 } },
    { fromTick: 3, toTick: 3, action: { type: 'accept', side: 'a' } },
    { fromTick: 10, toTick: 10, action: { type: 'accept', side: 'a' } },
    { fromTick: 17, toTick: 17, action: { type: 'secret', side: 'a', value: secret } },
    { fromTick: 18, toTick: 2500, action: { type: 'plant', side: 'a' } },
  ];
}
