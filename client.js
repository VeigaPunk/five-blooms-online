// Five Blooms — client: screens, input, HUD, transitions. Rules live in logic.js; art in src/render.js; sound in src/audio.js.
import * as L from './logic.js';
import { createRenderer } from './src/render.js';
import { createAudio } from './src/audio.js';
import { HOST_TEXT, CALLOUTS, TEASES, RANKS, WIND_LINES, FROST_LINES, CLOSED_LINES } from './src/content.js';
import { STAGE, SLOT_X, BED_Y, bloomPoint } from './src/layout.js';

const C = L.config, SELF = 'player-1', SIDES = ['a', 'b'];
const $ = id => document.getElementById(id);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const other = s => (s === 'a' ? 'b' : 'a');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const coins = n => `${n.toLocaleString('en-GB')} ◉`;

// ---------- persistence (localStorage, prefix arcade.five-blooms.) ----------
const SAVE_KEY = 'arcade.five-blooms.save', ROUND_KEY = 'arcade.five-blooms.round', CRASH_KEY = 'arcade.five-blooms.crash';
// The replant house rule is set per table: off at Old Wren's gate, where the first rounds teach the pure game,
// and on from Mabel Thorn up, so later rounds carry a keep-or-replant choice. The host-row toggle overrides it per table.
const HOUSE_DEFAULT = C.hosts.map((_, i) => i > 0);
const fresh = () => ({ purse: C.startPurse, banks: C.hosts.map(h => h.bank), rosettes: C.hosts.map(() => 0), streak: 0, bestStreak: 0,
  wins: 0, losses: 0, ties: 0, rounds: 0, bestPurse: C.startPurse, bailouts: 0, frosts: 0, bestHand: -1,
  duel: { a: C.startPurse, b: C.startPurse }, houseRules: HOUSE_DEFAULT.slice(), muted: false, seenHowTo: false, coached: false });
let save = fresh();
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (raw && typeof raw === 'object') {
    // Field by field from fresh(), so a wrong type falls back to its default instead of poisoning the loop.
    const int = (v, lo = 0) => Number.isInteger(v) && v >= lo;
    for (const k of ['purse', 'bestPurse', 'bestStreak', 'wins', 'losses', 'ties', 'rounds', 'bailouts', 'frosts']) if (int(raw[k])) save[k] = raw[k];
    // A cold streak is negative and bestHand starts at -1: both are valid integers from a real save.
    if (Number.isInteger(raw.streak)) save.streak = raw.streak;
    if (int(raw.bestHand, -1)) save.bestHand = raw.bestHand;
    if (Array.isArray(raw.banks)) save.banks = save.banks.map((d, i) => int(raw.banks[i]) ? raw.banks[i] : d);
    if (Array.isArray(raw.rosettes) && raw.rosettes.length === C.hosts.length && raw.rosettes.every(n => int(n))) save.rosettes = raw.rosettes.slice();
    if (raw.duel && typeof raw.duel === 'object') for (const s of SIDES) if (int(raw.duel[s])) save.duel[s] = raw.duel[s];
    for (const k of ['muted', 'coached', 'seenHowTo']) if (typeof raw[k] === 'boolean') save[k] = raw[k];
    // Saves from before per-table rules held one switch for every table: on stays on everywhere.
    if (!Array.isArray(raw.houseRules) || raw.houseRules.length !== C.hosts.length) save.houseRules = HOUSE_DEFAULT.map(d => raw.houseRule === true || d);
    else save.houseRules = save.houseRules.map((d, i) => typeof raw.houseRules[i] === 'boolean' ? raw.houseRules[i] : d);
    if (raw.coached === undefined) save.coached = save.rounds > 0;
    if (raw.seenHowTo === undefined) save.seenHowTo = save.rounds > 0;
  }
} catch {}
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} };
const rankTitle = p => RANKS.reduce((t, r) => (p >= r.min ? r.title : t), RANKS[0].title);

// ---------- stage scaling: fixed 960x540, letterboxed, crisp ----------
const stage = $('stage'), canvas = $('game');
let scale = 1;
// Backing-store scale follows the device pixel ratio (half steps, 1..3); the quality governor can cap it.
const quality = { cap: 3, natural: 1, ema: 1000 / 60, slow: 0, fast: 0, drops: 0, raises: 0 };
// A soft keyboard that resizes the page (the Android app, some mobile browsers) would shrink the whole table to a
// stamp. While a secret-number field has focus on a touch screen and only the height has shrunk, the stage keeps
// its size and slides up so the field sits in the strip the keyboard leaves.
let fullW = innerWidth, fullH = innerHeight;
function fit() {
  const field = document.activeElement;
  const typing = !!field && field.tagName === 'INPUT' && document.documentElement.classList.contains('touch') && innerWidth === fullW && innerHeight < fullH * 0.85;
  if (!typing) { fullW = innerWidth; fullH = innerHeight; }
  scale = Math.min(fullW / STAGE.W, fullH / STAGE.H);
  const x = (fullW - STAGE.W * scale) / 2; let y = (fullH - STAGE.H * scale) / 2;
  if (typing) {
    const fr = field.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const cy = (fr.top + fr.height / 2 - sr.top) * STAGE.H / sr.height; // the field's centre in stage units
    y = clamp(innerHeight / 2 - cy * scale, Math.min(y, innerHeight - STAGE.H * scale), y);
  }
  stage.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  Object.assign(canvas.style, { left: x + 'px', top: y + 'px', width: STAGE.W * scale + 'px', height: STAGE.H * scale + 'px' });
  quality.natural = clamp(Math.ceil(scale * (devicePixelRatio || 1) * 2) / 2, 1, 3);
  const k = Math.min(quality.natural, quality.cap);
  if (canvas.width !== STAGE.W * k) { canvas.width = STAGE.W * k; canvas.height = STAGE.H * k; }
}
// Quality governor: 1.5 s of frames averaging over 20 ms drops the backing scale half a step (floor 1);
// 10 s of smooth frames raises it half a step again, at most twice per session so it cannot oscillate.
// slow / fast count milliseconds, so a very slow device reacts as quickly as a mildly slow one.
function govern(rawDt) {
  if (rawDt > 250) return; // hidden tab or a stall, not rendering cost
  quality.ema += (rawDt - quality.ema) * 0.08;
  const k = canvas.width / STAGE.W;
  if (quality.ema > 20 && k > 1) {
    if ((quality.slow += rawDt) > 1500) { quality.cap = Math.max(1, k - 0.5); quality.slow = quality.fast = 0; quality.drops++; fit(); }
  } else quality.slow = 0;
  if (quality.ema < 17.5 && k < quality.natural && quality.raises < 2) {
    if ((quality.fast += rawDt) > 10000) { quality.cap = k + 0.5; quality.fast = 0; quality.raises++; fit(); }
  } else quality.fast = 0;
}
addEventListener('resize', fit); fit();
const toStage = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };

const renderer = createRenderer(canvas);
const audio = createAudio();
audio.setMuted(!!save.muted);

// ---------- logic driver ----------
const rnd32 = () => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0]; };
const ctx = { tick: 0, now: 0, random: () => rnd32() / 4294967296 };
let S = L.setup(ctx, [SELF]), V = L.viewFor(S, SELF, ctx), lastEv = Math.max(0, ...S.events.map(e => e.id));
function send(action) {
  if (!L.validateAction(S, SELF, action, ctx)) return false;
  const before = V; S = L.applyAction(S, SELF, action, ctx); refresh(before); return true;
}
const can = action => L.validateAction(S, SELF, action, ctx);
function logicTick() { ctx.tick++; ctx.now = ctx.tick * 1000 / L.meta.tickRate; const before = V; S = L.applyAction(S, null, { type: 'tick' }, ctx); refresh(before); }
function refresh(before) {
  V = L.viewFor(S, SELF, ctx);
  let seen = false;
  for (const e of V.events) if (e.id > lastEv) { lastEv = e.id; seen = true; onEvent(e, before); }
  if (seen) persistRound();
}
// A round with coins in the pot is kept in storage after every event, so a reload or crash puts the
// player back in the same round (same seed, same rolls) instead of losing the stake.
const IN_FLIGHT = new Set(['secrets', 'planting', 'replant']);
function persistRound() {
  try {
    if (IN_FLIGHT.has(S.stage)) localStorage.setItem(ROUND_KEY, JSON.stringify({ v: 1, mode, fingerprint: shownFingerprint, state: S }));
    else localStorage.removeItem(ROUND_KEY);
  } catch {}
}

