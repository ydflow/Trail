"""Bun exits successfully for skipped tests. Require the offline cases on both CI hosts."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET


REQUIRED = {
    "packages/longbridge-tools/src/normalizer.test.ts": {"parses portfolio.sample fixture"},
    "packages/longbridge-tools/src/phase-two.test.ts": {
        "parses positions.sample fixture",
        "parses assets.sample fixture",
        "parses cash-flow.sample fixture",
    },
    "packages/skill-hub/src/index.v2.test.ts": {"blocks symlink escapes outside the skill directory"},
}


def check(report):
    passed = {
        (case.get("file", "").replace("\\", "/"), case.get("name"))
        for case in ET.parse(report).iter("testcase")
        if int(case.get("assertions", "0")) > 0
        and not any(case.find(tag) is not None for tag in ("skipped", "failure", "error"))
    }
    missing = {(path, name) for path, names in REQUIRED.items() for name in names} - passed
    if missing:
        raise SystemExit(f"Missing passing offline cases: {sorted(missing)}")


if __name__ == "__main__":
    bun = shutil.which("bun")
    if not bun:
        raise SystemExit("Bun is required")
    with tempfile.TemporaryDirectory() as directory:
        report = Path(directory) / "cases.xml"
        subprocess.run([
            bun, "test", "--isolate", "--reporter=junit", f"--reporter-outfile={report}", *REQUIRED
        ], check=True, cwd=Path(__file__).resolve().parents[2])
        check(report)
        print("PASS required account fixtures and skill link isolation")
