// Dev-only headless smoke walk for Five Blooms (never loaded by the game).
// Serve the repository root first, e.g. `python3 -m http.server 4306`, then from the repository root:
//   node test/smoke.mjs [--url http://localhost:4306/] [--out DIR] [--tag NAME] [--hosts]
// Uses the globally installed Playwright with /usr/bin/chromium. Checks: page loads, no console errors,
// no failed requests other than /motion-api/ assets, runSelfTests() passes, and a keyboard-only first
// session reaches the result card and a matching Verify, at 960x540 and 390x844.
// --hosts also captures every host's table mid-round from a save with a large purse.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const URL = opt('url', 'http://localhost:4306/');
const OUT = opt('out', path.resolve('smoke-out'));
const TAG = opt('tag', 'run');
const HOSTS = args.includes('--hosts');
mkdirSync(OUT, { recursive: true });

const require = createRequire(path.join(execSync('npm root -g').toString().trim(), 'noop.js'));
const { chromium } = require('playwright');

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const fail = msg => { failures++; console.log('  FAIL ' + msg); };
const ok = msg => console.log('  ok   ' + msg);

async function openPage(browser, vw, vh, initSave) {
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  if (initSave) await context.addInitScript(s => { localStorage.setItem('arcade.five-blooms.save', s); }, JSON.stringify(initSave));
  const page = await context.newPage();
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => { if (!r.url().includes('/motion-api/')) failed.push(r.url()); });
  page.on('response', r => { if (r.status() >= 400 && !r.url().includes('/motion-api/')) failed.push(r.status() + ' ' + r.url()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__omGame && window.__omGame.getState().screen === 'title', null, { timeout: 15000 });
  return { context, page, errors, failed };
}
const state = page => page.evaluate(() => { const s = window.__omGame.getState(); return { screen: s.screen, stage: s.stage, turn: s.turn, replantTurn: s.replantTurn, pending: !!s.pending, host: s.host }; });
async function waitStage(page, pred, ms = 20000) {
  const t0 = Date.now();
  for (;;) { const s = await state(page); if (pred(s)) return s; if (Date.now() - t0 > ms) return null; await sleep(60); }
}

async function session(browser, vw, vh) {
  const label = `${vw}x${vh}`;
  console.log(`[${label}]`);
  const { context, page, errors, failed } = await openPage(browser, vw, vh);
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-title.png`) });
  const tests = await page.evaluate(() => window.__omGame.runSelfTests());
  const bad = Object.entries(tests).filter(([, v]) => !v.pass);
  bad.length ? fail('runSelfTests: ' + JSON.stringify(bad)) : ok('runSelfTests ' + Object.keys(tests).length + '/' + Object.keys(tests).length);
  await page.keyboard.press('Enter');
  if (!(await waitStage(page, s => s.screen === 'hosts', 4000))) fail('title → hosts');
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-hosts.png`) });
  await page.keyboard.press('Enter');
  if (!(await waitStage(page, s => s.screen === 'table' && s.stage === 'stake', 4000))) fail('hosts → table');
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-stake.png`) });
  await page.keyboard.press('Enter');
  await waitStage(page, s => s.stage === 'confirm', 4000);
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-confirm.png`) });
  await page.keyboard.press('Enter');
  if (!(await waitStage(page, s => s.stage === 'planting', 6000))) fail('stakes never locked');
  let shotMid = false;
  const t0 = Date.now();
  for (;;) {
    const s = await state(page);
    if (s.stage === 'settled' || s.stage === 'closed') break;
    if (Date.now() - t0 > 90000) { fail('round did not settle in 90 s'); break; }
    if (s.stage === 'planting' && s.turn === 'a' && !s.pending) await page.keyboard.press('Space');
    if (s.stage === 'replant' && s.replantTurn === 'a' && !s.pending) {
      await sleep(500);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-replant.png`) });
      await page.keyboard.press('KeyK');
    }
    const filled = await page.evaluate(() => { const v = window.__omGame.getState(); return v.beds.a.filter(c => c != null).length + v.beds.b.filter(c => c != null).length; });
    if (!shotMid && filled >= 5) { shotMid = true; await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-planting.png`) }); }
    await sleep(120);
  }
  const shown = await page.waitForFunction(() => document.getElementById('resultPanel').classList.contains('on'), null, { timeout: 6000 }).then(() => true, () => false);
  shown ? ok('result card shown') : fail('result card never shown');
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-result.png`) });
  await page.keyboard.press('KeyV');
  await sleep(500);
  const verdict = await page.evaluate(() => { const el = document.getElementById('vVerdict'); return { cls: el.className, text: el.textContent }; });
  verdict.cls.includes('ok') ? ok('verify: ' + verdict.text) : fail('verify: ' + JSON.stringify(verdict));
  await page.screenshot({ path: path.join(OUT, `${TAG}-${label}-verify.png`) });
  const stats = await page.evaluate(() => window.__omGame.getStats());
  ok('stats ' + JSON.stringify(stats));
  errors.length ? fail('console errors: ' + JSON.stringify(errors)) : ok('0 console errors');
  failed.length ? fail('failed requests: ' + JSON.stringify(failed)) : ok('0 failed requests (excluding /motion-api/)');
  await context.close();
}

async function hostTables(browser) {
  console.log('[hosts 960x540]');
  const rich = { purse: 20000, muted: true };
  for (let i = 0; i < 5; i++) {
    const { context, page, errors } = await openPage(browser, 960, 540, rich);
    await page.keyboard.press('Enter');
    await waitStage(page, s => s.screen === 'hosts', 4000);
    for (let k = 0; k < i; k++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await waitStage(page, s => s.screen === 'table', 4000);
    await page.keyboard.press('Enter');
    await waitStage(page, s => s.stage === 'confirm', 4000);
    await page.keyboard.press('Enter');
    await waitStage(page, s => s.stage === 'planting', 6000);
    const t0 = Date.now();
    for (;;) {
      const s = await state(page);
      const filled = await page.evaluate(() => { const v = window.__omGame.getState(); return v.beds.a.filter(c => c != null).length + v.beds.b.filter(c => c != null).length; });
      if (filled >= 6 || s.stage !== 'planting' || Date.now() - t0 > 40000) break;
      if (s.turn === 'a' && !s.pending) await page.keyboard.press('Space');
      await sleep(100);
    }
    await sleep(250);
    await page.screenshot({ path: path.join(OUT, `${TAG}-host${i}.png`) });
    errors.length ? fail(`host ${i} console errors: ${JSON.stringify(errors)}`) : ok(`host ${i} table captured`);
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  await session(browser, 960, 540);
  await session(browser, 390, 844);
  if (HOSTS) await hostTables(browser);
} finally { await browser.close(); }
console.log(failures ? `RESULT: FAIL (${failures})` : 'RESULT: PASS');
process.exit(failures ? 1 : 0);
