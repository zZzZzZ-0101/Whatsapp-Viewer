#!/usr/bin/env node
/* ============================================================
   ESLint over the viewer's own script (open-source tool, MIT; dev only —
   nothing of it ships). The script is written in src/scripts/ (one shared
   scope) and built into whatsapp_viewer.html, so the built script is
   extracted with its line numbers kept, linted, and every finding is
   reported at its src/ file and line. Rules that
   find real bugs, not style: undefined names, unused variables, duplicate
   keys, unreachable code, self-assignment, a `case` that falls through by
   accident, comparisons that can never be true, …

   Usage: node tests/lint.mjs      (exit 1 on any error)
   ============================================================ */
import fs from 'node:fs';
import { ESLint } from 'eslint';
import globals from 'globals';
import { build, whereIs } from '../tools/build.mjs';

const FILE = 'whatsapp_viewer.html';
const html = fs.readFileSync(FILE, 'utf8');
// Keep every line where it is: blank out everything but the <script> body.
const lines = html.split('\n');
const out = new Array(lines.length).fill('');
let inScript = false;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (!inScript && /<script>\s*$/.test(l)) { inScript = true; continue; }
  if (inScript && /^\s*<\/script>/.test(l)) { inScript = false; continue; }
  if (inScript) out[i] = l;
}
const code = out.join('\n');

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [{
    languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser } },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-dupe-keys': 'error',
      'no-dupe-else-if': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-self-assign': 'error',
      'no-self-compare': 'error',
      'no-fallthrough': 'error',
      'no-constant-binary-expression': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-negation': 'error',
      'no-cond-assign': ['error', 'except-parens'],
      'use-isnan': 'error',
      'valid-typeof': 'error',
      'no-redeclare': 'error',
      'no-func-assign': 'error',
      'no-import-assign': 'error',
      'no-loss-of-precision': 'error',
      'no-sparse-arrays': 'error',
      'no-unused-labels': 'error',
      'getter-return': 'error',
      'no-setter-return': 'error',
      'no-async-promise-executor': 'error',
      'require-yield': 'error',
    },
  }],
});
const [res] = await eslint.lintText(code, { filePath: 'whatsapp_viewer.script.js' });
const { map } = build();
for (const m of res.messages) console.log(`${whereIs(map, m.line)}:${m.column}  ${m.ruleId || 'parse'}  ${m.message}`);
console.log(`\neslint: ${res.errorCount} error(s), ${res.warningCount} warning(s) in ${FILE}`);
process.exit(res.errorCount ? 1 : 0);
