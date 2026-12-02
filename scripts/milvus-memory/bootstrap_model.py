"""Install the pinned multilingual E5 ONNX model before starting Trail memory."""

import argparse
import hashlib
import os
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen


REPOSITORY = "intfloat/multilingual-e5-small"
REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
# SHA-256 from the author's Hugging Face LFS metadata at this exact revision.
FILES = {
    "model.onnx": (
        "onnx/model_qint8_avx512_vnni.onnx",
        "dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88",
        118346824,
    ),
    "tokenizer.json": (
        "tokenizer.json",
        "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
        17082730,
    ),
}


def install_model(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name, (source, expected_digest, expected_bytes) in FILES.items():
        destination = directory / name
        if destination.is_file() and destination.stat().st_size == expected_bytes:
            with destination.open("rb") as handle:
                if hashlib.file_digest(handle, "sha256").hexdigest() == expected_digest:
                    print(f"Verified {name}", flush=True)
                    continue

        url = f"https://huggingface.co/{REPOSITORY}/resolve/{REVISION}/{source}"
        request = Request(url, headers={"User-Agent": "Trail-model-bootstrap/1"})
        partial = None
        try:
            print(f"Downloading {name} ({expected_bytes:,} bytes)", flush=True)
            with tempfile.NamedTemporaryFile(dir=directory, delete=False, suffix=".partial") as output:
                partial = Path(output.name)
                digest = hashlib.sha256()
                received = 0
                with urlopen(request, timeout=60) as response:
                    while chunk := response.read(1024 * 1024):
                        received += len(chunk)
                        if received > expected_bytes:
                            raise RuntimeError(f"Unexpected size for {name}.")
                        digest.update(chunk)
                        output.write(chunk)
            if received != expected_bytes or digest.hexdigest() != expected_digest:
                raise RuntimeError(f"Integrity check failed for {name}.")
            os.replace(partial, destination)
        finally:
            if partial is not None:
                partial.unlink(missing_ok=True)
        print(f"Installed {name}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, required=True)
    install_model(parser.parse_args().model_dir)
