"""Start two fresh service processes against one disposable Milvus database."""
import argparse
from contextlib import contextmanager, suppress
from hashlib import sha256
from http.client import HTTPConnection
import json
import math
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
HOST = "127.0.0.1"


def serve():
    import uvicorn
    from milvus_lite.adapter.grpc import server as grpc
    from server import app

    start = grpc.start_server_in_thread
    listeners = []

    def checked_start(*args, **kwargs):
        if kwargs.get("host") != HOST:
            raise RuntimeError("Milvus must bind to loopback")
        result = start(*args, **kwargs)
        listeners.append(result[-1])
        return result

    grpc.start_server_in_thread = checked_start
    with socket.socket() as sock:
        sock.bind((HOST, 0))
        Path("port").write_text(str(sock.getsockname()[1]), encoding="ascii")
        service = uvicorn.Server(uvicorn.Config(app, host=HOST, access_log=False, log_level="warning"))
        with suppress(KeyboardInterrupt):
            service.run(sockets=[sock])
        assert service.started and service.should_exit and listeners
        print("PASS graceful shutdown and loopback Milvus listener", flush=True)


def request(port, key, path, body=None, status=200):
    conn = HTTPConnection(HOST, port, timeout=20)
    try:
        conn.request("GET" if body is None else "POST", path,
                     json.dumps(body) if body is not None else None,
                     {"X-API-Key": key, "Content-Type": "application/json"})
        response = conn.getresponse()
        assert response.status == status, (path, response.status, status)
        return json.loads(response.read())
    finally:
        conn.close()


@contextmanager
def running(home, env):
    port_file = home / "port"
    port_file.unlink(missing_ok=True)
    key = env["TRAIL_MEM0_API_KEY"]
    child = subprocess.Popen([sys.executable, "-B", str(Path(__file__).resolve()), "--serve"], env=env, cwd=home)
    try:
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline and child.poll() is None:
            if port_file.exists() and port_file.stat().st_size:
                port = int(port_file.read_text(encoding="ascii"))
                try:
                    if request(port, key, "/health")["backend"] == "milvus":
                        break
                except OSError:
                    pass
            time.sleep(0.1)
        else:
            raise RuntimeError(f"Milvus failed to start, exit {child.poll()}")
        try:
            yield port
        finally:
            request(port, key, "/shutdown", {})
            assert child.wait(60) == 0
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()


def check(model_dir, bun):
    from bootstrap_model import FILES
    from embeddings import LocalEmbeddings

    for name, (_, digest, length) in FILES.items():
        model_file = model_dir / name
        assert model_file.stat().st_size == length and sha256(model_file.read_bytes()).hexdigest() == digest
    model = LocalEmbeddings(model_dir)
    for action in ["add", "search"]:
        vector = model.embed("云业务季度利润", action)
        assert len(vector) == 384 and math.isclose(math.hypot(*vector), 1, abs_tol=1e-5)
    del model
    print("PASS pinned E5 weights, tokenizer and unit vectors", flush=True)
    with tempfile.TemporaryDirectory(prefix="trail-milvus-") as tmp:
        home = Path(tmp)
        env = {k: os.environ[k] for k in ("SystemRoot", "WINDIR", "PATH", "PATHEXT", "COMSPEC") if k in os.environ}
        key = secrets.token_hex(32)
        env.update(HOME=tmp, USERPROFILE=tmp, APPDATA=tmp, LOCALAPPDATA=tmp, TEMP=tmp, TMP=tmp, TMPDIR=tmp,
                   TRAIL_MILVUS_MODEL_DIR=str(model_dir), TRAIL_MILVUS_DATA_DIR=str(home / "data"),
                   TRAIL_MEM0_API_KEY=key, MEM0_TELEMETRY="false", HF_HUB_OFFLINE="1", PYTHONUTF8="1")
        owner = "trail-v1-" + secrets.token_hex(32)
        note = {"role": "user", "content": "复核现金流量表"}
        write = {"user_id": owner, "messages": [note], "infer": False}
        with running(home, env) as port:
            request(port, "wrong", "/health", status=401)
            request(port, key, "/memories", {**write, "infer": True}, 422)
            request(port, key, "/memories", {**write, "messages": [{**note, "content": "界" * 2001}]}, 422)
            request(port, key, "/memories?user_id=" + owner + "&top_k=1001", status=422)
            query = {"query": "现金流", "filters": {"user_id": owner}}
            request(port, key, "/search", {**query, "top_k": 4}, 422)
            request(port, key, "/search", {**query, "query": "界" * 1001}, 422)
            request(port, key, "/memories", write)
            subprocess.run([bun, str(HERE / "smoke.ts")], cwd=home, timeout=90, check=True,
                           env={**env, "TRAIL_MEM0_URL": f"http://{HOST}:{port}"})
        with running(home, env) as port:
            results = request(port, key, "/memories?user_id=" + owner)["results"]
            assert [row["memory"] for row in results] == [note["content"]]
            print("PASS ownership, request bounds and read after restart", flush=True)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run checks with assertions enabled")
    if sys.argv[1:] == ["--serve"]:
        serve()
    else:
        parser = argparse.ArgumentParser()
        parser.add_argument("--model-dir", required=True, type=Path)
        parser.add_argument("--bun", default="bun")
        options = parser.parse_args()
        check(options.model_dir.resolve(), options.bun)
