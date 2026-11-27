#!/usr/bin/env node
/* ============================================================
   Every suite `npm test` runs is also run by CI, in exactly one shard of
   .github/workflows/ci.yml (or by its static job). Without this, a new suite
   added to package.json but not to a shard would quietly never run on a
   pull request. O(suites).

   Usage: node tests/ci-suites.mjs     (exit 1 when one is missing or twice)
   ============================================================ */
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const inNpmTest = [...pkg.scripts.test.matchAll(/npm run (test:[\w-]+|check|lint)/g)].map(m => m[1]);
const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
const sharded = [...ci.matchAll(/- shard: \d+\s*\n\s+run: ([a-z][a-z0-9 ]*)$/gm)].flatMap(m => m[1].trim().split(/\s+/)).map(s => 'test:' + s);
const staticJob = [...ci.matchAll(/run: npm run (check|lint|test:[\w-]+)\s*$/gm)].map(m => m[1]);

const problems = [];
for (const s of inNpmTest) {
  const n = sharded.filter(x => x === s).length + staticJob.filter(x => x === s).length;
  if (n === 0) problems.push(`${s} is in npm test but in no CI shard`);
  if (n > 1) problems.push(`${s} runs ${n} times in CI`);
}
for (const s of sharded) if (!pkg.scripts[s]) problems.push(`${s} is in a CI shard but not a package.json script`);

if (problems.length) { for (const p of problems) console.log('  ✗ ' + p); process.exit(1); }
console.log(`ci-suites: ${inNpmTest.length} checks of npm test, each run once in CI (${sharded.length} in shards)`);
