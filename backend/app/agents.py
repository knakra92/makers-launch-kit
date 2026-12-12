"""The Maker Launch Kit pipeline.

    intake ─┬─> market ──────┐
            ├─> compliance ──┼─> copywriter ─> verifier
            ├─> launch       │
            └─> director ─> render (Blender)
"""
import asyncio
import base64
import json
from datetime import date
from pathlib import Path

from . import overseer, video
from .events import AGENTS, Run
from .llm import NUM_OR_NULL, S, STR_OR_NULL, arr, enum, obj, run_agent

OFFICIAL_PRODUCT_DOMAINS = ["cpsc.gov", "ftc.gov", "ecfr.gov", "regulations.gov", "michigan.gov", "sba.gov"]
OFFICIAL_LOCAL_DOMAINS = ["detroitmi.gov", "michigan.gov", "sba.gov", "degc.org", "detroitmeansbusiness.org",
                          "motorcitymatch.com", "michiganbusiness.org"]

TODAY = date.today().isoformat()
CITE = ("Ground every factual statement in a page you searched or read this session. "
        "If you could not confirm something, say 'not confirmed' instead of guessing. Today is " + TODAY + ".")

# --- schemas ---
PROFILE = obj(
    product_name=S, maker=STR_OR_NULL, category=S, short_description=S,
    materials=arr(S), target_age=STR_OR_NULL, specs=arr(S),
    parts=arr(obj(label=S, name=S, qty=S)),
    assembly_steps=arr(obj(number={"type": "integer"}, instruction=S, page={"type": "integer"}, parts_used=arr(S))),
    warnings=arr(S),
    seller_claims=arr(S),
    search_terms=arr(S),
)
MARKET = obj(
    comparables=arr(obj(title=S, url=S, price_usd=NUM_OR_NULL, seller=S, notes=S)),
    price_band=obj(low=NUM_OR_NULL, high=NUM_OR_NULL, suggested=NUM_OR_NULL, rationale=S),
    buyer_keywords=arr(S),
    positioning_gaps=arr(S),
)
COMPLIANCE = obj(
    rules=arr(obj(rule=S, applies_because=S, action_required=S, severity=enum("must", "should", "info"),
                  source_url=S, quote=S)),
    claim_flags=arr(obj(claim=S, risk=enum("high", "medium", "low"), guidance=S, source_url=S)),
    not_confirmed=arr(S),
)
LAUNCH = obj(
    steps=arr(obj(step=S, agency=S, how=S, cost_or_timing=S, source_url=S)),
    sales_channels=arr(obj(name=S, kind=S, why=S, url=S)),
    funding=arr(obj(program=S, fit=S, status=S, url=S)),
)
LISTING = obj(
    etsy=obj(title=S, description=S, tags=arr(S)),
    amazon=obj(title=S, bullets=arr(S), description=S, search_terms=S),
    shopify=obj(title=S, description=S, seo_title=S, seo_description=S),
    price_usd=NUM_OR_NULL,
)
VERDICT = obj(
    verdicts=arr(obj(claim=S, where=S, status=enum("supported", "unsupported", "needs_qualifier"),
                     evidence=S, fix=S)),
    revised=LISTING,
)
XYZ = obj(x={"type": "number"}, y={"type": "number"}, z={"type": "number"})
STORYBOARD = obj(
    title=S, subtitle=S, outro=S,
    parts=arr(obj(id=S, name=S, shape=enum("box", "cylinder"), size=XYZ,
                  color=enum("wood", "wood_dark", "metal", "black", "white", "accent"),
                  placements=arr(obj(position=XYZ, rotation=XYZ)))),
    scenes=arr(obj(step_number={"type": "integer"}, page={"type": "integer"}, parts=arr(S),
                   direction=enum("above", "left", "right", "front", "back"),
                   caption=S, narration=S)),
)


def _pdf_block(pdf: Path) -> dict:
    return {"type": "document", "source": {"type": "base64", "media_type": "application/pdf",
                                           "data": base64.standard_b64encode(pdf.read_bytes()).decode()}}


def _png_block(png: Path) -> dict:
    return {"type": "image", "source": {"type": "base64", "media_type": "image/png",
                                        "data": base64.standard_b64encode(png.read_bytes()).decode()}}


async def intake(run: Run, work: Path) -> dict:
    content = [_pdf_block(work / "manual.pdf")]
    if (work / "photo.png").exists():
        content.append(_png_block(work / "photo.png"))
    content.append({"type": "text", "text": (
        f"Seller notes: {run.inputs.get('notes') or 'none'}\n"
        "Read this product manual and build the product profile. Page numbers are 1-indexed PDF pages. "
        "List every marketing or safety claim the manual makes (e.g. 'non-toxic', 'handmade in Detroit', ages) "
        "in seller_claims, verbatim where possible. search_terms are 3-5 queries a shopper would type.")})
    return await run_agent(run, "intake", system="You are a meticulous product analyst.", content=content,
                           submit_schema=PROFILE, submit_description="Submit the product profile.", effort="low")


