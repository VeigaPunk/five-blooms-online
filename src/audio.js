// Five Blooms — procedural audio.
// No files, no dependencies, pure Web Audio synthesis. Everything is built from
// filtered noise, resonant sine/triangle envelopes and soft transients so the
// parlour sounds warm and 2006-era cosy rather than chip-tune bright.
//
// Buses:  sfx (-12 dBFS) ─┐
//         music (-20 dBFS) ─ duck ─ master ─ compressor ─ destination
// The music runs on a look-ahead scheduler driven by ctx.currentTime; a short
// setTimeout pump schedules roughly 0.25 s of the waltz in advance.
// Every public method is a no-op when AudioContext is unavailable.

const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

// One waltz bar in 3/4: a bass MIDI note, a close chord, and sparse lead
// phrases as [beatOffset, midi, beats]. Lead offsets may be fractional.
const BAR = (bass, chord, lead) => ({ bass, chord, lead });

const TRACKS = {
  // Lighter title variant: sparse chords, high airy lead, 12 bars.
  title: {
    bpm: 84,
    mix: { bass: 0.18, chord: 0.075, lead: 0.115, cutoff: 2800 },
    pattern: { bassBeats: [0], chordBeats: [2], bassHold: 2.0, chordHold: 0.75 },
    bars: [
      BAR(48, [60, 64, 67], [[0.0, 79, 1.5]]),
      BAR(45, [57, 60, 64], [[1.0, 81, 1.0]]),
      BAR(41, [57, 60, 65], [[0.0, 77, 1.0], [2.0, 81, 1.0]]),
      BAR(43, [55, 59, 62], [[1.0, 79, 1.5]]),
      BAR(48, [60, 64, 67], [[0.0, 84, 1.0], [2.0, 79, 0.8]]),
      BAR(52, [59, 64, 67], [[1.0, 79, 1.0]]),
      BAR(41, [57, 60, 65], [[0.0, 77, 1.0], [1.5, 74, 1.0]]),
      BAR(43, [55, 59, 62], [[0.0, 71, 1.5], [2.0, 74, 1.0]]),
      BAR(48, [60, 64, 67], [[1.0, 72, 0.8], [2.0, 76, 1.0]]),
      BAR(45, [57, 60, 64], [[0.0, 81, 1.0], [2.0, 84, 0.8]]),
      BAR(41, [57, 60, 65], [[1.0, 77, 1.5]]),
      BAR(43, [55, 59, 62], [[0.0, 74, 2.0]]),
    ],
  },

  // The garden waltz: 16 bars, C major, oom-pah-pah with a gentle lead.
  garden: {
    bpm: 92,
    mix: { bass: 0.22, chord: 0.09, lead: 0.13, cutoff: 2200 },
    pattern: { bassBeats: [0], chordBeats: [1, 2], bassHold: 2.4, chordHold: 0.95 },
    bars: [
      BAR(48, [60, 64, 67], [[0.5, 76, 0.9], [2.0, 79, 1.0]]),
      BAR(45, [57, 60, 64], [[1.0, 81, 1.0], [2.5, 79, 0.5]]),
      BAR(41, [57, 60, 65], [[0.5, 77, 1.0], [2.0, 72, 1.0]]),
      BAR(43, [55, 59, 62], [[0.0, 74, 1.0], [1.5, 71, 1.5]]),
      BAR(48, [60, 64, 67], [[0.0, 76, 0.8], [1.0, 79, 0.6], [2.0, 84, 1.0]]),
      BAR(45, [57, 60, 64], [[1.0, 81, 1.0], [2.5, 79, 0.5]]),
      BAR(50, [57, 62, 65], [[0.0, 77, 1.0], [1.5, 74, 1.5]]),
      BAR(43, [55, 59, 62], [[0.0, 71, 1.5], [2.0, 74, 1.0]]),
      BAR(48, [60, 64, 67], [[0.0, 79, 1.0], [1.0, 76, 0.8], [2.0, 72, 1.0]]),
      BAR(52, [59, 64, 67], [[0.0, 76, 1.0], [1.5, 79, 1.5]]),
      BAR(41, [57, 60, 65], [[0.0, 81, 1.0], [1.0, 77, 0.8], [2.0, 72, 1.0]]),
      BAR(43, [55, 59, 62], [[0.0, 74, 1.0], [1.0, 71, 0.8], [2.0, 67, 1.0]]),
      BAR(48, [60, 64, 67], [[0.5, 76, 0.9], [1.5, 79, 0.6], [2.5, 84, 0.5]]),
      BAR(45, [57, 60, 64], [[0.0, 81, 1.5], [2.0, 79, 1.0]]),
      BAR(41, [57, 60, 65], [[0.0, 77, 1.0], [1.0, 79, 0.8], [2.0, 81, 1.0]]),
      BAR(43, [55, 59, 62], [[0.0, 74, 2.0]]),
    ],
  },

  // Dusky Moon Garden variant: slower, A minor with an E major turn.
  night: {
    bpm: 66,
    mix: { bass: 0.24, chord: 0.075, lead: 0.11, cutoff: 1350 },
    pattern: { bassBeats: [0], chordBeats: [1], bassHold: 3.1, chordHold: 1.9 },
    bars: [
      BAR(45, [57, 60, 64], [[0.5, 69, 1.5]]),
      BAR(41, [57, 60, 65], [[1.0, 65, 1.5]]),
      BAR(48, [60, 64, 67], [[0.0, 67, 1.0], [2.0, 72, 0.8]]),
      BAR(43, [55, 59, 62], [[1.0, 71, 1.5]]),
      BAR(45, [57, 60, 64], [[0.0, 69, 1.0], [2.0, 64, 0.8]]),
      BAR(50, [57, 62, 65], [[1.0, 65, 1.0], [2.0, 62, 0.8]]),
      BAR(40, [56, 59, 64], [[0.0, 68, 1.5]]),
      BAR(45, [57, 60, 64], [[1.0, 69, 2.0]]),
      BAR(41, [57, 60, 65], [[0.5, 72, 1.0]]),
      BAR(48, [60, 64, 67], [[1.0, 76, 1.5]]),
      BAR(40, [56, 59, 64], [[0.0, 68, 1.0], [2.0, 71, 1.0]]),
      BAR(45, [57, 60, 64], [[0.0, 69, 2.5]]),
    ],
  },
};

