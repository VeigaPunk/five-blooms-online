// Five Blooms — stage renderer.
// Flat vector garden: ink outlines, afternoon sky, lawn stripes, loam beds,
// seven hand-drawn bloom silhouettes, five host busts and two gardeners.
// All copy is DOM-owned; this module draws no text.

import {
  STAGE, SLOT_X, BED_Y, PLOT, BLOOM_RISE, BLOOM_R, PORTRAIT, BOOTH_X, BOOTH_PORTRAIT, bloomPoint,
} from './layout.js';

const TAU = Math.PI * 2;
const INK = '#2b1d14';
const LAWN = '#6fae4f';
const LAWN_DARK = '#5b9640';
const LOAM = '#7a4a2a';
const LOAM_RIM = '#5a341c';
const GRAVEL = '#d9c49a';
const PARCHMENT = '#f5e6c8';
const PARCHMENT_HI = '#fff6df';
const WOOD = '#8a5a32';
const WOOD_DARK = '#6b4325';
const BRASS = '#e0b040';
const BRASS_DARK = '#9a6a14';
const FROST_ICE = '#dff4ff';
const FROST_MID = '#8fd0f0';
const FROST_INK = '#2d5d7a';

const SKY_DAY = ['#ffe7b3', '#f7b977'];
const SKY_DUSK = ['#2c3460', '#6a5a9c'];

// Light per garden on the table screen (host index). Title and hosts screens keep BASE_LIGHT.
// sun: disc position; haze: how far the distant hedge fades toward the horizon colour (aerial perspective);
// rays: rgb of the light shafts drawn each frame; lawn: optional tint mixed into the lawn stripes.
const BASE_LIGHT = { sky: SKY_DAY, sun: [806, 84], hedge: '#4d7c3a', clouds: true, haze: 0, halo: false };
const GARDEN_LIGHT = [
  { ...BASE_LIGHT, haze: 0.2, halo: true, rays: '255,232,176' },                                                   // Allotment Gate: late afternoon
  { sky: ['#cfe9f0', '#fff1cf'], sun: [612, 72], hedge: '#4f8a3e', clouds: true, haze: 0.22, halo: true, rays: '255,251,226', lawn: ['#79b955', 0.35] }, // Kitchen Garden: morning
  { sky: ['#ffd38f', '#f0925a'], sun: [690, 54], hedge: '#56703a', clouds: false, haze: 0.18, halo: true, rays: '255,206,140', lawn: ['#8aa94a', 0.22] }, // Walled Garden: golden hour
  { sky: ['#e8f5ea', '#bfe2d3'], sun: [520, 60], hedge: '#4f8a5a', clouds: false, haze: 0.25, halo: true, rays: '236,255,240', lawn: ['#6fb08a', 0.3] }, // Glasshouse: green, diffused
  { sky: SKY_DUSK, moon: [640, 76], hedge: '#25335a', clouds: false, haze: 0, halo: true },                          // Moon Garden: dusk
];
// Horizontal offset of a cast shadow on the soil: away from the sun (or moon), at most 8 px.
function shadowDx(host) {
  const L = GARDEN_LIGHT[host] || BASE_LIGHT;
  const sx = (L.sun || L.moon)[0];
  return clamp(-(sx - 480) / 40, -8, 8);
}

const FALLBACK_COLOURS = ['#e2413b', '#f08a24', '#f4cf2c', '#4cc38a', '#3f7fe0', '#8a4fd8', '#f27fb2'];
const PETAL_KIND = ['round', 'star', 'cup', 'bell', 'spike', 'fan', 'heart'];
const PETAL_COUNT = { round: 6, star: 8, cup: 5, bell: 5, spike: 10, fan: 5, heart: 5 };

const HOST_ART = [
  { coat: '#4f7a3a', coat2: '#3c5e2c', skin: '#f2c9a0', hair: '#efe6d8', accent: '#7a5a3a', cloth: '#c9b48c' },
  { coat: '#3f6f78', coat2: '#2f565e', skin: '#f6d2ae', hair: '#8a5a32', accent: '#d9534f', cloth: '#f0d9b8' },
  { coat: '#2f4a6a', coat2: '#233a54', skin: '#e9b98e', hair: '#cfc6b8', accent: '#c9a227', cloth: '#e7e0cf' },
  { coat: '#5a3d7a', coat2: '#452c5e', skin: '#f4d3b4', hair: '#3a2a4a', accent: '#8a4fd8', cloth: '#f2e2c8' },
  { coat: '#232a52', coat2: '#171c3a', skin: '#b3ab9c', hair: '#20203a', accent: '#8fd0f0', cloth: '#3a3f72' },
];
const GARB_L = { coat: '#4c8a45', coat2: '#376b33', skin: '#f0c49a', hair: '#6b4325', accent: '#d8b45a', cloth: '#e8dcc2' };
const GARB_R = { coat: '#3f6fb0', coat2: '#2e5387', skin: '#e8b78c', hair: '#3b2a20', accent: '#c4553a', cloth: '#f3e3c4' };

// ---------- small maths / colour helpers ----------
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function hex2rgb(h) {
  let s = String(h || '#000').replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb2hex(r, g, b) {
  const to = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}
function mix(a, b, t) {
  const A = hex2rgb(a), B = hex2rgb(b);
  return rgb2hex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}
function shade(h, p) { return p >= 0 ? mix(h, '#ffffff', p) : mix(h, '#000000', -p); }
function rgba(h, a) { const c = hex2rgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  const u = clamp(t, 0, 1) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}
function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

function ellipsePath(g, cx, cy, rx, ry, rot = 0) {
  g.beginPath();
  g.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
}
function inkFill(g, fill, lw = 3, ink = INK) {
  g.fillStyle = fill; g.fill();
  if (lw > 0) { g.lineWidth = lw; g.strokeStyle = ink; g.stroke(); }
}
function inkLine(g, lw = 3, ink = INK) { g.lineWidth = lw; g.strokeStyle = ink; g.stroke(); }
function rrPath(g, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  g.beginPath();
  g.moveTo(x + q, y);
  g.lineTo(x + w - q, y); g.quadraticCurveTo(x + w, y, x + w, y + q);
  g.lineTo(x + w, y + h - q); g.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  g.lineTo(x + q, y + h); g.quadraticCurveTo(x, y + h, x, y + h - q);
  g.lineTo(x, y + q); g.quadraticCurveTo(x, y, x + q, y);
  g.closePath();
}
function colourHex(scene, value) {
  const c = scene && scene.colours && scene.colours[value];
  return (c && c.hex) || FALLBACK_COLOURS[((value % 7) + 7) % 7];
}

// ---------- petal silhouettes (local +x is the petal tip direction) ----------
function petalPath(g, kind, len, wid) {
  g.beginPath();
  if (kind === 'round') {
    g.ellipse(len * 0.5, 0, len * 0.52, wid * 0.5, 0, 0, TAU);
  } else if (kind === 'star') {
    g.moveTo(0, -wid * 0.5);
    g.quadraticCurveTo(len * 0.6, -wid * 0.22, len, 0);
    g.quadraticCurveTo(len * 0.6, wid * 0.22, 0, wid * 0.5);
    g.quadraticCurveTo(len * 0.2, 0, 0, -wid * 0.5);
  } else if (kind === 'cup') {
    g.moveTo(0, -wid * 0.26);
    g.quadraticCurveTo(len * 0.62, -wid * 0.62, len, -wid * 0.44);
    g.quadraticCurveTo(len * 1.06, 0, len, wid * 0.44);
    g.quadraticCurveTo(len * 0.62, wid * 0.62, 0, wid * 0.26);
    g.quadraticCurveTo(len * 0.3, 0, 0, -wid * 0.26);
  } else if (kind === 'bell') {
    g.moveTo(0, -wid * 0.24);
    g.bezierCurveTo(len * 0.5, -wid * 0.52, len * 0.92, -wid * 0.34, len, 0);
    g.bezierCurveTo(len * 0.9, wid * 0.3, len * 0.72, wid * 0.22, len * 0.8, wid * 0.46);
    g.quadraticCurveTo(len * 0.58, wid * 0.34, len * 0.42, wid * 0.5);
    g.bezierCurveTo(len * 0.3, wid * 0.2, len * 0.12, wid * 0.24, 0, wid * 0.24);
    g.closePath();
  } else if (kind === 'spike') {
    g.moveTo(0, -wid * 0.22);
    g.quadraticCurveTo(len * 0.7, -wid * 0.32, len, 0);
    g.quadraticCurveTo(len * 0.7, wid * 0.32, 0, wid * 0.22);
    g.closePath();
  } else if (kind === 'fan') {
    g.moveTo(0, 0);
    g.arc(0, 0, len, -0.38, 0.38);
    g.closePath();
  } else { // heart
    g.moveTo(0, -wid * 0.3);
    g.bezierCurveTo(len * 0.42, -wid * 0.98, len * 1.02, -wid * 0.66, len, -wid * 0.1);
    g.quadraticCurveTo(len * 0.72, 0, len, wid * 0.1);
    g.bezierCurveTo(len * 1.02, wid * 0.66, len * 0.42, wid * 0.98, 0, wid * 0.3);
    g.quadraticCurveTo(len * 0.14, 0, 0, -wid * 0.3);
  }
  g.closePath();
}

// A bloom head. colourIdx selects both silhouette and (via scene) colour.
function drawBloom(g, scene, colourIdx, x, y, r, time, phase = 0, opts = {}) {
  const wilt = clamp(opts.wilt || 0, 0, 1);
  const open = opts.open == null ? 1 : clamp(opts.open, 0.001, 1.25);
  const s = Math.max(0.05, open) * (1 - 0.14 * wilt);
  let col = colourHex(scene, colourIdx);
  let dark = shade(col, -0.28);
  let lite = shade(col, 0.3);
  if (wilt > 0) {
    col = mix(col, '#b9bcbc', 0.72 * wilt);
    dark = mix(dark, '#8b9292', 0.72 * wilt);
    lite = mix(lite, '#d7dad7', 0.72 * wilt);
  }
  const kind = PETAL_KIND[((colourIdx % 7) + 7) % 7];
  const count = PETAL_COUNT[kind];
  const spin = (phase + (opts.spin || 0)) * 0.35 + (wilt ? 0 : Math.sin(time * 0.6 + phase) * 0.03);
  const lw = 2.8 / Math.max(0.35, s);

  g.save();
  g.translate(x, y);
  g.rotate(opts.rot || 0);
  g.scale(s, s);

  const len = r * (kind === 'spike' ? 0.86 : kind === 'heart' ? 0.76 : 0.68);
  const wid = r * ({ round: 0.68, star: 0.36, cup: 0.5, bell: 0.42, spike: 0.34, fan: 0.34, heart: 0.5 }[kind]);
  g.lineJoin = 'round';
  const petalLw = (kind === 'spike' || kind === 'star' ? 2.1 : 2.8) / Math.max(0.35, s);

  // Petals: two staggered rings for full-looking heads.
  const rings = (kind === 'round' || kind === 'heart') ? 2 : 1;
  for (let ring = rings - 1; ring >= 0; ring--) {
    const scale = ring === 1 ? 0.64 : 1;
    const off = ring === 1 ? Math.PI / count + 0.2 : 0;
    for (let i = 0; i < count; i++) {
      g.save();
      g.rotate(spin + off + (i / count) * TAU);
      if (kind === 'spike') g.rotate(Math.sin(time * 2 + i) * 0.04);
      petalPath(g, kind, len * scale, wid * scale);
      g.fillStyle = ring === 1 ? dark : col;
      g.fill();
      g.lineWidth = petalLw;
      g.strokeStyle = INK;
      g.stroke();
      if (ring === 0) {
        // one soft highlight per petal, upper side
        g.beginPath();
        g.ellipse(len * 0.46, -wid * 0.16, len * 0.2 * scale, wid * 0.12 * scale, 0, 0, TAU);
        g.fillStyle = rgba(lite, 0.5);
        g.fill();
      }
      g.restore();
    }
  }

  // centre
  const cr = r * (kind === 'fan' ? 0.22 : 0.24);
  ellipsePath(g, 0, 0, cr, cr);
  inkFill(g, mix(dark, INK, 0.35), lw);
  ellipsePath(g, 0, 0, cr * 0.6, cr * 0.6);
  g.fillStyle = mix(lite, '#f5e6c8', 0.55);
  g.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.4;
    ellipsePath(g, Math.cos(a) * cr * 0.36, Math.sin(a) * cr * 0.36, cr * 0.11, cr * 0.11);
    g.fillStyle = rgba(INK, 0.55);
    g.fill();
  }
  g.restore();
}

// ---------- stems, seeds, sprouts ----------
function drawStem(g, x, groundY, headY, bend, width = 4.6, stemCol = '#4a7f34') {
  g.beginPath();
  g.moveTo(x, groundY);
  g.quadraticCurveTo(x + bend * 0.55, (groundY + headY) / 2, x + bend, headY);
  g.lineWidth = width + 2.4; g.strokeStyle = INK; g.lineCap = 'round'; g.stroke();
  g.lineWidth = width; g.strokeStyle = stemCol; g.stroke();
}
function drawLeaf(g, x, y, dir, len, rot = 0, fill = '#5b9640') {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(dir * len * 0.6, -len * 0.42, dir * len, 0);
  g.quadraticCurveTo(dir * len * 0.55, len * 0.34, 0, 0);
  inkFill(g, fill, 2);
  g.restore();
}
function drawSeed(g, x, y, time) {
  // a fat seed resting in the plot, with a tiny sheen
  ellipsePath(g, x, y - 3, 8, 5.5, -0.2);
  inkFill(g, '#6b4325', 2.4);
  ellipsePath(g, x - 2, y - 4, 3, 2, -0.3);
  g.fillStyle = 'rgba(255,245,220,0.45)'; g.fill();
}
function drawPlot(g, x, y, night) {
  ellipsePath(g, x, y + 3, PLOT.rx + 3, PLOT.ry + 3);
  inkFill(g, night ? mix(LOAM_RIM, '#1a2038', 0.35) : LOAM_RIM, 3);
  ellipsePath(g, x, y, PLOT.rx, PLOT.ry);
  inkFill(g, night ? mix(LOAM, '#2a2f4a', 0.3) : LOAM, 2);
  ellipsePath(g, x, y - 1, PLOT.rx * 0.72, PLOT.ry * 0.6);
  g.fillStyle = night ? '#332f45' : '#4c2c18';
  g.fill();
  for (let i = 0; i < 3; i++) {
    ellipsePath(g, x - 9 + i * 9, y - 1 + (i % 2) * 2, 2, 1.2);
    g.fillStyle = 'rgba(43,29,20,0.5)'; g.fill();
  }
}