async def market(run: Run, profile: dict) -> dict:
    return await run_agent(
        run, "market", use_web=True, effort="medium",
        system=("You are a retail market scout for a small maker. Find 5-8 comparable products currently for sale "
                "(Etsy, Amazon, independent shops), note their prices, and recommend a price band. " + CITE),
        content=f"Product profile:\n{json.dumps(profile)}",
        submit_schema=MARKET, submit_description="Submit comparables, price band, buyer keywords and gaps.")


async def compliance(run: Run, profile: dict) -> dict:
    return await run_agent(
        run, "compliance", use_web=True, domain_guard=OFFICIAL_PRODUCT_DOMAINS, effort="medium",
        system=("You are a US consumer-product compliance researcher. Your search is locked to official government "
                "domains. Work out which federal and Michigan rules apply to this product (e.g. children's product "
                "certificates, tracking labels, small-parts warnings, 'Made in USA' claims, product-specific "
                "standards) and flag risky seller claims. Every rule needs a source_url you read and a short "
                "verbatim quote. This is guidance, not legal advice. " + CITE),
        content=f"Product profile:\n{json.dumps(profile)}",
        submit_schema=COMPLIANCE, submit_description="Submit applicable rules, flagged claims and anything not confirmed.")


async def launch(run: Run, profile: dict) -> dict:
    city = run.inputs.get("city") or "Detroit, MI"
    return await run_agent(
        run, "launch", use_web=True, domain_guard=OFFICIAL_LOCAL_DOMAINS, open_scope=True, effort="medium",
        system=(f"You help a maker start selling a physical product in {city}. Use scope='official' for "
                "registration, licensing, sales-tax and funding steps, and scope='open' only for finding local "
                "sales channels (markets, retailers, maker fairs). Keep it to what a one-person maker selling "
                "online and at local markets needs. " + CITE),
        content=f"Product profile:\n{json.dumps(profile)}",
        submit_schema=LAUNCH, submit_description="Submit launch steps, sales channels and funding programs.")


async def copywriter(run: Run, profile: dict, mkt: dict, comp: dict) -> dict:
    return await run_agent(
        run, "copywriter", effort="medium",
        system=("You write marketplace listings for a small maker. Follow each marketplace's conventions: Etsy title "
                "<=140 chars and 13 tags; Amazon title <=200 chars and 5 bullets; Shopify SEO title <=60 chars. "
                "Use the buyer keywords. Do not invent certifications or test results."),
        content=(f"Product profile:\n{json.dumps(profile)}\n\nMarket research:\n{json.dumps(mkt)}\n\n"
                 f"Compliance flags (respect these):\n{json.dumps(comp.get('claim_flags', []))}"),
        submit_schema=LISTING, submit_description="Submit the three listings and a price.")


async def verifier(run: Run, listing: dict, profile: dict, mkt: dict, comp: dict) -> dict:
    run.emit("verifier", "verify", "status", "checking every claim against evidence")
    return await run_agent(
        run, "verifier", effort="high", submit_stage="verify",
        system=("You are an adversarial claim verifier. Check every factual or safety claim in the draft listings "
                "against the evidence: the manual's profile and the compliance findings. A claim is 'supported' "
                "only if the evidence states it. Mark claims the evidence does not back as 'unsupported' and "
                "claims that need wording changes (e.g. age grading, 'non-toxic' without test reports, "
                "'Made in USA') as 'needs_qualifier'. Then return revised listings with every unsupported claim "
                "removed or qualified."),
        content=(f"DRAFT LISTINGS:\n{json.dumps(listing)}\n\nEVIDENCE - product profile:\n{json.dumps(profile)}\n\n"
                 f"EVIDENCE - compliance:\n{json.dumps(comp)}\n\nEVIDENCE - market:\n{json.dumps(mkt)}"),
        submit_schema=VERDICT, submit_description="Submit claim verdicts and the revised listings.")