// ---------- presentation state ----------
let screen = 'loading', mode = 'solo', hostSel = 0, time = 0, logicFrac = 0;
let openedAt = { a: [], b: [] }, plantedAt = { a: [], b: [] }, wilt = { a: null, b: null }, liveRank = { a: -1, b: -1 }, mood = { a: 'idle', b: 'idle' }, moodUntil = 0;
let resultAt = 0, shownFingerprint = null, hoverHit = null, teaseUntil = 0, resumed = false;
// Reduced motion (system setting) or ?fx=low: the renderer drops shake, confetti, flying coins and drifting life.
const fxLow = /[?&]fx=low\b/.test(location.search);
const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const calm = () => fxLow || motionQuery.matches;
// Input mode: prompts name keys for a keyboard and taps for a touch screen. It starts from the primary pointer and
// follows whatever the player last used (a touch, a mouse, or a key outside a text field).
let touchMode = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function setTouchMode(on) { if (on !== touchMode) { touchMode = on; document.documentElement.classList.toggle('touch', on); } }
document.documentElement.classList.toggle('touch', touchMode);
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouchMode(true); else if (e.pointerType === 'mouse') setTouchMode(false); }, true);
const human = side => mode === 'duel' || side === 'a';
const sideName = side => (mode === 'duel' ? (side === 'a' ? 'Left' : 'Right') : side === 'a' ? 'You' : C.hosts[V.host].name);
const whose = (side, capital) => (sideName(side) === 'You' ? (capital ? 'Your' : 'your') : sideName(side) + '’s');
const colourName = c => C.colours[c]?.name ?? '?';

function handLabel(h) {
  if (!h) return '—';
  const groups = (h.groups || []).filter(([, n]) => n >= 2).map(([c]) => colourName(c));
  return groups.length ? `${h.name} (${groups.join(' & ')})` : h.name;
}

// ---------- screens ----------
const screens = ['loading', 'title', 'hosts', 'table', 'verify', 'howto'];
let backTo = 'title';
// Each garden has its own ambience bed under the music.
const AMBIENCE = ['gate', 'kitchen', 'walled', 'glass', 'moon'];
function show(name) {
  for (const s of screens) $('s-' + s).classList.toggle('on', s === name);
  if ((name === 'verify' || name === 'howto') && screen !== name) backTo = screen;
  screen = name;
  if (name === 'title') { renderTitle(); audio.music('title'); audio.ambience('meadow'); }
  if (name === 'hosts') { if (locked(hostSel)) hostSel = Math.max(0, ...C.hosts.map((_, i) => (locked(i) ? 0 : i))); renderHosts(); audio.music('title'); audio.ambience('meadow'); }
  if (name === 'table') { audio.music(V.host === 4 ? 'night' : 'garden'); audio.ambience(AMBIENCE[V.host]); }
  if (name === 'verify') runVerify();
  if (name === 'howto' && !save.seenHowTo) { save.seenHowTo = true; persist(); }
}
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', e => { e.currentTarget.blur(); audio.sfx('click'); back(); }));
function back() {
  if (screen === 'verify' || screen === 'howto') return show(backTo === 'loading' ? 'title' : backTo);
  if (screen === 'hosts') return show('title');
  if (screen === 'table') return leaveTable();
}

// title
function renderTitle() {
  // A first visit says what the coins are; after the first solo round the chip carries the record instead.
  $('titleStats').textContent = save.rounds === 0 ? `Purse ${coins(save.purse)} in play coins · nothing is bought or sold`
    : `Purse ${coins(save.purse)} · Best streak ${save.bestStreak} · Rosettes ${save.rosettes.reduce((a, b) => a + b, 0)} · ${rankTitle(save.bestPurse)}`;
  $('howBtn').classList.toggle('new', !save.seenHowTo);
}
$('start').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); audio.sfx('click'); mode = 'solo'; show('hosts'); });
$('duelBtn').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); audio.sfx('click'); mode = 'duel'; show('hosts'); });
$('howBtn').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); audio.sfx('click'); show('howto'); });
// The quiet "Android app" link to the site's download page (app/): hidden inside the app, which serves these files
// from the WebView's asset host, and in the OpenGame workspace, which serves the game under /api/games/ without app/.
$('appLink').hidden = location.hostname === 'appassets.androidplatform.net' || /\/api\/games\//.test(location.pathname);

// hosts row
// A mouse picks a garden by hovering and sits with a click. A touch has no hover, so the first tap on a garden
// chooses it (its card, bank and house-rule switch come up) and a second tap on the chosen garden sits.
let tapChooses = false;
const hostCards = C.hosts.map((h, i) => {
  const el = document.createElement('div'); el.className = 'hcard'; el.style.left = [112, 296, 480, 664, 848][i] + 'px';
  el.tabIndex = 0; el.setAttribute('role', 'button');
  const select = () => { if (hostSel !== i) { hostSel = i; audio.sfx('hover'); renderHosts(); } };
  el.addEventListener('pointerdown', e => { tapChooses = e.pointerType === 'touch' && hostSel !== i; });
  el.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') select(); });
  el.addEventListener('focus', select);
  el.addEventListener('click', () => {
    audio.unlock();
    if (tapChooses) { tapChooses = false; select(); return; }
    hostSel = i; sit(i);
  });
  $('hostCards').appendChild(el); return el;
});
const houseRuleAt = i => !!save.houseRules[i];
function purseFor(side) { return mode === 'duel' ? save.duel[side] : side === 'a' ? save.purse : save.banks[hostSel]; }
function bailout() {
  const floor = C.hosts[0].min;
  let note = '';
  if (mode === 'solo' && save.purse < floor) { save.purse = C.startPurse; save.bailouts++; note = `Old Wren slips you a seed packet: ${coins(C.startPurse)}`; }
  if (mode === 'duel') for (const s of SIDES) if (save.duel[s] < floor) { save.duel[s] = C.startPurse; note = 'Empty purses refilled to ' + coins(C.startPurse); }
  C.hosts.forEach((h, i) => { if (save.banks[i] < h.min) save.banks[i] = h.bank; });
  persist(); return note;
}
function locked(i) {
  const h = C.hosts[i];
  if (mode === 'duel') return save.duel.a < h.min || save.duel.b < h.min ? `Both need ${coins(h.min)}` : '';
  return save.purse < Math.max(h.entry, h.min) ? `Needs a purse of ${coins(Math.max(h.entry, h.min))}` : '';
}
function renderHosts() {
  const note = bailout();
  $('hostsHead').textContent = mode === 'duel' ? 'Two players: choose a table' : 'Choose a garden';
  $('hostsPurse').textContent = mode === 'duel' ? `Left ${coins(save.duel.a)} · Right ${coins(save.duel.b)}` : note || `Purse ${coins(save.purse)}`;
  $('houseRule').checked = houseRuleAt(hostSel);
  setText($('houseRuleText'), `House rule at ${C.hosts[hostSel].garden}: one replant each`);
  C.hosts.forEach((h, i) => {
    const lock = locked(i), el = hostCards[i];
    el.className = 'hcard' + (i === hostSel ? ' sel' : '') + (lock ? ' locked' : '');
    el.setAttribute('aria-label', `${h.name}, ${h.garden}. Stakes ${h.min} to ${h.max}.${houseRuleAt(i) ? ' House rule: one replant each.' : ''}${lock ? ' Locked: ' + lock : ''}`);
    el.innerHTML = `${save.rosettes[i] ? `<span class="ros">✿ ${save.rosettes[i]}</span>` : ''}${houseRuleAt(i) ? '<span class="hr">House rule</span>' : ''}<h3>${h.name}</h3><p class="gd">${h.garden}</p>`
      + `<p class="lim">Stakes ${h.min}–${h.max}</p>` + (mode === 'solo' ? `<p class="bank">Bank ${coins(save.banks[i])}</p>` : '')
      + (lock ? `<p class="lock">🔒 ${lock}</p>` : `<p class="bio">${HOST_TEXT[i].bio}</p>`)
      // the chosen garden says how to sit down, so the second tap (or the click) is never a guess
      + (i === hostSel && !lock ? '<span class="sit"><span class="touch-only">Tap to sit</span><span class="key-only">Click to sit</span></span>' : '');
  });
}
$('houseRule').addEventListener('change', e => { save.houseRules[hostSel] = e.target.checked; persist(); audio.sfx('click'); renderHosts(); });

function sit(i) {
  if (locked(i)) { audio.sfx('acceptsReset'); return; }
  const ok = send({ type: 'sit', mode, host: i, purseA: purseFor('a'), purseB: purseFor('b'), houseRule: houseRuleAt(i) });
  if (!ok) { audio.sfx('acceptsReset'); return; }
  audio.sfx('click');
  resetRoundVisuals();
  for (const s of SIDES) newSecret(s);
  show('table');
  say(pick(HOST_TEXT[i].greeting), 2.6, mode === 'solo' ? 'b' : null);
}
function leaveTable() {
  if (!['stake', 'confirm', 'settled', 'closed'].includes(V.stage)) return; // never mid-round once coins are in the pot
  if (V.stage === 'confirm') send({ type: 'decline', side: 'a' });
  audio.sfx('click'); show('hosts');
}
function resetRoundVisuals() {
  openedAt = { a: [], b: [] }; plantedAt = { a: [], b: [] }; wilt = { a: null, b: null }; liveRank = { a: -1, b: -1 }; mood = { a: 'idle', b: 'idle' };
  resultAt = 0; shownFingerprint = null; hoverHit = null; $('resultPanel').classList.remove('on'); hideTease();
  renderer.clearCoins();
}

