#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
workflow="$root/.github/workflows/pr.yml"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Limit the check to the target step, since pr-changes also uses a merge base.
focused_step() {
  local line in_job=false in_step=false
  while IFS= read -r line; do
    if [[ $line == '  focused-tests:' ]]; then
      in_job=true
    elif [[ $in_job == true ]]; then
      [[ $line == '  '[![:space:]]* ]] && break
      if [[ $line == '      - name: Run tests for changed workspaces' ]]; then
        in_step=true
      elif [[ $in_step == true ]]; then
        [[ $line == '      - '* ]] && break
        printf '%s\n' "$line"
      fi
    fi
  done < "$workflow"
}

if ! focused_step | grep -Fx '          git diff --name-only "$BASE...$HEAD" > /tmp/changed-files.txt' >/dev/null; then
  echo 'FAIL: focused-tests must use a three-dot diff in Run tests for changed workspaces' >&2
  exit 1
fi
echo 'PASS: focused-tests uses a three-dot diff'

cd "$tmp"
git init -q -b main
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.invalid
git commit -qm 'Common base' --allow-empty
git switch -qc feature
mkdir -p packages/ui
echo 'export const feature = true' > packages/ui/feature.ts
git add packages/ui/feature.ts
git commit -qm 'Add UI feature'
HEAD=$(git rev-parse HEAD)

check_changed_files() {
  local scenario=$1 BASE actual
  BASE=$(git rev-parse main)
  actual=$(git diff --name-only "$BASE...$HEAD")
  if [[ $actual != 'packages/ui/feature.ts' ]]; then
    printf 'FAIL: %s expected only packages/ui/feature.ts, got:\n%s\n' "$scenario" "$actual" >&2
    exit 1
  fi
  echo "PASS: $scenario"
}

check_changed_files 'A (main unchanged)'
git switch -q main
mkdir -p packages/shared
echo 'export const unrelated = true' > packages/shared/unrelated.ts
git add packages/shared/unrelated.ts
git commit -qm 'Add unrelated shared file'
check_changed_files 'B (main advanced)'

if ! git diff --name-only main "$HEAD" | grep -Fx 'packages/shared/unrelated.ts' >/dev/null; then
  echo 'FAIL: expected the two-tip diff to include the unrelated file' >&2
  exit 1
fi
echo 'PASS: comparing branch tips includes packages/shared/unrelated.ts'
