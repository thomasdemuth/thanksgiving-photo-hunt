#!/bin/sh
# Runs every test against a local server (npm run dev, with ADMIN_PASSWORD and DEV_LINKS=1 in .dev.vars).
# Usage: sh scripts/test-all.sh [base-url] [admin-password]
BASE=${1:-http://localhost:8787}; PW=${2:-testpw}; FAIL=0
node scripts/test-hosts.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-autopilot.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-snap.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-stars.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-trail.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-bingo.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-land.mjs "$BASE" | tail -1 || FAIL=1
node scripts/test-passes.mjs "$BASE" | tail -1 || FAIL=1
node scripts/seed.mjs "$BASE" "$PW" > /dev/null || FAIL=1
for t in rules messages sets set-switch; do node scripts/test-$t.mjs "$BASE" "$PW" | tail -1 || FAIL=1; done
exit $FAIL
