#!/bin/bash
# Browser tests (real Chrome) — each suite gets its own fresh preview server, i.e. a brand-new user.
# One-time: npm i --no-save playwright-core   (from the repository root)   ·   Run: bash tests/browser/run.sh
cd "$(dirname "$0")/../.." || exit 1
fails=0
for suite in flow.js study.js mobile.js content.js; do
  pkill -f "tests/server.js" 2>/dev/null; sleep 0.5
  TODAY=2026-12-09 MOCK_AI=1 TEST_HOOKS=1 node tests/server.js > /dev/null 2>&1 &
  for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:8767/ && break; sleep 0.3; done
  echo "== $suite"; node "tests/browser/$suite" || fails=$((fails+1))
done
pkill -f "tests/server.js" 2>/dev/null
echo "== setup.js"; node tests/browser/setup.js || fails=$((fails+1))
exit $fails
