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

bun() { echo "RUN bun $*"; }
export -f bun

check_targets() {
  local scenario=$1 expected=$2 path step output actual
  shift 2
  git switch -q --detach main^
  for path in "$@"; do
    mkdir -p "$(dirname "$path")"
    echo 'export {}' > "$path"
  done
  git add -- "$@"
  git commit -qm "$scenario"
  step=$(focused_step | sed \
    -e '1,/^        run: |$/d' \
    -e 's/^          //' \
    -e "s|\${{ github.event.pull_request.base.sha }}|$(git rev-parse main)|" \
    -e "s|\${{ github.event.pull_request.head.sha }}|$(git rev-parse HEAD)|" \
    -e "s|/tmp/changed-files.txt|changed-files.txt|g")
  output=$(bash -c "$step")
  actual=$(sed -n '/^RUN /s///p; /skipping focused tests\.$/p' <<< "$output")
  if [[ $actual != "$expected" ]]; then
    printf 'FAIL: %s expected:\n%s\ngot:\n%s\n' "$scenario" "$expected" "$actual" >&2
    exit 1
  fi
  echo "PASS: $scenario"
}

check_targets 'C (documentation only)' 'No package/app workspace changed; skipping focused tests.' \
  README.md docs/EVALUATION.md
check_targets 'D (evaluation only)' 'bun test scripts/eval --isolate' \
  scripts/eval/select-cases.ts scripts/eval/select-cases.test.ts
check_targets 'E (evaluation, bench and workspaces)' 'bun test apps/electron --isolate
bun test packages/shared --isolate
bun test scripts/bench --isolate
bun test scripts/eval --isolate' \
  scripts/eval/select-cases.ts scripts/eval/select-cases.test.ts \
  scripts/bench/a.ts scripts/bench/a.test.ts \
  packages/shared/src/demo.ts packages/shared/src/demo.test.ts \
  apps/electron/src/demo.ts apps/electron/src/demo.test.tsx
