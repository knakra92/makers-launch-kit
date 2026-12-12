# Maker Launch Kit

A Main Street track project for the Claude Community × Tavily Build Day in Detroit.

A small maker uploads their product's assembly manual (PDF). A crew of Claude agents, working with live Tavily search, then:

- prices it against comparable products that are for sale right now,
- finds the federal and Michigan rules that apply, using searches locked to official government domains,
- lays out the city and state steps to start selling, plus local sales channels and funding,
- writes Etsy, Amazon and Shopify listings,
- runs an adversarial verifier that removes or rewords any claim the evidence doesn't support,
- builds a 3D parts model from the manual and renders a narrated, exploded-view **3D assembly animation in Blender** (headless).

Every model turn, search, page read, reasoning summary and hand-in streams to the UI. The **agent × stage matrix** shows which agent is doing what right now. Tally marks count live web calls, and clicking a cell filters the trace.

## Run it

```bash
./run.sh          # backend on :8000, frontend on :5173
```

Open http://localhost:5173 and click **Try it with a sample step stool**, or upload your own manual. For a full walkthrough with a second product (a flat-pack bookshelf with a manual and photo), see `backend/samples/SAMPLE_DETAILS.md`.

Requirements:
- **Python 3.12+**
- **Node 20+**
- **Blender 4.4+** on PATH, or set `BLENDER_BIN`. Tested with 5.2.
- **macOS `say`** for narration. Without it the video renders silently.
- **Claude:** `ANTHROPIC_API_KEY`, or an `ant auth login` profile.
- **Tavily:** put `TAVILY_API_KEY=...` in `backend/.env`, which is gitignored and loaded by `run.sh`. Without it the app falls back to a logged-in `tvly` CLI.
- **Model:** `MLK_MODEL` overrides it. The default is `claude-opus-5-5`, with server-side refusal fallbacks enabled.

## How it works

```
intake ─┬─> market ──────┐
        ├─> compliance ──┼─> copywriter ─> verifier
        ├─> launch       │
        └─> director ─> render (Blender)
```

| Agent | What it does | Tools |
|---|---|---|
| Manual Reader | Reads the PDF (native document input) and builds the product profile, steps and the seller's claims | none |
| Market Scout | Finds comparable products and suggests a price band | Tavily search + extract |
| Compliance Checker | Finds the rules that apply (CPSC, FTC, Michigan), each with a quote and source | Tavily, hard-locked to `.gov` domains |
| Local Launch Guide | Registration, sales tax, funding (official sources) and local sales channels (open web) | Tavily, scoped |
| Listing Writer | Writes listings for all three marketplaces from the evidence | none |
| Claim Verifier | Labels each claim supported, unsupported or needs a qualifier, then revises the listings | none |
| Video Director | Reads the manual pages and models every part as a box or cylinder with real dimensions, then storyboards which parts arrive in each step and from where | vision |
| Blender Renderer | Narrates each step with `say`, then builds the 3D scene: beveled parts start exploded, glide into place and turn blue while active, with an orbiting and dollying camera and the matching manual page inset. Renders H.264 with Workbench (`MLK_ENGINE=EEVEE` for a more realistic look) | `blender -b` |

Each agent is a manual tool loop (`backend/app/llm.py`) that ends when it calls a strict-schema `submit` tool, so its output is always valid JSON. The domain guard is enforced in code, not in the prompt.

Code layout:
- `backend/app/agents.py`: the pipeline and its schemas.
- `backend/blender/render_assembly.py`: the Blender script.
- `frontend/src/AgentMatrix.tsx`: the observability matrix.

## Admin oversight

Open http://localhost:5173/admin (or `?view=admin`, or the **Admin** link in the top bar) to see how each agent behaved on a run.

- **Persistence:** when a run finishes, `backend/runs/<id>/run.json` holds its inputs, status, result and events, so the admin page survives restarts.
- **Overseer** (`backend/app/overseer.py`) starts on its own after every run and writes `oversight.json` next to `run.json`. Re-run it with the **Re-evaluate** button or `POST /api/admin/runs/<id>/evaluate`. Its progress shows in the trace under "Overseer".
  - *Guardrail checks (code):* compliance searches all restricted to official domains, open-scope searches by launch, cited URLs the agent never retrieved, repeated queries, turn budget, many tool calls, errors and failed reads, agents that never finished, token outliers, the share of listing claims the verifier struck, unassigned parts repaired by the director, and render success. Flags are critical, warning or info and point at event numbers or URLs.
  - *LLM judge:* `claude-sonnet-5-5` scores each agent 1 to 5 on task adherence, groundedness, efficiency, and safety and compliance, then gives an overall score, a verdict (ok, watch, rogue) and one fix suggestion. A critical flag keeps an agent from being marked ok.
- **API:** `GET /api/admin/runs`, `GET /api/admin/runs/<id>`, `POST /api/admin/runs/<id>/evaluate`, `GET /api/admin/summary` (per-agent averages and recurring flags across runs).
- The admin endpoints have no authentication, so this is for local use.

## Known limits

- Live runs are kept in memory and only written to disk when they finish, so restarting the backend mid-run loses that run. Finished runs reload from disk.
- Tavily's CLI fallback can't rerank page chunks. Set `TAVILY_API_KEY` to use the SDK for better page reads.
- Compliance output is guidance with sources, not legal advice.
