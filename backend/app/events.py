"""Per-run event bus. Every agent step is published here and streamed to the UI over SSE."""
import asyncio
import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

RUNS_DIR = Path(__file__).resolve().parent.parent / "runs"
RUNS_DIR.mkdir(exist_ok=True)

# Rows of the observability matrix.
AGENTS = [
    {"id": "intake", "name": "Manual Reader", "role": "Reads the manual PDF into a product profile"},
    {"id": "market", "name": "Market Scout", "role": "Finds comparable products and price bands"},
    {"id": "compliance", "name": "Compliance Checker", "role": "Finds rules that apply, from official sources only"},
    {"id": "launch", "name": "Local Launch Guide", "role": "City and state steps to start selling"},
    {"id": "copywriter", "name": "Listing Writer", "role": "Drafts Etsy, Amazon and Shopify listings"},
    {"id": "verifier", "name": "Claim Verifier", "role": "Strikes listing claims without evidence"},
    {"id": "director", "name": "Video Director", "role": "Builds a 3D parts model and step storyboard"},
    {"id": "render", "name": "Blender Renderer", "role": "Animates the 3D assembly in Blender"},
]

# Columns of the observability matrix.
STAGES = ["queued", "plan", "search", "extract", "reason", "verify", "output"]


@dataclass
class Run:
    id: str
    inputs: dict
    events: list[dict] = field(default_factory=list)
    result: dict = field(default_factory=dict)
    status: str = "running"
    subscribers: list[asyncio.Queue] = field(default_factory=list)
    started: float = field(default_factory=time.time)

    def emit(self, agent: str, stage: str, kind: str, title: str, detail: str = "", data: Any = None) -> dict:
        event = {
            "seq": len(self.events),
            "t": round(time.time() - self.started, 2),
            "agent": agent,
            "stage": stage,
            "kind": kind,  # status | tool_call | tool_result | thinking | turn | artifact | error
            "title": title,
            "detail": detail[:4000],
            "data": data,
        }
        self.events.append(event)
        for q in self.subscribers:
            q.put_nowait(event)
        return event

    def save(self) -> None:
        """Write run.json so the admin page survives backend restarts."""
        d = RUNS_DIR / self.id
        d.mkdir(exist_ok=True)
        doc = {"id": self.id, "inputs": self.inputs, "status": self.status, "started_at": self.started,
               "result": self.result, "events": self.events}
        tmp = d / "run.json.tmp"
        tmp.write_text(json.dumps(doc))
        tmp.replace(d / "run.json")


def load_run(run_id: str) -> "Run | None":
    """A finished run from disk, or None. The run id is used as a path, so reject anything odd."""
    if not run_id.isalnum():
        return None
    f = RUNS_DIR / run_id / "run.json"
    if not f.exists():
        return None
    doc = json.loads(f.read_text())
    last_t = max((e["t"] for e in doc["events"]), default=0)
    # Back-date the clock so events emitted later (the overseer re-running) keep counting up.
    return Run(id=doc["id"], inputs=doc["inputs"], events=doc["events"], result=doc["result"], status=doc["status"],
               started=time.time() - last_t)


def find_run(run_id: str) -> "Run | None":
    return RUNS.get(run_id) or load_run(run_id)


RUNS: dict[str, Run] = {}
