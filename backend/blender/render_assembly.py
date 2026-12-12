"""Headless Blender script: renders a 3D exploded-view assembly animation from a JSON spec.

Run: blender -b --factory-startup -P render_assembly.py -- spec.json out.mp4

Spec (all lengths in cm, Z up, positions are part centers in the assembled product):
{
  "title": str, "subtitle": str, "outro": str,
  "resolution": [1280, 720], "fps": 24, "engine": "WORKBENCH" | "EEVEE",
  "parts": [{"id": "A", "name": "Top step", "shape": "box" | "cylinder",
             "size": {"x": 30, "y": 18, "z": 2},        # cylinder: x = diameter, z = length
             "color": "wood" | "wood_dark" | "metal" | "black" | "white" | "accent",
             "placements": [{"position": {"x":0,"y":0,"z":30}, "rotation": {"x":0,"y":0,"z":0}}]}],
  "scenes": [{"parts": ["A"], "direction": "above" | "below" | "left" | "right" | "front" | "back",
              "caption": str, "narration_audio": "/abs.aiff" | null, "page_image": "/abs.png" | null,
              "min_seconds": 4}]
}
"""
import json
import math
import sys

import bpy
from mathutils import Euler, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
spec_path, out_path = argv[0], argv[1]
with open(spec_path) as f:
    spec = json.load(f)

W, H = spec.get("resolution", [1280, 720])
FPS = spec.get("fps", 24)
CM = 0.01

COLORS = {
    "wood": (0.78, 0.58, 0.36, 1),
    "wood_dark": (0.48, 0.30, 0.17, 1),
    "metal": (0.72, 0.74, 0.77, 1),
    "black": (0.08, 0.08, 0.09, 1),
    "white": (0.92, 0.92, 0.90, 1),
    "accent": (0.20, 0.45, 0.80, 1),
}
HIGHLIGHT = (0.16, 0.45, 0.98, 1)  # blue reads clearly against wood tones
DIRS = {"above": (0, 0, 1), "below": (0, 0, -1), "left": (-1, 0, 0), "right": (1, 0, 0),
        "front": (0, -1, 0), "back": (0, 1, 0)}


def set_attrs(obj, **kwargs):
    # Property names drift between Blender versions; set what exists.
    for k, v in kwargs.items():
        if hasattr(obj, k):
            try:
                setattr(obj, k, v)
            except (TypeError, ValueError):
                pass


# ---------------------------------------------------------------- 3D scene
scene3d = bpy.context.scene
scene3d.name = "Assembly"
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

scene3d.render.resolution_x, scene3d.render.resolution_y = W, H
scene3d.render.fps = FPS
scene3d.view_settings.view_transform = "Standard"
if spec.get("engine", "WORKBENCH") == "EEVEE":
    scene3d.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in {
        e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items} else "BLENDER_EEVEE"
else:
    scene3d.render.engine = "BLENDER_WORKBENCH"
    sh = scene3d.display.shading
    set_attrs(sh, light="STUDIO", color_type="MATERIAL", show_shadows=True, show_cavity=True,
              cavity_type="BOTH", show_object_outline=True, object_outline_color=(0.12, 0.13, 0.15),
              show_specular_highlight=True, shadow_intensity=0.35)
    set_attrs(scene3d.display, shadow_focus=0.2)
    set_attrs(scene3d.display.shading, studio_light="paint.sl")
scene3d.render.film_transparent = False
if scene3d.world is None:
    scene3d.world = bpy.data.worlds.new("World")
scene3d.world.color = (0.86, 0.89, 0.91)
set_attrs(scene3d.display.shading, background_type="WORLD")


def make_material(name, rgba):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgba
    if m.use_nodes is False:
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.55
    return m


def add_part_object(part, placement, idx):
    size = part["size"]
    if part["shape"] == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=size["x"] * CM / 2, depth=size["z"] * CM)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1)
        bpy.context.object.scale = (size["x"] * CM, size["y"] * CM, size["z"] * CM)
        bpy.ops.object.transform_apply(scale=True)
    ob = bpy.context.object
    ob.name = f"{part['id']}_{idx}"
    smallest = min(size.values())
    if part["shape"] == "box" and smallest > 0.6:
        bev = ob.modifiers.new("bevel", "BEVEL")
        bev.width = min(0.25, smallest * 0.12) * CM
        bev.segments = 2
    if part["shape"] == "cylinder":
        bpy.ops.object.shade_smooth()
    p, r = placement["position"], placement.get("rotation", {"x": 0, "y": 0, "z": 0})
    ob.location = Vector((p["x"], p["y"], p["z"])) * CM
    ob.rotation_euler = Euler([math.radians(r[k]) for k in ("x", "y", "z")])
    ob.data.materials.append(make_material(ob.name, COLORS.get(part.get("color"), COLORS["wood"])))
    return ob


