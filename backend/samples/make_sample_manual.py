"""Generates a demo assembly manual PDF (a kids' wooden step stool) for testing the pipeline."""
from pathlib import Path

import pymupdf

OUT = Path(__file__).parent / "step_stool_manual.pdf"
WOOD = (0.80, 0.62, 0.40)
DARK = (0.15, 0.15, 0.18)
RED = (0.85, 0.2, 0.2)


def header(page, title):
    page.insert_text((50, 60), "LITTLE HELPER STEP STOOL  -  Model LH-2", fontsize=11, color=DARK)
    page.insert_text((50, 95), title, fontsize=22, color=DARK)
    page.draw_line((50, 105), (562, 105), color=DARK, width=1)


def box(page, rect, fill=WOOD):
    page.draw_rect(pymupdf.Rect(*rect), color=DARK, fill=fill, width=1.2)


def arrow(page, p1, p2):
    page.draw_line(p1, p2, color=RED, width=2.5)
    page.draw_circle(p2, 4, color=RED, fill=RED)


doc = pymupdf.open()

# Page 1: cover + parts list
p = doc.new_page()
header(p, "Assembly Instructions")
p.insert_text((50, 140), "Handcrafted in Detroit, MI. Solid maple. Ages 3+. Max load 150 lb.", fontsize=12)
p.insert_text((50, 160), "Non-toxic water-based finish. Assembly time: 15 minutes.", fontsize=12)
p.insert_text((50, 200), "PARTS", fontsize=14, color=DARK)
parts = [("A", "Top step (1)", (60, 220, 260, 250)), ("B", "Lower step (1)", (60, 270, 230, 295)),
         ("C", "Side panel (2)", (300, 220, 340, 380)), ("D", "Back brace (1)", (60, 315, 260, 330))]
for label, name, r in parts:
    box(p, r)
    p.insert_text((r[0], r[3] + 15), f"{label}  {name}", fontsize=10)
p.insert_text((50, 430), "HARDWARE", fontsize=14, color=DARK)
p.insert_text((60, 455), "E  Wood screw 1-1/4\"  x 12", fontsize=11)
p.insert_text((60, 475), "F  Wood dowel 8mm  x 8", fontsize=11)
p.insert_text((60, 495), "G  Hex key 4mm  x 1", fontsize=11)
p.insert_text((50, 560), "WARNING: Adult assembly required. Small parts - keep hardware away from children under 3.",
              fontsize=10, color=RED)
p.insert_text((50, 575), "Check screws monthly and retighten.", fontsize=10, color=RED)

# Page 2: steps 1-2
p = doc.new_page()
header(p, "Steps 1-2")
p.insert_text((50, 140), "STEP 1  Insert 4 dowels (F) into the inner holes of one side panel (C).", fontsize=11)
box(p, (120, 160, 170, 340))
for y in (190, 230, 270, 310):
    p.draw_circle((170, y), 5, color=DARK, fill=(1, 1, 1))
    arrow(p, (230, y), (178, y))
p.insert_text((50, 400), "STEP 2  Slide the lower step (B) onto the dowels. Fasten with 2 screws (E).", fontsize=11)
box(p, (120, 420, 170, 600))
box(p, (170, 520, 360, 545))
arrow(p, (420, 480), (365, 530))

# Page 3: steps 3-4
p = doc.new_page()
header(p, "Steps 3-4")
p.insert_text((50, 140), "STEP 3  Attach the top step (A) to the side panel with 2 screws (E).", fontsize=11)
box(p, (120, 160, 170, 340))
box(p, (170, 165, 380, 195))
box(p, (170, 280, 340, 305))
arrow(p, (440, 150), (385, 180))
p.insert_text((50, 400), "STEP 4  Fit the back brace (D), then attach the second side panel (C).", fontsize=11)
p.insert_text((50, 416), "Tighten all screws with the hex key (G). Do not over-tighten.", fontsize=11)
box(p, (120, 430, 170, 610))
box(p, (170, 440, 380, 470))
box(p, (380, 430, 430, 610))
box(p, (170, 560, 380, 575), fill=(0.7, 0.52, 0.32))
arrow(p, (500, 520), (435, 520))

doc.save(OUT)
print(OUT)