const DUCK_NAMES = new Set(['callout', 'frost', 'win', 'jackpot']);
const MASTER_GAIN = 0.85;
const AMB_DB = -20; // ambience bus: the wind bed sits well under the sound effects and the music

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const dbToGain = (db) => Math.pow(10, db / 20);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const toNum = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const vary = (freq, pct) => freq * (1 + (Math.random() * 2 - 1) * pct);

export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicOut = null;
  let musicFade = null;
  let duckGain = null;
  let noiseBuffer = null;

  let unlocked = false;
  let _muted = false;
  let pageHidden =
    typeof document !== 'undefined' &&
    (document.hidden === true || document.visibilityState === 'hidden');
  let tension = 0;

  let musicTrack = null;
  let musicName = 'off';
  let musicWanted = 'off';
  let musicBar = 0;
  let musicBeat = 0;
  let musicNextBeat = 0;
  let musicTimer = 0;
  let musicGen = 0;
  let musicVoices = [];

  let ambBus = null;
  let ambBed = null;        // { src, lfo, gain } of the running wind bed
  let ambName = 'off';
  let ambWanted = 'off';
  let ambTimer = 0;
  let ambNext = {};
  let windBuffer = null;

  const getAC = () =>
    typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext);

  const at = () => ctx.currentTime + 0.004;

  // ---------------------------------------------------------------- graph ---
  function buildGraph() {
    master = ctx.createGain();
    master.gain.setValueAtTime(MASTER_GAIN, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    if (comp.threshold) comp.threshold.value = -16;
    if (comp.knee) comp.knee.value = 12;
    if (comp.ratio) comp.ratio.value = 3.2;
    if (comp.attack) comp.attack.value = 0.006;
    if (comp.release) comp.release.value = 0.24;
    master.connect(comp);
    comp.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(dbToGain(-12), ctx.currentTime);
    sfxBus.connect(master);

    musicOut = ctx.createGain();
    musicOut.gain.setValueAtTime(dbToGain(-20), ctx.currentTime);
    musicFade = ctx.createGain();
    musicFade.gain.setValueAtTime(1, ctx.currentTime);
    duckGain = ctx.createGain();
    duckGain.gain.setValueAtTime(1, ctx.currentTime);
    musicOut.connect(musicFade);
    musicFade.connect(duckGain);
    duckGain.connect(master);

    // Ambience bed: shares the music duck, so call-outs and frost clear the air for a moment.
    ambBus = ctx.createGain();
    ambBus.gain.setValueAtTime(dbToGain(AMB_DB), ctx.currentTime);
    ambBus.connect(duckGain);
    windBuffer = null;

    // Small parlour slap for the waltz only.
    const delay = ctx.createDelay(1);
    delay.delayTime.setValueAtTime(0.23, ctx.currentTime);
    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.22, ctx.currentTime);
    const wet = ctx.createGain();
    wet.gain.setValueAtTime(0.18, ctx.currentTime);
    musicFade.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(duckGain);

    noiseBuffer = null;
  }

  // ------------------------------------------------------------- helpers ---
  function getNoise() {
    if (noiseBuffer) return noiseBuffer;
    const len = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let soft = 0;
    for (let i = 0; i < len; i++) {
      // A touch of one-pole smoothing keeps the noise from sounding brittle.
      soft = soft * 0.25 + (Math.random() * 2 - 1) * 0.75;
      data[i] = soft;
    }
    return noiseBuffer;
  }

  // Layered oscillator voice: pitch glide, soft attack, optional plateau,
  // exponential tail and an optional lowpass with its own sweep.
  function tone(t, dur, o = {}) {
    if (!ctx) return null;
    const span = Math.max(0.02, dur);
    const end = t + span;
    const freq = Math.max(20, toNum(o.freq, 440));
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    const glideTo = toNum(o.to, 0);
    if (glideTo > 0) {
      const glide = clamp(toNum(o.glide, 0.1), 0.005, span);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t + glide);
    }
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);

    const g = ctx.createGain();
    const peak = Math.max(0.0002, toNum(o.gain, 0.1));
    const atk = Math.min(Math.max(0.001, toNum(o.attack, 0.008)), span * 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    const hold = toNum(o.hold, 0);
    if (hold > atk) g.gain.setValueAtTime(peak, t + Math.min(hold, span * 0.85));
    g.gain.exponentialRampToValueAtTime(0.0001, end);

    let tail = osc;
    const filterFreq = toNum(o.filterFreq, 0);
    if (filterFreq > 0) {
      const f = ctx.createBiquadFilter();
      f.type = o.filterType || 'lowpass';
      f.frequency.setValueAtTime(Math.max(30, filterFreq), t);
      const filterTo = toNum(o.filterTo, 0);
      if (filterTo > 0) {
        f.frequency.exponentialRampToValueAtTime(Math.max(30, filterTo), t + span * 0.9);
      }
      f.Q.setValueAtTime(toNum(o.q, 0.7), t);
      osc.connect(f);
      tail = f;
    }
    tail.connect(g);
    g.connect(o.dest || sfxBus);
    osc.start(t);
    osc.stop(end + 0.03);
    return osc;
  }

  // Band/high/low-passed noise burst; `rate` shifts the noise colour slightly.
  function noise(t, dur, o = {}) {
    if (!ctx) return null;
    const span = Math.max(0.015, dur);
    const end = t + span;
    const src = ctx.createBufferSource();
    src.buffer = getNoise();
    src.loop = true;
    src.playbackRate.setValueAtTime(Math.max(0.1, toNum(o.rate, 1)), t);

    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(Math.max(30, toNum(o.freq, 1200)), t);
    const to = toNum(o.to, 0);
    if (to > 0) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + span * 0.95);
    f.Q.setValueAtTime(toNum(o.q, 1), t);

    const g = ctx.createGain();
    const peak = Math.max(0.0002, toNum(o.gain, 0.08));
    const atk = Math.min(Math.max(0.001, toNum(o.attack, 0.003)), span * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, end);

    src.connect(f);
    f.connect(g);
    g.connect(o.dest || sfxBus);
    src.start(t, Math.random() * 0.35);
    src.stop(end + 0.02);
    return src;
  }

  function bell(t, freq, dur, gain) {
    const f = vary(freq, 0.008);
    tone(t, dur, { type: 'sine', freq: f, gain, attack: 0.003 });
    tone(t, dur * 0.62, { type: 'sine', freq: f * 2.01, gain: gain * 0.3, attack: 0.002 });
    tone(t, dur * 0.4, { type: 'sine', freq: f * 3.01, gain: gain * 0.1, attack: 0.002 });
  }

  function pluck(t, freq, dur, gain, type = 'triangle', cutoff = 3000) {
    tone(t, dur, {
      type,
      freq: vary(freq, 0.03),
      gain,
      attack: 0.004,
      filterFreq: cutoff,
      filterTo: Math.max(600, cutoff * 0.45),
      q: 0.8,
    });
  }

  function brass(t, freq, dur, gain) {
    const f = vary(freq, 0.004);
    tone(t, dur, {
      type: 'sawtooth',
      freq: f,
      gain,
      attack: 0.03,
      hold: dur * 0.5,
      filterFreq: clamp(f * 9, 1600, 5200),
      filterTo: Math.max(500, f * 2.2),
      q: 1.1,
    });
    tone(t, dur, { type: 'triangle', freq: f, gain: gain * 0.45, attack: 0.02, hold: dur * 0.45 });
  }

  // ------------------------------------------------------------ sfx bank ---
  const SFX = {
    click() {
      const t = at();
      noise(t, 0.03, { gain: 0.1, freq: vary(2100, 0.06), q: 1.4, attack: 0.001 });
      tone(t, 0.07, {
        type: 'triangle',
        freq: vary(760, 0.04),
        to: 520,
        glide: 0.06,
        gain: 0.05,
        attack: 0.002,
        filterFreq: 2400,
      });
    },

    hover() {
      const t = at();
      tone(t, 0.05, { type: 'sine', freq: vary(1850, 0.03), gain: 0.028, attack: 0.003 });
      noise(t, 0.018, { gain: 0.022, freq: vary(4200, 0.05), q: 2.2, attack: 0.001 });
    },

    // o.delay / o.gap let the clinks land with tokens flying on screen
    coin(o) {
      const t = at() + clamp(toNum(o.delay, 0), 0, 3);
      const gap = clamp(toNum(o.gap, 0.038), 0.02, 0.2);
      const n = clamp(Math.round(toNum(o.count, 1)), 1, 12);
      for (let i = 0; i < n; i++) {
        const when = t + i * gap + Math.random() * 0.014;
        const base = vary(2350, 0.04);
        tone(when, 0.11, {
          type: 'sine',
          freq: base,
          to: base * 0.985,
          glide: 0.1,
          gain: 0.055,
          attack: 0.002,
        });
        tone(when, 0.07, { type: 'sine', freq: base * 1.52, gain: 0.026, attack: 0.001 });
        noise(when, 0.014, { gain: 0.03, freq: vary(5600, 0.05), q: 2.4, attack: 0.001 });
      }
    },

    stakeUp() {
      const t = at();
      noise(t, 0.02, { gain: 0.04, freq: 2400, q: 1.5, attack: 0.001 });
      pluck(t, 523.25, 0.16, 0.13);
      pluck(t + 0.08, 659.25, 0.2, 0.13);
      tone(t + 0.02, 0.09, { type: 'sine', freq: vary(2600, 0.03), gain: 0.02, attack: 0.001 });
    },

    stakeDown() {
      const t = at();
      pluck(t, 659.25, 0.16, 0.12);
      pluck(t + 0.08, 523.25, 0.2, 0.12);
      noise(t + 0.1, 0.12, { type: 'lowpass', freq: 700, gain: 0.03, attack: 0.02 });
      tone(t + 0.08, 0.1, { type: 'sine', freq: 320, to: 240, glide: 0.08, gain: 0.03, attack: 0.002 });
    },

    accept(o) {
      const t = at();
      const level = toNum(o.level, 1) >= 1.5 ? 2 : 1;
      if (level === 1) {
        bell(t, 523.25, 0.42, 0.1);
        bell(t + 0.06, 783.99, 0.45, 0.055);
        noise(t, 0.05, { type: 'lowpass', freq: 900, gain: 0.03, attack: 0.002 });
      } else {
        bell(t, 659.25, 0.46, 0.11);
        bell(t + 0.07, 987.77, 0.52, 0.07);
        bell(t + 0.13, 1318.5, 0.45, 0.035);
        noise(t, 0.06, { type: 'bandpass', freq: 1600, q: 1.2, gain: 0.035, attack: 0.002 });
      }
    },

    acceptsReset() {
      const t = at();
      tone(t, 0.3, {
        type: 'triangle',
        freq: vary(520, 0.02),
        to: 150,
        glide: 0.27,
        gain: 0.12,
        attack: 0.005,
        filterFreq: 1800,
        filterTo: 500,
      });
      tone(t + 0.02, 0.28, { type: 'sine', freq: 300, to: 120, glide: 0.25, gain: 0.07, attack: 0.005 });
      noise(t, 0.3, { type: 'bandpass', freq: 900, to: 300, q: 1.2, gain: 0.05, attack: 0.01 });
    },

    confirm() {
      const t = at();
      tone(t, 0.3, { type: 'sine', freq: 130.81, to: 98, glide: 0.25, gain: 0.14, attack: 0.006 });
      bell(t + 0.04, 392, 0.5, 0.09);
      bell(t + 0.04, 587.33, 0.55, 0.06);
      noise(t, 0.08, { type: 'lowpass', freq: 700, gain: 0.05, attack: 0.003 });
    },

    seal() {
      const t = at();
      tone(t, 0.22, { type: 'sine', freq: 110, to: 62, glide: 0.16, gain: 0.2, attack: 0.003 });
      noise(t, 0.1, { type: 'lowpass', freq: 480, gain: 0.1, attack: 0.002 });
      noise(t + 0.02, 0.09, { type: 'bandpass', freq: 420, q: 1.8, gain: 0.07, attack: 0.005 });
      noise(t + 0.14, 0.025, { type: 'bandpass', freq: 2400, q: 2, gain: 0.05, attack: 0.001 });
    },

    plant() {
      const t = at();
      tone(t, 0.18, { type: 'sine', freq: 125, to: 72, glide: 0.14, gain: 0.22, attack: 0.004 });
      noise(t, 0.12, { type: 'lowpass', freq: 420, gain: 0.1, attack: 0.003 });
      noise(t + 0.06, 0.03, { type: 'bandpass', freq: 2600, q: 2, gain: 0.06, attack: 0.001 });
      tone(t + 0.06, 0.05, {
        type: 'triangle',
        freq: 1100,
        to: 900,
        glide: 0.04,
        gain: 0.025,
        attack: 0.001,
      });
    },

    // A rising breath that lasts exactly `seconds`, with a slow sine glide under
    // it and a low heartbeat on the two long slots (3 and 4).
    sprout(o) {
      const t = at();
      const seconds = clamp(toNum(o.seconds, 1.4), 0.25, 8);
      const slot = clamp(Math.round(toNum(o.slot, 0)), 0, 4);
      const end = t + seconds;

      const src = ctx.createBufferSource();
      src.buffer = getNoise();
      src.loop = true;
      src.playbackRate.setValueAtTime(vary(1, 0.03), t);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, t);
      bp.frequency.exponentialRampToValueAtTime(1500, t + seconds * 0.85);
      bp.Q.setValueAtTime(1.1, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.11, t + seconds * 0.8);
      ng.gain.linearRampToValueAtTime(0.0001, end);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(sfxBus);
      src.start(t, Math.random() * 0.4);
      src.stop(end + 0.02);

      tone(t, seconds, {
        type: 'sine',
        freq: vary(160, 0.02),
        to: vary(300, 0.02),
        glide: seconds,
        gain: 0.05,
        attack: seconds * 0.3,
        hold: seconds * 0.7,
        filterFreq: 800,
      });
      tone(t, seconds, {
        type: 'triangle',
        freq: vary(240, 0.02),
        to: vary(450, 0.02),
        glide: seconds,
        gain: 0.018,
        attack: seconds * 0.4,
        hold: seconds * 0.6,
        filterFreq: 1400,
      });

      if (slot >= 3) {
        for (let bt = 0.45; bt < seconds - 0.15; bt += 0.5) {
          tone(t + bt, 0.2, {
            type: 'sine',
            freq: 68,
            to: 50,
            glide: 0.18,
            gain: 0.1,
            attack: 0.006,
            filterFreq: 220,
          });
          tone(t + bt + 0.13, 0.15, {
            type: 'sine',
            freq: 58,
            to: 46,
            glide: 0.13,
            gain: 0.055,
            attack: 0.006,
            filterFreq: 200,
          });
        }
      }
    },

    bloom(o) {
      const t = at();
      const colour = clamp(Math.round(toNum(o.colour, 0)), 0, 6);
      const freq = vary(PENTA[colour], 0.03);

      noise(t, 0.05, { type: 'highpass', freq: 900, to: 3800, gain: 0.09, attack: 0.001, q: 0.8 });
      tone(t, 0.06, { type: 'sine', freq: 180, to: 90, glide: 0.05, gain: 0.09, attack: 0.002 });
      tone(t, 0.45, {
        type: 'triangle',
        freq: freq * 0.9,
        to: freq,
        glide: 0.05,
        gain: 0.2,
        attack: 0.003,
        filterFreq: 3600,
        filterTo: 1200,
        q: 0.9,
      });
      tone(t, 0.3, { type: 'sine', freq: freq * 2, gain: 0.06, attack: 0.003 });
      tone(t + 0.01, 0.28, { type: 'sine', freq: freq * 3.01, gain: 0.02, attack: 0.002 });
      noise(t + 0.02, 0.12, { type: 'bandpass', freq: 1800, q: 1, gain: 0.018, attack: 0.01 });
    },

    callout(o) {
      const t = at();
      const rank = clamp(Math.round(toNum(o.rank, 0)), 0, 6);
      if (rank === 0) {
        noise(t, 0.05, { type: 'lowpass', freq: 620, gain: 0.08, attack: 0.002 });
        tone(t, 0.07, { type: 'sine', freq: 200, to: 160, glide: 0.05, gain: 0.06, attack: 0.003 });
        return;
      }
      if (rank === 1) {
        bell(t, 587.33, 0.28, 0.1);
        bell(t + 0.12, 880, 0.34, 0.1);
        return;
      }
      if (rank === 2) {
        [587.33, 659.25, 880].forEach((f, i) => bell(t + i * 0.09, f, 0.3, 0.09));
        return;
      }
      if (rank === 3) {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(t + i * 0.075, f, 0.36, 0.095));
        bell(t + 0.3, 1318.5, 0.4, 0.04);
        return;
      }

      const power = rank - 3; // 1..3
      tone(t, 0.4, { type: 'sine', freq: 72, to: 55, glide: 0.3, gain: 0.18, attack: 0.004 });
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        brass(t + i * 0.09, f, 0.3, 0.09 + power * 0.012)
      );
      [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
        brass(t + 0.38, f, 0.55 + power * 0.12, 0.075)
      );
      bell(t + 0.42, 1568, 0.7, 0.045);
      if (power >= 2) bell(t + 0.52, 2093, 0.8, 0.035);
      if (power >= 3) bell(t + 0.62, 2637, 0.9, 0.025);
      noise(t + 0.36, 0.3, { type: 'highpass', freq: 5000, gain: 0.02, attack: 0.08 });
    },

    frost() {
      const t = at();
      for (let i = 0; i < 9; i++) {
        const d = Math.random() * 0.5;
        noise(t + d, 0.02 + Math.random() * 0.03, {
          type: 'bandpass',
          freq: 2800 + Math.random() * 4200,
          q: 3 + Math.random() * 4,
          gain: 0.035 + Math.random() * 0.045,
          attack: 0.001,
          rate: 0.9 + Math.random() * 0.3,
        });
      }
      const f0 = vary(1760, 0.02);
      tone(t + 0.05, 0.95, {
        type: 'sine',
        freq: f0,
        to: 440,
        glide: 0.85,
        gain: 0.1,
        attack: 0.02,
      });
      tone(t + 0.05, 0.9, {
        type: 'sine',
        freq: f0 * 2.76,
        to: 1214,
        glide: 0.8,
        gain: 0.03,
        attack: 0.02,
      });
      noise(t, 0.8, { type: 'highpass', freq: 2500, to: 900, gain: 0.04, attack: 0.1, q: 0.8, rate: 1.1 });
      tone(t + 0.02, 0.3, { type: 'sine', freq: 120, to: 70, glide: 0.22, gain: 0.12, attack: 0.004 });
    },

    turn() {
      const t = at();
      bell(t, 659.25, 0.3, 0.075);
      bell(t + 0.13, 987.77, 0.4, 0.075);
    },

    win() {
      const t = at();
      [
        [0, 523.25],
        [0.1, 659.25],
        [0.2, 783.99],
        [0.3, 1046.5],
      ].forEach(([d, f]) => {
        pluck(t + d, f, 0.35, 0.14);
        bell(t + d, f, 0.5, 0.05);
      });
      [523.25, 659.25, 783.99].forEach((f) => bell(t + 0.44, f, 0.7, 0.055));
      tone(t + 0.44, 0.7, { type: 'sine', freq: 261.63, gain: 0.1, attack: 0.02, hold: 0.3 });
      noise(t + 0.4, 0.6, { type: 'highpass', freq: 6500, gain: 0.025, attack: 0.2 });
    },

    lose() {
      const t = at();
      [
        [0, 440],
        [0.14, 349.23],
        [0.28, 293.66],
      ].forEach(([d, f]) => pluck(t + d, f, 0.4, 0.12, 'triangle', 1600));
      tone(t + 0.26, 0.9, { type: 'sine', freq: 146.83, gain: 0.1, attack: 0.05, hold: 0.4 });
      tone(t + 0.26, 0.9, { type: 'sine', freq: 220, gain: 0.05, attack: 0.08, hold: 0.3 });
      noise(t, 0.5, { type: 'lowpass', freq: 900, gain: 0.03, attack: 0.15 });
    },

    tie() {
      const t = at();
      bell(t, 440, 0.5, 0.1);
      bell(t + 0.16, 587.33, 0.6, 0.09);
      bell(t + 0.36, 440, 0.6, 0.07);
      tone(t, 0.5, { type: 'sine', freq: 220, gain: 0.06, attack: 0.03, hold: 0.2 });
    },

    jackpot() {
      const t = at();
      [0, 0.32, 0.72, 0.96].forEach((d, i) =>
        tone(t + d, 0.5 - i * 0.06, {
          type: 'sine',
          freq: i % 2 ? 58 : 68,
          to: 44,
          glide: 0.35,
          gain: 0.2 - i * 0.02,
          attack: 0.004,
        })
      );
      [130.81, 164.81, 196.0].forEach((f) => brass(t + 0.02, f, 0.9, 0.08));
      [
        [0.1, 392.0],
        [0.26, 523.25],
        [0.42, 659.25],
        [0.58, 783.99],
      ].forEach(([d, f]) => brass(t + d, f, 0.22, 0.11));
      [261.63, 329.63, 392.0, 523.25].forEach((f) => brass(t + 0.82, f, 1.0, 0.075));
      brass(t + 0.82, 130.81, 1.1, 0.09);
      [1046.5, 1318.5, 1568.0, 2093.0, 2637.0].forEach((f, i) =>
        bell(t + 0.55 + i * 0.11, f, 0.7, 0.035)
      );
      noise(t + 0.5, 0.9, { type: 'highpass', freq: 6000, gain: 0.03, attack: 0.25 });
    },

    verifyOk() {
      const t = at();
      bell(t, 659.25, 0.35, 0.1);
      bell(t + 0.1, 987.77, 0.45, 0.09);
      noise(t + 0.05, 0.3, { type: 'highpass', freq: 7000, gain: 0.02, attack: 0.08 });
    },

    verifyFail() {
      const t = at();
      tone(t, 0.22, {
        type: 'triangle',
        freq: 329.63,
        to: 277.18,
        glide: 0.2,
        gain: 0.1,
        attack: 0.005,
        filterFreq: 1200,
      });
      tone(t + 0.18, 0.3, {
        type: 'sine',
        freq: 196,
        to: 146.83,
        glide: 0.25,
        gain: 0.09,
        attack: 0.01,
      });
      noise(t, 0.18, { type: 'lowpass', freq: 600, gain: 0.04, attack: 0.01 });
    },

    hostBroken() {
      const t = at();
      [392, 523.25, 587.33].forEach((f, i) => bell(t, f, 1.6 - i * 0.2, 0.09 - i * 0.015));
      tone(t, 1.4, { type: 'sine', freq: 196, gain: 0.12, attack: 0.01, hold: 0.15 });
      [
        [0.55, 392],
        [0.68, 523.25],
        [0.81, 659.25],
        [0.94, 783.99],
      ].forEach(([d, f]) => brass(t + d, f, 0.22, 0.1));
      [392, 523.25, 659.25, 783.99].forEach((f) => brass(t + 1.12, f, 0.8, 0.07));
      bell(t + 1.2, 1568, 1.0, 0.045);
    },

    closed() {
      const t = at();
      const creak = ctx.createOscillator();
      creak.type = 'sawtooth';
      [92, 118, 86, 124, 96, 112, 84].forEach((f, i) =>
        creak.frequency.setValueAtTime(f, t + i * 0.085)
      );
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(520, t);
      band.Q.setValueAtTime(6, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
      creak.connect(band);
      band.connect(g);
      g.connect(sfxBus);
      creak.start(t);
      creak.stop(t + 0.75);

      noise(t + 0.02, 0.55, { type: 'bandpass', freq: 950, to: 420, q: 5, gain: 0.045, attack: 0.08 });
      tone(t + 0.58, 0.28, { type: 'sine', freq: 140, to: 90, glide: 0.24, gain: 0.08, attack: 0.01 });
      noise(t + 0.66, 0.05, { type: 'bandpass', freq: 1800, q: 2.2, gain: 0.09, attack: 0.001 });
      tone(t + 0.66, 0.1, { type: 'triangle', freq: 180, to: 120, glide: 0.08, gain: 0.08, attack: 0.002 });
    },
  };

  // ---------------------------------------------------------------- music ---
  function trackVoice(node, end) {
    if (node) musicVoices.push({ node, end });
  }

  function musicNote(t, dur, freq, gain, o = {}) {
    if (!ctx) return;
    const span = Math.max(0.05, dur);
    const osc = tone(t, span, {
      type: o.type || 'triangle',
      freq,
      gain,
      attack: o.attack || 0.012,
      hold: o.pluck ? 0 : span * (o.holdRatio === undefined ? 0.6 : o.holdRatio),
      filterFreq: o.cutoff || 2200,
      q: 0.6,
      dest: musicFade,
    });
    trackVoice(osc, t + span + 0.05);
  }

  function scheduleBeat(barIdx, beatIdx, t) {
    const track = musicTrack;
    if (!track || !ctx) return;
    const bar = track.bars[barIdx];
    if (!bar) return;
    const bd = 60 / track.bpm;
    const mix = track.mix;
    const tense = tension;

    if (track.pattern.bassBeats.includes(beatIdx)) {
      const f = mtof(bar.bass);
      const hold = bd * track.pattern.bassHold;
      musicNote(t, hold, f, mix.bass * (1 - 0.3 * tense), {
        type: 'sine',
        cutoff: 520,
        attack: 0.02,
        holdRatio: 0.55,
      });
      musicNote(t, hold * 0.9, f * 2, mix.bass * 0.18 * (1 - 0.3 * tense), {
        type: 'sine',
        cutoff: 900,
        attack: 0.02,
        holdRatio: 0.4,
      });
    }

    if (track.pattern.chordBeats.includes(beatIdx) && tense < 0.72) {
      const cg = mix.chord * clamp(1 - tense * 1.15, 0, 1);
      if (cg > 0.004) {
        bar.chord.forEach((m, i) =>
          musicNote(t + i * 0.012, bd * track.pattern.chordHold, mtof(m), cg, {
            type: 'triangle',
            cutoff: mix.cutoff,
            attack: 0.006,
            pluck: true,
          })
        );
      }
    }

    if (tense < 0.58) {
      const lg = mix.lead * clamp(1 - (tense / 0.58) * 0.9, 0, 1);
      for (const [off, midi, len] of bar.lead) {
        if (off >= beatIdx && off < beatIdx + 1) {
          const when = t + (off - beatIdx) * bd;
          const dur = Math.max(0.08, len * bd * 0.92);
          musicNote(when, dur, mtof(midi), lg, {
            type: 'triangle',
            cutoff: mix.cutoff * 1.4,
            attack: 0.02,
            holdRatio: 0.7,
          });
          musicNote(when, dur * 0.8, mtof(midi) * 1.003, lg * 0.4, {
            type: 'sine',
            cutoff: mix.cutoff * 1.2,
            attack: 0.03,
            holdRatio: 0.6,
          });
        }
      }
    }

    if (tense > 0.48) {
      const amt = clamp((tense - 0.48) / 0.5, 0, 1);
      if (beatIdx === 0) {
        musicNote(t, 0.26, 57, 0.1 * amt, {
          type: 'sine',
          cutoff: 170,
          attack: 0.008,
          holdRatio: 0.15,
        });
        musicNote(t + 0.15, 0.18, 50, 0.055 * amt, {
          type: 'sine',
          cutoff: 150,
          attack: 0.008,
          holdRatio: 0.1,
        });
        musicNote(t, 0.14, 114, 0.03 * amt, {
          type: 'sine',
          cutoff: 320,
          attack: 0.006,
          holdRatio: 0.1,
        });
      } else if (beatIdx === 2) {
        musicNote(t, 0.2, 54, 0.07 * amt, {
          type: 'sine',
          cutoff: 150,
          attack: 0.008,
          holdRatio: 0.1,
        });
      }
    }
  }

  function pumpMusic() {
    musicTimer = 0;
    const gen = musicGen;
    if (!ctx || _muted || pageHidden || !musicTrack || gen !== musicGen) return;
    const ahead = 0.25;
    try {
      // after a stall, restart the clock instead of scheduling missed beats in the past
      if (musicNextBeat < ctx.currentTime - 0.25) musicNextBeat = ctx.currentTime + 0.05;
      let guard = 0;
      while (musicNextBeat < ctx.currentTime + ahead && guard++ < 96) {
        scheduleBeat(musicBar, musicBeat, musicNextBeat);
        musicNextBeat += 60 / musicTrack.bpm;
        musicBeat += 1;
        if (musicBeat >= 3) {
          musicBeat = 0;
          musicBar = (musicBar + 1) % musicTrack.bars.length;
        }
      }
      const now = ctx.currentTime;
      musicVoices = musicVoices.filter((v) => v.end > now - 0.05);
    } catch (e) {
      return;
    }
    if (gen !== musicGen) return;
    musicTimer = setTimeout(pumpMusic, 60);
  }

  function stopMusic() {
    musicGen += 1;
    if (musicTimer) {
      clearTimeout(musicTimer);
      musicTimer = 0;
    }
    if (ctx && musicFade) {
      try {
        const t = ctx.currentTime;
        const current = Math.max(0.0001, musicFade.gain.value || 0.0001);
        musicFade.gain.cancelScheduledValues(t);
        musicFade.gain.setValueAtTime(current, t);
        musicFade.gain.linearRampToValueAtTime(0.0001, t + 0.06);
      } catch (e) {
        // ignore: audio is best-effort
      }
    }
    const stopAt = ctx ? ctx.currentTime + 0.07 : 0;
    for (const v of musicVoices) {
      try {
        v.node.stop(stopAt);
      } catch (e) {
        // node already stopped
      }
    }
    musicVoices = [];
    musicTrack = null;
    musicName = 'off';
    musicBar = 0;
    musicBeat = 0;
  }

  function startMusic(name) {
    const track = TRACKS[name];
    if (!ctx || !track) return;
    stopMusic();
    musicTrack = track;
    musicName = name;
    musicGen += 1;
    musicBar = 0;
    musicBeat = 0;
    const t0 = ctx.currentTime + 0.12;
    musicNextBeat = t0;
    try {
      // stopMusic has already ramped the bus down to silence at ~now+0.06;
      // this ramp continues from there into the new track's fade-in.
      musicFade.gain.linearRampToValueAtTime(1, t0);
    } catch (e) {
      // ignore
    }
    pumpMusic();
  }

  function music(name) {
    if (name !== 'off' && !TRACKS[name]) return;
    musicWanted = name;
    if (!ctx || !unlocked) return;
    if (name === 'off') {
      stopMusic();
      return;
    }
    if (_muted || pageHidden) {
      stopMusic();
      return;
    }
    if (musicName === name && musicTrack) return;
    startMusic(name);
  }

  function setTension(v) {
    const n = toNum(v, 0);
    tension = clamp(n, 0, 1);
    // the garden holds its breath while a late seed swells
    if (ctx && ambBus) {
      try { ambBus.gain.setTargetAtTime(dbToGain(AMB_DB) * (1 - 0.65 * tension), ctx.currentTime, 0.25); } catch (e) { /* ignore */ }
    }
  }

  // ------------------------------------------------------------ ambience ---
  // Per garden: a brown-noise wind bed (level, lowpass cutoff) plus sparse procedural life, each kind with a
  // mean gap in seconds. Night swaps birds for crickets and an owl; the glasshouse is still air and drips.
  const AMB = {
    meadow: { wind: 0.8, cutoff: 700, life: { chirp: 3 } },
    gate: { wind: 1, cutoff: 620, life: { chirp: 3.5, trill: 11 } },
    kitchen: { wind: 0.7, cutoff: 900, life: { chirp: 2.6, bee: 8 } },
    walled: { wind: 0.5, cutoff: 480, life: { chirp: 6, pigeon: 10 } },
    glass: { wind: 0.16, cutoff: 320, life: { drip: 1.9 } },
    moon: { wind: 0.55, cutoff: 380, life: { cricket: 0.8, owl: 15 } },
  };
  function getWind() {
    if (windBuffer) return windBuffer;
    const len = Math.floor(ctx.sampleRate * 4), seam = 4000;
    const raw = new Float32Array(len + seam);
    let last = 0;
    for (let i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last * 3.5; }
    // crossfade the run-on tail into the head so the 4 s loop has no seam
    for (let i = 0; i < seam; i++) { const k = i / seam; raw[i] = raw[i] * k + raw[len + i] * (1 - k); }
    windBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    windBuffer.getChannelData(0).set(raw.subarray(0, len));
    return windBuffer;
  }
  const AMB_LIFE = {
    chirp(t) {
      const n = 2 + Math.floor(Math.random() * 3), f = 2600 + Math.random() * 1600;
      for (let i = 0; i < n; i++) tone(t + i * 0.11, 0.07, { type: 'sine', freq: f * (1 + i * 0.04), to: f * 0.78, glide: 0.06, gain: 0.035, attack: 0.004, dest: ambBus });
    },
    trill(t) {
      const f = 3800 + Math.random() * 600;
      for (let i = 0; i < 10; i++) tone(t + i * 0.055, 0.045, { type: 'sine', freq: f - i * 60, to: f - i * 60 - 400, glide: 0.04, gain: 0.03, attack: 0.003, dest: ambBus });
    },
    bee(t) {
      const dur = 1.2 + Math.random();
      tone(t, dur, { type: 'sawtooth', freq: 190 + Math.random() * 30, to: 210, glide: dur, gain: 0.018, attack: 0.3, hold: dur * 0.5, filterFreq: 900, q: 1.2, dest: ambBus });
    },
    pigeon(t) {
      [[0, 0.32, 410], [0.4, 0.5, 440], [1, 0.3, 400]].forEach(([dt, d, f]) => tone(t + dt, d, { type: 'sine', freq: f, to: f * 0.9, glide: d, gain: 0.04, attack: 0.06, hold: d * 0.5, filterFreq: 900, dest: ambBus }));
    },
    drip(t) {
      const f = 1100 + Math.random() * 700;
      tone(t, 0.12, { type: 'sine', freq: f, to: f * 1.6, glide: 0.05, gain: 0.03, attack: 0.002, dest: ambBus });
    },
    cricket(t) {
      const f = 4100 + Math.random() * 300, n = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) tone(t + i * 0.045, 0.025, { type: 'sine', freq: f, gain: 0.016, attack: 0.002, dest: ambBus });
    },
    owl(t) {
      [[0, 0.45], [0.75, 0.9]].forEach(([dt, d]) => tone(t + dt, d, { type: 'sine', freq: 400, to: 360, glide: d, gain: 0.045, attack: 0.08, hold: d * 0.5, filterFreq: 700, dest: ambBus }));
    },
  };
  function stopAmbience(fade = 0.8) {
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
    if (ambBed && ctx) {
      const { src, lfo, gain } = ambBed, t = ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.linearRampToValueAtTime(0.0001, t + fade);
        src.stop(t + fade + 0.05); lfo.stop(t + fade + 0.05);
      } catch (e) { /* already stopped */ }
    }
    ambBed = null;
    ambName = 'off';
  }
  function startAmbience(name) {
    const p = AMB[name];
    if (!ctx || !ambBus || !p) return;
    stopAmbience();
    try {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = getWind(); src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(p.cutoff, t); lp.Q.setValueAtTime(0.5, t);
      const gain = ctx.createGain();
      const level = 0.16 * p.wind;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(level, t + 1.2);
      // slow gusts: an LFO swells the wind level by about a third
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(0.07 + Math.random() * 0.05, t);
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(level * 0.35, t);
      lfo.connect(depth); depth.connect(gain.gain);
      src.connect(lp); lp.connect(gain); gain.connect(ambBus);
      src.start(t, Math.random() * 3); lfo.start(t);
      ambBed = { src, lfo, gain };
      ambName = name;
      ambNext = {};
      for (const kind of Object.keys(p.life)) ambNext[kind] = t + 0.8 + Math.random() * p.life[kind];
      pumpAmbience();
    } catch (e) {
      ambBed = null;
    }
  }
  function pumpAmbience() {
    ambTimer = 0;
    const p = AMB[ambName];
    if (!ctx || _muted || pageHidden || !p) return;
    const horizon = ctx.currentTime + 0.4;
    try {
      for (const kind of Object.keys(p.life)) {
        // after a hidden tab or a stall, restart the clock instead of firing every missed call at once
        if (ambNext[kind] < ctx.currentTime - 0.5) ambNext[kind] = ctx.currentTime + Math.random() * p.life[kind];
        while (ambNext[kind] < horizon) {
          AMB_LIFE[kind](Math.max(ctx.currentTime + 0.01, ambNext[kind]));
          ambNext[kind] += p.life[kind] * (0.4 + Math.random() * 1.2);
        }
      }
    } catch (e) {
      return;
    }
    ambTimer = setTimeout(pumpAmbience, 200);
  }
  function ambience(name) {
    if (name !== 'off' && !AMB[name]) return;
    ambWanted = name;
    if (!ctx || !unlocked) return;
    if (name === 'off' || _muted || pageHidden) { stopAmbience(); return; }
    if (ambName === name && ambBed) return;
    startAmbience(name);
  }

  function duckMusic() {
    if (!ctx || !duckGain || _muted) return;
    try {
      const t = ctx.currentTime;
      const g = duckGain.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0.5, t, 0.04);
      g.setTargetAtTime(1, t + 1.2, 0.3);
    } catch (e) {
      // ignore
    }
  }

  // ----------------------------------------------------------------- sfx ---
  function sfx(name, opts) {
    if (typeof name !== 'string' || !ctx || _muted || pageHidden) return;
    const fn = SFX[name];
    if (!fn) return;
    const o = opts && typeof opts === 'object' ? opts : {};
    try {
      fn(o);
    } catch (e) {
      // a broken sound must never break the game
    }
    if (DUCK_NAMES.has(name)) duckMusic();
  }

  // ----------------------------------------------------------- lifecycle ---
  function resumeCtx() {
    if (!ctx) return;
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {
      // ignore
    }
  }

  function unlock() {
    try {
      if (!ctx) {
        const AC = getAC();
        if (!AC) return;
        ctx = new AC();
        try {
          buildGraph();
        } catch (e) {
          try {
            if (ctx && ctx.close) ctx.close();
          } catch (ignored) {}
          ctx = null;
          return;
        }
      }
      unlocked = true;
      if (ctx.state === 'suspended') resumeCtx();
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(_muted ? 0.0001 : MASTER_GAIN, t, 0.02);
      if (!_muted && !pageHidden && musicWanted !== 'off' && !musicTrack) startMusic(musicWanted);
      if (!_muted && !pageHidden && ambWanted !== 'off' && !ambBed) startAmbience(ambWanted);
    } catch (e) {
      ctx = null;
      master = null;
    }
  }

  function setMuted(v) {
    _muted = Boolean(v);
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(_muted ? 0.0001 : MASTER_GAIN, t, 0.03);
    } catch (e) {
      // ignore
    }
    if (_muted) {
      stopMusic();
      stopAmbience(0.05);
      return;
    }
    if (ctx.state === 'suspended' && !pageHidden) resumeCtx();
    if (!pageHidden && musicWanted !== 'off' && !musicTrack) startMusic(musicWanted);
    if (!pageHidden && ambWanted !== 'off' && !ambBed) startAmbience(ambWanted);
  }

  function onVisibility() {
    const hidden =
      typeof document !== 'undefined' &&
      (document.hidden === true || document.visibilityState === 'hidden');
    if (hidden === pageHidden) return;
    pageHidden = hidden;
    if (hidden) {
      if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
      musicGen += 1;
      if (musicTimer) {
        clearTimeout(musicTimer);
        musicTimer = 0;
      }
      if (ctx && ctx.state === 'running') {
        try {
          const p = ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (e) {
          // ignore
        }
      }
      return;
    }
    if (!ctx || !unlocked || _muted) return;
    if (ctx.state === 'suspended') resumeCtx();
    if (ambBed) pumpAmbience();
    else if (ambWanted !== 'off') startAmbience(ambWanted);
    if (musicTrack) {
      musicGen += 1;
      musicNextBeat = Math.max(musicNextBeat, ctx.currentTime + 0.08);
      pumpMusic();
    } else if (musicWanted !== 'off') {
      startMusic(musicWanted);
    }
  }

  if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
    try {
      document.addEventListener('visibilitychange', onVisibility);
    } catch (e) {
      // no document events available
    }
  }

  return {
    unlock,
    setMuted,
    get muted() {
      return _muted;
    },
    set muted(v) {
      setMuted(v);
    },
    sfx,
    music,
    setTension,
    ambience,
  };
}
