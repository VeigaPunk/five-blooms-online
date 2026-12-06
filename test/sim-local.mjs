// Local mirror of the openmotion_game_simulate runtime (game-projects.ts GameRuntime + simulate loop).
// Usage: node test/sim-local.mjs  (from any directory; paths resolve from this file)
//
// Mirrors faithfully:
//  - vm context from Object.create(null), codeGeneration strings/wasm false, microtaskMode afterEvaluate
//  - the runtime's export stripping (our logic.js only uses `export function` / `export const` declarations)
//  - `"use strict"; Math.random=undefined; globalThis.Date=undefined;` plus the LCG ctx.random seed
//  - tick(t) first, then every route step with fromTick <= t <= toTick applied through validateAction
//  - 50 ms per vm call, 2500 max ticks, over() checked after the tick's actions

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGIC_PATH = path.join(ROOT, 'logic.js');
const ROUTES_PATH = path.join(ROOT, 'test', 'sim-routes.json');

export function stripExports(source) {
  const stripped = source.replace(/^export\s+/gm, '');
  if (/(^|\n)\s*import\b/.test(stripped) || /(^|\n)\s*export\s+default\b/.test(stripped)) {
    throw new Error('logic.js may not use imports or a default export');
  }
  return stripped;
}

export function createRuntime(source, seedString = 'game-simulation') {
  const stripped = stripExports(source);
  const hash = createHash('sha256').update(seedString).digest().readUInt32LE();
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false },
    microtaskMode: 'afterEvaluate',
  });
  const run = (code) => vm.runInContext(code, context, { timeout: 50 });
  run(
    `"use strict"; Math.random=undefined; globalThis.Date=undefined; let seed=${hash};` +
      ` const ctx={tick:0,now:0,random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}};` +
      ` let state; ${stripped}\n` +
      `if([setup,validateAction,applyAction,isGameOver,viewFor].some(f=>typeof f!=='function'))throw Error('Invalid logic functions');`
  );
  const meta = JSON.parse(run('JSON.stringify(meta)'));
  if (
    !Number.isInteger(meta.minPlayers) ||
    !Number.isInteger(meta.maxPlayers) ||
    meta.minPlayers < 1 ||
    meta.maxPlayers < meta.minPlayers ||
    meta.maxPlayers > 32
  ) {
    throw new Error('Invalid player limits');
  }
  meta.tickRate ??= 20;
  if (!Number.isFinite(meta.tickRate) || meta.tickRate < 1 || meta.tickRate > 60) {
    throw new Error('meta.tickRate must be 1-60 Hz');
  }

  return {
    meta,
    setup(players) {
      run(
        `state=setup(ctx,${JSON.stringify(players)}); if(state===undefined || state?.then)throw Error('setup must return synchronous state'); JSON.stringify(state);`
      );
    },
    tick(tick) {
      run(`ctx.tick=${tick};ctx.now=${(tick * 1000) / meta.tickRate}; if(meta.serverTick === true) state=applyAction(state,null,{type:'tick'},ctx);`);
    },
    apply(player, action) {
      run(
        `{const action=JSON.parse(${JSON.stringify(JSON.stringify(action))});` +
          ` const valid=validateAction(state,${JSON.stringify(player)},action,ctx);` +
          ` if(typeof valid!=='boolean')throw Error('validateAction must return boolean');` +
          ` if(valid){state=applyAction(state,${JSON.stringify(player)},action,ctx);` +
          ` if(state===undefined || state?.then)throw Error('applyAction must return synchronous state'); JSON.stringify(state);}}`
      );
    },
    over() {
      return JSON.parse(run('JSON.stringify(isGameOver(state,ctx))'));
    },
    summary(player) {
      const json = run(
        `JSON.stringify((typeof summarize==='function'?summarize:null)?summarize(JSON.parse(JSON.stringify(state))):viewFor(state,${JSON.stringify(player)},ctx))`
      );
      if (typeof json !== 'string' || json.length > 32768) {
        throw new Error('Simulation summary must be JSON under 32 KiB');
      }
      return JSON.parse(json);
    },
    view(player) {
      return JSON.parse(
        run(`(() => { const view=viewFor(state,${JSON.stringify(player)},ctx); if(view?.then)throw Error('viewFor must return synchronous JSON'); return JSON.stringify(view); })()`)
      );
    },
    referenceRoute(index) {
      const result = run(
        `(()=>{ if(typeof referenceRoute!=='function')throw Error('logic.js does not export referenceRoute(playerIndex)'); return JSON.stringify(referenceRoute(${index})); })()`
      );
      if (typeof result !== 'string' || result.length > 1024 * 1024) {
        throw new Error('referenceRoute must return a JSON route under 1 MiB');
      }
      return JSON.parse(result);
    },
  };
}

function checkRoute(route) {
  if (!Array.isArray(route)) throw new Error('A simulation route must be an array of steps');
  for (const step of route) {
    if (!step || typeof step !== 'object') throw new Error('Invalid simulation step');
    if (!Number.isInteger(step.fromTick) || !Number.isInteger(step.toTick)) throw new Error('Step ticks must be integers');
    if (step.toTick < step.fromTick) throw new Error('Step toTick before fromTick');
    if (!step.action || typeof step.action !== 'object' || Array.isArray(step.action)) throw new Error('Step action must be an object');
  }
  return route;
}

// One simulate() call: fresh runtime, setup, then the runtime's tick/action loop.
export function runRoute(source, script, maxTicks = 2500, playerId = 'player-1') {
  const runtime = createRuntime(source);
  runtime.setup([playerId]);
  const route = script === 'idle' ? [] : script === 'reference' ? runtime.referenceRoute(0) : checkRoute(script);
  let over = { over: false, winners: [] };
  let tick = 0;
  for (tick = 1; tick <= maxTicks; tick++) {
    runtime.tick(tick);
    for (const step of route) {
      if (tick >= step.fromTick && tick <= step.toTick) runtime.apply(playerId, step.action);
    }
    const checked = runtime.over();
    if (checked.over) {
      over = checked;
      break;
    }
  }
  tick = Math.min(tick, maxTicks);
  return {
    over: over.over === true,
    winners: over.winners ?? [],
    tick,
    summary: runtime.summary(playerId),
    route,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const source = readFileSync(LOGIC_PATH, 'utf8');
  const routes = JSON.parse(readFileSync(ROUTES_PATH, 'utf8'));
  for (const name of Object.keys(routes)) {
    const result = runRoute(source, routes[name], 2500);
    console.log(`${name}: over=${result.over} winners=${JSON.stringify(result.winners)} tick=${result.tick}`);
    console.log(`  summary: ${JSON.stringify(result.summary)}`);
  }
}