objects = {}  # part id -> [objects]
for part in spec["parts"]:
    objects[part["id"]] = [add_part_object(part, pl, i) for i, pl in enumerate(part["placements"])]

all_obs = [o for obs in objects.values() for o in obs]
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in all_obs for c in o.bound_box]
# Sit the model on the floor whatever height the spec used.
floor = min(p.z for p in pts)
for o in all_obs:
    o.location.z -= floor
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in all_obs for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
center = (lo + hi) / 2
extent = max((hi - lo).length, 0.05)

# Ground plane to catch shadows.
bpy.ops.mesh.primitive_plane_add(size=extent * 12, location=(center.x, center.y, lo.z - 0.0005))
ground = bpy.context.object
ground.data.materials.append(make_material("ground", (0.80, 0.84, 0.86, 1)))

# Camera on an orbit rig, always aimed at the product.
pivot = bpy.data.objects.new("pivot", None)
scene3d.collection.objects.link(pivot)
pivot.location = center
cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 50
cam = bpy.data.objects.new("cam", cam_data)
scene3d.collection.objects.link(cam)
cam.parent = pivot
dist = extent * 2.4
elev = math.radians(24)
cam.location = (0, -dist * math.cos(elev), dist * math.sin(elev))
track = cam.constraints.new("TRACK_TO")
target = bpy.data.objects.new("target", None)
scene3d.collection.objects.link(target)
target.location = center
track.target = target
scene3d.camera = cam

if scene3d.render.engine != "BLENDER_WORKBENCH":
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.5
    sun_ob = bpy.data.objects.new("sun", sun)
    scene3d.collection.objects.link(sun_ob)
    sun_ob.rotation_euler = Euler((math.radians(50), 0, math.radians(35)))

# ---------------------------------------------------------------- edit scene (VSE)
edit = bpy.data.scenes.new("Edit")
edit.render.resolution_x, edit.render.resolution_y = W, H
edit.render.resolution_percentage = 100
edit.render.fps = FPS
edit.view_settings.view_transform = "Standard"
ed = edit.sequence_editor_create()
strips = ed.strips


FONT = None
for path in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
    try:
        FONT = bpy.data.fonts.load(path)
        break
    except (RuntimeError, OSError):
        pass


def add_text(name, text, channel, start, length, size, y, color=(1, 1, 1, 1), box=False, x=0.5):
    t = strips.new_effect(name=name, type="TEXT", channel=channel, frame_start=start, length=length)
    if FONT:
        t.font = FONT
    set_attrs(t, text=text, font_size=size, color=color, use_shadow=not box, wrap_width=0.86,
              use_box=box, box_color=(0.11, 0.14, 0.16, 0.82), box_margin=0.014)
    t.location = (x, y)
    set_attrs(t, anchor_x="CENTER", anchor_y="CENTER", alignment_x="CENTER")
    return t


INTRO = int(3.0 * FPS)
OUTRO = int(3.5 * FPS)
frame = 1 + INTRO
timeline = []  # (scene, start, length)
for i, sc in enumerate(spec["scenes"]):
    seconds = float(sc.get("min_seconds", 4))
    if sc.get("narration_audio"):
        snd = strips.new_sound(name=f"vo_{i}", filepath=sc["narration_audio"], channel=8, frame_start=frame)
        seconds = max(seconds, snd.frame_final_duration / FPS + 0.8)
    length = int(seconds * FPS)
    timeline.append((sc, frame, length))
    frame += length
end_frame = frame + OUTRO - 1

for s in (scene3d, edit):
    s.frame_start, s.frame_end = 1, end_frame

# ---------------------------------------------------------------- animation
def key_color(mat, rgba, frame_at):
    mat.diffuse_color = rgba
    mat.keyframe_insert("diffuse_color", frame=frame_at)