// ---------- portraits ----------
function faceBase(g, U, V, iw, ih, pal, mood, time, opts = {}) {
  const eyeY = opts.eyeY == null ? 0.455 : opts.eyeY;
  const eyeL = U(0.437), eyeR = U(0.563);
  const eyeRr = Math.max(1.6, iw * 0.018);
  const ink = INK;
  const pleased = mood === 'pleased', cross = mood === 'cross';
  g.lineCap = 'round';
  // eyes
  if (pleased && !opts.keepEyes) {
    g.beginPath();
    g.moveTo(eyeL - iw * 0.026, V(eyeY));
    g.quadraticCurveTo(eyeL, V(eyeY - 0.026), eyeL + iw * 0.026, V(eyeY));
    g.moveTo(eyeR - iw * 0.026, V(eyeY));
    g.quadraticCurveTo(eyeR, V(eyeY - 0.026), eyeR + iw * 0.026, V(eyeY));
    inkLine(g, 3, ink);
  } else {
    ellipsePath(g, eyeL, V(eyeY), eyeRr, eyeRr * 1.15);
    g.fillStyle = opts.eyeColour || ink; g.fill();
    ellipsePath(g, eyeR, V(eyeY), eyeRr, eyeRr * 1.15);
    g.fillStyle = opts.eyeColour || ink; g.fill();
    if (!opts.glow) {
      ellipsePath(g, eyeL - eyeRr * 0.3, V(eyeY) - eyeRr * 0.35, eyeRr * 0.3, eyeRr * 0.3);
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
      ellipsePath(g, eyeR - eyeRr * 0.3, V(eyeY) - eyeRr * 0.35, eyeRr * 0.3, eyeRr * 0.3);
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
    }
  }
  // brows
  g.beginPath();
  if (cross) {
    g.moveTo(eyeL - iw * 0.034, V(eyeY - 0.065));
    g.lineTo(eyeL + iw * 0.034, V(eyeY - 0.04));
    g.moveTo(eyeR + iw * 0.034, V(eyeY - 0.065));
    g.lineTo(eyeR - iw * 0.034, V(eyeY - 0.04));
  } else if (pleased) {
    g.moveTo(eyeL - iw * 0.034, V(eyeY - 0.052));
    g.quadraticCurveTo(eyeL, V(eyeY - 0.075), eyeL + iw * 0.034, V(eyeY - 0.052));
    g.moveTo(eyeR - iw * 0.034, V(eyeY - 0.052));
    g.quadraticCurveTo(eyeR, V(eyeY - 0.075), eyeR + iw * 0.034, V(eyeY - 0.052));
  } else {
    g.moveTo(eyeL - iw * 0.032, V(eyeY - 0.058));
    g.quadraticCurveTo(eyeL, V(eyeY - 0.068), eyeL + iw * 0.03, V(eyeY - 0.056));
    g.moveTo(eyeR - iw * 0.03, V(eyeY - 0.056));
    g.quadraticCurveTo(eyeR, V(eyeY - 0.068), eyeR + iw * 0.032, V(eyeY - 0.058));
  }
  inkLine(g, opts.browWidth || 2.6, opts.browColour || ink);
  // nose
  g.beginPath();
  g.moveTo(U(0.5), V(0.49));
  g.quadraticCurveTo(U(0.515), V(0.535), U(0.488), V(0.545));
  inkLine(g, 2.4, opts.noseColour || shade(pal.skin, -0.3));
  // mouth
  g.beginPath();
  if (pleased) {
    g.moveTo(U(0.456), V(0.585));
    g.quadraticCurveTo(U(0.5), V(0.645), U(0.544), V(0.585));
    inkLine(g, 3, ink);
  } else if (cross) {
    g.moveTo(U(0.462), V(0.61));
    g.quadraticCurveTo(U(0.5), V(0.565), U(0.538), V(0.61));
    inkLine(g, 3, ink);
  } else {
    g.moveTo(U(0.47), V(0.592));
    g.quadraticCurveTo(U(0.5), V(0.61), U(0.53), V(0.592));
    inkLine(g, 2.6, ink);
  }
  // blush
  if (pleased || opts.blush) {
    for (const bx of [0.395, 0.605]) {
      ellipsePath(g, U(bx), V(0.535), iw * 0.042, ih * 0.024);
      g.fillStyle = rgba('#ef8f7a', opts.blush ? 0.55 : 0.4); g.fill();
    }
  }
}

function hatCap(g, U, V, iw, ih, pal, time) {
  // Old Wren flat cap
  g.beginPath();
  g.moveTo(U(0.30), V(0.385));
  g.quadraticCurveTo(U(0.28), V(0.235), U(0.5), V(0.22));
  g.quadraticCurveTo(U(0.72), V(0.23), U(0.72), V(0.37));
  g.quadraticCurveTo(U(0.6), V(0.40), U(0.47), V(0.375));
  g.quadraticCurveTo(U(0.38), V(0.39), U(0.30), V(0.385));
  g.closePath();
  inkFill(g, '#7d5a36', 3);
  // brim jutting to the right
  g.beginPath();
  g.moveTo(U(0.40), V(0.36));
  g.quadraticCurveTo(U(0.68), V(0.35), U(0.86), V(0.40));
  g.quadraticCurveTo(U(0.70), V(0.445), U(0.42), V(0.405));
  g.closePath();
  inkFill(g, '#684827', 3);
  g.beginPath();
  g.moveTo(U(0.45), V(0.255));
  g.quadraticCurveTo(U(0.52), V(0.24), U(0.6), V(0.26));
  inkLine(g, 2, shade('#7d5a36', -0.3));
}

function hatScarf(g, U, V, iw, ih, pal, time) {
  // Mabel Thorn headscarf
  g.beginPath();
  g.moveTo(U(0.29), V(0.52));
  g.quadraticCurveTo(U(0.24), V(0.30), U(0.42), V(0.215));
  g.quadraticCurveTo(U(0.58), V(0.17), U(0.7), V(0.27));
  g.quadraticCurveTo(U(0.78), V(0.36), U(0.74), V(0.52));
  g.quadraticCurveTo(U(0.64), V(0.45), U(0.58), V(0.33));
  g.quadraticCurveTo(U(0.5), V(0.27), U(0.42), V(0.34));
  g.quadraticCurveTo(U(0.35), V(0.44), U(0.29), V(0.52));
  g.closePath();
  inkFill(g, '#d9534f', 3);
  // polka dots
  for (let i = 0; i < 6; i++) {
    const u = 0.34 + hash(i + 2) * 0.36, v = 0.25 + hash(i + 9) * 0.16;
    ellipsePath(g, U(u), V(v), iw * 0.012, ih * 0.012);
    g.fillStyle = 'rgba(255,246,223,0.8)'; g.fill();
  }
  // knot and tails on the right
  ellipsePath(g, U(0.755), V(0.44), iw * 0.045, ih * 0.04);
  inkFill(g, '#b83f3c', 2.6);
  g.beginPath();
  g.moveTo(U(0.75), V(0.47));
  g.quadraticCurveTo(U(0.86), V(0.56), U(0.83), V(0.66));
  g.quadraticCurveTo(U(0.77), V(0.58), U(0.73), V(0.5));
  g.closePath();
  inkFill(g, '#c44845', 2.4);
  // cheek curls peeking out
  for (const [u, v] of [[0.31, 0.55], [0.69, 0.55]]) {
    ellipsePath(g, U(u), V(v), iw * 0.045, ih * 0.05);
    inkFill(g, pal.hair, 2.2);
  }
}

function hatTricorn(g, U, V, iw, ih, pal, time) {
  // Captain Ferrow tricorn
  g.beginPath();
  g.moveTo(U(0.16), V(0.30));
  g.quadraticCurveTo(U(0.24), V(0.30), U(0.28), V(0.235));
  g.quadraticCurveTo(U(0.34), V(0.16), U(0.5), V(0.16));
  g.quadraticCurveTo(U(0.66), V(0.16), U(0.72), V(0.235));
  g.quadraticCurveTo(U(0.76), V(0.30), U(0.84), V(0.30));
  g.quadraticCurveTo(U(0.7), V(0.365), U(0.5), V(0.37));
  g.quadraticCurveTo(U(0.3), V(0.365), U(0.16), V(0.30));
  g.closePath();
  inkFill(g, '#243b58', 3);
  // upturned brim peaks
  g.beginPath();
  g.moveTo(U(0.17), V(0.30));
  g.quadraticCurveTo(U(0.11), V(0.24), U(0.16), V(0.20));
  g.quadraticCurveTo(U(0.23), V(0.23), U(0.26), V(0.27));
  g.closePath();
  inkFill(g, '#1c2f47', 2.6);
  g.beginPath();
  g.moveTo(U(0.83), V(0.30));
  g.quadraticCurveTo(U(0.89), V(0.24), U(0.84), V(0.20));
  g.quadraticCurveTo(U(0.77), V(0.23), U(0.74), V(0.27));
  g.closePath();
  inkFill(g, '#1c2f47', 2.6);
  // gold trim
  g.beginPath();
  g.moveTo(U(0.19), V(0.315));
  g.quadraticCurveTo(U(0.5), V(0.355), U(0.81), V(0.315));
  inkLine(g, 2.4, BRASS);
  // white cockade
  ellipsePath(g, U(0.70), V(0.245), iw * 0.035, ih * 0.032);
  inkFill(g, '#efe9d8', 2);
  ellipsePath(g, U(0.70), V(0.245), iw * 0.012, ih * 0.012);
  g.fillStyle = '#b83f3c'; g.fill();
}

function hatFeather(g, U, V, iw, ih, pal, time) {
  // Lady Quill's feathered hat
  ellipsePath(g, U(0.5), V(0.335), iw * 0.31, ih * 0.07);
  inkFill(g, '#6b3f8f', 3);
  g.beginPath();
  g.moveTo(U(0.36), V(0.31));
  g.quadraticCurveTo(U(0.39), V(0.17), U(0.53), V(0.14));
  g.quadraticCurveTo(U(0.65), V(0.17), U(0.64), V(0.31));
  g.closePath();
  inkFill(g, '#7d4aa3', 3);
  // hat band
  g.beginPath();
  g.moveTo(U(0.37), V(0.295));
  g.quadraticCurveTo(U(0.5), V(0.315), U(0.63), V(0.295));
  inkLine(g, 3, '#c9a227');
  // feather: broad pink plume tucked into the band
  g.save();
  g.translate(U(0.64), V(0.29));
  g.rotate(-0.18 + Math.sin(time * 1.2) * 0.025);
  const fw = iw * 0.15, fh = ih * 0.24;
  g.beginPath();
  g.moveTo(0, 4);
  g.bezierCurveTo(fw * 0.5, -fh * 0.35, fw * 1.25, -fh * 0.7, fw * 0.8, -fh * 1.02);
  g.bezierCurveTo(fw * 0.3, -fh * 0.88, -fw * 0.2, -fh * 0.32, 0, 4);
  g.closePath();
  inkFill(g, '#f27fb2', 2.6);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(fw * 0.5, -fh * 0.45, fw * 0.78, -fh * 1.0);
  inkLine(g, 1.8, '#d4578f');
  for (let i = 0; i < 4; i++) {
    const t = 0.2 + i * 0.18;
    g.beginPath();
    g.moveTo(fw * 0.78 * t, -fh * 1.0 * t);
    g.lineTo(fw * (0.78 * t + 0.3), -fh * (1.0 * t + 0.14));
    inkLine(g, 1.4, 'rgba(255,214,235,0.8)');
  }
  g.restore();
  // pince-nez
  g.strokeStyle = BRASS; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(U(0.437), V(0.455), iw * 0.045, ih * 0.045, 0, 0, TAU); g.stroke();
  g.beginPath(); g.ellipse(U(0.563), V(0.455), iw * 0.045, ih * 0.045, 0, 0, TAU); g.stroke();
  g.beginPath(); g.moveTo(U(0.482), V(0.455)); g.lineTo(U(0.518), V(0.455));
  g.strokeStyle = BRASS; g.stroke();
  g.beginPath();
  g.moveTo(U(0.608), V(0.475));
  g.quadraticCurveTo(U(0.66), V(0.57), U(0.62), V(0.63));
  inkLine(g, 1.4, BRASS);
  // pearl earrings
  for (const u of [0.305, 0.695]) {
    ellipsePath(g, U(u), V(0.545), iw * 0.016, ih * 0.016);
    inkFill(g, '#f7f0e0', 1.6);
  }
}

function hatHood(g, U, V, iw, ih, pal, time) {
  // Night Warden: hood shell with a real face opening, lantern held low
  g.beginPath();
  g.ellipse(U(0.5), V(0.365), iw * 0.335, ih * 0.355, 0, 0, TAU);
  g.ellipse(U(0.5), V(0.455), iw * 0.205, ih * 0.245, 0, 0, TAU);
  g.fillStyle = '#1d2244';
  g.fill('evenodd');
  g.beginPath(); g.ellipse(U(0.5), V(0.365), iw * 0.335, ih * 0.355, 0, 0, TAU);
  g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(U(0.5), V(0.455), iw * 0.205, ih * 0.245, 0, 0, TAU);
  g.lineWidth = 2.6; g.strokeStyle = INK; g.stroke();
  // hood drape over the shoulders
  for (const dir of [-1, 1]) {
    g.beginPath();
    g.moveTo(U(0.5), V(0.36));
    g.quadraticCurveTo(U(0.5 + dir * 0.42), V(0.42), U(0.5 + dir * 0.36), V(0.72));
    g.quadraticCurveTo(U(0.5 + dir * 0.31), V(0.9), U(0.5 + dir * 0.2), V(0.86));
    g.closePath();
    inkFill(g, '#252b56', 3);
  }
  // rim highlight + moon pin
  g.beginPath();
  g.moveTo(U(0.29), V(0.31));
  g.quadraticCurveTo(U(0.34), V(0.14), U(0.5), V(0.115));
  inkLine(g, 2.2, '#4a4f86');
  const mx = U(0.745), my = V(0.235);
  g.beginPath();
  g.arc(mx, my, iw * 0.045, 0.55, TAU - 0.55);
  g.strokeStyle = BRASS; g.lineWidth = 3.4; g.stroke();
  ellipsePath(g, mx + iw * 0.012, my - ih * 0.004, iw * 0.018, ih * 0.018);
  g.fillStyle = 'rgba(224,176,64,0.45)'; g.fill();
  // staff + lantern, held low in front of the coat
  g.beginPath();
  g.moveTo(U(0.15), V(1.05));
  g.lineTo(U(0.19), V(0.42));
  inkLine(g, 4.4, '#4a3a2a');
  g.beginPath();
  g.moveTo(U(0.19), V(0.44));
  g.lineTo(U(0.28), V(0.5));
  inkLine(g, 3, '#4a3a2a');
  g.beginPath();
  g.moveTo(U(0.28), V(0.5));
  g.lineTo(U(0.28), V(0.6));
  inkLine(g, 2, '#4a3a2a');
  const lx = U(0.28), ly = V(0.69);
  const flick = 0.86 + Math.sin(time * 5.2) * 0.14;
  ellipsePath(g, lx, ly, iw * 0.15 * flick, ih * 0.14 * flick);
  g.fillStyle = 'rgba(244,207,44,0.14)'; g.fill();
  ellipsePath(g, lx, ly, iw * 0.1 * flick, ih * 0.095 * flick);
  g.fillStyle = 'rgba(244,207,44,0.22)'; g.fill();
  rrPath(g, lx - iw * 0.058, ly - ih * 0.07, iw * 0.116, ih * 0.14, iw * 0.022);
  inkFill(g, '#f4cf2c', 2.6);
  g.beginPath();
  g.moveTo(lx - iw * 0.058, ly - ih * 0.082);
  g.quadraticCurveTo(lx, ly - ih * 0.12, lx + iw * 0.058, ly - ih * 0.082);
  inkLine(g, 2.2, '#4a3a2a');
  g.beginPath();
  g.moveTo(lx - iw * 0.05, ly - ih * 0.008);
  g.lineTo(lx + iw * 0.05, ly - ih * 0.008);
  inkLine(g, 1.8, 'rgba(154,106,20,0.9)');
  ellipsePath(g, lx - iw * 0.018, ly - ih * 0.028, iw * 0.012, ih * 0.016);
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill();
}