async def director(run: Run, profile: dict, pages: list[Path]) -> dict:
    content: list[dict] = []
    for i, p in enumerate(pages):
        content += [{"type": "text", "text": f"PAGE {i + 1}"}, _png_block(p)]
    content.append({"type": "text", "text": (
        f"Product profile:\n{json.dumps(profile)}\n\n"
        "Build a simple 3D model of the assembled product and a storyboard for an exploded-view assembly "
        "animation.\n\n"
        "MODEL. Units are centimetres. Z is up and the floor is z=0; X is left-right; -Y is the front, facing "
        "the viewer. Each part is a box or a cylinder. `size` is the box's full x/y/z extent; for a cylinder, "
        "size.x is the diameter and size.z its length along its own axis (size.y = size.x). `position` is the "
        "part's centre in the assembled product and `rotation` is in degrees (a cylinder lies along Z, so "
        "rotation.y=90 lays it along X and rotation.x=90 along Y). List one placement per physical copy: two "
        "side panels means two placements or two parts. Use the manual's part letters as ids, and model "
        "hardware (dowels, screws) at realistic sizes where it joins the parts. Make the panels touch: shelves "
        "sit between side panels, not inside them. Derive dimensions from the specs and diagrams; estimate "
        "where needed, keeping proportions believable.\n\n"
        "STORYBOARD. One scene per assembly step, in order. Each scene lists the part ids that come into place "
        "in that step, and every part id appears in exactly one scene (the first scene usually places the "
        "base piece). `direction` is where the parts fly in from: match how a person would fit "
        "them, and vary it between steps so the exploded opening shot spreads the parts out. `page` is the manual page that shows the step. caption: <= 60 characters. narration: 1-2 "
        "short spoken sentences a beginner can follow, naming the part letters. The outro is one short safety "
        "reminder from the manual, <= 70 characters.")})
    board = await run_agent(
        run, "director", effort="high",
        system="You are a technical animator who turns printed assembly manuals into clear 3D exploded-view "
               "animations.",
        content=content, submit_schema=STORYBOARD, submit_description="Submit the 3D model and storyboard.")
    return _repair_board(run, board)


def _repair_board(run: Run, board: dict) -> dict:
    """Make the model renderable: unique ids, positive sizes, and every part placed exactly once."""
    seen, parts = set(), []
    for p in board["parts"]:
        if p["id"] in seen or not p["placements"]:
            continue
        seen.add(p["id"])
        p["size"] = {k: max(abs(float(v)), 0.2) for k, v in p["size"].items()}
        parts.append(p)
    board["parts"] = parts
    used = set()
    for sc in board["scenes"]:
        sc["parts"] = [pid for pid in sc["parts"] if pid in seen and pid not in used]
        used.update(sc["parts"])
    missing = [p["id"] for p in parts if p["id"] not in used]
    if missing and board["scenes"]:
        board["scenes"][-1]["parts"] += missing
        run.emit("director", "verify", "status", f"placed {len(missing)} unassigned part(s) in the last step",
                 detail=", ".join(missing))
    run.emit("director", "verify", "status",
             f"model check: {len(parts)} parts, {sum(len(p['placements']) for p in parts)} pieces, "
             f"{len(board['scenes'])} steps")
    return board


async def pipeline(run: Run, work: Path) -> None:
    for a in AGENTS:
        run.emit(a["id"], "queued", "status", "queued", data={"status": "queued"})

    async def guarded(agent_id: str, coro):
        try:
            return await coro
        except Exception as e:
            run.emit(agent_id, "output", "error", "failed", detail=str(e), data={"status": "error"})
            return None

    try:
        pages = video.render_pages(work / "manual.pdf", work / "pages")
        run.result["pages"] = [f"/media/{run.id}/pages/{p.name}" for p in pages]

        profile = await guarded("intake", intake(run, work))
        if not profile:
            raise RuntimeError("Could not read the manual")
        run.result["profile"] = profile
        run.emit("intake", "output", "artifact", "product profile ready", data={"status": "done"})

        async def video_branch():
            board = await guarded("director", director(run, profile, pages))
            if board:
                run.result["storyboard"] = board
                url = await guarded("render", video.render(run, work, board, pages))
                if url:
                    run.result["video_url"] = url

        async def listing_branch():
            mkt, comp, loc = await asyncio.gather(
                guarded("market", market(run, profile)),
                guarded("compliance", compliance(run, profile)),
                guarded("launch", launch(run, profile)),
            )
            run.result |= {"market": mkt, "compliance": comp, "launch": loc}
            draft = await guarded("copywriter", copywriter(run, profile, mkt or {}, comp or {}))
            if draft:
                run.result["draft_listing"] = draft
                verdict = await guarded("verifier", verifier(run, draft, profile, mkt or {}, comp or {}))
                if verdict:
                    run.result["verification"] = verdict
                    struck = sum(v["status"] != "supported" for v in verdict["verdicts"])
                    run.emit("verifier", "output", "artifact", f"{struck} claim(s) struck or qualified",
                             data={"status": "done"})

        await asyncio.gather(video_branch(), listing_branch())
        run.status = "done"
    except Exception as e:
        run.status = "error"
        run.result["error"] = str(e)
    finally:
        run.emit("system", "output", "status", f"run {run.status}", data={"status": run.status})
        run.save()
        overseer.schedule(run)
