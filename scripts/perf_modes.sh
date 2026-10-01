#!/bin/bash
# Compares idle CPU per view in the full and power-saver rendering modes.
cd /home/ubuntu/sigilwright
URL=${URL:-http://127.0.0.1:4173/}
for mode in full saver; do
  echo "== $mode"
  PERF_SETTINGS="{\"perf\":\"$mode\"}" PERF_DESIGN=${PERF_DESIGN:-alb-C12H} timeout 300 node scripts/perf_probe.mjs "$URL" 2>&1 | tail -7
done