// ---------- table: stake panel ----------
const cols = Object.fromEntries(SIDES.map(s => [s, document.querySelector(`.col[data-side="${s}"]`)]));
const stepFor = () => C.hosts[V.host].min;
function bumpStake(side, dir) {
  if (!human(side)) return;
  const h = C.hosts[V.host], max = Math.min(h.max, V.purse[side]);
  const amount = clamp(V.stake[side] + dir * stepFor(), h.min, max);
  if (amount === V.stake[side]) { audio.sfx('acceptsReset'); return; }
  if (send({ type: 'stake', side, amount })) audio.sfx(dir > 0 ? 'stakeUp' : 'stakeDown');
}
// Secrets are whole numbers 0..4294967295 (the shape shared with The Sand Circle); the client offers a random one and accepts a typed one.
const SECRET_RE = /^\d{1,10}$/;
const secretBad = { a: false, b: false };
function newSecret(side) { secretBad[side] = false; cols[side].querySelector('input').value = String(rnd32()); }
function secretOf(side) {
  const inp = cols[side].querySelector('input'), v = inp.value.trim();
  if (!SECRET_RE.test(v) || Number(v) > 4294967295) newSecret(side);
  return Number(inp.value.trim());
}
function accept(side) {
  if (!human(side)) return;
  if (V.stage === 'confirm') {
    const inp = cols[side].querySelector('input');
    inp.blur(); // restores the field's number when emptied
    const v = inp.value.trim();
    if (v && (!SECRET_RE.test(v) || Number(v) > 4294967295)) {
      secretBad[side] = true; audio.sfx('acceptsReset');
      setText(cols[side].querySelector('.keyhint'), 'Enter a whole number from 0 to 4294967295');
      return;
    }
    secretBad[side] = false; secretOf(side); // an empty field gets a random secret so the round never stalls
  }
  if (send({ type: 'accept', side })) audio.sfx('accept', { level: V.stage === 'confirm' || V.stage === 'secrets' ? 2 : 1 });
}
function decline(side) { if (send({ type: 'decline', side })) audio.sfx('acceptsReset'); }
for (const s of SIDES) {
  const col = cols[s];
  col.querySelector('.minus').addEventListener('click', e => { e.currentTarget.blur(); bumpStake(s, -1); });
  col.querySelector('.plus').addEventListener('click', e => { e.currentTarget.blur(); bumpStake(s, 1); });
  col.querySelector('.accept').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); accept(s); });
  col.querySelector('.dice').addEventListener('click', e => { e.currentTarget.blur(); newSecret(s); audio.sfx('click'); });
  // The field arrives full (ten digits is the limit). Focusing it sets the number aside as the placeholder, so the
  // first digit typed starts a new one; left empty, the number comes back.
  const field = col.querySelector('input');
  field.addEventListener('focus', () => { field.placeholder = field.value; field.value = ''; });
  field.addEventListener('blur', () => { if (!field.value.trim()) field.value = field.placeholder; field.placeholder = ''; });
  field.addEventListener('input', () => { secretBad[s] = false; });
}
$('declineBtn').addEventListener('click', e => { e.currentTarget.blur(); decline('a'); });
$('leaveStake').addEventListener('click', e => { e.currentTarget.blur(); leaveTable(); });

function renderStake() {
  const p = $('stakePanel'), st = V.stage, h = C.hosts[V.host];
  const on = st === 'stake' || st === 'confirm' || st === 'secrets';
  p.classList.toggle('on', on); if (!on) return;
  p.classList.toggle('confirm', st !== 'stake');
  setText($('stakeHead'), st === 'stake' ? `${h.garden} — stakes` : st === 'confirm' ? 'Are you sure?' : 'Sealing secrets…');
  setText($('stakeSub'), st === 'stake' ? `Table limits ${h.min}–${h.max}. Both sides accept, then accept again.`
    : st === 'confirm' ? 'Second accept locks the stakes into the pot. Your secret number seeds the dice.' : 'Both secrets go into the seed. The fingerprint is pinned before planting.');
  for (const s of SIDES) {
    const col = cols[s], mine = human(s);
    setText(col.querySelector('.who'), sideName(s));
    setText(col.querySelector('.val'), String(V.stake[s]));
    setText(col.querySelector('.purse'), s === 'b' && mode === 'solo' ? `Bank ${coins(V.purse.b)} · matches you` : `Purse ${coins(V.purse[s])}`);
    col.querySelector('.minus').style.visibility = mine && st !== 'secrets' ? 'visible' : 'hidden';
    col.querySelector('.plus').style.visibility = mine && st !== 'secrets' ? 'visible' : 'hidden';
    col.querySelector('.l1').classList.toggle('on', !!V.accept1[s]);
    col.querySelector('.l2').classList.toggle('on', !!V.accept2[s]);
    const done = st === 'stake' ? V.accept1[s] : st === 'confirm' ? V.accept2[s] : true;
    const btn = col.querySelector('.accept');
    btn.style.visibility = mine ? 'visible' : 'hidden';
    btn.disabled = !!done; btn.classList.toggle('done', !!done);
    setText(btn, done ? (st === 'stake' ? 'Accepted' : 'Locked in') : st === 'stake' ? 'Accept' : 'Accept again');
    col.querySelector('.secret').style.display = mine ? '' : 'none';
    const field = col.querySelector('input');
    field.disabled = st !== 'confirm' || !!done; // a locked-in secret cannot be edited before the rival's final accept
    col.querySelector('.dice').disabled = field.disabled; // the dice button must not overwrite a locked-in secret either
    if (field.disabled && document.activeElement === field) field.blur(); // a disabled field would keep the focus and never restore its number
    const tapHint = st === 'stake' ? 'Tap − / + to stake, then Accept' : 'Keep the number or type your own';
    setText(col.querySelector('.keyhint'), st === 'confirm' && secretBad[s] ? 'Enter a whole number from 0 to 4294967295' : mode === 'solo' ? (mine ? (touchMode ? tapHint : st === 'stake' ? '↑ ↓ stake · Enter accept' : 'Enter accept · Esc change stakes') : st === 'stake' ? (done ? 'Accepted.' : 'Waiting for you…') : done ? 'Locked in. Seals a secret of its own.' : 'Waiting for you…')
      : touchMode ? tapHint : s === 'a' ? 'A / D stake · W accept · S back' : '← / → stake · ↑ accept · ↓ back');
  }
  setText($('potVal'), coins(V.stake.a + V.stake.b));
  setText($('stakeRule'), V.houseRule ? 'House rule: one replant each, once both beds are full.'
    : 'No house rule here: five seeds, five blooms.');
  // first-round coach: the three steps to the first seed, until a round has been played through
  const coach = $('coach'), step = st === 'stake' ? 0 : st === 'confirm' ? 1 : 2;
  coach.style.display = save.coached ? 'none' : '';
  if (!save.coached) coach.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('now', i === step); li.classList.toggle('done', i < step); });
}

// ---------- table: planting, live hands, replant ----------
// A press during the rival's breath is buffered briefly, so a quick player never loses an input.
const PLANT_BUFFER_S = 0.9, plantQueue = { a: 0, b: 0 };
function plant(side) {
  if (!human(side)) return;
  if (!send({ type: 'plant', side }) && V.stage === 'planting') plantQueue[side] = time + PLANT_BUFFER_S;
}
function drainPlantQueue() {
  for (const s of SIDES) if (plantQueue[s]) {
    if (time > plantQueue[s] || V.stage !== 'planting') plantQueue[s] = 0;
    else if (send({ type: 'plant', side: s })) plantQueue[s] = 0;
  }
}
$('plantA').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); plant('a'); });
$('plantB').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); plant('b'); });
function replant(slot) {
  const side = V.replantTurn; if (!side || !human(side)) return;
  if (send({ type: 'replant', side, slot })) audio.sfx(slot < 0 ? 'click' : 'plant');
}
$('keepBtn').addEventListener('click', e => { e.currentTarget.blur(); replant(-1); });
$('ticket').addEventListener('click', e => { e.currentTarget.blur(); if (V.fingerprint) { audio.sfx('click'); show('verify'); } });