placed = set()
for step, (sc, start, length) in enumerate(timeline):
    # Later steps wait further out, so the opening shot reads as a spread of parts, not a shifted product.
    explode = 0.55 + 0.3 * step
    d = Vector(DIRS.get(sc.get("direction", "above"), (0, 0, 1)))
    arrive = start + max(int(length * 0.45), int(1.2 * FPS))
    for pid in sc["parts"]:
        for ob in objects.get(pid, []):
            if ob.name in placed:
                continue
            placed.add(ob.name)
            final = ob.location.copy()
            # Exploded view: every part waits off to its side, then glides in on its step.
            ob.location = final + d * extent * explode
            ob.keyframe_insert("location", frame=1)
            ob.keyframe_insert("location", frame=start)
            ob.location = final
            ob.keyframe_insert("location", frame=arrive)
            mat = ob.data.materials[0]
            base = tuple(mat.diffuse_color)
            key_color(mat, base, 1)
            key_color(mat, base, max(2, start - 6))  # hold the real color until just before the step
            key_color(mat, HIGHLIGHT, start)
            key_color(mat, HIGHLIGHT, start + length - int(0.4 * FPS))
            key_color(mat, base, start + length)

# Camera: slow orbit through the whole video, then a faster victory lap on the outro.
# Dolly: start wide enough to show the exploded parts, end close on the finished product.
pivot.scale = (1.55, 1.55, 1.55)
pivot.keyframe_insert("scale", frame=1)
pivot.keyframe_insert("scale", frame=timeline[0][1] if timeline else 1)
pivot.scale = (1.15, 1.15, 1.15)
pivot.keyframe_insert("scale", frame=end_frame - OUTRO)
pivot.rotation_euler = (0, 0, math.radians(-35))
pivot.keyframe_insert("rotation_euler", frame=1)
pivot.rotation_euler = (0, 0, math.radians(55))
pivot.keyframe_insert("rotation_euler", frame=end_frame - OUTRO)
pivot.rotation_euler = (0, 0, math.radians(235))
pivot.keyframe_insert("rotation_euler", frame=end_frame)

# ---------------------------------------------------------------- overlays
main = strips.new_scene(name="assembly", scene=scene3d, channel=1, frame_start=1)
main.frame_final_duration = end_frame
set_attrs(main, scene_input="CAMERA")

add_text("title", spec.get("title", "Assembly"), 3, 1, INTRO, 56, 0.16, box=True)
add_text("subtitle", spec.get("subtitle", ""), 4, 1, INTRO, 28, 0.06, color=(0.11, 0.14, 0.16, 1))
n = len(timeline)
for i, (sc, start, length) in enumerate(timeline):
    add_text(f"badge_{i}", f"Step {i + 1} of {n}", 4, start, length, 28, 0.92, color=(0.11, 0.14, 0.16, 1), x=0.1)
    add_text(f"cap_{i}", sc.get("caption", ""), 5, start, length, 34, 0.08, box=True)
    if sc.get("page_image"):
        # Native-size image scaled down into the top-right corner as a "matches page N" reference.
        img = strips.new_image(name=f"page_{i}", filepath=sc["page_image"], channel=6, frame_start=start,
                               fit_method="ORIGINAL")
        img.frame_final_duration = length
        px_w, px_h = img.elements[0].orig_width, img.elements[0].orig_height
        inset_h = H * 0.34
        s = inset_h / px_h
        tr = img.transform
        tr.scale_x = tr.scale_y = s
        tr.offset_x = W / 2 - px_w * s / 2 - 20
        tr.offset_y = H / 2 - inset_h / 2 - 20
outro = spec.get("outro", "Done!")
add_text("outro", outro, 3, end_frame - OUTRO + 1, OUTRO, 40 if len(outro) < 50 else 28, 0.08, box=True)

# ---------------------------------------------------------------- render
im = edit.render.image_settings
set_attrs(im, media_type="VIDEO")
im.file_format = "FFMPEG"
ff = edit.render.ffmpeg
ff.format, ff.codec = "MPEG4", "H264"
set_attrs(ff, constant_rate_factor="MEDIUM", ffmpeg_preset="REALTIME")
ff.audio_codec, ff.audio_channels = "AAC", "STEREO"
edit.render.filepath = out_path
edit.render.use_file_extension = False
edit.render.use_sequencer = True
bpy.ops.render.render(animation=True, scene=edit.name)
print(f"RENDERED {out_path} frames={end_frame}")