function drawPortraitShape(g, who, ix, iy, iw, ih, mood, time) {
  const isHost = typeof who === 'number';
  const idx = isHost ? ((who % 5) + 5) % 5 : -1;
  const pal = isHost ? HOST_ART[idx] : (who === 'right' ? GARB_R : GARB_L);
  const U = u => ix + u * iw;
  const V = v => iy + v * ih;
  const bob = Math.sin(time * 1.7 + (idx + 1) * 2.1) * 0.008 * ih;
  g.save();
  g.translate(0, bob);

  // shoulders / bust
  g.beginPath();
  g.moveTo(U(0.06), V(1.12));
  g.quadraticCurveTo(U(0.12), V(0.73), U(0.36), V(0.68));
  g.quadraticCurveTo(U(0.5), V(0.64), U(0.64), V(0.68));
  g.quadraticCurveTo(U(0.88), V(0.73), U(0.94), V(1.12));
  g.closePath();
  inkFill(g, pal.coat, 3);
  // coat lapels
  g.beginPath();
  g.moveTo(U(0.38), V(0.72));
  g.lineTo(U(0.5), V(0.93));
  g.lineTo(U(0.44), V(1.06));
  g.lineTo(U(0.32), V(0.83));
  g.closePath();
  g.fillStyle = pal.coat2; g.fill();
  g.beginPath();
  g.moveTo(U(0.62), V(0.72));
  g.lineTo(U(0.5), V(0.93));
  g.lineTo(U(0.56), V(1.06));
  g.lineTo(U(0.68), V(0.83));
  g.closePath();
  g.fillStyle = pal.coat2; g.fill();
  // shirt / neckerchief
  g.beginPath();
  g.moveTo(U(0.42), V(0.7));
  g.lineTo(U(0.5), V(0.82));
  g.lineTo(U(0.58), V(0.7));
  g.closePath();
  g.fillStyle = pal.cloth; g.fill();
  if (!isHost || idx === 1 || idx === 3) {
    g.beginPath();
    g.moveTo(U(0.5), V(0.79));
    g.lineTo(U(0.42), V(0.92));
    g.lineTo(U(0.5), V(0.9));
    g.lineTo(U(0.58), V(0.92));
    g.closePath();
    inkFill(g, pal.accent, 2.4);
  }
  // neck
  rrPath(g, U(0.44), V(0.59), iw * 0.12, ih * 0.18, iw * 0.02);
  inkFill(g, shade(pal.skin, -0.12), 2.6);
  // ears
  for (const u of [0.31, 0.69]) {
    ellipsePath(g, U(u), V(0.475), iw * 0.045, ih * 0.055);
    inkFill(g, pal.skin, 2.4);
  }
  // head
  ellipsePath(g, U(0.5), V(0.455), iw * 0.196, ih * 0.235);
  inkFill(g, pal.skin, 3);
  // hair at the sides / under hats
  if (isHost && (idx === 0 || idx === 2)) {
    for (const u of [0.32, 0.68]) {
      ellipsePath(g, U(u), V(0.49), iw * 0.05, ih * 0.07);
      g.fillStyle = pal.hair; g.fill();
    }
  } else if (!isHost) {
    for (const u of [0.315, 0.685]) {
      ellipsePath(g, U(u), V(0.50), iw * 0.05, ih * 0.075);
      g.fillStyle = pal.hair; g.fill();
    }
    if (who === 'left') {
      // side-parted fringe
      g.beginPath();
      g.moveTo(U(0.33), V(0.35));
      g.quadraticCurveTo(U(0.42), V(0.24), U(0.55), V(0.27));
      g.quadraticCurveTo(U(0.46), V(0.3), U(0.4), V(0.38));
      g.closePath();
      g.fillStyle = pal.hair; g.fill();
    }
  }

  faceBase(g, U, V, iw, ih, pal, mood, time, {
    blush: isHost && idx === 1,
    keepEyes: isHost && idx === 4,
    eyeColour: isHost && idx === 4 ? '#bdeeff' : undefined,
    glow: isHost && idx === 4,
    browColour: isHost && (idx === 0 || idx === 2) ? pal.hair : INK,
  });

  // host-specific extras
  if (isHost && idx === 0) {
    // white side whiskers + chin tuft, red nose tip
    for (const [u, v, r] of [[0.37, 0.575, 0.042], [0.63, 0.575, 0.042], [0.34, 0.63, 0.04], [0.66, 0.63, 0.04], [0.5, 0.68, 0.05]]) {
      ellipsePath(g, U(u), V(v), iw * r, ih * r * 0.9);
      inkFill(g, '#f2ead9', 2.2);
    }
    g.beginPath();
    g.moveTo(U(0.462), V(0.622));
    g.quadraticCurveTo(U(0.5), V(0.648), U(0.538), V(0.622));
    inkLine(g, 2.4, INK);
    ellipsePath(g, U(0.5), V(0.535), iw * 0.032, ih * 0.026);
    g.fillStyle = '#d97b6a'; g.fill();
    hatCap(g, U, V, iw, ih, pal, time);
  } else if (isHost && idx === 1) {
    hatScarf(g, U, V, iw, ih, pal, time);
    // apron smock
    g.beginPath();
    g.moveTo(U(0.38), V(0.95));
    g.lineTo(U(0.62), V(0.95));
    g.lineTo(U(0.66), V(1.1));
    g.lineTo(U(0.34), V(1.1));
    g.closePath();
    g.fillStyle = 'rgba(255,246,223,0.55)'; g.fill();
  } else if (isHost && idx === 2) {
    // grey beard and moustache
    g.beginPath();
    g.moveTo(U(0.32), V(0.55));
    g.quadraticCurveTo(U(0.32), V(0.76), U(0.5), V(0.79));
    g.quadraticCurveTo(U(0.68), V(0.76), U(0.68), V(0.55));
    g.quadraticCurveTo(U(0.58), V(0.62), U(0.5), V(0.61));
    g.quadraticCurveTo(U(0.42), V(0.62), U(0.32), V(0.55));
    g.closePath();
    inkFill(g, '#ded8c8', 2.6);
    for (const u of [0.455, 0.545]) {
      ellipsePath(g, U(u), V(0.6), iw * 0.035, ih * 0.022);
      g.fillStyle = '#efe9d8'; g.fill();
    }
    hatTricorn(g, U, V, iw, ih, pal, time);
    // gold buttons
    for (let i = 0; i < 3; i++) {
      ellipsePath(g, U(0.5), V(0.86 + i * 0.07), iw * 0.012, ih * 0.012);
      g.fillStyle = BRASS; g.fill();
    }
  } else if (isHost && idx === 3) {
    hatFeather(g, U, V, iw, ih, pal, time);
    // high lace collar
    g.beginPath();
    g.moveTo(U(0.37), V(0.71));
    g.quadraticCurveTo(U(0.5), V(0.79), U(0.63), V(0.71));
    inkLine(g, 3, '#f2e2c8');
  } else if (isHost && idx === 4) {
    // gentle shadow across the brow inside the hood, then the hood shell
    g.save();
    g.beginPath();
    g.ellipse(U(0.5), V(0.46), iw * 0.185, ih * 0.22, 0, 0, TAU);
    g.clip();
    g.fillStyle = 'rgba(12,14,32,0.24)';
    g.fillRect(U(0.3), V(0.2), iw * 0.4, ih * 0.32);
    g.restore();
    hatHood(g, U, V, iw, ih, pal, time);
    // moonlit eyes glow through the opening
    for (const u of [0.437, 0.563]) {
      ellipsePath(g, U(u), V(0.455), iw * 0.036, ih * 0.03);
      g.fillStyle = 'rgba(189,238,255,0.22)'; g.fill();
      ellipsePath(g, U(u), V(0.455), iw * 0.017, ih * 0.015);
      g.fillStyle = '#dff4ff'; g.fill();
    }
  } else if (!isHost) {
    // gardeners: straw hat (left) or bucket hat (right)
    if (who === 'left') {
      ellipsePath(g, U(0.5), V(0.35), iw * 0.31, ih * 0.065);
      inkFill(g, '#d8b45a', 3);
      g.beginPath();
      g.moveTo(U(0.37), V(0.33));
      g.quadraticCurveTo(U(0.38), V(0.20), U(0.51), V(0.2));
      g.quadraticCurveTo(U(0.64), V(0.21), U(0.63), V(0.33));
      g.closePath();
      inkFill(g, '#e0c272', 3);
      g.beginPath();
      g.moveTo(U(0.38), V(0.315));
      g.quadraticCurveTo(U(0.5), V(0.335), U(0.62), V(0.315));
      inkLine(g, 3, '#8a5a32');
      // hat flower
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        ellipsePath(g, U(0.6) + Math.cos(a) * iw * 0.026, V(0.30) + Math.sin(a) * ih * 0.024, iw * 0.018, ih * 0.016);
        g.fillStyle = '#f27fb2'; g.fill();
      }
      ellipsePath(g, U(0.6), V(0.30), iw * 0.012, ih * 0.011);
      g.fillStyle = '#f4cf2c'; g.fill();
    } else {
      // bucket hat
      g.beginPath();
      g.moveTo(U(0.29), V(0.36));
      g.quadraticCurveTo(U(0.31), V(0.20), U(0.5), V(0.19));
      g.quadraticCurveTo(U(0.69), V(0.20), U(0.71), V(0.36));
      g.closePath();
      inkFill(g, '#c4553a', 3);
      ellipsePath(g, U(0.5), V(0.355), iw * 0.29, ih * 0.055);
      inkFill(g, '#b04a32', 3);
      g.beginPath();
      g.moveTo(U(0.36), V(0.32));
      g.quadraticCurveTo(U(0.5), V(0.34), U(0.64), V(0.32));
      inkLine(g, 2.2, '#8a3826');
    }
    // freckles
    for (let i = 0; i < 4; i++) {
      const u = 0.36 + hash(i * 3 + (who === 'right' ? 7 : 1)) * 0.28;
      ellipsePath(g, U(u), V(0.525), iw * 0.006, ih * 0.006);
      g.fillStyle = rgba('#8a5a32', 0.5); g.fill();
    }
    // neckerchief for right gardener
    if (who === 'right') {
      g.beginPath();
      g.moveTo(U(0.5), V(0.78));
      g.lineTo(U(0.4), V(0.93));
      g.lineTo(U(0.5), V(0.9));
      g.lineTo(U(0.6), V(0.93));
      g.closePath();
      inkFill(g, '#c4553a', 2.4);
    } else {
      g.beginPath();
      g.moveTo(U(0.42), V(0.92));
      g.lineTo(U(0.58), V(0.92));
      inkLine(g, 2.4, '#2b1d14');
    }
  }
  g.restore();
}

export function drawPortrait(g, who, x, y, w, h, mood = 'idle', time = 0) {
  const cx = x + w / 2, cy = y + h / 2;
  const rx = w * 0.5 - 2, ry = h * 0.5 - 2;
  const isHost = typeof who === 'number';
  const idx = isHost ? ((who % 5) + 5) % 5 : -1;
  const night = isHost && idx === 4;
  // shadow
  ellipsePath(g, cx, cy + 4, rx, ry);
  g.fillStyle = 'rgba(43,29,20,0.22)'; g.fill();
  // wooden ring
  ellipsePath(g, cx, cy, rx, ry);
  inkFill(g, WOOD, 3);
  ellipsePath(g, cx, cy, rx - 7, ry - 7);
  inkFill(g, PARCHMENT_HI, 2);
  ellipsePath(g, cx, cy, rx - 10, ry - 10);
  inkFill(g, WOOD_DARK, 1.6);
  const irx = rx - 12, iry = ry - 12;
  const ix = cx - irx, iy = cy - iry, iw = irx * 2, ih = iry * 2;
  g.save();
  ellipsePath(g, cx, cy, irx, iry);
  g.clip();
  // portrait ground wash
  g.fillStyle = night ? '#343a6a' : (isHost ? '#dcefff' : '#d8ecd2');
  g.fillRect(ix, iy, iw, ih);
  ellipsePath(g, cx, cy + ih * 0.46, iw * 0.7, ih * 0.3);
  g.fillStyle = night ? '#232a52' : '#a9cf8e'; g.fill();
  // little sky speckles
  for (let i = 0; i < 5; i++) {
    ellipsePath(g, ix + hash(i + idx * 3 + (isHost ? 11 : 23)) * iw, iy + hash(i + 5) * ih * 0.35, 2, 2);
    g.fillStyle = night ? 'rgba(223,244,255,0.5)' : 'rgba(255,255,255,0.7)'; g.fill();
  }
  drawPortraitShape(g, who, ix, iy, iw, ih, mood, time);
  g.restore();
  // inner rim
  ellipsePath(g, cx, cy, irx, iry);
  g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  // brass studs
  for (const a of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
    ellipsePath(g, cx + Math.cos(a) * rx * 0.93, cy + Math.sin(a) * ry * 0.93, 3, 3);
    inkFill(g, BRASS_DARK, 1.6);
  }
}