function slotAt(pt) {
  for (const side of SIDES) for (let i = 0; i < 5; i++)
    if (Math.abs(pt.x - SLOT_X[i]) < 44 && pt.y > BED_Y[side] - 150 && pt.y < BED_Y[side] + 22) return { side, slot: i };
  return null;
}
// Hovering your own bed shows where the seed (or the replant) will go.
$('s-table').addEventListener('pointermove', e => {
  hoverHit = e.target === $('s-table') ? slotAt(toStage(e)) : null;
  const sc = hoverPicks();
  $('s-table').style.cursor = sc.plant || sc.replant ? 'pointer' : '';
});
$('s-table').addEventListener('pointerleave', () => { hoverHit = null; $('s-table').style.cursor = ''; });
function hoverPicks() {
  const h = hoverHit;
  if (!h || V.pending) return { plant: null, replant: null };
  return {
    plant: V.stage === 'planting' && h.side === V.turn && human(h.side) ? { side: h.side, slot: V.beds[h.side].indexOf(null) } : null,
    replant: V.stage === 'replant' && h.side === V.replantTurn && human(h.side) ? h : null,
  };
}
$('s-table').addEventListener('pointerdown', e => {
  if (e.target !== $('s-table')) return;
  audio.unlock();
  const hit = slotAt(toStage(e)); if (!hit) return;
  if (V.stage === 'replant' && hit.side === V.replantTurn) replant(hit.slot);
  else if (V.stage === 'planting' && hit.side === V.turn) plant(hit.side);
});

function renderLive() {
  const planting = V.stage === 'planting' || V.stage === 'replant' || V.stage === 'settled';
  for (const s of SIDES) {
    const up = s === 'a' ? 'A' : 'B', live = $('live' + up), btn = $('plant' + up), timer = $('timer' + up), tag = $('tag' + up);
    setText(tag, mode === 'solo' && s === 'b' ? `${C.hosts[V.host].name}` : sideName(s));
    tag.classList.toggle('turn', V.stage === 'planting' && V.turn === s || V.stage === 'replant' && V.replantTurn === s);
    live.style.display = planting ? '' : 'none';
    const hand = V.stage === 'settled' && V.hands?.[s] ? V.hands[s] : V.live?.[s];
    const filled = V.beds[s].filter(c => c != null).length;
    const html = `${sideName(s)} · ${filled}/5<b>${filled ? handLabel(hand) : 'Bare soil'}</b>`;
    if (live._h !== html) { live._h = html; live.innerHTML = html; }
    const myTurn = V.stage === 'planting' && V.turn === s && !V.pending;
    const showBtn = human(s) && V.stage === 'planting';
    btn.style.display = showBtn ? '' : 'none';
    btn.disabled = !myTurn; btn.classList.toggle('go', myTurn);
    setText(btn, myTurn ? (touchMode ? 'Plant' : mode === 'solo' ? 'Plant (Space)' : s === 'a' ? 'Plant (W)' : 'Plant (↑)') : V.pending?.side === s ? 'Sprouting…' : 'Wait…');
    const timed = human(s) && ((V.stage === 'planting' && myTurn) || (V.stage === 'replant' && V.replantTurn === s && !V.pending));
    timer.style.display = timed ? '' : 'none';
    if (timed) timer.firstChild.style.width = `${clamp(100 - ((V.tick + logicFrac - V.turnSince) / C.turnTicks) * 100, 0, 100)}%`;
  }
  const t = $('ticket'); const showT = !!V.fingerprint && planting;
  t.style.display = showT ? '' : 'none';
  if (showT) setText(t, V.stage === 'settled' ? `Seed revealed — ${touchMode ? 'tap' : 'click'} to verify · ${V.fingerprint.slice(0, 24)}…` : `Fingerprint SHA-256 ${V.fingerprint}`);
  const rb = $('replantBar'), rOn = V.stage === 'replant' && !V.pending && human(V.replantTurn);
  rb.classList.toggle('on', rOn);
  // Keep Right's replant timer clear of the replant prompt panel, however many lines it wraps to.
  $('timerB').style.top = (rOn && V.replantTurn === 'b') ? (rb.offsetTop + rb.offsetHeight + 8) + 'px' : '';
  if (rOn) setText($('replantText'), `${mode === 'duel' ? sideName(V.replantTurn) + ': ' : ''}House rule — ${touchMode ? 'tap a bloom' : 'click a bloom (or 1–5)'} to dig it up and replant, or keep.`);
}

