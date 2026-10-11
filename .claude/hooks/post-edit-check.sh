#!/bin/bash
# After any edit to the viewer, run the 1-second static checks. A failure
# (syntax error, new network dependency, missing i18n key, personal data)
# is fed back to Claude immediately via exit code 2.
input="$(cat)"
file="$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write((j.tool_input&&j.tool_input.file_path)||"")}catch(_){}})')"
case "$file" in
  *whatsapp_viewer.html) ;;
  *) exit 0 ;;
esac
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
out="$(node tests/static-checks.mjs "$file" 2>&1)"
if [ $? -ne 0 ]; then
  echo "static-checks failed after editing $file:" >&2
  printf '%s\n' "$out" | grep -E '✗|FAILED' >&2
  exit 2
fi
exit 0