// ---------- static backdrops (cached per screen / palette) ----------
function sky(cg, night, light = BASE_LIGHT) {
  const grad = cg.createLinearGradient(0, 0, 0, STAGE.H * 0.62);
  const [a, b] = night ? SKY_DUSK : light.sky;
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  cg.fillStyle = grad;
  cg.fillRect(0, 0, STAGE.W, STAGE.H);
  const [lx, ly] = night ? light.moon || [806, 78] : light.sun;
  if (light.halo) {
    // soft halo: the air around the light is lit, so the horizon glows instead of reading as a flat card
    const hg = cg.createRadialGradient(lx, ly, 20, lx, ly, night ? 150 : 210);
    hg.addColorStop(0, night ? 'rgba(240,230,192,0.32)' : 'rgba(255,250,226,0.62)');
    hg.addColorStop(1, night ? 'rgba(240,230,192,0)' : 'rgba(255,250,226,0)');
    cg.fillStyle = hg;
    cg.fillRect(0, 0, STAGE.W, 330);
  }
  if (night) {
    // moon
    cg.beginPath(); cg.arc(lx, ly, 34, 0, TAU); cg.fillStyle = '#f0e6c0'; cg.fill();
    cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
    for (const [cx, cy, r] of [[-9, -6, 6], [8, 9, 4.5], [10, -10, 3]]) {
      cg.beginPath(); cg.arc(lx + cx, ly + cy, r, 0, TAU); cg.fillStyle = 'rgba(200,188,150,0.55)'; cg.fill();
    }
    for (let i = 0; i < 18; i++) {
      const x = hash(i + 3) * STAGE.W, y = hash(i + 19) * 150;
      cg.beginPath(); cg.arc(x, y, 1.4 + hash(i) * 1.4, 0, TAU); cg.fillStyle = 'rgba(240,240,255,0.8)'; cg.fill();
    }
  } else {
    // sun
    cg.beginPath(); cg.arc(lx, ly, 40, 0, TAU); cg.fillStyle = '#fff3c4'; cg.fill();
    cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
    // flat clouds
    if (light.clouds) for (const [x, y, s] of [[150, 78, 1], [430, 52, 0.7], [640, 96, 0.55]]) {
      cg.beginPath();
      cg.ellipse(x, y, 48 * s, 16 * s, 0, 0, TAU);
      cg.ellipse(x + 34 * s, y - 8 * s, 30 * s, 13 * s, 0, 0, TAU);
      cg.ellipse(x - 32 * s, y - 4 * s, 26 * s, 11 * s, 0, 0, TAU);
      cg.fillStyle = 'rgba(255,250,235,0.75)'; cg.fill();
    }
  }
  // distant hedge, faded toward the horizon colour so it sits back in the air
  cg.beginPath();
  cg.moveTo(0, 128);
  for (let x = 0; x <= STAGE.W; x += 40) {
    const h = 10 + Math.sin(x * 0.09) * 6 + hash(x) * 5;
    cg.lineTo(x, 112 - h);
  }
  cg.lineTo(STAGE.W, 150); cg.lineTo(0, 150); cg.closePath();
  cg.fillStyle = night ? '#25335a' : mix(light.hedge, b, light.haze || 0); cg.fill();
  cg.lineWidth = 3; cg.strokeStyle = light.haze ? mix(INK, b, light.haze) : INK; cg.stroke();
}

function lawn(cg, night, fromY, tint) {
  let base = night ? mix(LAWN, '#252b52', 0.62) : LAWN;
  let dark = night ? mix(LAWN_DARK, '#1d2140', 0.62) : LAWN_DARK;
  if (tint) { base = mix(base, tint[0], tint[1]); dark = mix(dark, tint[0], tint[1]); }
  cg.fillStyle = base;
  cg.fillRect(0, fromY, STAGE.W, STAGE.H - fromY);
  for (let y = fromY; y < STAGE.H; y += 34) {
    cg.fillStyle = dark;
    cg.globalAlpha = 0.35;
    cg.fillRect(0, y, STAGE.W, 17);
    cg.globalAlpha = 1;
  }
  // mown edge highlight
  cg.beginPath();
  cg.moveTo(0, fromY + 1); cg.lineTo(STAGE.W, fromY + 1);
  cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
}

function drawTitleBackdrop(cg) {
  sky(cg, false);
  lawn(cg, false, 132);
  // distant meadow mounds
  for (const [x, y, rx, ry, col] of [[140, 250, 240, 90, '#5f9c44'], [520, 300, 300, 110, '#5f9c44'], [860, 240, 220, 80, '#5f9c44']]) {
    cg.beginPath(); cg.ellipse(x, y, rx, ry, 0, Math.PI, TAU);
    cg.fillStyle = col; cg.fill();
  }
  // winding gravel path
  cg.beginPath();
  cg.moveTo(390, 540);
  cg.bezierCurveTo(430, 440, 520, 380, 500, 280);
  cg.bezierCurveTo(490, 220, 540, 180, 560, 150);
  cg.lineWidth = 84; cg.strokeStyle = INK; cg.lineCap = 'butt'; cg.stroke();
  cg.lineWidth = 78; cg.strokeStyle = GRAVEL; cg.stroke();
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    const x = 470 + Math.sin(t * 5) * 40 + (hash(i) - 0.5) * 60;
    const y = 520 - t * 360;
    cg.beginPath(); cg.arc(x, y, 2 + hash(i + 4) * 2.4, 0, TAU);
    cg.fillStyle = 'rgba(90,60,30,0.35)'; cg.fill();
  }
  // grass tufts
  for (let i = 0; i < 42; i++) {
    const x = hash(i * 1.7) * STAGE.W, y = 160 + hash(i * 3.1) * 370;
    if (x > 380 && x < 590) continue;
    cg.beginPath();
    cg.moveTo(x - 5, y); cg.quadraticCurveTo(x - 2, y - 9, x, y - 12);
    cg.moveTo(x, y); cg.quadraticCurveTo(x + 1, y - 8, x + 5, y - 11);
    cg.lineWidth = 2.6; cg.strokeStyle = INK; cg.stroke();
  }
  // picket fence right edge
  for (let x = 700; x < 960; x += 52) {
    cg.beginPath();
    cg.moveTo(x, 330); cg.lineTo(x, 250);
    cg.lineTo(x + 10, 238); cg.lineTo(x + 20, 250); cg.lineTo(x + 20, 330);
    cg.closePath();
    cg.fillStyle = '#e8dcc2'; cg.fill();
    cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
  }
  cg.fillStyle = '#d8c8a4';
  cg.fillRect(700, 270, 260, 10);
  cg.strokeStyle = INK; cg.lineWidth = 3; cg.strokeRect(700, 270, 260, 10);
}

function drawHostsBackdrop(cg) {
  sky(cg, false);
  lawn(cg, false, 150);
  // gravel path band in front of the booth row, lawn again beyond it
  const pathBand = () => {
    cg.beginPath();
    cg.moveTo(0, 334);
    cg.quadraticCurveTo(480, 320, 960, 334);
    cg.lineTo(960, 438);
    cg.quadraticCurveTo(480, 458, 0, 438);
    cg.closePath();
  };
  pathBand();
  cg.fillStyle = '#c8ae7c'; cg.fill();
  cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
  cg.save();
  pathBand();
  cg.clip();
  cg.fillStyle = 'rgba(90,60,30,0.14)';
  cg.fillRect(0, 326, STAGE.W, 26);
  cg.fillStyle = 'rgba(255,246,223,0.18)';
  cg.fillRect(0, 424, STAGE.W, 42);
  for (let i = 0; i < 120; i++) {
    const x = hash(i * 2.3) * STAGE.W;
    const y = 326 + hash(i * 5.7) * 130;
    cg.beginPath(); cg.ellipse(x, y, 2.6, 1.6, hash(i) * 3, 0, TAU);
    cg.fillStyle = i % 2 ? 'rgba(120,90,55,0.32)' : 'rgba(255,246,223,0.5)'; cg.fill();
  }
  cg.restore();
  // five booths
  for (let i = 0; i < 5; i++) {
    const cx = BOOTH_X[i];
    const accent = HOST_ART[i].accent;
    // posts
    for (const side of [-1, 1]) {
      const px = cx + side * 84;
      rrPath(cg, px - 7, 84, 14, 196, 4);
      inkFill(cg, WOOD, 3);
      cg.beginPath(); cg.moveTo(px - 4, 92); cg.lineTo(px - 4, 270);
      inkLine(cg, 2, WOOD_DARK);
    }
    // canopy roof
    cg.beginPath();
    cg.moveTo(cx - 100, 84);
    cg.lineTo(cx - 82, 44);
    cg.lineTo(cx + 82, 44);
    cg.lineTo(cx + 100, 84);
    cg.closePath();
    inkFill(cg, accent, 3);
    // canopy stripes
    cg.save();
    cg.beginPath();
    cg.moveTo(cx - 100, 84); cg.lineTo(cx - 82, 44); cg.lineTo(cx + 82, 44); cg.lineTo(cx + 100, 84); cg.closePath();
    cg.clip();
    for (let s = -110; s < 110; s += 24) {
      cg.beginPath();
      cg.moveTo(cx + s, 40); cg.lineTo(cx + s + 13, 40); cg.lineTo(cx + s + 3, 88); cg.lineTo(cx + s - 10, 88);
      cg.closePath();
      cg.fillStyle = 'rgba(255,246,223,0.5)'; cg.fill();
    }
    cg.restore();
    // scalloped valance
    cg.beginPath();
    cg.moveTo(cx - 100, 84);
    cg.lineTo(cx + 100, 84);
    for (let s = 100; s > -100; s -= 20) {
      cg.quadraticCurveTo(cx + s - 10, 98, cx + s - 20, 84);
    }
    cg.closePath();
    inkFill(cg, shade(accent, -0.18), 3);
    // counter
    rrPath(cg, cx - 90, 258, 180, 42, 6);
    inkFill(cg, PARCHMENT, 3);
    cg.beginPath();
    cg.moveTo(cx - 84, 266); cg.lineTo(cx + 84, 266);
    inkLine(cg, 3, WOOD);
    rrPath(cg, cx - 88, 288, 176, 9, 3);
    inkFill(cg, WOOD, 2.2);
    for (const side of [-1, 1]) {
      rrPath(cg, cx + side * 82 - 4, 264, 8, 30, 3);
      inkFill(cg, WOOD_DARK, 1.8);
    }
    // hanging bunting between booths
    if (i < 4) {
      cg.beginPath();
      cg.moveTo(cx + 92, 56);
      cg.quadraticCurveTo((cx + BOOTH_X[i + 1]) / 2, 84, BOOTH_X[i + 1] - 92, 56);
      cg.lineWidth = 1.8; cg.strokeStyle = 'rgba(43,29,20,0.6)'; cg.stroke();
      for (let k = 1; k < 4; k++) {
        const t = k / 4;
        const mx = cx + 92 + (BOOTH_X[i + 1] - 92 - cx - 92) * t;
        const my = 56 + Math.sin(t * Math.PI) * 16;
        cg.beginPath();
        cg.moveTo(mx - 6, my); cg.lineTo(mx + 6, my); cg.lineTo(mx, my + 12); cg.closePath();
        cg.fillStyle = FALLBACK_COLOURS[(i + k) % 7]; cg.fill();
        cg.lineWidth = 1.6; cg.strokeStyle = INK; cg.stroke();
      }
    }
  }
  // worn paving stones along the path band
  for (const [x, y, rx, ry] of [[236, 366, 38, 12], [400, 382, 33, 11], [566, 360, 41, 13], [736, 384, 31, 10], [858, 364, 35, 11]]) {
    ellipsePath(cg, x, y + 3, rx, ry);
    cg.fillStyle = 'rgba(43,29,20,0.16)'; cg.fill();
    ellipsePath(cg, x, y, rx, ry);
    inkFill(cg, '#b7a78d', 2.4);
    ellipsePath(cg, x - 3, y - 3, rx * 0.58, ry * 0.46);
    cg.fillStyle = 'rgba(236,228,210,0.4)'; cg.fill();
    for (let k = 0; k < 3; k++) {
      ellipsePath(cg, x - rx * 0.4 + hash(x + k) * rx * 0.8, y - ry * 0.2 + hash(y + k) * ry * 0.5, 2.2, 1.4);
      cg.fillStyle = 'rgba(70,55,40,0.35)'; cg.fill();
    }
  }
  // foreground edge dressing: corner planters and tufts (centre stays clear for DOM)
  for (const [cx, dir] of [[54, 1], [906, -1]]) {
    rrPath(cg, cx - 42, 498, 84, 40, 9);
    inkFill(cg, '#c8b79a', 3);
    rrPath(cg, cx - 36, 494, 72, 18, 6);
    inkFill(cg, '#a8977a', 2.4);
    for (let i = 0; i < 3; i++) {
      const bx = cx - 22 + i * 22;
      const col = FALLBACK_COLOURS[(i + (dir > 0 ? 1 : 5)) % 7];
      cg.beginPath();
      cg.moveTo(bx, 496);
      cg.quadraticCurveTo(bx - 3, 478, bx + 1, 468);
      cg.lineWidth = 3; cg.strokeStyle = INK; cg.stroke();
      cg.lineWidth = 1.8; cg.strokeStyle = '#4a7f34'; cg.stroke();
      ellipsePath(cg, bx - 7, 486, 7, 3.4, -0.4);
      inkFill(cg, '#5b9640', 1.8);
      ellipsePath(cg, bx + 1, 462, 8 + i * 2, 8 + i * 2);
      inkFill(cg, col, 2.2);
      ellipsePath(cg, bx + 1, 462, 3, 3);
      cg.fillStyle = mix(col, INK, 0.4); cg.fill();
    }
  }
  for (const [x, s] of [[250, 1], [366, 0.7], [600, 0.8], [706, 1.1], [822, 0.7], [150, 1.2], [300, 0.8], [470, 1], [640, 0.7], [790, 1.1]]) {
    const y = x < 600 ? 500 + (x % 13) : 536;
    cg.beginPath();
    cg.moveTo(x - 5 * s, y); cg.quadraticCurveTo(x - 2 * s, y - 10 * s, x, y - 14 * s);
    cg.moveTo(x, y); cg.quadraticCurveTo(x + s, y - 9 * s, x + 5 * s, y - 12 * s);
    cg.lineWidth = 2.4; cg.strokeStyle = INK; cg.stroke();
    cg.lineWidth = 1.6; cg.strokeStyle = '#4a7f34'; cg.stroke();
  }
}

// A flat ink-free shadow pool on the ground, pushed away from the light.
function groundShadow(g, x, y, rx, ry, host, alpha = 0.18) {
  ellipsePath(g, x + shadowDx(host) * 0.6, y, rx, ry);
  g.fillStyle = `rgba(43,29,20,${alpha})`; g.fill();
}

// Allotment Gate: hedge mounds, a potting shed, a post-and-rail fence and the five-bar gate itself.
function drawAllotmentBack(cg) {
  for (let i = 0; i < 5; i++) {
    cg.beginPath(); cg.ellipse(300 + i * 90, 126, 66, 30, 0, Math.PI, TAU);
    cg.fillStyle = '#4a7737'; cg.fill();
  }
  // fence rails and posts
  for (const y of [104, 114]) { rrPath(cg, 300, y, 338, 4, 2); inkFill(cg, '#b89a6a', 1.6); }
  for (let x = 318; x < 636; x += 54) { rrPath(cg, x - 3, 98, 6, 26, 2); inkFill(cg, '#9b7a4c', 1.8); }
  // potting shed
  rrPath(cg, 226, 76, 72, 48, 3); inkFill(cg, '#9b6d42', 3);
  for (let x = 236; x < 296; x += 10) { cg.beginPath(); cg.moveTo(x, 80); cg.lineTo(x, 122); inkLine(cg, 1.2, 'rgba(43,29,20,0.35)'); }
  cg.beginPath(); cg.moveTo(218, 80); cg.lineTo(262, 52); cg.lineTo(306, 80); cg.closePath(); inkFill(cg, '#5d4a3c', 3);
  cg.beginPath(); cg.moveTo(226, 77); cg.lineTo(262, 56); cg.lineTo(298, 77); inkLine(cg, 2, 'rgba(255,246,223,0.25)');
  rrPath(cg, 262, 92, 22, 32, 2); inkFill(cg, '#6b4325', 2.2);
  rrPath(cg, 233, 88, 18, 14, 2); inkFill(cg, '#fff1c8', 2);
  cg.beginPath(); cg.moveTo(242, 88); cg.lineTo(242, 102); cg.moveTo(233, 95); cg.lineTo(251, 95); inkLine(cg, 1.6);
  // five-bar gate between two stout posts
  for (const px of [636, 712]) { rrPath(cg, px - 5, 80, 10, 46, 3); inkFill(cg, '#8a6a42', 2.4); }
  for (let k = 0; k < 5; k++) { rrPath(cg, 641, 87 + k * 8, 66, 4.5, 2); inkFill(cg, '#d4bf92', 1.6); }
  cg.beginPath(); cg.moveTo(644, 121); cg.lineTo(704, 89); inkLine(cg, 5, INK);
  cg.beginPath(); cg.moveTo(644, 121); cg.lineTo(704, 89); inkLine(cg, 3, '#d4bf92');
}

