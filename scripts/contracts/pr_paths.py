"""Select CI jobs from git diff --no-renames --name-only -z."""
import sys

WINDOWS = (
    b"scripts/windows-", b"scripts/package-windows", b"scripts/contracts/windows",
    b"apps/electron/e2e/windows-", b"apps/electron/e2e/filings-fixtures.",
    b"apps/electron/e2e/packaged-research.", b"packages/shared/src/evolution/",
    b"packages/shared/src/filings/", b"skills/", b"docs/releases/windows-",
    b".github/workflows/pr.yml", b"scripts/contracts/pr_paths.py",
)


def classify(names: bytes) -> dict[str, bool]:
    paths = list(filter(None, names.split(b"\0")))
    windows = any(p.startswith(WINDOWS) for p in paths)
    return {
        "memory": any(p == b"start-trail.cmd" or p.startswith((
            b"scripts/milvus-memory/", b"apps/electron/src/main/mem0-memory.",
        )) for p in paths),
        "windows": windows,
        "docs_only": not windows and all(
            p.endswith(b".md") or p.startswith((b"docs/", b"artifacts/")) for p in paths
        ),
    }


if __name__ == "__main__":
    for name, enabled in classify(sys.stdin.buffer.read()).items():
        print(f"{name}={str(enabled).lower()}")
