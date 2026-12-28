"""Validate the Go modules selected for the Longbridge SDK examples."""
import json
from pathlib import Path
import subprocess
import unittest


class GoDependencies(unittest.TestCase):
    def check_release(self, path: str, minimum: tuple[int, int, int]) -> None:
        module = json.loads(subprocess.check_output(
            ["go", "list", "-mod=readonly", "-m", "-json", path],
            cwd=Path(__file__).parent,
        ))
        self.assertNotIn("Replace", module, f"{path} must use the upstream release")
        version = module["Version"]
        self.assertRegex(version, r"^v[0-9]+\.[0-9]+\.[0-9]+$", f"Expected a stable release of {path}")
        self.assertGreaterEqual(tuple(map(int, version[1:].split("."))), minimum, path)

    def test_websocket(self):
        # GHSA-w67g-5rqw-f597
        self.check_release("github.com/gorilla/websocket", (1, 5, 3))

    def test_protobuf(self):
        # GHSA-8r3f-844c-mc37
        self.check_release("google.golang.org/protobuf", (1, 33, 0))
