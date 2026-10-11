#!/usr/bin/env node
/* Run only the Phase 1 regression scenarios (they also run inside smoke.mjs).
   Usage: node tests/e2e/regressions-run.mjs */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { makeChecker } from './harness.mjs';
import { regressionScenarios } from './regressions.mjs';
for (const [dir, flags] of [['tests/out/fx-ios', ['--messages', '3000']], ['tests/out/fx-zh', ['--format', 'android-zh', '--group', '--messages', '2000']]]) {
  if (!fs.existsSync(dir + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', dir, ...flags], { stdio: 'inherit' });
}
const { results, check } = makeChecker();
await regressionScenarios({ check, metrics: {} });
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