// After a settle the HUD keeps the pre-payout purses until the flying tokens arrive, then bumps.
let hudHold = null;
function renderHud() {
  const h = C.hosts[V.host];
  if (hudHold && time >= hudHold.until) {
    for (const s of SIDES) if (hudHold[s] !== V.purse[s]) { const el = $(s === 'a' ? 'hudA' : 'hudB'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    hudHold = null;
  }
  const purse = hudHold || V.purse, pot = hudHold ? hudHold.pot : V.pot;
  setText($('hudA'), mode === 'duel' ? `Left ${coins(purse.a)}` : `Purse ${coins(purse.a)}`);
  setText($('hudB'), mode === 'duel' ? `Right ${coins(purse.b)}` : `Bank ${coins(purse.b)}`);
  const streak = save.streak > 0 ? `Win streak ${save.streak}` : save.streak < 0 ? `Cold streak ${-save.streak}` : 'No streak';
  setText($('hudMid'), `${h.garden} · Round ${V.roundNo}${pot ? ' · Pot ' + coins(pot) : ''}${mode === 'solo' ? ' · ' + streak : ''}${V.houseRule ? ' · House rule' : ''}`);
}

// ---------- call-outs ----------
let calloutTimer = 0;
function callout(text, side, big = false) {
  const el = $('callout'); el.textContent = text;
  el.style.top = (side === 'b' ? 52 : side === 'a' ? 330 : 200) + 'px';
  el.classList.remove('show', 'big'); void el.offsetWidth; el.classList.add('show'); if (big) el.classList.add('big');
  clearTimeout(calloutTimer); calloutTimer = setTimeout(() => el.classList.remove('show', 'big'), 1600);
}
function say(text, seconds, side) {
  const el = $('tease'); el.textContent = text; el.style.top = '262px';
  el.classList.add('on'); teaseUntil = time + seconds;
}
function hideTease() { $('tease').classList.remove('on'); teaseUntil = 0; }
// Screen-reader line: stage changes, each bloom, frost and the result are read out politely.
function announce(text) { $('status').textContent = text; }

// ---------- events from the rules ----------
function onEvent(e, before) {
  const side = e.side;
  switch (e.kind) {
    case 'stake': break;
    case 'acceptsReset': audio.sfx('acceptsReset'); break;
    case 'accept': if (!human(side)) audio.sfx('accept', { level: e.level }); break;
    case 'confirm': audio.sfx('confirm'); announce('Both sides accepted. Accept again to lock the stakes in.'); break;
    case 'committed': {
      const fly = renderer.stakeIn(V.pot, C.hosts[V.host].min);
      audio.sfx('coin', { count: fly.first ? fly.n : 6, delay: fly.first, gap: fly.gap });
      if (mode === 'solo') { save.purse = V.purse.a; save.banks[V.host] = V.purse.b; } else { save.duel.a = V.purse.a; save.duel.b = V.purse.b; }
      persist();
      for (const s of SIDES) if (human(s)) send({ type: 'secret', side: s, value: secretOf(s) });
      break;
    }
    case 'secret': audio.sfx('seal'); break;
    case 'fingerprint': shownFingerprint = e.fingerprint; audio.sfx('seal'); say('Fingerprint pinned. Plant when ready.', 2.2); announce('Stakes locked and fingerprint pinned. Planting begins.'); break;
    case 'turn': audio.sfx('turn'); break;
    case 'plant': {
      plantedAt[side][e.slot] = time;
      audio.sfx('plant'); audio.sfx('sprout', { seconds: (e.sproutTicks ?? (e.openTick - e.tick)) / L.meta.tickRate, slot: e.slot });
      const p = bloomPoint(side, e.slot); renderer.burst(p.x, BED_Y[side] - 4, '#7a4a2a', 6);
      if (e.auto) say(pick(WIND_LINES), 2.4, side);
      else if (e.seedKind === 'replant') say(`${sideName(side)} digs up slot ${e.slot + 1} and sows again…`, 2.4, side);
      else if (e.slot >= 3 && TEASES[e.slot]) say(pick(TEASES[e.slot]), 2.6, side);
      break;
    }
    case 'bloom': {
      hideTease();
      openedAt[side][e.slot] = time;
      const p = bloomPoint(side, e.slot); renderer.burst(p.x, p.y, C.colours[e.colour].hex, 14);
      audio.sfx('bloom', { colour: e.colour, slot: e.slot });
      announce(`${sideName(side)}: ${colourName(e.colour)} in slot ${e.slot + 1}. ${e.hand?.name ?? ''}.`);
      const r = e.hand?.rank ?? 0, full = V.beds[side].every(c => c != null);
      if (r > liveRank[side] && r >= 1 || full) {
        callout(`${e.hand.name}!`, side, r >= 4);
        audio.sfx(r >= 5 ? 'jackpot' : 'callout', { rank: r });
        if (r >= 5) renderer.shake(10);
        if (full && human(side) && r >= 1) say(pick(CALLOUTS[r]), 2, side);
        setMood(side, r >= 2 ? 'pleased' : 'idle');
      }
      liveRank[side] = r;
      break;
    }
    case 'frost': {
      const prev = before?.beds?.[side] ?? [];
      wilt[side] = { colours: prev.slice(), until: time + 1.6, at: time };
      openedAt[side] = []; liveRank[side] = -1;
      renderer.frost(side); renderer.shake(12); audio.sfx('frost');
      callout('FROST!', side, true); say(pick(FROST_LINES), 2.6, side); setMood(side, 'cross'); announce(`Frost! ${sideName(side)} must replant the whole bed.`);
      if (human(side)) { save.frosts++; persist(); }
      break;
    }
    case 'replantTurn': audio.sfx('turn'); if (human(side)) announce('House rule: choose a bloom to dig up and replant, 1 to 5, or K to keep.'); break;
    case 'keep': say(`${sideName(side)} keeps the bed.`, 1.6, side); break;
    case 'settle': settle(e); break;
    case 'hostBroken': audio.sfx('hostBroken'); break;
    case 'closed': audio.sfx('closed'); resultAt = time + 0.2; break;
    case 'round': break;
  }
}
function setMood(side, m) { mood[side] = m; moodUntil = time + 2.2; }

function settle(e) {
  const w = e.winner;
  if (w === 'tie') audio.sfx('tie'); else if (w === 'a' || mode === 'duel') audio.sfx('win'); else audio.sfx('lose');
  if (w !== 'tie') { mood[w] = 'pleased'; mood[other(w)] = 'cross'; moodUntil = time + 99; }
  const topRank = Math.max(V.hands.a.rank, V.hands.b.rank);
  if ((w === 'a' || mode === 'duel' && w !== 'tie') && topRank >= 3) renderer.confetti();
  // the pot is dealt off the lawn pile to the winner's purse chip; the clinks land with the tokens and the
  // HUD purse counts up as the last one arrives
  const fly = renderer.payout(w, e.pot, C.hosts[V.host].min);
  if (w !== 'tie') audio.sfx('coin', { count: fly.first ? fly.n : 10, delay: fly.first, gap: fly.gap });
  hudHold = fly.first ? { until: time + fly.first + fly.gap * (fly.n - 1), a: V.purse.a - V.payout.a, b: V.purse.b - V.payout.b } : null;
  announce(`${w === 'tie' ? 'Even beds, stakes returned' : `${sideName(w)} ${sideName(w) === 'You' ? 'take' : 'takes'} the pot`}. ${sideName('a')}: ${V.hands.a.name}. ${sideName('b')}: ${V.hands.b.name}.`);
  save.coached = true;
  // persistence & streaks
  if (mode === 'solo') {
    save.purse = V.purse.a; save.banks[V.host] = V.purse.b; save.rounds++;
    if (w === 'a') { save.wins++; save.streak = save.streak > 0 ? save.streak + 1 : 1; }
    else if (w === 'b') { save.losses++; save.streak = save.streak < 0 ? save.streak - 1 : -1; }
    else save.ties++;
    save.bestStreak = Math.max(save.bestStreak, save.streak);
    save.bestPurse = Math.max(save.bestPurse, save.purse);
    save.bestHand = Math.max(save.bestHand, V.hands.a.rank);
    if (V.hostBroken) save.rosettes[V.host]++;
  } else { save.duel.a = V.purse.a; save.duel.b = V.purse.b; }
  persist();
  resultAt = time + 1.5;
}

function renderResult() {
  const p = $('resultPanel'), on = (V.stage === 'settled' || V.stage === 'closed') && resultAt && time >= resultAt;
  if (p.classList.contains('on') === !!on) return;
  p.classList.toggle('on', !!on); if (!on) return;
  const h = C.hosts[V.host], ht = HOST_TEXT[V.host];
  p.classList.remove('win', 'lose');
  if (V.stage === 'closed') {
    $('resTitle').textContent = 'Table closed'; $('resHands').textContent = pick(CLOSED_LINES); $('resCoins').textContent = 'No coins changed hands.';
    $('resStreak').textContent = ''; $('verifyBtn').style.display = 'none'; $('nextBtn').textContent = 'Sit again'; $('nextBtn').disabled = false; return;
  }
  const w = V.winner, ha = V.hands.a, hb = V.hands.b;
  $('verifyBtn').style.display = '';
  // Different hands: say which beat which, so a first round explains itself. Same hand but a winner: name the
  // colour that decided it, so the tie-break never looks like a mistake.
  let hands = `${sideName('a')}: <b>${handLabel(ha)}</b> · ${sideName('b')}: <b>${handLabel(hb)}</b>`;
  if (w !== 'tie' && ha.rank === hb.rank) {
    const i = ha.key.findIndex((v, j) => j > 0 && v !== hb.key[j]), wk = V.hands[w].key[i], lk = V.hands[other(w)].key[i];
    hands += `<br>Same hand — ${whose(w)} ${colourName(wk)} beats ${whose(other(w))} ${colourName(lk)}.`;
  } else if (w !== 'tie') hands = `${whose(w, true)} <b>${handLabel(V.hands[w])}</b> beats ${whose(other(w))} <b>${handLabel(V.hands[other(w)])}</b>`;
  if (mode === 'solo') {
    p.classList.add(w === 'a' ? 'win' : w === 'b' ? 'lose' : 'tie');
    $('resTitle').textContent = w === 'a' ? 'You take the pot!' : w === 'b' ? `${h.name} takes the pot` : 'Even beds';
    const quip = w === 'a' ? pick(ht.loseLine) : w === 'b' ? pick(ht.winLine) : pick(ht.tieLine);
    $('resHands').innerHTML = `${hands}<br><i>“${V.hostBroken ? ht.broken : quip}”</i>`;
    const delta = V.payout.a - V.stake.a;
    $('resCoins').textContent = w === 'tie' ? 'Stakes returned' : delta >= 0 ? `+${coins(delta)}` : `−${coins(-delta)}`;
    const st = save.streak > 0 ? `Win streak ${save.streak}` : save.streak < 0 ? `Cold streak ${-save.streak}` : 'Streak level';
    $('resStreak').textContent = `${st} · Best ${save.bestStreak} · Purse ${coins(save.purse)} · ${rankTitle(save.purse)}${V.hostBroken ? ' · Rosette won!' : ''}`;
  } else {
    p.classList.add(w === 'tie' ? 'tie' : 'win');
    $('resTitle').textContent = w === 'tie' ? 'Even beds' : `${sideName(w)} takes the pot!`;
    $('resHands').innerHTML = hands;
    $('resCoins').textContent = w === 'tie' ? 'Stakes returned' : `${sideName(w)} +${coins(V.payout[w] - V.stake[w])}`;
    $('resStreak').textContent = `Left ${coins(V.purse.a)} · Right ${coins(V.purse.b)}`;
  }
  const canNext = can({ type: 'next' });
  $('nextBtn').textContent = canNext ? 'Next Round' : 'Back to Gardens'; $('nextBtn').disabled = false;
}
function nextRound() {
  if (V.stage === 'closed') { sit(V.host); return; }
  if (V.stage !== 'settled' || !resultAt || time < resultAt + 0.4) return; // the result card must be on screen before a new round
  if (send({ type: 'next' })) { audio.sfx('click'); resetRoundVisuals(); for (const s of SIDES) newSecret(s); }
  else { audio.sfx('click'); show('hosts'); }
}
$('nextBtn').addEventListener('click', e => { e.currentTarget.blur(); nextRound(); });
$('leaveBtn').addEventListener('click', e => { e.currentTarget.blur(); leaveTable(); });
$('verifyBtn').addEventListener('click', e => { e.currentTarget.blur(); audio.sfx('click'); show('verify'); });

// ---------- verify screen ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function runVerify() {
  const settled = V.stage === 'settled';
  $('vAlgo').textContent = `Hash: ${C.hashName}. Dice: ${C.prngName} pseudo-random generator, keyed only by ${C.prngKeyFormat}. Seed = ${C.seedFormat}.`;
  const facts = [];
  const fp = V.fingerprint;
  // Nothing to replay until the seed is out: the roll log and Replay Again wait for the end of the round.
  $('vLog').style.display = $('vRun').style.display = settled ? '' : 'none';
  if (!settled) {
    facts.push(['Fingerprint', fp || 'not pinned yet'], ['Seed', 'sealed until the round ends']);
    $('vFacts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
    $('vLog').innerHTML = ''; const vd = $('vVerdict'); vd.className = 'verdict'; vd.textContent = 'Finish the round to reveal the seed and replay it.'; return;
  }
  const recomputed = L.sha256hex(V.seed);
  // The pin only counts as checked when this screen actually showed it before planting.
  const pinSeen = typeof shownFingerprint === 'string', fpOk = recomputed === fp && (!pinSeen || shownFingerprint === fp);
  facts.push([`${whose('a', true)} secret`, V.secrets.a], [`${whose('b', true)} secret`, V.secrets.b], ['Seed', V.seed],
    ['Fingerprint shown', pinSeen ? shownFingerprint : 'not seen on this screen'], ['SHA-256(seed) now', `${recomputed} ${!fpOk ? '✗ MISMATCH' : pinSeen ? '✓ match' : '(no pin to compare)'}`],
    ['Planting order', `${sideName(V.first)} first${V.houseRule ? ' · house rule on' : ''}${V.decisions.length ? ' · choices ' + V.decisions.map(d => `${sideName(d.side)}:${d.slot < 0 ? 'keep' : 'slot ' + (d.slot + 1)}`).join(', ') : ''}`]);
  $('vFacts').innerHTML = facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const rows = V.rolls.map(r => `<tr><td>${r.i + 1}</td><td>${esc(sideName(r.side))}</td><td>${r.slot + 1}${r.kind === 'replant' ? ' (replant)' : ''}</td><td>${r.u1}</td><td>${r.u2 ?? '—'}</td><td>${r.frost ? '<b>FROST</b>' : `<span class="sw" style="background:${C.colours[r.colour].hex}"></span>${colourName(r.colour)}`}</td></tr>`).join('');
  $('vLog').innerHTML = `<table><tr><th>#</th><th>Side</th><th>Slot</th><th>Draw 1 (frost if &lt; ${Math.floor(C.frost.chance * 4294967296)})</th><th>Draw 2 (×7 ÷ 2³²)</th><th>Bloom</th></tr>${rows}</table>`;
  const rep = L.replayRound({ seed: V.seed, first: V.first, houseRule: V.houseRule, decisions: V.decisions });
  const same = JSON.stringify(rep.rolls) === JSON.stringify(V.rolls) && JSON.stringify(rep.beds) === JSON.stringify(V.beds)
    && JSON.stringify(rep.hands.a.key) === JSON.stringify(V.hands.a.key) && JSON.stringify(rep.hands.b.key) === JSON.stringify(V.hands.b.key)
    && rep.winner === V.winner && rep.fingerprint === fp;
  const vd = $('vVerdict');
  vd.className = 'verdict ' + (same && fpOk ? (pinSeen ? 'ok' : '') : 'bad');
  const res = V.winner === 'tie' ? 'even beds' : mode === 'solo' && V.winner === 'a' ? 'you win' : `${sideName(V.winner)} wins`;
  vd.textContent = !(same && fpOk) ? '✗ Replay does not match this round.'
    : pinSeen ? `✓ Replayed from the seed: all ${rep.rolls.length} rolls, both beds and the result (${res}) match.`
    : `Replay matches the seed (${res}), but the pinned fingerprint was not seen here, so the pin itself is unchecked.`;
  audio.sfx(same && fpOk ? 'verifyOk' : 'verifyFail');
}
$('vRun').addEventListener('click', e => { e.currentTarget.blur(); runVerify(); });

// ---------- how to play: odds table computed from the real ranking ----------
(function buildOdds() {
  const counts = Array(7).fill(0), bed = [0, 0, 0, 0, 0];
  for (let n = 0; n < 16807; n++) { let x = n; for (let i = 0; i < 5; i++) { bed[i] = x % 7; x = Math.floor(x / 7); } counts[L.rankHand(bed).rank]++; }
  $('oddsTable').innerHTML = '<tr><th>Hand</th><th>Example</th><th>Chance</th></tr>' + [6, 5, 4, 3, 2, 1, 0].map(r =>
    `<tr><td><b>${C.hands[r]}</b></td><td>${['5 different', '2 + 1 + 1 + 1', '2 + 2 + 1', '3 + 1 + 1', '3 + 2', '4 + 1', '5 of one'][r]}</td><td>${(counts[r] / 168.07).toFixed(2)}%</td></tr>`).join('');
  $('howKeys').innerHTML = '<span class="key-only">Solo: ↑/↓ stake · Enter accept / next round · Space plant · 1–5 replant, K keep · V verify.<br>Two players: Left A/D stake, W accept/plant, S back · Right ←/→ stake, ↑ accept/plant, ↓ back · 1–5 / K for whoever is replanting. Mouse works for all. M toggles sound.</span>'
    + '<span class="touch-only">Touch: tap a garden to choose it and again to sit. Tap − / + and Accept for stakes, Plant or your own bed to sow, a bloom to replant it, and the fingerprint ticket or Verify to check a round. Two players share the screen, one side each. ♪ toggles sound.</span>';
})();

// ---------- keyboard ----------
const HOLD_OK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD']);
addEventListener('keydown', e => {
  if (e.repeat && !HOLD_OK.has(e.code)) return;
  const box = e.target && e.target.tagName === 'INPUT' && e.target.type === 'checkbox';
  if (box && e.code === 'Space') return; // a focused house-rule switch toggles natively on Space
  const typing = e.target && e.target.tagName === 'INPUT' && !box;
  if (typing && e.code !== 'Enter' && e.code !== 'Escape') return;
  if (!typing) setTouchMode(false);
  // a focused button (Tab navigation) takes Enter / Space natively
  if ((e.code === 'Enter' || e.code === 'Space') && e.target && e.target.tagName === 'BUTTON') return;
  audio.unlock();
  if (e.code === 'KeyM' && !typing) { toggleMute(); return; }
  const k = e.code; let used = true;
  if (screen === 'title') {
    if (k === 'Enter' || k === 'Space') $('start').click(); else if (k === 'Digit2') $('duelBtn').click(); else if (k === 'KeyH') $('howBtn').click(); else used = false;
  } else if (screen === 'hosts') {
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      hostSel = (hostSel + (k === 'ArrowLeft' ? 4 : 1)) % 5; audio.sfx('hover'); renderHosts();
      if (document.activeElement && document.activeElement.classList.contains('hcard')) hostCards[hostSel].focus();
    }
    else if (k === 'Enter' || k === 'Space') sit(hostSel);
    else if (k === 'KeyR') { $('houseRule').checked = !$('houseRule').checked; $('houseRule').dispatchEvent(new Event('change')); }
    else if (k === 'Escape') back(); else used = false;
  } else if (screen === 'verify' || screen === 'howto') {
    if (k === 'Escape' || k === 'Enter' || k === 'KeyV' || k === 'Space') back(); else used = false;
  } else if (screen === 'table') used = tableKey(k);
  else used = false;
  if (used) { e.preventDefault(); if (typing) e.target.blur(); }
});
function tableKey(k) {
  const st = V.stage;
  if (st === 'settled' || st === 'closed') {
    if (k === 'KeyV' && st === 'settled') { audio.sfx('click'); show('verify'); return true; }
    // Space is the planting key, so it never starts a round or accepts a stake: mashing it cannot commit coins.
    if (k === 'Enter' || k === 'KeyN') { nextRound(); return true; }
    if (k === 'Escape') { leaveTable(); return true; }
    return false;
  }
  if (st === 'replant' && V.replantTurn && human(V.replantTurn)) {
    const d = /^Digit([1-5])$/.exec(k); if (d) { replant(+d[1] - 1); return true; }
    if (k === 'KeyK' || k === 'Enter') { replant(-1); return true; }
  }
  if (mode === 'solo') {
    if (st === 'stake' || st === 'confirm') {
      if (k === 'ArrowUp' || k === 'ArrowRight') bumpStake('a', 1);
      else if (k === 'ArrowDown' || k === 'ArrowLeft') bumpStake('a', -1);
      else if (k === 'Enter') accept('a');
      else if (k === 'Escape' || k === 'Backspace') { if (st === 'confirm') decline('a'); else leaveTable(); }
      else return false;
      return true;
    }
    if (st === 'planting' && (k === 'Space' || k === 'Enter')) { plant('a'); return true; }
    if (k === 'KeyV' && V.fingerprint) { show('verify'); return true; }
    return false;
  }
  const map = { KeyA: ['a', -1], KeyD: ['a', 1], KeyW: ['a', 'go'], KeyS: ['a', 'back'], ArrowLeft: ['b', -1], ArrowRight: ['b', 1], ArrowUp: ['b', 'go'], ArrowDown: ['b', 'back'] };
  const m = map[k];
  if (!m) { if (k === 'Escape' && st === 'stake') { leaveTable(); return true; } return false; }
  const [side, act] = m;
  if (st === 'stake' || st === 'confirm') { if (act === 'go') accept(side); else if (act === 'back') { if (st === 'confirm') decline(side); else leaveTable(); } else bumpStake(side, act); return true; }
  if (st === 'planting' && act === 'go') { plant(side); return true; }
  return false;
}
function toggleMute() { save.muted = !save.muted; audio.setMuted(save.muted); persist(); $('mute').classList.toggle('off', save.muted); $('mute').setAttribute('aria-pressed', String(!save.muted)); }
$('mute').addEventListener('click', e => { e.currentTarget.blur(); audio.unlock(); toggleMute(); });
$('mute').classList.toggle('off', !!save.muted);
$('mute').setAttribute('aria-pressed', String(!save.muted));
addEventListener('blur', () => {});

// ---------- scene for the renderer ----------
function slotView(side, i) {
  const w = wilt[side];
  if (w && time < w.until && w.colours[i] != null && V.beds[side][i] == null) return { kind: 'wilt', colour: w.colours[i], age: time - w.at };
  const c = V.beds[side][i];
  if (c != null) return { kind: 'bloom', colour: c, age: time - (openedAt[side][i] ?? -10) };
  const p = V.pending;
  if (p && p.side === side && p.slot === i) return { kind: 'seed', progress: clamp((V.tick + logicFrac - p.plantTick) / Math.max(1, p.openTick - p.plantTick), 0, 1), replant: p.kind === 'replant', age: time - (plantedAt[side][i] ?? -10) };
  return null;
}
function highlightFor(side) {
  const h = V.stage === 'settled' ? V.hands?.[side] : V.live?.[side];
  const set = new Set((h?.groups || []).filter(([, n]) => n >= 2).map(([c]) => c));
  return V.beds[side].map(c => c != null && set.has(c));
}
function scene() {
  const atTable = screen === 'table' || screen === 'verify';
  const p = V.pending, tension = atTable && p && (p.slot >= 3 || p.kind === 'replant') ? 0.45 + 0.55 * clamp((V.tick + logicFrac - p.plantTick) / Math.max(1, p.openTick - p.plantTick), 0, 1) : 0;
  if (time > moodUntil && V.stage !== 'settled') mood = { a: 'idle', b: 'idle' };
  const picks = screen === 'table' ? hoverPicks() : { plant: null, replant: null };
  return {
    screen: screen === 'loading' ? 'title' : screen, time, colours: C.colours, host: atTable ? V.host : hostSel,
    hosts: { selected: hostSel, locked: C.hosts.map((_, i) => !!locked(i)), cleared: save.rosettes.map(n => n > 0) },
    mode, beds: { a: [0, 1, 2, 3, 4].map(i => slotView('a', i)), b: [0, 1, 2, 3, 4].map(i => slotView('b', i)) },
    turn: V.stage === 'planting' ? V.turn : V.stage === 'replant' ? V.replantTurn : null, tension, mood,
    highlight: { a: highlightFor('a'), b: highlightFor('b') }, replantPick: picks.replant, plantPick: picks.plant,
    pot: atTable ? V.pot : 0, potMin: C.hosts[V.host].min, calm: calm(),
  };
}

// ---------- main loop: fixed 60 Hz step, logic at meta.tickRate ----------
const STEP = 1000 / 60, LOGIC_MS = 1000 / L.meta.tickRate;
let acc = 0, logicAcc = 0, last = performance.now(), frames = 0, fps = 0, fpsT = last, loadT = 0;
let lastTension = -1;
function frame(now) {
  requestAnimationFrame(frame); // scheduled first, so one thrown frame (reported below) never freezes the table
  govern(now - last);
  const dt = Math.min(100, now - last); last = now; frames++; if (now - fpsT >= 1000) { fps = frames; frames = 0; fpsT = now; }
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP; time += STEP / 1000;
    if (screen === 'loading') { loadT += STEP; $('loadbar').style.width = Math.min(100, loadT / 7) + '%'; if (loadT >= 700) enterFromLoading(); }
    // Verify pauses the round: nothing is auto-planted or auto-kept while the table is under the sheet.
    if (screen === 'table') { logicAcc += STEP; while (logicAcc >= LOGIC_MS) { logicAcc -= LOGIC_MS; logicTick(); } } else logicAcc = 0;
  }
  logicFrac = logicAcc / LOGIC_MS;
  if (teaseUntil && time > teaseUntil) hideTease();
  if (screen === 'table') drainPlantQueue();
  const sc = scene();
  if (Math.abs(sc.tension - lastTension) > 0.02) { lastTension = sc.tension; audio.setTension(sc.tension); }
  renderer.frame(sc, dt / 1000);
  if (screen === 'table') { renderHud(); renderStake(); renderLive(); renderResult(); }
}
function setText(el, t) { if (el._t !== t) { el._t = t; el.textContent = t; } }

