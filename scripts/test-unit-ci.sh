#!/usr/bin/env bash
set -uo pipefail

# Bound the lifetime of each Bun runner while keeping every failure visible.
parts=4
failed=0
for ((part=1; part<=parts; part++)); do
  echo "Unit suite $part/$parts"
  bun test --isolate --shard="$part/$parts" || failed=1
done
exit "$failed"
