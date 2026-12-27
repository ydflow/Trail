"""Run the deployed Python model check without installing ML runtimes or downloading weights."""
import importlib.util
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

SOURCE = pathlib.Path(__file__).resolve().parents[2] / "packages/shared/src/retrieval/decisions.py"


class PinnedWeights(unittest.TestCase):
    def test_each_corrupt_file_stops_before_inference(self):
        spec = importlib.util.spec_from_file_location("decisions", SOURCE)
        module = importlib.util.module_from_spec(spec)
        libs = {name: MagicMock() for name in ("numpy", "onnxruntime", "tokenizers")}
        with patch.dict(sys.modules, libs):
            spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as directory, patch.object(sys, "argv", ["", directory]):
            for name in ("tokenizer.json", "model_quint8_avx2.onnx"):
                (pathlib.Path(directory) / name).write_bytes(b"corrupt")
            original = module.verified
            for bad in ("tokenizer.json", "model_quint8_avx2.onnx"):
                def read(name, digest):
                    if name == bad:
                        return original(name, digest)
                    return b"{}"
                with self.subTest(bad=bad), patch.object(module, "verified", read):
                    with self.assertRaisesRegex(ValueError, "Unexpected local model version"):
                        module.decide({})
                    libs["onnxruntime"].InferenceSession.assert_not_called()