// ---------- resume: a round that was still in the ground when the page closed ----------
// The stored state carries the seed and generator, so the round continues exactly where it was: same rolls,
// same outcome, and the staked coins are never lost to a reload.
function resumeRound() {
  let rec = null;
  try { rec = JSON.parse(localStorage.getItem(ROUND_KEY) || 'null'); } catch {}
  if (!rec) return false;
  const st = rec.state;
  const uint = v => Number.isInteger(v) && v >= 0;
  const nonNegPair = o => o && typeof o === 'object' && uint(o.a) && uint(o.b);
  const bedOk = b => Array.isArray(b) && b.length === 5 && b.every(c => c === null || (Number.isInteger(c) && c >= 0 && c < 7));
  const sideOrNull = s => s === null || s === 'a' || s === 'b';
  const ok = rec && rec.v === 1 && (rec.mode === 'solo' || rec.mode === 'duel') && st && typeof st === 'object' && st.mode === rec.mode
    && IN_FLIGHT.has(st.stage) && Number.isInteger(st.tick) && st.tick >= 0 && Number.isInteger(st.host) && C.hosts[st.host]
    && Array.isArray(st.events) && Array.isArray(st.decisions) && Array.isArray(st.rolls) && st.beds && bedOk(st.beds.a) && bedOk(st.beds.b)
    && nonNegPair(st.purse) && nonNegPair(st.stake) && uint(st.pot) && st.pot === st.stake.a + st.stake.b
    && st.secrets && typeof st.secrets === 'object' && st.players && st.players[SELF]
    && (st.pending === null || (st.pending && (st.pending.side === 'a' || st.pending.side === 'b') && Number.isInteger(st.pending.slot)
        && st.pending.slot >= 0 && st.pending.slot < 5 && Number.isInteger(st.pending.openTick) && Number.isInteger(st.pending.plantTick)))
    && sideOrNull(st.turn) && sideOrNull(st.replantTurn) && (Number.isInteger(st.turnSince) || (st.stage === 'secrets' && st.turnSince === null))
    && Number.isInteger(st.idleSince) && st.replant && typeof st.replant.a === 'string' && typeof st.replant.b === 'string'
    && (st.prng === null ? st.stage === 'secrets' : Array.isArray(st.prng) && st.prng.length === 4 && st.prng.every(n => uint(n) && n < 4294967296));
  if (ok) {
    try {
      S = st; ctx.tick = st.tick; ctx.now = ctx.tick * 1000 / L.meta.tickRate;
      V = L.viewFor(S, SELF, ctx); lastEv = Math.max(0, ...S.events.map(e => e.id));
      mode = rec.mode; hostSel = S.host;
      shownFingerprint = typeof rec.fingerprint === 'string' ? rec.fingerprint : null;
      for (const s of SIDES) liveRank[s] = V.beds[s].some(c => c != null) ? V.live[s].rank : -1;
      for (const s of SIDES) if (human(s) && S.secrets[s] === null) send({ type: 'secret', side: s, value: rnd32() });
      return true;
    } catch {}
  }
  S = L.setup(ctx, [SELF]); V = L.viewFor(S, SELF, ctx); lastEv = Math.max(0, ...S.events.map(e => e.id));
  // A round dropped before it can resume still had its stakes deducted at commit: return them before saving.
  const refund = st && IN_FLIGHT.has(st.stage) && nonNegPair(st.stake) && st.pot === st.stake.a + st.stake.b && st.pot > 0;
  if (refund) {
    if (st.mode === 'duel' || rec.mode === 'duel') { save.duel.a += st.stake.a; save.duel.b += st.stake.b; }
    else { save.purse += st.stake.a; if (Number.isInteger(st.host) && C.hosts[st.host]) save.banks[st.host] += st.stake.b; }
  }
  try { localStorage.removeItem(ROUND_KEY); } catch {}
  if (refund) persist();
  return false;
}
resumed = resumeRound();
function enterFromLoading() {
  if (!resumed) { show('title'); return; }
  show('table');
  say(`Back at ${C.hosts[V.host].garden}: your round is still in the ground.`, 3);
  announce('Your unfinished round has been restored.');
}

