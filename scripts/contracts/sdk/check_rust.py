"""Check the packaged Rust example against the released crate's own Cargo.lock."""
import hashlib
import io
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

EXAMPLE = Path(__file__).resolve().parents[3] / "skills/longbridge/scripts/examples.rs"
PREFIX = "longbridge-4.0.5/"
SHA = "066b7a92cb09dd3378b8e8e53b49be7fc014c80e2bd30f24a110660c6371e54b"


def check(archive: Path) -> None:
    data = archive.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Unexpected Longbridge crate")
    with tempfile.TemporaryDirectory() as temp:
        with tarfile.open(fileobj=io.BytesIO(data)) as bundle:
            bundle.extractall(temp, filter="data")
        root = Path(temp, PREFIX)
        with (root / "Cargo.toml").open("a", encoding="utf-8") as manifest:
            manifest.write('\n[[test]]\nname = "examples"\npath = "offline.rs"\n')
        (root / "offline.rs").write_bytes(EXAMPLE.read_bytes())
        subprocess.run(["cargo", "check", "--locked", "--test", "examples", "--features", "blocking"],
                       cwd=root, check=True)


if __name__ == "__main__":
    check(Path(sys.argv[1]))