// Kitchen Garden: bean-pole wigwams in flower and a row of fat cabbages.
function drawKitchenBack(cg) {
  for (const x of [250, 700]) {
    for (const dx of [-24, 0, 24]) {
      cg.beginPath(); cg.moveTo(x + dx, 124); cg.lineTo(x + dx * 0.08, 38);
      inkLine(cg, 4.6, INK); cg.beginPath(); cg.moveTo(x + dx, 124); cg.lineTo(x + dx * 0.08, 38); inkLine(cg, 2.4, '#b08a58');
    }
    for (let i = 0; i < 14; i++) {
      const t = hash(x + i * 3.1), side = (i % 3) - 1;
      const lx = x + side * 24 * (1 - t) + (hash(i + x) - 0.5) * 6, ly = 120 - t * 74;
      ellipsePath(cg, lx, ly, 7, 5, hash(i) * 3); inkFill(cg, i % 2 ? '#5f9a40' : '#6fae4f', 1.6);
      if (i % 4 === 0) { ellipsePath(cg, lx + 4, ly - 3, 2.6, 2.6); inkFill(cg, '#e2413b', 1.2); }
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = 300 + i * 40 + (i % 2) * 6, y = 122 - (i % 2) * 3;
    ellipsePath(cg, x, y, 21, 15); inkFill(cg, '#6f9e52', 2.4);
    ellipsePath(cg, x - 7, y - 2, 11, 10, -0.4); inkFill(cg, '#86b866', 2);
    ellipsePath(cg, x + 7, y - 3, 11, 10, 0.4); inkFill(cg, '#86b866', 2);
    ellipsePath(cg, x, y - 6, 9, 8); inkFill(cg, '#a6d07f', 2);
    cg.beginPath(); cg.moveTo(x, y - 12); cg.lineTo(x, y + 4); inkLine(cg, 1.2, 'rgba(43,29,20,0.4)');
  }
}

// Walled Garden: an old brick wall (drawn before the lawn so the lawn edge is its foot).
function drawBrickWall(cg) {
  cg.fillStyle = '#b4573c';
  cg.fillRect(0, 72, STAGE.W, 52);
  for (let r = 0; r < 5; r++) {
    const y = 72 + r * 10.4;
    cg.beginPath(); cg.moveTo(0, y); cg.lineTo(STAGE.W, y); inkLine(cg, 1.2, 'rgba(255,226,196,0.4)');
    for (let x = (r % 2) * 14; x < STAGE.W; x += 28) {
      cg.beginPath(); cg.moveTo(x, y); cg.lineTo(x, y + 10.4); inkLine(cg, 1.2, 'rgba(255,226,196,0.4)');
      if (hash(x * 0.7 + r) > 0.78) { cg.fillStyle = 'rgba(90,30,20,0.22)'; cg.fillRect(x + 1, y + 1, 26, 8.4); }
    }
  }
  rrPath(cg, -4, 64, STAGE.W + 8, 10, 3); inkFill(cg, '#cbb894', 3);
  cg.fillStyle = 'rgba(43,29,20,0.18)'; cg.fillRect(0, 74, STAGE.W, 5);
  cg.beginPath(); cg.moveTo(0, 124); cg.lineTo(STAGE.W, 124); inkLine(cg, 3);
}
// Walled Garden: espalier pear trained flat against the wall and an arched door.
function drawWalledBack(cg) {
  // arched door
  cg.beginPath(); cg.moveTo(240, 117); cg.lineTo(240, 94); cg.arc(262, 94, 22, Math.PI, TAU); cg.lineTo(284, 117); cg.closePath();
  inkFill(cg, '#6b4325', 3);
  for (const x of [251, 262, 273]) { cg.beginPath(); cg.moveTo(x, 76); cg.lineTo(x, 116); inkLine(cg, 1.2, 'rgba(255,246,223,0.25)'); }
  ellipsePath(cg, 278, 100, 2.2, 2.2); inkFill(cg, BRASS, 1.2);
  // espalier: trunk and three trained tiers
  cg.beginPath(); cg.moveTo(480, 118); cg.lineTo(480, 80); inkLine(cg, 7, INK);
  cg.beginPath(); cg.moveTo(480, 118); cg.lineTo(480, 80); inkLine(cg, 4.4, '#7a5532');
  for (const [y, w] of [[106, 118], [93, 98], [81, 74]]) {
    for (const dir of [-1, 1]) {
      cg.beginPath(); cg.moveTo(480, y + 3); cg.quadraticCurveTo(480 + dir * 10, y, 480 + dir * w, y);
      inkLine(cg, 5, INK); cg.beginPath(); cg.moveTo(480, y + 3); cg.quadraticCurveTo(480 + dir * 10, y, 480 + dir * w, y); inkLine(cg, 2.8, '#7a5532');
      for (let x = 18; x < w; x += 14) {
        ellipsePath(cg, 480 + dir * x, y - 4, 5, 3, dir * 0.5); inkFill(cg, '#5f8a3e', 1.2);
        if ((x / 14 | 0) % 2) { ellipsePath(cg, 480 + dir * (x + 4), y + 5, 3.6, 4.4); inkFill(cg, '#cdbf52', 1.4); }
      }
    }
  }
  // climbing rose by the far corner
  for (let i = 0; i < 12; i++) {
    const x = 650 + hash(i * 2.2) * 70, y = 76 + hash(i * 4.1) * 40;
    ellipsePath(cg, x, y, 6, 4, hash(i) * 3); inkFill(cg, '#4f7a36', 1.2);
    if (i % 3 === 0) { ellipsePath(cg, x + 3, y - 2, 3.4, 3.4); inkFill(cg, '#f27fb2', 1.2); }
  }
  // border strip at the wall foot
  for (let x = 300; x < 660; x += 22) { ellipsePath(cg, x, 122, 13, 7); inkFill(cg, x % 44 ? '#4f7a36' : '#5b8a3e', 1.6); }
}

// Glasshouse: glazing bars over the sky with a few pane glints (before the lawn), then staging and pots.
function drawGlassRoof(cg) {
  cg.fillStyle = 'rgba(214,240,226,0.22)'; cg.fillRect(0, 0, STAGE.W, 124);
  for (let i = 0; i < 9; i++) {
    const x = 40 + i * 110;
    cg.beginPath(); cg.moveTo(x - 30, 30); cg.lineTo(x + 40, 30 + 40); cg.lineWidth = 9; cg.strokeStyle = 'rgba(255,255,255,0.16)'; cg.stroke();
  }
  for (let x = 0; x <= STAGE.W; x += 80) {
    cg.beginPath(); cg.moveTo(x, 0); cg.lineTo(x, 124); inkLine(cg, 6, INK);
    cg.beginPath(); cg.moveTo(x, 0); cg.lineTo(x, 124); inkLine(cg, 3.4, '#eef3ea');
  }
  for (const y of [58, 92]) {
    cg.beginPath(); cg.moveTo(0, y); cg.lineTo(STAGE.W, y); inkLine(cg, 5, INK);
    cg.beginPath(); cg.moveTo(0, y); cg.lineTo(STAGE.W, y); inkLine(cg, 2.6, '#eef3ea');
  }
}
function drawGlasshouseBack(cg) {
  // slatted staging bench
  for (const x of [240, 480, 720]) { rrPath(cg, x - 4, 104, 8, 22, 2); inkFill(cg, '#8a6a42', 2); }
  rrPath(cg, 222, 98, 516, 9, 3); inkFill(cg, '#c39a64', 2.6);
  for (let x = 236; x < 734; x += 26) { cg.beginPath(); cg.moveTo(x, 99); cg.lineTo(x, 106); inkLine(cg, 1.2, 'rgba(43,29,20,0.35)'); }
  // clay pots with seedlings and the odd potted geranium
  for (let i = 0; i < 11; i++) {
    const x = 246 + i * 46, h = 16 + (i % 3) * 3;
    cg.beginPath(); cg.moveTo(x - 10, 98 - h); cg.lineTo(x + 10, 98 - h); cg.lineTo(x + 7, 98); cg.lineTo(x - 7, 98); cg.closePath();
    inkFill(cg, '#c46a3c', 2.2);
    rrPath(cg, x - 11.5, 95 - h, 23, 5, 2); inkFill(cg, '#d77d4c', 1.8);
    if (i % 4 === 1) {
      for (const [dx, dy] of [[-5, -6], [4, -9], [0, -14]]) { ellipsePath(cg, x + dx, 92 - h + dy, 5, 5); inkFill(cg, i % 8 === 1 ? '#e2413b' : '#f27fb2', 1.4); }
    } else {
      for (const dir of [-1, 1]) { ellipsePath(cg, x + dir * 5, 88 - h, 6, 3, dir * -0.5); inkFill(cg, '#6fae4f', 1.4); }
      cg.beginPath(); cg.moveTo(x, 95 - h); cg.lineTo(x, 87 - h); inkLine(cg, 1.6, '#3f6f2e');
    }
  }
}

// Moon Garden: the old night hedge plus two lantern posts (their glow is drawn live each frame).
const MOON_LANTERNS = [[236, 70], [716, 70]];
function drawMoonBack(cg) {
  for (let i = 0; i < 5; i++) {
    cg.beginPath(); cg.ellipse(300 + i * 90, 126, 66, 30, 0, Math.PI, TAU);
    cg.fillStyle = '#1f2a4a'; cg.fill();
  }
  for (const [x, y] of MOON_LANTERNS) {
    rrPath(cg, x - 3.5, y + 8, 7, 124 - y - 8, 2); inkFill(cg, '#3a3046', 2.2);
    cg.beginPath(); cg.moveTo(x, y + 8); cg.lineTo(x + 12, y + 8); inkLine(cg, 3, '#3a3046');
    rrPath(cg, x + 5, y + 10, 14, 18, 3); inkFill(cg, '#ffe08a', 2.4);
    cg.beginPath(); cg.moveTo(x + 3, y + 10); cg.lineTo(x + 12, y + 3); cg.lineTo(x + 21, y + 10); cg.closePath(); inkFill(cg, '#3a3046', 2);
  }
}

// One small piece of garden life on the open lawn left of the beds (the right side holds the pot).
function drawLawnProp(cg, host) {
  const x = 244, y = 298;
  groundShadow(cg, x, y + 1, 22, 5, host, host === 4 ? 0.26 : 0.18);
  if (host === 0) {
    // seed sack, tied at the neck, with a trowel stuck in the grass
    cg.beginPath(); cg.moveTo(x - 15, y); cg.quadraticCurveTo(x - 20, y - 22, x - 7, y - 28); cg.lineTo(x + 7, y - 28);
    cg.quadraticCurveTo(x + 20, y - 22, x + 15, y); cg.closePath(); inkFill(cg, '#cfae78', 2.6);
    cg.beginPath(); cg.moveTo(x - 8, y - 28); cg.lineTo(x - 11, y - 36); cg.lineTo(x + 11, y - 36); cg.lineTo(x + 8, y - 28); cg.closePath(); inkFill(cg, '#cfae78', 2.2);
    cg.beginPath(); cg.moveTo(x - 8, y - 29); cg.lineTo(x + 8, y - 29); inkLine(cg, 2.6, '#7a4a2a');
    for (let i = 0; i < 4; i++) { cg.beginPath(); cg.moveTo(x - 9 + i * 6, y - 18); cg.lineTo(x - 7 + i * 6, y - 8); inkLine(cg, 1, 'rgba(43,29,20,0.3)'); }
    cg.save(); cg.translate(x + 22, y - 4); cg.rotate(0.35);
    cg.beginPath(); cg.moveTo(-4, 0); cg.quadraticCurveTo(0, 10, 4, 0); cg.closePath(); inkFill(cg, '#b8c2c8', 1.8);
    rrPath(cg, -2, -16, 4, 16, 2); inkFill(cg, WOOD, 1.6); cg.restore();
  } else if (host === 1) {
    // trug basket of carrots
    for (let i = 0; i < 4; i++) {
      const cx = x - 10 + i * 7;
      cg.beginPath(); cg.moveTo(cx - 3, y - 14); cg.lineTo(cx + 3, y - 14); cg.lineTo(cx + 9, y - 30); cg.closePath(); inkFill(cg, '#f08a24', 1.4);
      ellipsePath(cg, cx - 1, y - 18, 3, 6, -0.3); inkFill(cg, '#5f9a40', 1.2);
    }
    cg.beginPath(); cg.moveTo(x - 20, y - 16); cg.lineTo(x + 20, y - 16); cg.quadraticCurveTo(x + 16, y, x, y); cg.quadraticCurveTo(x - 16, y, x - 20, y - 16); cg.closePath();
    inkFill(cg, '#b0844e', 2.4);
    cg.beginPath(); cg.moveTo(x - 17, y - 10); cg.quadraticCurveTo(x, y - 6, x + 17, y - 10); inkLine(cg, 1.2, 'rgba(43,29,20,0.4)');
    cg.beginPath(); cg.moveTo(x - 16, y - 16); cg.quadraticCurveTo(x, y - 42, x + 16, y - 16); inkLine(cg, 5, INK);
    cg.beginPath(); cg.moveTo(x - 16, y - 16); cg.quadraticCurveTo(x, y - 42, x + 16, y - 16); inkLine(cg, 2.6, '#b0844e');
  } else if (host === 2) {
    // terracotta pot with a clipped box ball
    ellipsePath(cg, x, y - 30, 16, 15); inkFill(cg, '#4f7a36', 2.6);
    ellipsePath(cg, x - 5, y - 35, 6, 5); cg.fillStyle = 'rgba(255,246,223,0.22)'; cg.fill();
    cg.beginPath(); cg.moveTo(x - 13, y - 17); cg.lineTo(x + 13, y - 17); cg.lineTo(x + 10, y); cg.lineTo(x - 10, y); cg.closePath(); inkFill(cg, '#c46a3c', 2.4);
    rrPath(cg, x - 15, y - 20, 30, 6, 2); inkFill(cg, '#d77d4c', 2);
  } else if (host === 3) {
    // stack of upturned clay pots
    for (let i = 0; i < 3; i++) {
      const py = y - i * 9, w = 13 - i;
      cg.beginPath(); cg.moveTo(x - w, py); cg.lineTo(x + w, py); cg.lineTo(x + w - 3, py - 12); cg.lineTo(x - w + 3, py - 12); cg.closePath();
      inkFill(cg, i % 2 ? '#d77d4c' : '#c46a3c', 2);
    }
  } else {
    // a ring of pale toadstools
    for (const [dx, s] of [[-12, 0.8], [2, 1.1], [15, 0.7]]) {
      rrPath(cg, x + dx - 3 * s, y - 14 * s, 6 * s, 14 * s, 2); inkFill(cg, '#d8d2c4', 1.6);
      cg.beginPath(); cg.ellipse(x + dx, y - 14 * s, 10 * s, 7 * s, 0, Math.PI, TAU); cg.closePath(); inkFill(cg, '#b8a9d8', 1.8);
      ellipsePath(cg, x + dx - 3 * s, y - 17 * s, 1.8 * s, 1.4 * s); cg.fillStyle = 'rgba(255,246,223,0.7)'; cg.fill();
    }
  }
}

function drawTableBackdrop(cg, night, host = 0) {
  const light = night ? GARDEN_LIGHT[4] : GARDEN_LIGHT[host] || GARDEN_LIGHT[0];
  sky(cg, night, light);
  if (!night && host === 2) drawBrickWall(cg);
  if (!night && host === 3) drawGlassRoof(cg);
  lawn(cg, night, 116, night ? null : light.lawn);
  // what stands behind the far bed: each garden has its own skyline
  if (night) drawMoonBack(cg);
  else if (host === 1) drawKitchenBack(cg);
  else if (host === 2) drawWalledBack(cg);
  else if (host === 3) drawGlasshouseBack(cg);
  else drawAllotmentBack(cg);
  // beds (soil bands + plots)
  for (const side of ['b', 'a']) {
    const y = BED_Y[side];
    cg.beginPath();
    cg.ellipse(480, y + 12, 258, 46, 0, 0, TAU);
    inkFill(cg, night ? '#2c2738' : LOAM_RIM, 3);
    cg.beginPath();
    cg.ellipse(480, y + 8, 248, 38, 0, 0, TAU);
    cg.fillStyle = night ? '#3a3247' : '#6b3f23'; cg.fill();
    for (let i = 0; i < 5; i++) drawPlot(cg, SLOT_X[i], y, night);
    // bed corner stones
    for (const dx of [-248, 248]) {
      cg.beginPath(); cg.ellipse(480 + dx, y + 10, 12, 9, 0, 0, TAU);
      inkFill(cg, night ? '#4a4a62' : '#b3a58a', 2.4);
    }
  }
  drawLawnProp(cg, night ? 4 : host);
}

// ---------- particles ----------
function drawPetalParticle(g, p) {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.rot);
  g.globalAlpha = clamp(p.life / p.max, 0, 1);
  g.beginPath();
  g.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, TAU);
  g.fillStyle = p.hex || FALLBACK_COLOURS[0]; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = 'rgba(43,29,20,0.65)'; g.stroke();
  g.globalAlpha = 1;
  g.restore();
}
function drawShard(g, p) {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.rot);
  g.globalAlpha = clamp(p.life / p.max, 0, 1);
  g.beginPath();
  g.moveTo(0, -p.size); g.lineTo(p.size * 0.5, 0); g.lineTo(0, p.size * 0.8); g.lineTo(-p.size * 0.45, 0);
  g.closePath();
  g.fillStyle = p.hex; g.fill();
  g.lineWidth = 1.6; g.strokeStyle = FROST_INK; g.stroke();
  g.globalAlpha = 1;
  g.restore();
}

