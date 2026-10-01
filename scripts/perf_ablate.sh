#!/bin/bash
# Runs perf_probe under several CSS ablations to attribute idle CPU cost.
cd /home/ubuntu/sigilwright
URL=${URL:-http://127.0.0.1:4173/}
VIEWS=${VIEWS:-blueprint,studio}
run() { echo "== $1"; PERF_VIEWS=$VIEWS PERF_CSS="$2" timeout 200 node scripts/perf_probe.mjs "$URL" 2>&1 | tail -2; }
run "baseline" ""
run "no-bg" "#game{display:none !important}"
run "no-backdrop" "*{backdrop-filter:none !important;-webkit-backdrop-filter:none !important}"
run "no-anim" "*{animation:none !important}"
run "none-of-3" "#game{display:none !important} *{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;animation:none !important}"
