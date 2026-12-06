// One pre-commit gate for the rules: odds (reduced sample), replay, and the simulate routes pinned to their
// recorded outcomes (design/verification.md). Exits non-zero on any drift, so `git bisect run` can use it.
//   node test/run.mjs [oddsRounds=40000]
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRoute } from './sim-local.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const rounds = process.argv[2] || '40000';
let failed = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

for (const [name, args] of [['odds', [path.join(HERE, 'odds.mjs'), rounds]], ['replay', [path.join(HERE, 'replay.mjs')]]]) {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd: ROOT });
  const last = (r.stdout.trim().split('\n').pop() || '').trim();
  check(name, r.status === 0 && last.startsWith('RESULT: PASS'), last);
}

// Recorded simulate outcomes (seed `game-simulation`, maxTicks 2500).
const GOLDEN = {
  reference: { over: true, winners: ['player-1'], tick: 208, beds: { a: [5, 2, 2, 2, 5], b: [1, 4, 3, 0, 4] }, decisions: [], fingerprint: 'ab83188ff8ed7511c6d71d27033a2386bd51a242c7bf72b4e50c38fc6b4215be' },
  houseRule: { over: true, winners: ['player-1'], tick: 262, beds: { a: [3, 3, 3, 1, 4], b: [0, 4, 4, 6, 2] }, decisions: [{ side: 'a', slot: 0 }, { side: 'b', slot: 0 }], fingerprint: '6c5063ccfab0833e4ac64f9901b47001830af0be321af86696516b4f466ef3ca' },
  idle: { over: true, winners: [], tick: 600, beds: { a: [null, null, null, null, null], b: [null, null, null, null, null] }, decisions: [], fingerprint: null },
};
const source = readFileSync(path.join(ROOT, 'logic.js'), 'utf8');
const routes = JSON.parse(readFileSync(path.join(HERE, 'sim-routes.json'), 'utf8'));
for (const [name, want] of Object.entries(GOLDEN)) {
  const r = runRoute(source, routes[name], 2500);
  const got = { over: r.over, winners: r.winners, tick: r.tick, beds: r.summary.beds, decisions: r.summary.decisions, fingerprint: r.summary.fingerprint };
  check(`simulate ${name}`, JSON.stringify(got) === JSON.stringify(want), `tick ${r.tick}, winners ${JSON.stringify(r.winners)}`);
}

console.log(failed ? `RESULT: FAIL (${failed})` : 'RESULT: PASS');
process.exit(failed ? 1 : 0);
