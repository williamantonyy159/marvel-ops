#!/usr/bin/env bash
# Run only against a fresh, dedicated local emulator.
set -euo pipefail
jar=${1:?Pass the path to cloud-firestore-emulator-v1.23.0.jar}
echo "05fc86a1b77fd2c2cb145b54a23755a48fdd990699aff2916b8d560bff55867a  $jar" | sha256sum --check
if curl -s --max-time 1 http://127.0.0.1:8181/ >/dev/null; then
  echo 'Port 8181 already in use. Stop the existing emulator first.' >&2
  exit 1
fi
log=$(mktemp)
java -jar "$jar" --host 127.0.0.1 --port 8181 > "$log" 2>&1 &
emulator=$!
stop_emulator() {
  kill "$emulator" 2>/dev/null || true
  wait "$emulator" 2>/dev/null || true
  rm -f "$log"
}
trap stop_emulator EXIT
for attempt in {1..60}; do
  if curl -s --max-time 1 http://127.0.0.1:8181/ >/dev/null; then
    npm run test:firestore
    node scripts/backup/drill-test.mjs
    exit 0
  fi
  kill -0 "$emulator" 2>/dev/null || break
  sleep 1
done
cat "$log"
exit 1
