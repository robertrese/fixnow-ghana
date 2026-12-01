#!/bin/bash
# Runs QA steps on fresh local test data, one after another (Git Bash on Windows, or any bash).
# For each step it moves the used work/fixnow-backend/local-data folder aside (never deletes it), starts the local API,
# seeds it (npm run qa:seed), runs the step, and stops the API. One web server serves outputs/ for all steps.
#   bash work/qa/run-fresh.sh <logFolder> <name>=<command> [<name>=<command> ...]
#   bash work/qa/run-fresh.sh work/qa/logs chromium="npm run qa" webkit="npm run qa:webkit" gallery="npm run gallery"
# The web server uses port 4183 by default (set WEB_PORT to change it), because 4173 can be taken by another project
# on the owner's PC; the QA scripts follow it through FIXNOW_APP. It stops if a local API or web server is already
# running, so it never mixes with old data.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOGS="$1"; shift
WEB_PORT="${WEB_PORT:-4183}"
cd "$ROOT" || exit 1
mkdir -p "$LOGS"
if curl -fsS -o /dev/null http://localhost:4180/api/health 2>/dev/null; then echo "A local API is already running on 4180: stop it first."; exit 1; fi
if curl -fsS -o /dev/null "http://localhost:$WEB_PORT/" 2>/dev/null; then echo "Something is already running on $WEB_PORT: stop it first."; exit 1; fi
node work/serve-outputs.js "$WEB_PORT" > "$LOGS/web.log" 2>&1 &
WEB=$!
export FIXNOW_APP="http://localhost:$WEB_PORT/fixnow-ghana.html"
status=0
for spec in "$@"; do
  name="${spec%%=*}"; command="${spec#*=}"
  if [ -d work/fixnow-backend/local-data ]; then
    mv work/fixnow-backend/local-data "work/fixnow-backend/local-data-used-$(date +%Y%m%d-%H%M%S)" || { echo "Could not move the old local data: stopping."; status=1; break; }
  fi
  node work/qa/start-local-api.js > "$LOGS/api-$name.log" 2>&1 &
  api=$!
  for i in $(seq 1 40); do curl -fsS -o /dev/null http://localhost:4180/api/health 2>/dev/null && break; sleep 1; done
  npm run qa:seed > "$LOGS/seed-$name.log" 2>&1
  bash -c "$command" > "$LOGS/$name.log" 2>&1
  code=$?
  [ $code -ne 0 ] && status=1
  kill $api 2>/dev/null; sleep 2
  echo "STEP $name: exit $code, $(grep -c '^PASS' "$LOGS/$name.log") passed, $(grep -c '^FAIL' "$LOGS/$name.log") failed"
done
kill $WEB 2>/dev/null
echo "ALL-DONE"
exit $status