// ---------- frost overlay ----------
function drawFrostOverlay(g, side, alpha) {
  const y = BED_Y[side];
  const x0 = SLOT_X[0] - 70, x1 = SLOT_X[4] + 70;
  g.save();
  g.globalAlpha = clamp(alpha, 0, 1);
  // cold wash over the bed itself (no hard-edged panel)
  g.beginPath(); g.ellipse(480, y + 2, 250, 42, 0, 0, TAU);
  g.fillStyle = 'rgba(143,208,240,0.46)'; g.fill();
  g.beginPath(); g.ellipse(480, y - 4, 234, 60, 0, 0, TAU);
  g.fillStyle = 'rgba(223,244,255,0.3)'; g.fill();
  // jagged frozen rim around the bed
  const steps = 34;
  const seedA = side.charCodeAt(0);
  g.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const rr = 1 + (i % 2 ? 0.04 : 0) + hash(i + seedA) * 0.03;
    const px = 480 + Math.cos(a) * 252 * rr;
    const py = y + 4 + Math.sin(a) * 44 * rr;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = 'rgba(223,244,255,0.2)'; g.fill();
  g.lineWidth = 2.4; g.strokeStyle = 'rgba(223,244,255,0.85)'; g.stroke();
  // ice spikes pushing through the soil
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.4;
    const px = 480 + Math.cos(a) * 236;
    const py = y + 4 + Math.sin(a) * 38;
    const h = 6 + hash(i * 3.1 + seedA) * 12;
    g.beginPath();
    g.moveTo(px - 3, py); g.lineTo(px, py - h); g.lineTo(px + 3, py);
    g.closePath();
    g.fillStyle = FROST_ICE; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = FROST_INK; g.stroke();
  }
  // crackle branches
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const sx = x0 + 24 + hash(i * 1.9) * (x1 - x0 - 48);
    let x = sx, yy = y - 56 + hash(i * 3.3) * 70;
    g.beginPath(); g.moveTo(x, yy);
    for (let k = 0; k < 3; k++) {
      x += (hash(i * 7 + k) - 0.5) * 56;
      yy += 14 + hash(i * 5 + k) * 20;
      g.lineTo(x, yy);
      // side twigs
      g.moveTo(x, yy);
      g.lineTo(x + (hash(i + k * 9) - 0.5) * 34, yy + 12);
      g.moveTo(x, yy);
    }
    g.lineWidth = 1.6; g.strokeStyle = 'rgba(45,93,122,0.65)'; g.stroke();
  }
  // icy rim sparkles
  for (let i = 0; i < 10; i++) {
    const x = x0 + 20 + hash(i + seedA) * (x1 - x0 - 40);
    const yy = y - 62 + hash(i * 4.1) * 84;
    const rr = 2 + hash(i * 2) * 2.5;
    g.beginPath();
    g.moveTo(x - rr, yy); g.lineTo(x + rr, yy);
    g.moveTo(x, yy - rr); g.lineTo(x, yy + rr);
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke();
  }
  // six-point frost stars across the frozen bed
  for (let i = 0; i < 6; i++) {
    const px = x0 + 40 + hash(i * 2.7 + seedA) * (x1 - x0 - 80);
    const py = y - 46 + hash(i * 4.3 + seedA) * 76;
    const sr = 4 + hash(i * 1.7 + seedA) * 4;
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      g.moveTo(px, py);
      g.lineTo(px + Math.cos(a) * sr, py + Math.sin(a) * sr);
    }
    g.lineWidth = 1.8; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.stroke();
    g.beginPath(); g.arc(px, py, 1.4, 0, TAU); g.fillStyle = FROST_ICE; g.fill();
  }
  g.restore();
}

// A planted seed drops into the plot and squashes on landing; its contact shadow tightens as it falls.
function drawDroppedSeed(g, scene, x, ground, age, host) {
  const still = !!scene.calm;
  const fall = still || age >= 0.14 ? 0 : 1 - (age / 0.14) * (age / 0.14);
  const land = still || age < 0.14 ? 0 : clamp(1 - (age - 0.14) / 0.2, 0, 1);
  ellipsePath(g, x + shadowDx(host) * 0.3, ground + 1, 9 + fall * 5, 3 + fall);
  g.fillStyle = `rgba(30,18,10,${(0.32 - fall * 0.2).toFixed(3)})`; g.fill();
  g.save();
  g.translate(x, ground - fall * 34);
  g.scale(1 + 0.26 * land, 1 - 0.34 * land);
  drawSeed(g, 0, 0, 0);
  g.restore();
}

// ---------- slots ----------
function drawSlot(g, scene, side, slot, entry, time, tension) {
  const x = SLOT_X[slot];
  const ground = BED_Y[side];
  const phase = slot * 1.7 + (side === 'a' ? 2.4 : 0.3);
  const swaySpeed = 1.5 * (1 - 0.55 * clamp(tension, 0, 1));
  const swayAmp = 2.2;
  const host = scene.host == null ? 0 : scene.host;
  const pick = scene.replantPick;
  const isPick = pick && pick.side === side && pick.slot === slot;
  const sow = scene.plantPick;

  if (sow && sow.side === side && sow.slot === slot) {
    // the plot the next seed will drop into, under the pointer
    const bob = scene.calm ? 0 : Math.sin(time * 6) * 2.5;
    g.save();
    g.setLineDash([7, 6]);
    g.lineWidth = 3; g.strokeStyle = '#fff6df';
    ellipsePath(g, x, ground - 2, PLOT.rx + 10, PLOT.ry + 7);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(x - 10, ground - 34 + bob); g.lineTo(x, ground - 24 + bob); g.lineTo(x + 10, ground - 34 + bob);
    g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
    g.lineWidth = 3.4; g.strokeStyle = '#ffe08a'; g.stroke();
    g.restore();
  }
  if (isPick) {
    g.save();
    g.setLineDash([7, 6]);
    g.lineWidth = 3; g.strokeStyle = '#ffe08a';
    ellipsePath(g, x, ground - 2, PLOT.rx + 10, PLOT.ry + 7);
    g.stroke();
    g.setLineDash([]);
    // trowel
    g.translate(x + 24, ground - 26);
    g.rotate(0.5);
    rrPath(g, -3, -16, 6, 20, 3);
    inkFill(g, WOOD, 2);
    g.beginPath();
    g.moveTo(-8, 4); g.quadraticCurveTo(0, 18, 8, 4); g.closePath();
    inkFill(g, '#b8c2c8', 2);
    g.restore();
  }

  if (!entry) return;

  if (entry.kind === 'seed') {
    const t = clamp(entry.progress || 0, 0, 1);
    const age = entry.age == null ? 9 : entry.age;
    const sway = Math.sin(time * swaySpeed + phase) * swayAmp * (0.4 + t);
    if (t < 0.1 || age < 0.34) drawDroppedSeed(g, scene, x, ground, age, host);
    if (t < 0.1) return;
    const grow = easeInOut(t);
    const headY = ground - (10 + (BLOOM_RISE - 26) * grow);
    const bend = sway * grow;
    const budR = 3.5 + 13 * grow;
    // shadow cast by the swelling bud, and a dark contact where the stem enters the soil
    ellipsePath(g, x + shadowDx(host) * grow * 1.2, ground + 2, 5 + budR * 0.7, 2 + 1.5 * grow);
    g.fillStyle = 'rgba(30,18,10,0.16)'; g.fill();
    ellipsePath(g, x, ground + 1, 6 + 4 * grow, 2.4 + grow);
    g.fillStyle = 'rgba(30,18,10,0.26)'; g.fill();
    drawStem(g, x, ground, headY, bend, 3.4 + t * 1.6);
    drawLeaf(g, x + bend * 0.4, (ground + headY) / 2 + 6, slot % 2 ? 1 : -1, 13 + t * 6, slot % 2 ? 0.35 : -0.35);
    const breathe = 1 + Math.sin(time * (2.6 + t * 2.2) + phase) * 0.09 * t;
    // wobble gets insistent near opening
    const wob = Math.sin(time * (4.5 + 8 * t) + phase) * (0.05 + 0.17 * t * t);
    g.save();
    g.translate(x + bend, headY);
    g.rotate(wob);
    g.scale(breathe, breathe);
    // bud: swelling calyx with a pale petal seam that fattens as it opens
    g.beginPath();
    g.moveTo(0, -budR * 1.5);
    g.bezierCurveTo(budR * 1.18, -budR * 0.85, budR * 1.06, budR * 0.9, 0, budR * 1.25);
    g.bezierCurveTo(-budR * 1.06, budR * 0.9, -budR * 1.18, -budR * 0.85, 0, -budR * 1.5);
    g.closePath();
    inkFill(g, '#7fb85f', 2.6);
    // two calyx leaves hugging the base
    for (const dir of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, budR * 0.45);
      g.quadraticCurveTo(dir * budR * 0.9, budR * 0.35, dir * budR * 0.72, budR * 1.05);
      g.quadraticCurveTo(dir * budR * 0.3, budR * 0.85, 0, budR * 0.45);
      inkFill(g, '#6aa04d', 2);
    }
    // fat pale seam down the middle, widening with progress
    g.beginPath();
    g.moveTo(0, -budR * 1.24);
    g.bezierCurveTo(budR * (0.16 + 0.3 * t), -budR * 0.3, budR * (0.16 + 0.3 * t), budR * 0.35, 0, budR * 0.92);
    g.bezierCurveTo(-budR * (0.16 + 0.3 * t), budR * 0.35, -budR * (0.16 + 0.3 * t), -budR * 0.3, 0, -budR * 1.24);
    g.closePath();
    g.fillStyle = 'rgba(255,246,223,0.72)'; g.fill();
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(85,133,61,0.7)'; g.stroke();
    // sheen
    g.beginPath();
    g.ellipse(-budR * 0.46, -budR * 0.45, budR * 0.18, budR * 0.36, -0.4, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
    // hinted petal tips as it swells
    if (t > 0.55) {
      const k = (t - 0.55) / 0.45;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        g.beginPath();
        g.ellipse(Math.cos(a) * budR * 0.3, Math.sin(a) * budR * 0.3 - budR * 0.45, budR * 0.16 * k, budR * 0.28 * k, a, 0, TAU);
        g.fillStyle = 'rgba(255,236,196,0.65)'; g.fill();
      }
    }
    g.restore();
    return;
  }

  if (entry.kind === 'bloom' || entry.kind === 'wilt') {
    const wilt = entry.kind === 'wilt' ? 1 : 0;
    const age = Math.max(0, entry.age || 0);
    const open = age < 0.2 ? easeOutBack(age / 0.2) : 1;
    const head = bloomPoint(side, slot);
    const sway = Math.sin(time * swaySpeed + phase) * swayAmp * (wilt ? 0.3 : 1);
    const droop = wilt ? 18 : 0;
    const headX = head.x + sway;
    const headY = head.y + droop;
    // cast shadow of the head on the soil (away from the light) and the stem's contact patch
    ellipsePath(g, head.x + shadowDx(host) * 2 + sway * 0.3, ground + 3, (12 + 0.45 * BLOOM_R * Math.min(1, open)) * (wilt ? 0.8 : 1), 4.6);
    g.fillStyle = 'rgba(30,18,10,0.22)'; g.fill();
    ellipsePath(g, head.x, ground + 1, 9, 3);
    g.fillStyle = 'rgba(30,18,10,0.28)'; g.fill();
    drawStem(g, head.x, ground, head.y + droop * 0.8, sway * 0.6, wilt ? 3.6 : 4.2, wilt ? '#6f7f68' : '#4a7f34');
    drawLeaf(g, head.x - 3, ground - 36, -1, 17, -0.5, wilt ? '#7f8b75' : '#5b9640');
    drawLeaf(g, head.x + 3, ground - 58, 1, 15, 0.55, wilt ? '#74806a' : '#5b9640');
    // highlight ring behind the head
    if (scene.highlight && scene.highlight[side] && scene.highlight[side][slot]) {
      const pulse = 1 + Math.sin(time * 4.2 + phase) * 0.06;
      ellipsePath(g, headX, headY, (BLOOM_R + 12) * pulse, (BLOOM_R + 12) * pulse);
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,246,223,0.9)'; g.stroke();
      ellipsePath(g, headX, headY, (BLOOM_R + 15) * pulse, (BLOOM_R + 15) * pulse);
      g.lineWidth = 2; g.strokeStyle = 'rgba(43,29,20,0.5)'; g.stroke();
    }
    const rot = wilt ? 0.55 : Math.sin(time * 1.1 + phase) * 0.035;
    drawBloom(g, scene, entry.colour, headX, headY, BLOOM_R * (wilt ? 0.94 : 1), time, phase, {
      open, wilt, rot, spin: slot * 0.4,
    });
    if (wilt) {
      // a couple of dropped grey petals
      for (let i = 0; i < 3; i++) {
        const a = 2.1 + i * 1.6;
        ellipsePath(g, headX + Math.cos(a) * (BLOOM_R + 6), ground - 6 + i * 3, 6, 3.4, a);
        g.fillStyle = 'rgba(150,156,156,0.8)'; g.fill();
        g.lineWidth = 1.2; g.strokeStyle = 'rgba(43,29,20,0.55)'; g.stroke();
      }
    }
  }
}

