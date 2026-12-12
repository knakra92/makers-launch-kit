"""Generates a second demo manual: a flat-pack 3-tier bookshelf from a (fictional) Detroit woodshop."""
from pathlib import Path

import pymupdf

OUT = Path(__file__).parent / "bookshelf_manual.pdf"
OAK = (0.86, 0.74, 0.56)
DARK = (0.15, 0.15, 0.18)
RED = (0.85, 0.2, 0.2)
METAL = (0.7, 0.72, 0.75)


def header(page, title, n):
    page.insert_text((50, 52), "BELLE ISLE 3-TIER BOOKSHELF  -  Model BI-3", fontsize=10, color=DARK)
    page.insert_text((470, 52), f"Page {n} of 5", fontsize=10, color=DARK)
    page.insert_text((50, 88), title, fontsize=22, color=DARK)
    page.draw_line((50, 98), (562, 98), color=DARK, width=1)


def box(page, rect, fill=OAK):
    page.draw_rect(pymupdf.Rect(*rect), color=DARK, fill=fill, width=1.2)


def arrow(page, p1, p2):
    page.draw_line(p1, p2, color=RED, width=2.5)
    page.draw_circle(p2, 4, color=RED, fill=RED)


def text(page, y, s, size=11, color=DARK, x=50):
    page.insert_text((x, y), s, fontsize=size, color=color)


doc = pymupdf.open()

# 1. Cover, specs, parts
p = doc.new_page()
header(p, "Assembly Instructions", 1)
text(p, 125, "Rouge River Woodworks - designed and cut in Southwest Detroit, MI.")
text(p, 143, "White oak veneer plywood, 18 mm. Clear matte water-based finish.")
text(p, 161, "Assembled size: 80 cm wide x 30 cm deep x 105 cm tall. Max load 15 kg per shelf.")
text(p, 179, "Two adults, 25 minutes. Tools included except a Phillips screwdriver and drill (wall anchor).")
text(p, 215, "PANELS", 14)
parts = [
    ("A", "Side panel x2", (60, 230, 80, 380)),
    ("B", "Shelf x3", (110, 230, 290, 246)),
    ("C", "Top panel x1", (110, 270, 300, 286)),
    ("D", "Back rail x2", (110, 310, 290, 322)),
]
for label, name, r in parts:
    box(p, r)
    p.insert_text((r[0], r[3] + 14), f"{label}  {name}", fontsize=10)
text(p, 420, "HARDWARE", 14)
for i, line in enumerate([
    "E  Cam bolt x16", "F  Cam lock x16", "G  Wood screw 30 mm x8",
    "H  Wall anchor strap kit x1", "I  Hex key 4 mm x1",
]):
    text(p, 445 + i * 19, line, x=60)
text(p, 560, "WARNING: Tip-over hazard. Always attach to the wall with the anchor strap (H).", 10, RED)
text(p, 575, "Do not let children climb shelves. Small parts: keep hardware away from children under 3.", 10, RED)

# 2. Steps 1-2
p = doc.new_page()
header(p, "Steps 1-2", 2)
text(p, 130, "STEP 1  Screw 8 cam bolts (E) into each side panel (A), finger tight.")
box(p, (120, 150, 150, 360))
for y in (175, 250, 330):
    p.draw_circle((150, y), 4, color=DARK, fill=METAL)
    arrow(p, (210, y), (156, y))
text(p, 400, "STEP 2  Fit the bottom and middle shelves (B) onto the left side panel (A).")
text(p, 416, "Insert cam locks (F) and turn clockwise a half turn with the hex key (I).")
box(p, (120, 440, 150, 650))
box(p, (150, 620, 330, 636))
box(p, (150, 540, 330, 556))
arrow(p, (400, 600), (335, 625))

# 3. Steps 3-4
p = doc.new_page()
header(p, "Steps 3-4", 3)
text(p, 130, "STEP 3  Add the top shelf (B) and the top panel (C) to the left side panel.")
box(p, (120, 150, 150, 360))
box(p, (150, 152, 340, 168), fill=(0.8, 0.66, 0.48))
box(p, (150, 250, 330, 266))
arrow(p, (420, 140), (345, 158))
text(p, 400, "STEP 4  Screw both back rails (D) across the back with 4 wood screws (G) each.")
box(p, (120, 430, 150, 640))
box(p, (150, 440, 330, 452))
box(p, (150, 610, 330, 622))
arrow(p, (400, 446), (335, 446))
arrow(p, (400, 616), (335, 616))

# 4. Step 5
p = doc.new_page()
header(p, "Step 5", 4)
text(p, 130, "STEP 5  Fit the right side panel (A) onto the shelves and top panel.")
text(p, 146, "Tighten all cam locks (F) a half turn. Check the frame is square.")
box(p, (120, 180, 150, 420))
box(p, (150, 182, 330, 198), fill=(0.8, 0.66, 0.48))
for y in (270, 395):
    box(p, (150, y, 330, y + 16))
box(p, (380, 180, 410, 420))
arrow(p, (470, 300), (415, 300))

# 5. Step 6 + care
p = doc.new_page()
header(p, "Step 6 and care", 5)
text(p, 130, "STEP 6  Stand the shelf against the wall. Fix the anchor strap (H) to the back")
text(p, 146, "rail and to a wall stud. Required: this prevents tip-over.")
box(p, (140, 240, 340, 470))
box(p, (160, 260, 320, 450), fill=(0.97, 0.97, 0.97))
p.draw_line((240, 246), (240, 210), color=DARK, width=2)
box(p, (225, 200, 255, 210), fill=METAL)
arrow(p, (330, 180), (258, 205))
text(p, 520, "CARE  Wipe with a damp cloth. Re-tighten cam locks every 6 months.", 11)
text(p, 540, "Questions: hello@rougeriverwoodworks.example", 11)

doc.save(OUT)
print(OUT)
