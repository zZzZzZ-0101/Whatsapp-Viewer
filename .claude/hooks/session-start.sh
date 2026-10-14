#!/bin/bash
# Prints orientation into Claude's context at the start of every session:
# the newest handover entry, recent commits, and the static-check summary.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
echo "=== WhatsApp Viewer-Zzz — session orientation ==="
echo "Read CLAUDE.md before acting. Plan first; 'Continue' from Lai means execute."
echo
echo "--- Newest docs/HANDOVER.md entry ---"
awk '/^## /{n++} n==1{print} n==2{exit}' docs/HANDOVER.md 2>/dev/null | head -60
echo
echo "--- Recent commits ---"
git log --oneline -8 2>/dev/null
echo
echo "--- Static checks ---"
node tools/build.mjs --check 2>&1 | tail -2
node tests/static-checks.mjs whatsapp_viewer.html 2>&1 | tail -4
if [ ! -d /opt/pw-browsers ] && [ ! -d node_modules/playwright ] && [ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ]; then
  echo "NOTE: no Playwright/Chromium found — browser suites will not run. See docs/ROADMAP.md §0.3."
fi
exit 0