// ---------- crash report: kept locally, shown once, copyable ----------
let lastCrash = null;
function reportCrash(err) {
  const message = String((err && err.message) || err || 'Unknown error');
  if (lastCrash && lastCrash.message === message) return;
  lastCrash = { at: new Date().toISOString(), message, stack: String((err && err.stack) || '').slice(0, 2000), screen, stage: V && V.stage, round: V && V.roundNo, fingerprint: V && V.fingerprint, ua: navigator.userAgent };
  try { localStorage.setItem(CRASH_KEY, JSON.stringify(lastCrash)); } catch {}
  $('crash').classList.add('on');
}
addEventListener('error', e => reportCrash(e.error || e.message));
addEventListener('unhandledrejection', e => reportCrash(e.reason));
$('crashCopy').addEventListener('click', e => {
  e.currentTarget.blur();
  const text = JSON.stringify(lastCrash, null, 2);
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => setText($('crashCopy'), 'Copied'), () => setText($('crashCopy'), 'Copy failed'));
});
$('crashClose').addEventListener('click', e => { e.currentTarget.blur(); $('crash').classList.remove('on'); });

// ---------- self-tests: the five hard invariants from design/plan.md ----------
function scratchRound(opts) {
  const c = { tick: 0, now: 0, random: opts.random };
  let s = L.setup(c, [SELF]);
  const act = a => { if (L.validateAction(s, SELF, a, c)) { s = L.applyAction(s, SELF, a, c); return true; } return false; };
  const tick = () => { c.tick++; c.now = c.tick * 100; s = L.applyAction(s, null, { type: 'tick' }, c); };
  const watch = opts.watch || (() => {});
  if (!act({ type: 'sit', mode: opts.mode, host: opts.host ?? 0, purseA: opts.purseA, purseB: opts.purseB, houseRule: !!opts.houseRule })) return { s, ok: false };
  watch(s);
  if (opts.stakeA) act({ type: 'stake', side: 'a', amount: opts.stakeA });
  if (opts.stakeB && opts.mode === 'duel') act({ type: 'stake', side: 'b', amount: opts.stakeB });
  for (let guard = 0; guard < 3000 && s.stage !== 'settled' && s.stage !== 'closed'; guard++) {
    for (const side of SIDES) {
      if (opts.mode === 'solo' && side === 'b') continue;
      act({ type: 'accept', side });
      act({ type: 'secret', side, value: (side === 'a' ? opts.secretA : opts.secretB) ?? (side === 'a' ? 7 : 11) });
      act({ type: 'plant', side });
      if (s.stage === 'replant' && s.replantTurn === side) act({ type: 'replant', side, slot: opts.replantSlot ?? -1 });
    }
    watch(s); tick(); watch(s);
  }
  return { s, ok: s.stage === 'settled' };
}
function lcg(seed) { let x = seed >>> 0; return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296); }
function runSelfTests() {
  const out = {}, test = (name, fn) => { try { const [pass, detail] = fn(); out[name] = { pass: !!pass, detail }; } catch (err) { out[name] = { pass: false, detail: String(err && err.message || err) }; } };
  test('handRankingOrder', () => {
    const beds = [[3, 3, 3, 3, 3], [1, 1, 1, 1, 0], [2, 2, 2, 3, 3], [4, 4, 4, 1, 2], [5, 5, 6, 6, 0], [6, 6, 1, 2, 3], [0, 1, 2, 3, 4]];
    const hands = beds.map(b => L.rankHand(b));
    const ranksOk = hands.every((h, i) => h.rank === 6 - i && h.name === C.hands[6 - i]);
    const orderOk = hands.every((h, i) => i === 0 || L.compareHands(hands[i - 1], h) > 0);
    const tieBreak = L.compareHands(L.rankHand([6, 6, 0, 1, 2]), L.rankHand([0, 0, 4, 5, 6])) > 0;
    return [ranksOk && orderOk && tieBreak, `ranks ${hands.map(h => h.rank).join('>')}, peony pair beats poppy pair: ${tieBreak}`];
  });
  test('tieSplitsPot', () => {
    const permEqual = L.compareHands(L.rankHand([2, 5, 2, 0, 4]), L.rankHand([4, 2, 0, 5, 2])) === 0;
    let found = null;
    for (let i = 0; i < 6000 && found === null; i++) { const r = L.replayRound({ seed: L.seedString(1, 1000 + i, 2000 + i), first: 'a', houseRule: false, decisions: [] }); if (r.winner === 'tie') found = i; }
    if (found === null) return [false, 'no tie seed found in 6000'];
    const { s } = scratchRound({ mode: 'duel', purseA: 100, purseB: 100, stakeA: 25, stakeB: 15, secretA: 1000 + found, secretB: 2000 + found, random: lcg(1) });
    const pass = permEqual && s.winner === 'tie' && s.purse.a === 100 && s.purse.b === 100 && s.pot === 0;
    return [pass, `seed ${s.seed} → ${s.winner}, purses ${s.purse.a}/${s.purse.b}`];
  });
  test('acceptsResetOnStakeChange', () => {
    const c = { tick: 0, now: 0, random: lcg(7) }; let s = L.setup(c, [SELF]);
    const act = a => { if (L.validateAction(s, SELF, a, c)) s = L.applyAction(s, SELF, a, c); };
    act({ type: 'sit', mode: 'duel', host: 1, purseA: 500, purseB: 500, houseRule: false });
    act({ type: 'accept', side: 'a' }); act({ type: 'accept', side: 'b' }); act({ type: 'accept', side: 'a' });
    const before = s.stage === 'confirm' && s.accept2.a;
    act({ type: 'stake', side: 'b', amount: 40 });
    const cleared = !s.accept1.a && !s.accept1.b && !s.accept2.a && !s.accept2.b && s.stage === 'stake';
    act({ type: 'accept', side: 'a' }); act({ type: 'stake', side: 'a', amount: 60 });
    const cleared2 = !s.accept1.a && s.stage === 'stake';
    return [before && cleared && cleared2, `confirm reached ${before}, reset after rival change ${cleared}, after own change ${cleared2}`];
  });
  test('coinsNeverNegative', () => {
    let bad = 0, steps = 0, rounds = 0; const rand = lcg(42);
    for (let i = 0; i < 60; i++) {
      const pa = 20 + Math.floor(rand() * 200), pb = 20 + Math.floor(rand() * 200), total = pa + pb;
      const watch = s => { steps++; const vals = [s.purse.a, s.purse.b, s.pot, s.stake.a, s.stake.b]; if (vals.some(v => !Number.isInteger(v) || v < 0) || s.purse.a + s.purse.b + s.pot !== total) bad++; };
      const { ok } = scratchRound({ mode: 'duel', host: 1, purseA: pa, purseB: pb, stakeA: Math.min(100, pa), stakeB: Math.min(100, pb), secretA: 3000 + i, secretB: 4294967295 - i, houseRule: i % 2 === 0, replantSlot: i % 5, random: rand, watch });
      if (ok) rounds++;
    }
    return [bad === 0 && rounds === 60, `${rounds} rounds, ${steps} checks, ${bad} violations`];
  });
  test('replayEqualsOriginal', () => {
    let same = 0, n = 0; const rand = lcg(99);
    for (let i = 0; i < 24; i++) {
      const { s, ok } = scratchRound({ mode: i % 3 ? 'solo' : 'duel', host: 0, purseA: 100, purseB: 150, secretA: 5000 + i, secretB: i, houseRule: i % 2 === 1, replantSlot: i % 5, random: rand });
      if (!ok) continue; n++;
      const r = L.replayRound({ seed: s.seed, first: s.first, houseRule: s.houseRule, decisions: s.decisions });
      if (JSON.stringify(r.rolls) === JSON.stringify(s.rolls) && JSON.stringify(r.beds) === JSON.stringify(s.beds) && r.winner === s.winner && r.fingerprint === s.fingerprint && L.sha256hex(s.seed) === s.fingerprint) same++;
    }
    return [n === 24 && same === n, `${same}/${n} live rounds replayed identically`];
  });
  return out;
}

