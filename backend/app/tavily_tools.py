"""Tavily search/extract with the Python SDK, falling back to the `tvly` CLI's stored login."""
import asyncio
import json
import os

from tavily import AsyncTavilyClient

_client = AsyncTavilyClient(api_key=os.environ["TAVILY_API_KEY"]) if os.environ.get("TAVILY_API_KEY") else None


async def _cli(args: list[str]) -> dict:
    proc = await asyncio.create_subprocess_exec(
        "tvly", *args, "--json", stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    out, err = await proc.communicate()
    data = json.loads(out) if out.strip().startswith(b"{") else None
    if proc.returncode != 0 or data is None or "error" in data:
        raise RuntimeError(f"tvly failed: {(data or {}).get('error') or err.decode()[:300]}")
    return data


async def search(query: str, include_domains: list[str] | None = None, max_results: int = 6,
                 time_range: str | None = None) -> dict:
    if _client:
        kwargs = {"search_depth": "advanced", "max_results": max_results, "chunks_per_source": 2}
        if include_domains:
            kwargs |= {"include_domains": include_domains, "include_domains_mode": "restrict"}
        if time_range:
            kwargs["time_range"] = time_range
        return await _client.search(query, **kwargs)
    args = ["search", query, "--depth", "advanced", "--max-results", str(max_results)]
    if include_domains:
        args += ["--include-domains", ",".join(include_domains)]
    if time_range:
        args += ["--time-range", time_range]
    return await _cli(args)


async def extract(urls: list[str], query: str | None = None) -> dict:
    if _client:
        kwargs = {"extract_depth": "advanced"}
        if query:
            kwargs |= {"query": query, "chunks_per_source": 3}
        return await _client.extract(urls, **kwargs)
    args = ["extract", *urls, "--extract-depth", "advanced"]
    if query:
        # The CLI rejects --chunks-per-source on extract, so only the query reranks here.
        args += ["--query", query]
    return await _cli(args)


def compact_search(res: dict) -> list[dict]:
    return [
        {"title": r.get("title"), "url": r.get("url"), "content": (r.get("content") or "")[:900]}
        for r in res.get("results", [])
    ]


def compact_extract(res: dict, limit: int = 6000) -> dict:
    return {
        "results": [{"url": r.get("url"), "content": (r.get("raw_content") or "")[:limit]} for r in res.get("results", [])],
        # Partial failures come back inside a 200, so surface them to the agent.
        "failed": [f.get("url") for f in res.get("failed_results", [])],
    }
