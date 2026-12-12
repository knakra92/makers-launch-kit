"""Renders a product photo of the sample bookshelf in Blender (EEVEE).

Run: blender -b --factory-startup -P render_bookshelf_photo.py -- out.png
"""
import math
import random
import sys

import bpy
from mathutils import Euler

out = sys.argv[sys.argv.index("--") + 1]
scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
scene.render.resolution_x = scene.render.resolution_y = 1200
if hasattr(scene, "eevee"):
    scene.eevee.taa_render_samples = 96
scene.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in
    scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"


def mat(name, rgb, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m


OAK = mat("oak", (0.62, 0.43, 0.24), 0.45)
WALL = mat("wall", (0.78, 0.80, 0.80), 0.9)
FLOOR = mat("floor", (0.35, 0.27, 0.20), 0.6)


def block(name, size, loc, m, bevel=0.003):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width = bevel
        b.segments = 3
    o.data.materials.append(m)
    return o


T = 0.018
W, D, H = 0.80, 0.30, 1.05
# Sides, top, shelves, back rails.
for x in (-W / 2 + T / 2, W / 2 - T / 2):
    block("side", (T, D, H), (x, 0, H / 2), OAK)
block("top", (W, D, T), (0, 0, H - T / 2), OAK)
for z in (0.08, 0.42, 0.76):
    block("shelf", (W - 2 * T, D - 0.01, T), (0, 0.005, z), OAK)
for z in (0.14, 0.98):
    block("rail", (W - 2 * T, T, 0.06), (0, D / 2 - T / 2, z), OAK)

# Books and a plant pot so the shelf reads at a glance.
random.seed(7)
palette = [(0.55, 0.12, 0.10), (0.10, 0.22, 0.35), (0.85, 0.75, 0.55), (0.20, 0.35, 0.25), (0.9, 0.9, 0.88),
           (0.75, 0.45, 0.15)]
for shelf_z in (0.08 + T / 2, 0.42 + T / 2):
    x = -W / 2 + T + 0.03
    while x < W / 2 - 0.22:
        w = random.uniform(0.02, 0.045)
        h = random.uniform(0.18, 0.27)
        d = random.uniform(0.17, 0.22)
        block("book", (w, d, h), (x + w / 2, 0.01, shelf_z + h / 2),
              mat("b", random.choice(palette), 0.7), bevel=0.002)
        x += w + 0.002
bpy.ops.mesh.primitive_cylinder_add(radius=0.075, depth=0.13, location=(0.22, 0, 0.76 + T / 2 + 0.065))
bpy.context.object.data.materials.append(mat("pot", (0.85, 0.82, 0.77), 0.4))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.11, location=(0.22, 0, 0.76 + T / 2 + 0.2))
bpy.context.object.scale = (1, 1, 0.8)
bpy.context.object.data.materials.append(mat("leaf", (0.12, 0.32, 0.14), 0.8))

block("floor", (6, 6, 0.01), (0, 0, -0.005), FLOOR, bevel=0)
block("wall", (6, 0.02, 4), (0, D / 2 + 0.03, 2), WALL, bevel=0)

for name, energy, loc, rot, size in (("key", 140, (-1.6, -2.2, 2.4), (58, 0, -35), 2.0),
                                     ("fill", 35, (2.2, -1.8, 1.4), (70, 0, 50), 3.0)):
    light = bpy.data.lights.new(name, "AREA")
    light.energy = energy
    light.size = size
    o = bpy.data.objects.new(name, light)
    scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = Euler([math.radians(a) for a in rot])

if scene.world is None:
    scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.25

cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 50
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
cam.location = (1.15, -2.35, 0.95)
target = bpy.data.objects.new("t", None)
scene.collection.objects.link(target)
target.location = (0, 0, 0.52)
c = cam.constraints.new("TRACK_TO")
c.target = target
scene.camera = cam

scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("RENDERED", out)