// ---------- title meadow flowers ----------
const MEADOW = (() => {
  const out = [];
  for (let i = 0; i < 34; i++) {
    const x = 20 + hash(i * 2.7 + 1) * 640;
    const y = 168 + hash(i * 5.1 + 4) * 350;
    if (x > 388 && x < 596) continue; // keep the gravel path clear
    out.push({
      x, y,
      r: 11 + ((y - 168) / 350) * 15 + hash(i * 3.9) * 7,
      colour: Math.floor(hash(i * 7.3) * 7),
      phase: hash(i * 11.1) * TAU,
      scale: 0.8 + hash(i * 13.7) * 0.5,
    });
  }
  // foreground blooms at the very front, larger and cropped by the frame edge
  for (const [x, y, r, c, p] of [[76, 528, 27, 0, 0.6], [196, 548, 31, 5, 2.2], [636, 512, 24, 2, 4.1], [742, 544, 29, 1, 1.3], [864, 520, 23, 3, 3.4]]) {
    out.push({ x, y, r, colour: c, phase: p, scale: 1.3 });
  }
  return out.sort((a, b) => a.y - b.y);
})();

function drawMeadow(g, time, tension, scene) {
  const speed = 1.35 * (1 - 0.6 * clamp(tension, 0, 1));
  const order = MEADOW;
  for (let i = 0; i < order.length; i++) {
    const f = order[i];
    const sway = Math.sin(time * speed + f.phase + f.x * 0.004) * (3 + f.r * 0.08);
    const headX = f.x + sway;
    const headY = f.y - f.r * 1.8;
    drawStem(g, f.x, f.y + 24, headY, sway * 0.5, 2.6 + f.scale * 1.2);
    drawLeaf(g, f.x - 2, f.y + 2, f.phase > 3 ? 1 : -1, 10, 0.4);
    drawBloom(g, scene, f.colour, headX, headY, f.r, time, f.phase, { open: 1, spin: f.phase });
  }
}

// ---------- brass tokens: the pot pile on the lawn and coins in flight ----------
const POT_AT = { x: 702, y: 300 };
const PURSE_AT = { a: { x: 86, y: 20 }, b: { x: 874, y: 20 } };   // the HUD purse / bank chips
// Token count grows with the pot relative to the table minimum, so a big stake reads as a big pile.
function potTokens(pot, min) {
  return pot > 0 ? clamp(Math.round(2 + Math.log2(Math.max(1, pot / Math.max(1, min))) * 3), 2, 15) : 0;
}
function pileSlot(i) {
  const stack = i % 3, level = Math.floor(i / 3);
  return { x: POT_AT.x + [-13, 11, -1][stack], y: POT_AT.y + [0, 1, 9][stack] - level * 4.2 };
}
function drawToken(g, x, y, tilt = 1, alpha = 1) {
  const ry = Math.max(1.2, 4.6 * tilt);
  if (alpha < 1) { g.save(); g.globalAlpha = alpha; }
  ellipsePath(g, x, y + 3, 11, ry); inkFill(g, BRASS_DARK, 2);
  ellipsePath(g, x, y, 11, ry); inkFill(g, BRASS, 2);
  if (tilt > 0.45) { ellipsePath(g, x - 3, y - ry * 0.25, 4, ry * 0.38); g.fillStyle = 'rgba(255,246,223,0.65)'; g.fill(); }
  if (alpha < 1) g.restore();
}

