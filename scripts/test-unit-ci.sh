#!/usr/bin/env bash
set -uo pipefail

# Keep CLI subprocess fixtures out of the long-lived application test runner.
# Each directory removed from default discovery has its own mandatory run.
failed=0
remaining=()
for dir in scripts/bench scripts/eval scripts/contracts packages/longbridge-tools; do
  bun test --isolate "./$dir" || failed=1
  remaining+=("--path-ignore-patterns=$dir/**")
done
bun test --isolate "${remaining[@]}" || failed=1
exit "$failed"
