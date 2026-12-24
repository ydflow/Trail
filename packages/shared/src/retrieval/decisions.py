"""One local Decisions batch over stdin/stdout. No remote code or model downloads."""
import hashlib
import json
import math
import pathlib
import sys

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def verified(name, expected):
    data = (pathlib.Path(sys.argv[1]) / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Unexpected local model version")
    return data


def decide(batch):
    # cross-encoder/mmarco-mMiniLMv2-L12-H384-v1 @ 1427fd65 (AVX2)
    tokenizer = Tokenizer.from_str(verified(
        "tokenizer.json", "62c24cdc13d4c9952d63718d6c9fa4c287974249e16b7ade6d5a85e7bbb75626"
    ).decode())
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    model = ort.InferenceSession(verified(
        "model_quint8_avx2.onnx", "6c2513767fb63d008a4377bef7a7a3555433d9436342bb53e35a3a72ffc52d4b"
    ), sess_options=options, providers=["CPUExecutionProvider"])
    tokenizer.enable_truncation(max_length=512)
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
    questions = batch["questions"]
    pairs = [(batch["input"], item["instructions"]) for item in questions]
    tokens = tokenizer.encode_batch(pairs)
    fields = {"input_ids": "ids", "attention_mask": "attention_mask", "token_type_ids": "type_ids"}
    values = {k.name: np.array([getattr(t, fields[k.name]) for t in tokens], dtype=np.int64)
              for k in model.get_inputs()}
    logits = model.run(None, values)[0].reshape(-1)
    return {"answers": [
        {"name": item["name"], "type": "predicate", "probability": 1 / (1 + math.exp(-float(logit)))}
        for item, logit in zip(questions, logits, strict=True)
    ]}


if __name__ == "__main__":
    print(json.dumps(decide(json.load(sys.stdin)), allow_nan=False))
