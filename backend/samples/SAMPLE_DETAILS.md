# Sample product: Belle Isle 3-Tier Bookshelf

A made-up product from a made-up Detroit woodshop ("Rouge River Woodworks") for demoing Maker Launch Kit end to end.

## What to upload and type

Open http://localhost:5173 and fill in the form:

| Field | What to enter |
|---|---|
| Assembly manual (PDF) | `backend/samples/bookshelf_manual.pdf`: 5 pages with parts list, 6 assembly steps and a tip-over warning |
| Product photo | `backend/samples/bookshelf_photo.png`: the finished shelf, rendered in Blender |
| Anything buyers should know | `Designed and cut by a two-person woodshop in Southwest Detroit. White oak veneer, finished by hand. Ships flat with all hardware.` |
| Where you sell from | `Detroit, MI` |

Then click **Build my launch kit**.

## What happens, step by step

Timings are from a real run of this sample on 2026-12-12 (about 4 minutes in total, with 35 live searches and 10 page reads).

| Time | Agent | What it does | What came out for this sample |
|---|---|---|---|
| 0–14 s | **Manual Reader** | Reads the PDF and photo and pulls out the parts, steps and every claim the seller makes | *Belle Isle 3-Tier Bookshelf (Model BI-3)*, Furniture > Bookshelves, 6 steps, claims like "white oak" and "designed in Detroit" |
| 14–107 s | **Market Scout** | Searches live listings for comparable bookshelves and reads the best matches | Price band **$295–$425**, suggested **$349** |
| 14–90 s | **Compliance Checker** | Searches only government sites (cpsc.gov, ftc.gov, ecfr.gov…) and quotes each rule | 8 rules. Required: lead-in-paint limit (16 CFR 1303), a General Certificate of Conformity, the updated certificate rules in effect since July 8, 2026, TSCA Title VI formaldehyde labeling for plywood, and the FTC "Made in USA" standard. It also explains why the clothing-storage tip-over standard doesn't apply. |
| 14–115 s | **Local Launch Guide** | Official Detroit and Michigan steps, plus local places to sell (open web) | Register an assumed name or entity, get a Michigan sales tax license, check Detroit's business license, buy TSCA-compliant plywood, keep the anchor kit |
| 14–83 s | **Video Director** | Looks at the manual pages, models every part in 3D (boxes and cylinders, in cm) and plans which parts arrive in each step | 13 parts across 6 steps |
| 83–139 s | **Blender Renderer** | Records narration with macOS `say`, then animates the exploded-view build in Blender | A 57-second narrated 3D assembly video |
| 115–150 s | **Listing Writer** | Writes Etsy, Amazon and Shopify listings from the evidence | Three draft listings at $349 |
| 150–249 s | **Claim Verifier** | Checks every claim against the manual and the compliance findings, then rewrites the listings | Removed 6 claims without evidence (e.g. "real oak on every face", "mid century", "costs much less than solid oak") and reworded 5 (e.g. "anti tip", "quick assembly") |

## What to show in a demo

1. **Agent panel.** While the run is going, the agents work in parallel. Click **Compliance Checker** to show that its searches are locked to government sites, and open a reasoning step.
2. **Claim check tab.** The verifier removing "real oak on every face", because the manual says *veneer*, is the clearest example of why the verifier exists.
3. **Rules tab.** The TSCA formaldehyde labeling rule for plywood is something a first-time maker probably wouldn't know to look for.
4. **Assembly video tab.** The 3D animation generated from a 5-page PDF.

## Regenerating the sample files

```bash
cd backend/samples
../.venv/bin/python make_sample_bookshelf.py                                       # manual PDF
blender -b --factory-startup -P render_bookshelf_photo.py -- "$PWD/bookshelf_photo.png"  # product photo
```

Results change from run to run, because the agents search the live web and Claude writes fresh output each time.
