#!/usr/bin/env bash
# Long-poll the office inbound queue and print each typed message as one line.
# The /office skill runs this via the Monitor tool; each "OFFICE>" line is fed to Claude.
PORT="${OFFICE_PORT:-4319}"
echo "OFFICE> (office mode active — messages you type in the browser appear here)"
while true; do
  MSG="$(curl -s --max-time 30 "http://localhost:${PORT}/inbound")"
  [ -z "$MSG" ] && continue
  TEXT="$(printf '%s' "$MSG" | node -e 'try{const o=JSON.parse(require("fs").readFileSync(0));process.stdout.write(o.text||"")}catch{}')"
  [ -n "$TEXT" ] && echo "OFFICE> $TEXT"
done
