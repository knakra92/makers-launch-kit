"""Agent loop: Claude + Tavily tools, ending when the agent calls its `submit` tool.

Every model turn, thinking summary, tool call and tool result is published to the run's event bus.
"""
import asyncio
import json
import os

import anthropic

from . import tavily_tools
from .events import Run

MODEL = os.environ.get("MLK_MODEL", "claude-opus-5-5")
FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_TURNS = 8
client = anthropic.AsyncAnthropic()


# --- strict JSON-schema helpers (strict tools need every property required + no extras) ---
def obj(**props) -> dict:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def arr(items: dict) -> dict:
    return {"type": "array", "items": items}


S = {"type": "string"}
NUM_OR_NULL = {"type": ["number", "null"]}
STR_OR_NULL = {"type": ["string", "null"]}


def enum(*values) -> dict:
    return {"type": "string", "enum": list(values)}


def _search_tool(open_scope: bool) -> dict:
    props = {
        "query": {"type": "string", "description": "Search-engine style query using terms expected on the page."},
        "time_range": {"type": "string", "enum": ["week", "month", "year"],
                       "description": "Only set when freshness matters."},
    }
    if open_scope:
        props["scope"] = {"type": "string", "enum": ["official", "open"],
                          "description": "official = government/agency sites only; open = the whole web."}
    return {
        "name": "web_search",
        "description": "Live web search via Tavily. Returns titles, URLs and the most relevant passages.",
        "input_schema": {"type": "object", "properties": props, "required": ["query"]},
    }


EXTRACT_TOOL = {
    "name": "read_pages",
    "description": "Read up to 4 URLs in full via Tavily extract. Pass `focus` to get only the relevant passages.",
    "input_schema": {
        "type": "object",
        "properties": {
            "urls": {"type": "array", "items": {"type": "string"}, "maxItems": 4},
            "focus": {"type": "string", "description": "What to look for on the pages."},
        },
        "required": ["urls"],
    },
}


async def _run_tool(run: Run, agent: str, block, domain_guard: list[str] | None, open_scope: bool) -> dict:
    args = block.input
    try:
        if block.name == "web_search":
            guarded = domain_guard and not (open_scope and args.get("scope") == "open")
            domains = domain_guard if guarded else None
            run.emit(agent, "search", "tool_call", f"search: {args['query']}",
                     data={"query": args["query"], "domains": domains})
            res = await tavily_tools.search(args["query"], include_domains=domains, time_range=args.get("time_range"))
            hits = tavily_tools.compact_search(res)
            run.emit(agent, "search", "tool_result", f"{len(hits)} results",
                     detail="\n".join(f"{h['title']} — {h['url']}" for h in hits),
                     data={"urls": [h["url"] for h in hits]})
            content = json.dumps(hits)
        elif block.name == "read_pages":
            urls = args["urls"][:4]
            run.emit(agent, "extract", "tool_call", f"read {len(urls)} page(s)", detail="\n".join(urls),
                     data={"urls": urls, "focus": args.get("focus")})
            res = tavily_tools.compact_extract(await tavily_tools.extract(urls, args.get("focus")))
            run.emit(agent, "extract", "tool_result",
                     f"{len(res['results'])} read, {len(res['failed'])} failed", detail="\n".join(res["failed"]))
            content = json.dumps(res)
        else:
            return {"type": "tool_result", "tool_use_id": block.id, "is_error": True,
                    "content": f"Unknown tool {block.name}"}
    except Exception as e:  # tool failures go back to the agent, which can retry or move on
        stage = "extract" if block.name == "read_pages" else "search"
        run.emit(agent, stage, "error", f"{block.name} failed", detail=str(e))
        return {"type": "tool_result", "tool_use_id": block.id, "is_error": True, "content": str(e)[:500]}
    return {"type": "tool_result", "tool_use_id": block.id, "content": content}


async def run_agent(run: Run, agent: str, *, system: str, content: list[dict] | str, submit_schema: dict,
                    submit_description: str, use_web: bool = False, domain_guard: list[str] | None = None,
                    open_scope: bool = False, effort: str = "medium", max_turns: int = MAX_TURNS,
                    submit_stage: str = "output") -> dict:
    tools = []
    if use_web:
        tools += [_search_tool(open_scope), EXTRACT_TOOL]
    tools.append({"name": "submit", "description": submit_description, "input_schema": submit_schema, "strict": True})

    messages: list[dict] = [{"role": "user", "content": content}]
    run.emit(agent, "plan", "status", "started", data={"status": "running", "domain_guard": domain_guard})

    for turn in range(max_turns):
        if turn == max_turns - 1 and turn > 0:
            # Ride along on the pending tool-result turn rather than adding a second user message.
            messages[-1]["content"].append({"type": "text", "text": "Turn budget reached. Call `submit` now with what you have."})
        resp = await client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=system,
            tools=tools,
            messages=messages,
            thinking={"type": "adaptive", "display": "summarized"},
            output_config={"effort": effort},
            betas=[FALLBACK_BETA],
            fallbacks="default",
        )
        if resp.stop_reason == "refusal":
            raise RuntimeError(f"{agent}: model declined the request")
        messages.append({"role": "assistant", "content": resp.content})
        u = resp.usage
        run.emit(agent, "reason", "turn", f"model turn {turn + 1}",
                 detail=f"{u.input_tokens:,} tokens in, {u.output_tokens:,} out",
                 data={"usage": {"input": u.input_tokens + (u.cache_read_input_tokens or 0), "output": u.output_tokens}})

        for b in resp.content:
            if b.type == "thinking" and b.thinking:
                run.emit(agent, "reason", "thinking", "reasoning", detail=b.thinking)
            elif b.type == "text" and b.text.strip():
                run.emit(agent, "reason", "thinking", "note", detail=b.text)

        tool_uses = [b for b in resp.content if b.type == "tool_use"]
        submit = next((b for b in tool_uses if b.name == "submit"), None)
        if submit:
            run.emit(agent, submit_stage, "artifact", "submitted", data={"status": "done"})
            return submit.input
        if not tool_uses:
            messages.append({"role": "user", "content": [{"type": "text", "text": "Call the `submit` tool with your final answer."}]})
            continue
        results = await asyncio.gather(*(_run_tool(run, agent, b, domain_guard, open_scope) for b in tool_uses))
        messages.append({"role": "user", "content": list(results)})

    raise RuntimeError(f"{agent}: no submission after {max_turns} turns")
