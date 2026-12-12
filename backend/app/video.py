"""3D model + storyboard -> narrated exploded-view assembly animation, rendered headless in Blender."""
import asyncio
import json
import os
import shutil
from pathlib import Path

import pymupdf

from .events import Run

BLENDER = os.environ.get("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
SCRIPT = Path(__file__).resolve().parent.parent / "blender" / "render_assembly.py"
MAX_PAGES = 8


def render_pages(pdf: Path, out_dir: Path) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    with pymupdf.open(pdf) as doc:
        for i, page in enumerate(doc):
            if i >= MAX_PAGES:
                break
            p = out_dir / f"page_{i + 1}.png"
            page.get_pixmap(dpi=110).save(p)
            paths.append(p)
    return paths


async def _narrate(text: str, out: Path) -> Path | None:
    say = shutil.which("say")  # macOS text-to-speech; the video renders silently without it
    if not say or not text.strip():
        return None
    proc = await asyncio.create_subprocess_exec(say, "-r", "175", "-o", str(out), text)
    await proc.wait()
    return out if proc.returncode == 0 and out.exists() else None


async def render(run: Run, work: Path, board: dict, pages: list[Path]) -> str:
    run.emit("render", "plan", "status", "generating narration", data={"status": "running"})
    vo_dir = work / "vo"
    vo_dir.mkdir(exist_ok=True)
    audio = await asyncio.gather(*(_narrate(sc["narration"], vo_dir / f"scene_{i}.aiff")
                                   for i, sc in enumerate(board["scenes"])))

    scenes = []
    for sc, vo in zip(board["scenes"], audio):
        idx = min(max(sc["page"], 1), len(pages)) - 1
        scenes.append({"parts": sc["parts"], "direction": sc["direction"], "caption": sc["caption"],
                       "narration_audio": str(vo) if vo else None, "page_image": str(pages[idx]) if pages else None,
                       "min_seconds": 4})

    spec = {"title": board["title"], "subtitle": board["subtitle"], "outro": board["outro"],
            "resolution": [1280, 720], "fps": 24, "engine": os.environ.get("MLK_ENGINE", "WORKBENCH"),
            "parts": board["parts"], "scenes": scenes}
    spec_path = work / "assembly.json"
    spec_path.write_text(json.dumps(spec, indent=2))
    out = work / "video.mp4"

    run.emit("render", "reason", "tool_call", f"blender -b: animate {len(board['parts'])} parts over {len(scenes)} steps",
             detail=f"{BLENDER} -b --factory-startup -P {SCRIPT.name} -- assembly.json video.mp4")
    proc = await asyncio.create_subprocess_exec(
        BLENDER, "-b", "--factory-startup", "-P", str(SCRIPT), "--", str(spec_path), str(out),
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    log, _ = await proc.communicate()
    if proc.returncode != 0 or not out.exists():
        raise RuntimeError("Blender render failed:\n" + log.decode(errors="replace")[-1500:])

    url = f"/media/{run.id}/video.mp4"
    run.emit("render", "output", "artifact", "video rendered", detail=url, data={"status": "done", "video_url": url})
    return url
