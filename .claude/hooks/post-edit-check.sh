#!/bin/bash
# After any edit to the viewer's source (src/…) rebuild whatsapp_viewer.html
# and run the 1-second static checks. A failure (syntax error, new network
# dependency, missing i18n key, personal data) is fed back to Claude
# immediately via exit code 2. Editing the built file by hand is refused:
# the next build would silently undo it.
input="$(cat)"
file="$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write((j.tool_input&&j.tool_input.file_path)||"")}catch(_){}})')"
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
case "$file" in
  */src/*|src/*)
    if ! out="$(node tools/build.mjs 2>&1)"; then echo "build failed after editing $file: $out" >&2; exit 2; fi ;;
  *whatsapp_viewer.html)
    if ! node tools/build.mjs --check >/dev/null 2>&1; then
      echo "whatsapp_viewer.html is built from src/ — make this change in src/ (see src/README.md), then npm run build." >&2
      exit 2
    fi ;;
  *) exit 0 ;;
esac
out="$(node tests/static-checks.mjs whatsapp_viewer.html 2>&1)"
if [ $? -ne 0 ]; then
  echo "static-checks failed after editing $file:" >&2
  printf '%s\n' "$out" | grep -E '✗|FAILED' >&2
  exit 2
fi
exit 0