// ---------- test hook ----------
window.__omGame = {
  // Logic ticks only run at a table; elsewhere the hook reports no tick, and running once the player is past the title.
  getState: () => { const atTable = screen === 'table'; return { ...V, tick: atTable ? V.tick : undefined, running: screen !== 'loading' && screen !== 'title', screen, phase: screen === 'loading' ? 'loading' : V.phase, save: { purse: save.purse, streak: save.streak, bestStreak: save.bestStreak } }; },
  getStats: () => ({ fps, tick: screen === 'table' ? V.tick : undefined, entities: 10, screen, stage: V.stage,
    quality: { k: canvas.width / STAGE.W, cap: quality.cap, frameMs: +quality.ema.toFixed(2), drops: quality.drops }, crash: lastCrash ? lastCrash.message : null }),
  sendAction: a => { audio.unlock(); return send(a); },
  runSelfTests,
  // The Android app's Back key: closes what Escape would close (a sheet, the "Are you sure?" ticket, the crash note)
  // or steps back a screen, and returns false where Escape does nothing (the title, or mid-round) so the app can leave.
  back: () => {
    if ($('crash').classList.contains('on')) { $('crash').classList.remove('on'); return true; }
    if (screen === 'verify' || screen === 'howto' || screen === 'hosts') { audio.sfx('click'); back(); return true; }
    if (screen !== 'table') return false;
    const st = V.stage;
    if (st === 'confirm') { decline('a'); return true; }
    if (st === 'stake' || st === 'settled' || st === 'closed') { leaveTable(); return true; }
    return false;
  },
};
document.title = 'Five Blooms';
requestAnimationFrame(frame);
