# Reviewing a baseline

Choose a representative, reproducible run and explain the sample size, changes in coverage and expected noise. Treat missing metrics separately from low scores. Review the proposed tolerances with the underlying cases before accepting a new baseline.

Use the [committed example](trail-agent-v1.json) and the [loader](../baseline.ts) for the on-disk format. The [CLI tests](../cli.test.ts) exercise saving, reusing and rejecting baselines on a temporary store.

## Extracting a baseline from a local store

`--save-baseline` adds one record to `baselines[]` in `<store>/evaluation/store.json`. The same file holds settings, runs and results, so commit the extracted record and never the whole store.

A committed file is that single object, with `metrics` at the top level. Its name must be the dataset ID: `<datasetId>.json` is read by `--baseline <datasetId>`. The loader rejects any other name, including the printed baseline ID and the name passed to `--save-baseline`.

The example below runs from the repository root and uses `trail-agent-v1-zh`, which has no committed baseline, so `trail-agent-v1.json` stays untouched. A single case only checks saving and loading. Do not commit its result as a real baseline.

Save a baseline in an empty store:

```sh
store_a=$(mktemp -d)
bun scripts/eval/run.ts --mode fixture --dataset trail-agent-v1-zh --case fv1-zh-market-001 --store "$store_a" --save-baseline extract-demo
```

The last line shows the ID, for example `Saved baseline baseline-1798406717841-7b859a (extract-demo)`. Put the ID from your run in `baseline_id`, then extract that record:

```sh
baseline_id=baseline-1798406717841-7b859a
bun -e '
import { readFile, writeFile } from "node:fs/promises";
const [store, id] = process.argv.slice(1);
const { baselines } = JSON.parse(await readFile(store + "/evaluation/store.json", "utf8"));
const matches = baselines.filter(entry => entry.id === id);
if (matches.length !== 1) throw new Error("Expected 1 baseline with ID " + id + ", found " + matches.length);
const baseline = { ...matches[0], gitSha: matches[0].gitSha || null };
const file = "scripts/eval/ci-baselines/" + baseline.datasetId + ".json";
await writeFile(file, JSON.stringify(baseline, null, 2) + "\n", { flag: "wx" });
console.log("Wrote " + file);
' "$store_a" "$baseline_id"
```

It prints `Wrote scripts/eval/ci-baselines/trail-agent-v1-zh.json`. An unknown ID stops with `Expected 1 baseline with ID …, found 0`, and an existing file stops with `EEXIST`. Neither case writes anything. To replace a reviewed baseline on purpose, delete the old file first and check the diff.

Read the file back with a second empty store, which cannot supply the baseline itself:

```sh
store_b=$(mktemp -d)
bun scripts/eval/run.ts --mode fixture --dataset trail-agent-v1-zh --case fv1-zh-market-001 --store "$store_b" --baseline trail-agent-v1-zh
```

The output ends with `GATE: PASS (trail-agent-v1-zh)` and the exit code is 0. `Missing, invalid or incompatible baseline` means that the file name, its fields or the dataset version do not match.

Remove the example afterwards:

```sh
rm scripts/eval/ci-baselines/trail-agent-v1-zh.json
rm -r "$store_a" "$store_b"
```
