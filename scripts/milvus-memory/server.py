"""Authenticated loopback service for explicit Trail notes in Mem0 and Milvus Lite."""

import asyncio
import ipaddress
import os
import secrets
import signal
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from embeddings import LocalEmbeddings


class Mem0Embeddings(LocalEmbeddings):
    """Adapt the installed local model to Mem0's provider constructor and batch API."""

    def __init__(self, config):
        super().__init__(Path(os.environ["TRAIL_MILVUS_MODEL_DIR"]))

    def embed_batch(self, texts, memory_action="add"):
        return [self.embed(text, memory_action) for text in texts]


class ExplicitNotesOnly:
    def __init__(self, config):
        self.config = config

    def generate_response(self, *args, **kwargs):
        raise RuntimeError("Language-model inference is disabled for explicit notes.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    key = os.environ.get("TRAIL_MEM0_API_KEY", "").strip()
    data_root = os.environ.get("TRAIL_MILVUS_DATA_DIR", "").strip()
    if not key or not data_root or not os.environ.get("TRAIL_MILVUS_MODEL_DIR", "").strip():
        raise RuntimeError("Configure the memory API key, data directory and local model directory.")
    data_dir = Path(data_root).resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    # Mem0 reads both settings at import time.
    os.environ["MEM0_DIR"] = str(data_dir / "mem0")
    os.environ["MEM0_TELEMETRY"] = "false"
    from mem0 import Memory
    from mem0.configs.base import MemoryConfig
    from mem0.embeddings.configs import EmbedderConfig
    from mem0.llms.configs import LlmConfig
    from mem0.utils.factory import EmbedderFactory, LlmFactory
    from milvus_lite.server_manager import server_manager_instance

    EmbedderFactory.provider_to_class["trail_e5"] = f"{__name__}.Mem0Embeddings"
    LlmFactory.register_provider("trail_explicit", f"{__name__}.ExplicitNotesOnly")
    db_path = str(data_dir / "research.db")
    memory = Memory(MemoryConfig(
        embedder=EmbedderConfig(provider="trail_e5"),
        llm=LlmConfig(provider="trail_explicit"),
        vector_store={
            "provider": "milvus",
            "config": {
                "url": db_path,
                "collection_name": "trail_e5_notes",
                "embedding_model_dims": LocalEmbeddings.dimensions,
                "metric_type": "COSINE",
            },
        },
        history_db_path=str(data_dir / "history.sqlite"),
    ))
    try:
        # A restarted Lite engine opens persisted collections in the released state.
        # This database is private to the service, including Mem0's optional entity index.
        for collection in memory.vector_store.client.list_collections():
            memory.vector_store.client.load_collection(collection)
        app.state.memory = memory
        app.state.api_key = key.encode()
        yield
    finally:
        try:
            memory.vector_store.client.close()
            memory.db.close()
        finally:
            server_manager_instance.release_server(db_path)


def authorize(request: Request, x_api_key: Annotated[str | None, Header()] = None):
    if not request.client or not ipaddress.ip_address(request.client.host).is_loopback:
        raise HTTPException(status_code=403, detail="Local connections only.")
    if not x_api_key or not secrets.compare_digest(x_api_key.encode(), request.app.state.api_key):
        raise HTTPException(status_code=401, detail="A valid API key is required.")


app = FastAPI(lifespan=lifespan, dependencies=[Depends(authorize)],
              docs_url=None, redoc_url=None, openapi_url=None)

Scope = Annotated[str, StringConstraints(pattern=r"^trail-v1-[a-f0-9]{64}$")]


class Note(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user"]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class AddNote(BaseModel):
    model_config = ConfigDict(extra="forbid")
    messages: Annotated[list[Note], Field(min_length=1, max_length=1)]
    user_id: Scope
    infer: Literal[False]


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: Scope


class Search(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    filters: Filters
    top_k: Annotated[int, Field(ge=1, le=3)] = 3


@app.get("/health")
def health():
    return {"service": "trail-milvus-memory", "backend": "milvus"}


@app.post("/shutdown")
async def shutdown():
    # Uvicorn handles SIGINT by draining requests and running the lifespan cleanup.
    asyncio.get_running_loop().call_later(0.1, signal.raise_signal, signal.SIGINT)
    return {"message": "Stopping."}


@app.post("/memories")
def add_note(body: AddNote, request: Request):
    return request.app.state.memory.add([body.messages[0].model_dump()], user_id=body.user_id, infer=False)


@app.get("/memories")
def list_notes(request: Request, user_id: Scope, top_k: Annotated[int, Query(ge=1, le=1000)] = 1000):
    return request.app.state.memory.get_all(filters={"user_id": user_id}, top_k=top_k)


@app.post("/search")
def search_notes(body: Search, request: Request):
    return request.app.state.memory.search(body.query, filters=body.filters.model_dump(), top_k=body.top_k)


@app.get("/memories/{note_id}")
def get_note(note_id: UUID, request: Request):
    note = request.app.state.memory.get(str(note_id))
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return note


@app.delete("/memories/{note_id}")
def delete_note(note_id: UUID, request: Request):
    try:
        return request.app.state.memory.delete(str(note_id))
    except ValueError as error:
        if "not found" in str(error).lower():
            raise HTTPException(status_code=404, detail="Note not found.") from error
        raise
