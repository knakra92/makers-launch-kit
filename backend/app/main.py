"""FastAPI server: start runs, stream agent events over SSE, serve rendered media."""
import asyncio
import json
import shutil
import uuid
from pathlib import Path

import pymupdf
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

from .agents import pipeline
from . import overseer
from .events import AGENTS, RUNS, RUNS_DIR, STAGES, Run, find_run

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "samples" / "step_stool_manual.pdf"

app = FastAPI(title="Maker Launch Kit")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"])
app.mount("/media", StaticFiles(directory=RUNS_DIR), name="media")


@app.get("/api/meta")
def meta():
    return {"agents": AGENTS, "stages": STAGES}


def _start(work: Path, run_id: str, inputs: dict) -> dict:
    run = Run(id=run_id, inputs=inputs)
    RUNS[run_id] = run
    asyncio.create_task(pipeline(run, work))
    return {"run_id": run_id}


@app.post("/api/runs")
async def create_run(manual: UploadFile = File(...), photo: UploadFile | None = File(None),
                     notes: str = Form(""), city: str = Form("Detroit, MI")):
    if not (manual.filename or "").lower().endswith(".pdf"):
        raise HTTPException(400, "Manual must be a PDF")
    run_id = uuid.uuid4().hex[:10]
    work = RUNS_DIR / run_id
    work.mkdir()
    (work / "manual.pdf").write_bytes(await manual.read())
    if photo and photo.filename:
        # Normalize any image format to PNG for the vision call.
        raw = work / f"photo_src{Path(photo.filename).suffix.lower()}"
        raw.write_bytes(await photo.read())
        pymupdf.Pixmap(str(raw)).save(work / "photo.png")
    return _start(work, run_id, {"notes": notes, "city": city, "filename": manual.filename})


@app.post("/api/runs/demo")
async def create_demo_run():
    run_id = uuid.uuid4().hex[:10]
    work = RUNS_DIR / run_id
    work.mkdir()
    shutil.copy(SAMPLE, work / "manual.pdf")
    return _start(work, run_id, {"notes": "Handmade in Detroit by a two-person woodshop.", "city": "Detroit, MI",
                                 "filename": SAMPLE.name})


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    run = find_run(run_id) or _missing()
    return {"id": run.id, "status": run.status, "inputs": run.inputs, "result": run.result, "events": run.events}


@app.get("/api/runs/{run_id}/stream")
async def stream(run_id: str):
    run = find_run(run_id) or _missing()
    q: asyncio.Queue = asyncio.Queue()
    backlog = list(run.events)
    run.subscribers.append(q)

    async def gen():
        try:
            for e in backlog:
                yield f"data: {json.dumps(e)}\n\n"
            while run.status == "running" or not q.empty():
                try:
                    e = await asyncio.wait_for(q.get(), timeout=15)
                    if e["seq"] >= len(backlog):
                        yield f"data: {json.dumps(e)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
            yield f"event: end\ndata: {json.dumps({'status': run.status})}\n\n"
        finally:
            run.subscribers.remove(q)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.get("/api/admin/runs")
def admin_runs():
    return overseer.list_runs()


@app.get("/api/admin/summary")
def admin_summary():
    return overseer.summary()


@app.get("/api/admin/runs/{run_id}")
def admin_run(run_id: str):
    run = find_run(run_id) or _missing()
    return {"id": run.id, "status": run.status, "inputs": run.inputs, "result": run.result,
            "events": run.events, "oversight": run.result.get("oversight")}


@app.post("/api/admin/runs/{run_id}/evaluate")
async def admin_evaluate(run_id: str):
    run = find_run(run_id) or _missing()
    if run.status == "running":
        raise HTTPException(409, "The run is still in progress")
    return await overseer.evaluate(run)


def _missing():
    raise HTTPException(404, "Run not found")
