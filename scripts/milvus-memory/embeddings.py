"""CPU-only, offline inference for the fixed intfloat/multilingual-e5-small model."""

from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


class LocalEmbeddings:
    dimensions = 384

    def __init__(self, model_dir: str | Path):
        directory = Path(model_dir)
        if not all((directory / name).is_file() for name in ("model.onnx", "tokenizer.json")):
            raise FileNotFoundError("The local E5 model is missing. Run bootstrap_model.py first.")
        self.tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=512)
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(
            str(directory / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
        )
        self.input_names = [field.name for field in self.session.get_inputs()]

    def embed(self, text: str, memory_action: str = "add") -> list[float]:
        # E5 retrieval uses these literal English prefixes for every language.
        prefix = "query: " if memory_action == "search" else "passage: "
        encoded = self.tokenizer.encode(prefix + text)
        values = {
            "input_ids": encoded.ids,
            "attention_mask": encoded.attention_mask,
            "token_type_ids": encoded.type_ids,
        }
        inputs = {key: np.asarray([values[key]], dtype=np.int64) for key in self.input_names}
        # Apply the model author's attention-mask mean pooling and L2 normalization.
        hidden = self.session.run(["last_hidden_state"], inputs)[0][0]
        weights = np.asarray(encoded.attention_mask, dtype=np.float32)
        pooled = np.average(hidden, axis=0, weights=weights)
        normalized = pooled / np.linalg.norm(pooled)
        if normalized.shape != (self.dimensions,) or not np.isfinite(normalized).all():
            raise ValueError("The local model produced an invalid embedding.")
        return normalized.tolist()
