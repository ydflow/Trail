"""Offline tests for bootstrap_model.install_model (stdlib only)."""

import contextlib
import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import bootstrap_model


CONTENT = b"sample-model!"
FILES = {"model.bin": ("remote/model.bin", hashlib.sha256(CONTENT).hexdigest(), len(CONTENT))}


class InstallModelTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.destination = self.directory / "model.bin"

        files = mock.patch.object(bootstrap_model, "FILES", FILES)
        files.start()
        self.addCleanup(files.stop)

        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def download(self, payload):
        return mock.patch.object(bootstrap_model, "urlopen", side_effect=lambda *args, **kwargs: io.BytesIO(payload))

    def partials(self):
        return list(self.directory.glob("*.partial"))

    def test_installs_once_then_reuses_verified_file(self):
        with self.download(CONTENT) as urlopen:
            bootstrap_model.install_model(self.directory)
            self.assertEqual(self.destination.read_bytes(), CONTENT)

            bootstrap_model.install_model(self.directory)

        urlopen.assert_called_once()
        self.assertEqual(self.destination.read_bytes(), CONTENT)
        self.assertEqual(self.partials(), [])

    def test_failed_verification_keeps_previous_file_and_removes_partial(self):
        previous = b"previous file"
        self.destination.write_bytes(previous)
        corrupted = b"x" * len(CONTENT)

        with self.download(corrupted) as urlopen:
            with self.assertRaisesRegex(RuntimeError, "Integrity check failed for model.bin"):
                bootstrap_model.install_model(self.directory)

        urlopen.assert_called_once()
        self.assertEqual(self.destination.read_bytes(), previous)
        self.assertEqual(self.partials(), [])


if __name__ == "__main__":
    unittest.main()