// ---------- renderer ----------
export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  const cache = { el: null, key: '' };
  let particles = [];
  let confetti = [];
  let frostFx = { a: null, b: null };
  let shakeAmt = 0;
  let lastColours = FALLBACK_COLOURS;
  let calm = false;          // prefers-reduced-motion / ?fx=low: no shake, no confetti, no flying coins, still light
  let clock = 0;             // renderer seconds, for coin flights
  let coinFlights = [];
  let pileShowAt = 0;        // the pot pile waits for the stake tokens to land

  function cacheCanvas() {
    if (!cache.el) cache.el = document.createElement('canvas');
    return cache.el;
  }
  function ensureBackdrop(key, drawFn) {
    const el = cacheCanvas();
    const tw = Math.max(2, Math.round(canvas.width || STAGE.W));
    const th = Math.max(2, Math.round(canvas.height || STAGE.H));
    if (el.width !== tw || el.height !== th) {
      el.width = tw; el.height = th; cache.key = '';
    }
    if (cache.key === key) return el;
    const cg = el.getContext('2d');
    const k = el.width / STAGE.W;
    cg.setTransform(k, 0, 0, k, 0, 0);
    cg.clearRect(0, 0, STAGE.W, STAGE.H);
    cg.lineJoin = 'round';
    drawFn(cg);
    cache.key = key;
    return el;
  }

  function spawnPetal(x, y, hex, opts = {}) {
    const a = opts.angle == null ? Math.random() * TAU : opts.angle;
    const sp = opts.speed == null ? 80 + Math.random() * 180 : opts.speed;
    const life = opts.life || 0.9 + Math.random() * 0.5;
    particles.push({
      kind: 'petal',
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 40,
      gravity: 380,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 10,
      size: opts.size || 2.5 + Math.random() * 4,
      hex,
      life,
      max: life,
    });
  }

  const api = {
    frame(scene, dt) {
      dt = clamp(dt || 0, 0, 0.1);
      const k = canvas.width / STAGE.W;
      // contract: start with a full transform reset
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, STAGE.W, STAGE.H);
      g.lineJoin = 'round';
      g.lineCap = 'round';

      const screen = scene.screen || 'title';
      const host = scene.host == null ? 0 : scene.host;
      const night = screen !== 'title' && screen !== 'hosts' && host === 4;
      const tension = clamp(scene.tension || 0, 0, 1);
      calm = !!scene.calm;
      clock += dt;
      if (scene.colours && scene.colours.length) lastColours = scene.colours.map(c => (typeof c === 'string' ? c : (c && c.hex) || FALLBACK_COLOURS[0]));

      // decay shake
      shakeAmt *= Math.exp(-dt * 8.5);
      if (shakeAmt < 0.08) shakeAmt = 0;
      const sx = shakeAmt ? (Math.random() * 2 - 1) * shakeAmt : 0;
      const sy = shakeAmt ? (Math.random() * 2 - 1) * shakeAmt * 0.7 : 0;

      // update timers
      for (const side of ['a', 'b']) {
        if (frostFx[side] != null) {
          frostFx[side] += dt;
          if (frostFx[side] > 1.25) frostFx[side] = null;
        }
      }
      updateParticles(dt, tension);

      g.save();
      g.translate(sx, sy);

      if (screen === 'title') {
        const bg = ensureBackdrop('title', drawTitleBackdrop);
        g.drawImage(bg, 0, 0, STAGE.W, STAGE.H);
        drawMeadow(g, scene.time || 0, tension, scene);
        // drifting pollen
        for (let i = 0; i < 14; i++) {
          const t = ((scene.time || 0) * (8 + i) + i * 37) % 540;
          const x = (hash(i * 5.3) * 900 + Math.sin((scene.time || 0) * 0.6 + i) * 18) % 940 + 10;
          ellipsePath(g, x, 120 + t * 0.7 % 400, 2.2, 2.2);
          g.fillStyle = 'rgba(255,246,223,0.55)'; g.fill();
        }
      } else if (screen === 'hosts') {
        const bg = ensureBackdrop('hosts', drawHostsBackdrop);
        g.drawImage(bg, 0, 0, STAGE.W, STAGE.H);
        drawHostsScreen(g, scene);
      } else {
        const key = 'table:' + host + ':' + (night ? 'night' : 'day');
        const bg = ensureBackdrop(key, cg => drawTableBackdrop(cg, night, host));
        g.drawImage(bg, 0, 0, STAGE.W, STAGE.H);
        if (screen === 'verify' || screen === 'howto') {
          // Sheets are opaque: draw just the cached garden, dimmed, without redrawing the live table on top.
          g.fillStyle = 'rgba(24,20,34,0.58)';
          g.fillRect(0, 0, STAGE.W, STAGE.H);
          // faint parchment glow so DOM panels read against the dim
          rrPath(g, 24, 64, 912, 412, 18);
          g.lineWidth = 3; g.strokeStyle = 'rgba(245,230,200,0.22)'; g.stroke();
          g.restore();
          return;
        }
        drawAir(g, scene, host, night, tension);
        drawTableScreen(g, scene, night, tension);
        drawPot(g, scene, host);
        drawLife(g, scene, host, night);
      }

      // frost overlays ride on top of the bed art
      if (screen !== 'title' && screen !== 'hosts') {
        for (const side of ['a', 'b']) {
          const t = frostFx[side];
          if (t == null) continue;
          const a = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 1.1;
          drawFrostOverlay(g, side, a);
        }
      }

      // particles
      for (const p of particles) {
        if (p.kind === 'shard') drawShard(g, p);
        else drawPetalParticle(g, p);
      }
      for (const p of confetti) drawPetalParticle(g, p);

      // vignette (deeper with tension; night is always a touch darker)
      const vig = 0.10 + tension * 0.34 + (night ? 0.08 : 0);
      const vg = g.createRadialGradient(STAGE.W / 2, STAGE.H / 2, 190, STAGE.W / 2, STAGE.H / 2, 610);
      vg.addColorStop(0, 'rgba(20,14,24,0)');
      vg.addColorStop(1, `rgba(20,14,24,${vig.toFixed(3)})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, STAGE.W, STAGE.H);

      g.restore();
    },

    burst(x, y, hex, n = 12) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + Math.random() * 0.4;
        spawnPetal(x, y, hex, { angle: a, speed: 90 + Math.random() * 170, size: 2.4 + Math.random() * 3.8 });
      }
    },

    frost(side) {
      if (side !== 'a' && side !== 'b') return;
      frostFx[side] = 0;
      const x0 = SLOT_X[0] - 40, x1 = SLOT_X[4] + 40;
      for (let i = 0; i < 20; i++) {
        particles.push({
          kind: 'shard',
          x: x0 + Math.random() * (x1 - x0),
          y: BED_Y[side] - 30 + Math.random() * 50,
          vx: (Math.random() - 0.5) * 90,
          vy: -40 - Math.random() * 90,
          gravity: 220,
          rot: Math.random() * TAU,
          vr: (Math.random() - 0.5) * 6,
          size: 3 + Math.random() * 5,
          hex: Math.random() < 0.5 ? FROST_ICE : FROST_MID,
          life: 0.8 + Math.random() * 0.6,
          max: 0.8 + Math.random() * 0.6,
        });
      }
      shake(6);
    },

    shake(amount) {
      if (calm) return;
      shakeAmt = Math.max(shakeAmt, Math.abs(amount) || 0);
    },

    // Stakes leave both purses and land on the pot pile (the pile appears once they have landed).
    // Returns { n, first, gap }: tokens, seconds until the first lands, seconds between landings (for the clinks).
    stakeIn(pot, min) {
      const n = potTokens(pot, min);
      if (calm || !n) { pileShowAt = clock; return { n, first: 0, gap: 0.038 }; }
      for (let i = 0; i < n; i++) {
        const from = PURSE_AT[i % 2 ? 'b' : 'a'], to = pileSlot(i);
        coinFlights.push({ sx: from.x, sy: from.y, ex: to.x, ey: to.y, t: -i * 0.06, dur: 0.5, idx: i, wait: false });
      }
      pileShowAt = clock + (n - 1) * 0.06 + 0.5;
      return { n, first: 0.5, gap: 0.06 };
    },

    // The pot is dealt off the top of the pile to the winner's purse (alternately to both on even beds).
    payout(winner, pot, min) {
      const n = potTokens(pot, min);
      if (calm || !n || (winner !== 'a' && winner !== 'b' && winner !== 'tie')) return { n, first: 0, gap: 0.038 };
      for (let i = n - 1; i >= 0; i--) {
        const from = pileSlot(i), to = PURSE_AT[winner === 'tie' ? (i % 2 ? 'b' : 'a') : winner];
        coinFlights.push({ sx: from.x, sy: from.y, ex: to.x, ey: to.y, t: -(0.5 + (n - 1 - i) * 0.07), dur: 0.62, idx: i, wait: true });
      }
      return { n, first: 1.12, gap: 0.07 };
    },

    clearCoins() { coinFlights = []; pileShowAt = 0; },

    confetti() {
      if (calm) return;
      for (let i = 0; i < 90; i++) {
        confetti.push({
          kind: 'petal',
          x: Math.random() * STAGE.W,
          y: -20 - Math.random() * 240,
          vx: (Math.random() - 0.5) * 40,
          vy: 70 + Math.random() * 120,
          gravity: 20,
          rot: Math.random() * TAU,
          vr: (Math.random() - 0.5) * 8,
          size: 3 + Math.random() * 5,
          hex: lastColours[i % lastColours.length],
          life: 1.7 + Math.random() * 0.8,
          max: 1.7 + Math.random() * 0.8,
          sway: Math.random() * TAU,
        });
      }
    },
  };

  function shake(amount) { api.shake(amount); }

  function updateParticles(dt, tension) {
    for (let i = coinFlights.length - 1; i >= 0; i--) {
      coinFlights[i].t += dt;
      if (coinFlights[i].t > coinFlights[i].dur) coinFlights.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (let i = confetti.length - 1; i >= 0; i--) {
      const p = confetti[i];
      p.life -= dt;
      if (p.life <= 0) { confetti.splice(i, 1); continue; }
      p.sway += dt * 2.4;
      p.x += (p.vx + Math.sin(p.sway) * 26) * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      p.rot += p.vr * dt;
      if (p.y > STAGE.H + 30) confetti.splice(i, 1);
    }
    // cap the particle pools under heavy use
    if (particles.length > 400) particles.splice(0, particles.length - 400);
    if (confetti.length > 300) confetti.splice(0, confetti.length - 300);
  }

  // ---- hosts screen dynamic layer ----
  function drawHostsScreen(g, scene) {
    const hosts = scene.hosts || { selected: 0, locked: [false, false, false, false, false], cleared: [false, false, false, false, false] };
    const time = scene.time || 0;
    for (let i = 0; i < 5; i++) {
      const cx = BOOTH_X[i];
      const pw = BOOTH_PORTRAIT.w, ph = BOOTH_PORTRAIT.h;
      const px = cx - pw / 2, py = BOOTH_PORTRAIT.y;
      const locked = !!(hosts.locked && hosts.locked[i]);
      const cleared = !!(hosts.cleared && hosts.cleared[i]);
      const selected = hosts.selected === i;
      if (selected) {
        const pulse = 1 + Math.sin(time * 3.4) * 0.03;
        ellipsePath(g, cx, py + ph / 2, (pw / 2 + 15) * pulse, (ph / 2 + 15) * pulse);
        g.fillStyle = `rgba(224,176,64,${(0.16 + 0.05 * Math.sin(time * 3.4)).toFixed(3)})`; g.fill();
        // arrow above the canopy, bobbing at the chosen booth
        const bob = Math.sin(time * 3.2) * 3;
        for (let c = 0; c < 2; c++) {
          const yy = 24 + c * 10 - bob;
          g.beginPath();
          g.moveTo(cx - 13, yy); g.lineTo(cx, yy + 9); g.lineTo(cx + 13, yy);
          g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          g.lineWidth = 3; g.strokeStyle = BRASS; g.stroke();
        }
      }
      if (locked) {
        drawShutteredBooth(g, cx, py, pw, ph, time);
      } else {
        drawPortrait(g, i, px, py, pw, ph, cleared ? 'pleased' : 'idle', time);
      }
      if (selected) {
        // brass rail on the counter front marks the chosen host
        rrPath(g, cx - 64, 289, 128, 7, 3.5);
        inkFill(g, BRASS, 2);
        ellipsePath(g, cx - 52, 292.5, 2.2, 2.2);
        g.fillStyle = PARCHMENT_HI; g.fill();
        ellipsePath(g, cx + 52, 292.5, 2.2, 2.2);
        g.fillStyle = PARCHMENT_HI; g.fill();
      }
      if (cleared) drawRosette(g, cx + pw * 0.44, py + 12, time, i);
    }
  }

  function drawShutteredBooth(g, cx, y, w, h, time) {
    // wooden shutter across the oval frame
    g.save();
    ellipsePath(g, cx, y + h / 2, w / 2 + 3, h / 2 + 3);
    inkFill(g, WOOD_DARK, 3);
    ellipsePath(g, cx, y + h / 2, w / 2 - 4, h / 2 - 4);
    g.clip();
    g.fillStyle = '#a9794b';
    g.fillRect(cx - w / 2, y, w, h);
    for (let i = -3; i <= 3; i++) {
      rrPath(g, cx - w / 2 - 10, y + h / 2 + i * 22 - 8, w + 20, 15, 2);
      g.fillStyle = i % 2 ? '#8a5f3a' : '#9b6d42';
      g.fill();
      g.lineWidth = 2; g.strokeStyle = 'rgba(43,29,20,0.65)'; g.stroke();
    }
    // diagonal brace
    g.beginPath();
    g.moveTo(cx - w / 2, y + h);
    g.lineTo(cx + w / 2, y);
    g.lineWidth = 7; g.strokeStyle = '#6b4325'; g.stroke();
    g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    g.restore();
    ellipsePath(g, cx, y + h / 2, w / 2 + 3, h / 2 + 3);
    g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    // padlock
    const lx = cx, ly = y + h / 2 + 6;
    g.beginPath();
    g.arc(lx, ly - 16, 12, Math.PI * 0.95, Math.PI * 2.05);
    g.lineWidth = 6; g.strokeStyle = '#9aa3ab'; g.stroke();
    g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
    rrPath(g, lx - 17, ly - 8, 34, 28, 6);
    inkFill(g, BRASS, 3);
    ellipsePath(g, lx, ly + 2, 5, 5);
    g.fillStyle = INK; g.fill();
    g.beginPath(); g.moveTo(lx, ly + 4); g.lineTo(lx, ly + 13);
    inkLine(g, 3, INK);
    // padlock glint
    ellipsePath(g, lx - 10, ly - 2, 3, 2.4);
    g.fillStyle = 'rgba(255,246,223,0.75)'; g.fill();
  }

  function drawRosette(g, x, y, time, idx) {
    const r = 15;
    // ribbons
    g.beginPath();
    g.moveTo(x - 8, y + 8); g.lineTo(x - 16, y + 40); g.lineTo(x - 4, y + 32); g.lineTo(x + 2, y + 42); g.lineTo(x + 8, y + 10);
    g.closePath();
    inkFill(g, '#c4553a', 2.4);
    g.beginPath();
    g.moveTo(x + 8, y + 8); g.lineTo(x + 18, y + 38); g.lineTo(x + 6, y + 31); g.lineTo(x, y + 41); g.lineTo(x - 2, y + 10);
    g.closePath();
    inkFill(g, '#b04a32', 2.4);
    // scalloped bloom
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.sin(time * 1.4) * 0.03;
      ellipsePath(g, x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, 7, 7);
      inkFill(g, i % 2 ? '#f4cf2c' : '#e8b939', 2);
    }
    ellipsePath(g, x, y, r * 0.55, r * 0.55);
    inkFill(g, '#d9534f', 2.4);
    ellipsePath(g, x, y, r * 0.22, r * 0.22);
    g.fillStyle = PARCHMENT_HI; g.fill();
  }

  // ---- table screen dynamic layer ----
  function drawTableScreen(g, scene, night, tension) {
    const time = scene.time || 0;
    const beds = scene.beds || { a: [null, null, null, null, null], b: [null, null, null, null, null] };
    const active = scene.turn;

    // turn glow behind the active bed
    for (const side of ['b', 'a']) {
      const on = active === side;
      const y = BED_Y[side];
      if (on) {
        const pulse = 1 + Math.sin(time * 2.6) * 0.025;
        ellipsePath(g, 480, y + 2, 268 * pulse, 54 * pulse);
        g.fillStyle = night ? 'rgba(244,207,44,0.14)' : 'rgba(255,224,138,0.28)'; g.fill();
        ellipsePath(g, 480, y + 2, 268 * pulse, 54 * pulse);
        g.lineWidth = 4; g.strokeStyle = night ? 'rgba(244,207,44,0.5)' : 'rgba(255,246,223,0.85)'; g.stroke();
        // pulsing halo ticks
        for (let i = 0; i < 5; i++) {
          const x = SLOT_X[i];
          const pulse2 = 0.5 + 0.5 * Math.sin(time * 3 + i * 0.8);
          ellipsePath(g, x, y + PLOT.ry + 10, 6 + pulse2 * 3, 3 + pulse2 * 1.5);
          g.fillStyle = `rgba(255,224,138,${0.2 + pulse2 * 0.3})`; g.fill();
        }
      }
      // plots
      for (let slot = 0; slot < 5; slot++) {
        drawSlot(g, scene, side, slot, beds[side] ? beds[side][slot] : null, time, tension);
      }
    }

    // portraits: host (or rival gardener) at the far bed, you at the near bed
    const mood = scene.mood || {};
    const who = scene.mode === 'duel' ? 'right' : (scene.host == null ? 0 : scene.host);
    drawPortrait(g, who, PORTRAIT.b.x, PORTRAIT.b.y, PORTRAIT.b.w, PORTRAIT.b.h, mood.b || 'idle', time);
    drawPortrait(g, 'left', PORTRAIT.a.x, PORTRAIT.a.y, PORTRAIT.a.w, PORTRAIT.a.h, mood.a || 'idle', time);

    // tension: a slow heartbeat ring around the active bed edge
    if (tension > 0.42) {
      const beat = 0.5 + 0.5 * Math.sin(time * (2.2 + tension * 2.4));
      const y = active === 'b' ? BED_Y.b : active === 'a' ? BED_Y.a : 350;
      g.save();
      g.globalAlpha = (tension - 0.42) * 0.35 * (0.6 + beat * 0.4);
      ellipsePath(g, 480, y + 2, 300, 64);
      g.lineWidth = 8; g.strokeStyle = '#ffe08a'; g.stroke();
      g.restore();
    }
  }

  // ---- table air: light shafts by day; lantern light and ground mist at night (behind the beds) ----
  function drawAir(g, scene, host, night, tension) {
    const time = scene.time || 0;
    if (night) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      MOON_LANTERNS.forEach(([x, y], i) => {
        const fl = calm ? 1 : 0.86 + 0.09 * Math.sin(time * 7.3 + i * 2) + 0.05 * Math.sin(time * 17.1 + i);
        const cx = x + 12, cy = y + 19;
        const rg = g.createRadialGradient(cx, cy, 2, cx, cy, 62);
        rg.addColorStop(0, `rgba(255,206,110,${(0.5 * fl).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(255,206,110,0)');
        g.fillStyle = rg; g.fillRect(cx - 64, cy - 64, 128, 128);
      });
      g.restore();
      // low mist pooling at the hedge foot and over the open lawn between the beds
      for (let i = 0; i < 6; i++) {
        const drift = calm ? 0 : time * (5 + i);
        const x = ((hash(i * 9.1) * 1200 + drift) % 1300) - 170;
        ellipsePath(g, x, (i < 3 ? 134 : 296) + (i % 3) * 9, 170 + hash(i) * 60, 10 + (i % 2) * 5);
        g.fillStyle = 'rgba(196,204,240,0.11)'; g.fill();
      }
      return;
    }
    const L = GARDEN_LIGHT[host] || GARDEN_LIGHT[0];
    if (!L.rays) return;
    const fade = 1 - 0.65 * tension;   // the air stills and dims while a late seed breathes
    g.save();
    g.globalCompositeOperation = 'screen';
    if (host === 3) {
      // through the glazing: parallel slanted shafts
      for (let i = 0; i < 4; i++) {
        const breathe = calm ? 1 : 0.8 + 0.2 * Math.sin(time * 0.35 + i * 1.7);
        const x0 = 170 + i * 200, w = 44 + (i % 2) * 30, run = -0.42 * STAGE.H;
        g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + w, 0); g.lineTo(x0 + w + run, STAGE.H); g.lineTo(x0 + run, STAGE.H); g.closePath();
        const lg = g.createLinearGradient(0, 0, 0, STAGE.H);
        lg.addColorStop(0, `rgba(${L.rays},${(0.26 * breathe * fade).toFixed(3)})`);
        lg.addColorStop(1, `rgba(${L.rays},0)`);
        g.fillStyle = lg; g.fill();
      }
    } else {
      const [sx, sy] = L.sun, len = 820;
      for (let i = 0; i < 5; i++) {
        const base = Math.atan2(400 - sy, 470 - sx) + (i - 2) * 0.17 + (calm ? 0 : Math.sin(time * 0.11 + i * 2.3) * 0.025);
        const half = 0.024 + hash(i * 3.7) * 0.03;
        const breathe = calm ? 1 : 0.75 + 0.25 * Math.sin(time * 0.4 + i * 1.3);
        g.beginPath(); g.moveTo(sx, sy);
        g.lineTo(sx + Math.cos(base - half) * len, sy + Math.sin(base - half) * len);
        g.lineTo(sx + Math.cos(base + half) * len, sy + Math.sin(base + half) * len);
        g.closePath();
        const lg = g.createLinearGradient(sx, sy, sx + Math.cos(base) * len, sy + Math.sin(base) * len);
        lg.addColorStop(0, `rgba(${L.rays},${(0.28 * breathe * fade).toFixed(3)})`);
        lg.addColorStop(1, `rgba(${L.rays},0)`);
        g.fillStyle = lg; g.fill();
      }
    }
    g.restore();
  }

  // ---- the pot as a pile of brass tokens on the lawn, and tokens in flight ----
  function drawPot(g, scene, host) {
    const n = potTokens(scene.pot || 0, scene.potMin || 1);
    const waiting = coinFlights.some(f => f.wait && f.t < 0);
    if ((n && clock >= pileShowAt) || waiting) groundShadow(g, POT_AT.x, POT_AT.y + 12, 30, 7, host, host === 4 ? 0.28 : 0.2);
    if (n && clock >= pileShowAt) {
      for (const front of [false, true]) for (let i = 0; i < n; i++) {
        if ((i % 3 === 2) !== front) continue;
        const p = pileSlot(i); drawToken(g, p.x, p.y);
      }
    }
    for (const f of coinFlights) {
      if (f.t < 0) { if (f.wait) { const p = pileSlot(f.idx); drawToken(g, p.x, p.y); } continue; }
      const u = easeInOut(f.t / f.dur), cx = (f.sx + f.ex) / 2, cy = Math.min(f.sy, f.ey) - 90;
      const x = (1 - u) * (1 - u) * f.sx + 2 * (1 - u) * u * cx + u * u * f.ex;
      const y = (1 - u) * (1 - u) * f.sy + 2 * (1 - u) * u * cy + u * u * f.ey;
      drawToken(g, x, y, Math.abs(Math.cos(f.t * 15 + f.idx)), u > 0.85 ? (1 - u) / 0.15 : 1);
    }
  }

  // ---- small garden life over the beds: butterflies by day, fireflies at night ----
  function drawLife(g, scene, host, night) {
    if (calm) return;
    const time = scene.time || 0;
    if (night) {
      for (let i = 0; i < 10; i++) {
        const x = 230 + hash(i * 4.3) * 500 + Math.sin(time * 0.5 + i * 1.9) * 26;
        const y = 140 + hash(i * 7.7) * 330 + Math.sin(time * 0.37 + i) * 14;
        const blink = Math.pow(Math.max(0, Math.sin(time * (0.9 + hash(i) * 0.8) + i * 2.1)), 3);
        if (blink < 0.02) continue;
        ellipsePath(g, x, y, 8, 8); g.fillStyle = `rgba(220,255,140,${(0.2 * blink).toFixed(3)})`; g.fill();
        ellipsePath(g, x, y, 2.2, 2.2); g.fillStyle = `rgba(240,255,180,${(0.95 * blink).toFixed(3)})`; g.fill();
      }
      return;
    }
    const wing = host === 1 ? '#f6f3e6' : host === 3 ? '#9fd0f0' : '#f0a43a';
    for (let k = 0; k < 2; k++) {
      const t = time * (0.07 + k * 0.025) + k * 3.1;
      const x = 480 + Math.sin(t) * 250 + Math.sin(t * 3.3) * 20;
      const y = (k ? 156 : 282) + Math.sin(t * 2.2) * 14 + Math.sin(time * 3.1 + k) * 3;
      const flap = 0.25 + 0.75 * Math.abs(Math.sin(time * 13 + k * 1.7));
      g.save();
      g.translate(x, y);
      g.scale(Math.cos(t) >= 0 ? 1 : -1, 1);
      for (const side of [-1, 1]) {
        ellipsePath(g, side * 4.5 * flap, -2, 5 * flap, 4.2, side * 0.5); inkFill(g, wing, 1.4);
        ellipsePath(g, side * 3.4 * flap, 3, 3.4 * flap, 2.8, side * -0.4); inkFill(g, shade(wing, -0.14), 1.2);
      }
      rrPath(g, -1.2, -5, 2.4, 10, 1.2); g.fillStyle = INK; g.fill();
      g.restore();
    }
  }

  return api;
}
