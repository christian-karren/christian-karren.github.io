import argparse
import json
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

# Parse CLI args after '--'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument('--mode', choices=['front', 'turntable'], default='front')
parser.add_argument('--out', default='/tmp/lop/blender_out')
parser.add_argument('--frames', type=int, default=60)
parser.add_argument('--start-frame', type=int, default=0)
parser.add_argument('--end-frame', type=int, default=-1)
parser.add_argument('--samples', type=int, default=48)
parser.add_argument('--res-x', type=int, default=540)
parser.add_argument('--res-y', type=int, default=854)
parser.add_argument('--front-label', default='/tmp/lop/front_label.png')
parser.add_argument('--front-metallic', default='/tmp/lop/front_metallic.png')
parser.add_argument('--front-deboss', default='/tmp/lop/front_deboss.png')
parser.add_argument('--back-label', default='/tmp/lop/back_label.png')
parser.add_argument('--paper-normal', default='/tmp/lop/paper_normal.png')
parser.add_argument('--room-env', default='/tmp/lop/room_env.png')
parser.add_argument('--profile', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bottle_profile.json'))
parser.add_argument('--capsule-hex', default='70242c')
args = parser.parse_args(argv)

os.makedirs(args.out, exist_ok=True)

# --- 1. Reset scene & configure Cycles CPU + OIDN ---
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = args.samples
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.005
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 3
scene.cycles.transmission_bounces = 4
scene.cycles.transparent_max_bounces = 4
scene.cycles.sample_clamp_direct = 6.0
scene.cycles.sample_clamp_indirect = 2.0
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False

scene.render.resolution_x = args.res_x
scene.render.resolution_y = args.res_y
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'

# Color management (Filmic if available, safe fallback)
try:
    scene.view_settings.view_transform = 'Filmic'
    scene.view_settings.look = 'Medium Contrast'
except Exception:
    pass
scene.view_settings.exposure = -0.18

# --- 2. Load pre-measured exact bottle silhouette ---
with open(args.profile) as f:
    prof_data = json.load(f)

y_top = prof_data['y_top']
y_bot = prof_data['y_bot']
y_cap_bot = prof_data['y_cap_bot']
H_m = prof_data['H_m']
scale = prof_data['scale']
R_body = prof_data['R_body']
r_glass_seam = prof_data['r_glass_seam']
sample_pairs = prof_data['samples']

def y_px_to_z(y_px):
    return (H_m * 0.5) - (y_px - y_top) * scale

# --- 3. Build thick-walled Burgundy glass mesh (outer + inner wall for true refraction/depth) ---
def create_lathe_object(name, profile_rz, segments=160):
    """Create a revolved mesh around Z axis from list of (r, z) tuples."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    rings = []
    for (r, z) in profile_rz:
        if r <= 1e-6:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for j in range(segments):
                ang = (j / segments) * 2.0 * math.pi
                # Blender: -Y is front (camera at -Y looking +Y), +X is right
                # Let's place angle=0 at -Y (front): x = r*sin(ang), y = -r*cos(ang)
                x = r * math.sin(ang)
                y = -r * math.cos(ang)
                ring.append(bm.verts.new((x, y, z)))
            rings.append(ring)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        if len(r0) == 1 and len(r1) == 1:
            continue
        elif len(r0) == 1:
            v_center = r0[0]
            for j in range(segments):
                jn = (j + 1) % segments
                bm.faces.new((v_center, r1[jn], r1[j]))
        elif len(r1) == 1:
            v_center = r1[0]
            for j in range(segments):
                jn = (j + 1) % segments
                bm.faces.new((r0[j], r0[jn], v_center))
        else:
            for j in range(segments):
                jn = (j + 1) % segments
                bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.use_auto_smooth = True
    mesh.auto_smooth_angle = math.radians(48)
    return obj

# Outer glass profile (top -> bottom)
glass_outer = []
r_neck_inner = r_glass_seam - 0.0014
glass_outer.append((0.0, y_px_to_z(y_top + 28)))
glass_outer.append((r_neck_inner, y_px_to_z(y_top + 28)))
glass_outer.append((r_neck_inner, y_px_to_z(y_cap_bot - 16)))
glass_outer.append((r_glass_seam - 0.00015, y_px_to_z(y_cap_bot - 4)))

for y_px, r in sample_pairs:
    z = y_px_to_z(y_px)
    r_use = R_body if y_px >= 1910 else min(float(r), R_body)
    glass_outer.append((r_use, z))

# Smooth 32-point rounded Burgundy heel (zero straight facets up close)
z_heel_start = y_px_to_z(2710)
z_bottom = -H_m * 0.5
heel_h = z_heel_start - z_bottom
r_contact = R_body * 0.68
n_heel = 32
for k in range(1, n_heel + 1):
    t = k / n_heel
    ang = t * (math.pi * 0.5)
    r_h = r_contact + (R_body - r_contact) * (max(0.0, math.cos(ang)) ** 0.72)
    z_h = z_heel_start - heel_h * (max(0.0, math.sin(ang)) ** 0.88)
    glass_outer.append((float(r_h), float(z_h)))

# Recessed Burgundy punt
glass_outer.extend([
    (R_body * 0.630, z_bottom),
    (R_body * 0.585, z_bottom + 0.0012),
    (R_body * 0.530, z_bottom + 0.0040),
    (R_body * 0.450, z_bottom + 0.0095),
    (R_body * 0.340, z_bottom + 0.0165),
    (R_body * 0.210, z_bottom + 0.0235),
    (R_body * 0.090, z_bottom + 0.0285),
    (0.0,            z_bottom + 0.0305),
])

bottle_root = bpy.data.objects.new('BottleRoot', None)
bpy.context.collection.objects.link(bottle_root)

glass_obj = create_lathe_object('BottleGlass', glass_outer, segments=160)
glass_obj.parent = bottle_root

# Inner dark Pinot Noir wine liquid (creates authentic optical depth in neck & shoulder)
wall_t = 0.0038
liquid_prof = [(0.0, y_px_to_z(1090))]
for y_px, r in sample_pairs:
    if y_px < 1090:
        continue
    z = y_px_to_z(y_px)
    r_use = (R_body if y_px >= 1910 else min(float(r), R_body)) - wall_t
    if r_use > 0.004:
        liquid_prof.append((r_use, z))
liquid_prof.append((R_body * 0.62, z_bottom + 0.026))
liquid_prof.append((0.0, z_bottom + 0.034))
liquid_obj = create_lathe_object('PinotLiquid', liquid_prof, segments=96)
liquid_obj.parent = bottle_root

# --- 4. Straight Matte-Burgundy Foil Capsule with Crisp Raised Lip Band ---
z_cap_top = y_px_to_z(y_top)
z_cap_bot = y_px_to_z(y_cap_bot)
r_cap_top = 125.0 * scale
r_cap_band = 135.5 * scale
r_cap_skirt_top = 126.0 * scale
r_cap_skirt_bot = max(131.0 * scale, r_glass_seam) + 0.00065

capsule_prof = [
    (0.0,            z_cap_top),
    (r_cap_top * 0.85, z_cap_top),
    (r_cap_top * 0.94, z_cap_top - 0.0003),
    (r_cap_top * 0.99, z_cap_top - 0.0010),
    (r_cap_top,        y_px_to_z(498)),
    (r_cap_top,        y_px_to_z(528)),
    (r_cap_top + 0.0003, y_px_to_z(533)),
    # Crisp straight-walled raised lip band
    (r_cap_band - 0.0003, y_px_to_z(539)),
    (r_cap_band,          y_px_to_z(543)),
    (r_cap_band,          y_px_to_z(560)),
    (r_cap_band,          y_px_to_z(596)),
    (r_cap_band,          y_px_to_z(613)),
    (r_cap_band - 0.0003, y_px_to_z(617)),
    # Crisp step into completely straight cylindrical skirt (zero pinch)
    (r_cap_skirt_top + 0.0003, y_px_to_z(624)),
    (r_cap_skirt_top,          y_px_to_z(630)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.12, y_px_to_z(675)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.35, y_px_to_z(755)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.65, y_px_to_z(860)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.90, y_px_to_z(945)),
    # Clean beveled bottom foil edge sitting proudly outside glass (zero notches)
    (r_cap_skirt_bot,          z_cap_bot + 0.0006),
    (r_cap_skirt_bot - 0.0001, z_cap_bot + 0.00015),
    (r_cap_skirt_bot - 0.0003, z_cap_bot),
    (r_glass_seam - 0.0001,    z_cap_bot),
]
capsule_obj = create_lathe_object('FoilCapsule', capsule_prof, segments=160)
capsule_obj.parent = bottle_root

# --- 5. Curved Cylindrical Labels (Front 172 deg, Back 118 deg, 160 segments, zero edge artifacts) ---
def create_label_object(name, radius, z_top, z_bot, center_deg, span_deg, seg_u=160, seg_v=16):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')

    a0 = math.radians(center_deg - span_deg * 0.5)
    a1 = math.radians(center_deg + span_deg * 0.5)

    grid = []
    for iv in range(seg_v + 1):
        v = iv / seg_v  # 0 top, 1 bottom
        z = z_top * (1.0 - v) + z_bot * v
        row = []
        for iu in range(seg_u + 1):
            u = iu / seg_u  # 0 left, 1 right when viewed from outside
            ang = a0 + u * (a1 - a0)
            # Front is -Y (ang=0 -> x=0, y=-R). Left on screen from -Y looking +Y is -X (ang<0), right is +X (ang>0)!
            x = radius * math.sin(ang)
            y = -radius * math.cos(ang)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for iv in range(seg_v):
        for iu in range(seg_u):
            v00 = grid[iv][iu]
            v01 = grid[iv][iu + 1]
            v11 = grid[iv + 1][iu + 1]
            v10 = grid[iv + 1][iu]
            f = bm.faces.new((v00, v10, v11, v01))
            # Blender UV origin is bottom-left (v=1 at top of image, v=0 at bottom)
            u0 = 0.002 + (iu / seg_u) * 0.996
            u1 = 0.002 + ((iu + 1) / seg_u) * 0.996
            vt0 = 1.0 - (0.002 + (iv / seg_v) * 0.996)
            vt1 = 1.0 - (0.002 + ((iv + 1) / seg_v) * 0.996)
            uvs = [(u0, vt0), (u0, vt1), (u1, vt1), (u1, vt0)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj

z_lbl_top = y_px_to_z(1928)
z_lbl_bot = y_px_to_z(2702)
R_label = R_body + 0.00050

# Real label proportions from Christian's photos (IMG_0131 & IMG_0136):
# Same top/bottom height on front & back, ~28 deg bare glass vertical gap on both sides
front_lbl = create_label_object('FrontLabel', R_label, z_lbl_top, z_lbl_bot, 0.0, 156.0, seg_u=160, seg_v=16)
front_lbl.parent = bottle_root

back_lbl = create_label_object('BackLabel', R_label, z_lbl_top, z_lbl_bot, 180.0, 148.0, seg_u=148, seg_v=16)
back_lbl.parent = bottle_root

# --- 6. Photorealistic Cycles Materials ---
def hex_to_linear_rgb(h):
    h = h.lstrip('#')
    r, g, b = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    def s2l(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (s2l(r), s2l(g), s2l(b), 1.0)

# A. Real Dark Antique-Olive Burgundy Glass (pure dark dielectric Fresnel + crisp organic room depth)
mat_glass = bpy.data.materials.new('BurgundyGlass')
mat_glass.use_nodes = True
nt = mat_glass.node_tree
nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputMaterial')
bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
bsdf.inputs['Base Color'].default_value = (0.0025, 0.0045, 0.0018, 1.0)  # deep near-black antique olive Burgundy glass
bsdf.inputs['Metallic'].default_value = 0.0
bsdf.inputs['Roughness'].default_value = 0.032  # crisp natural bottle glass reflecting the organic room
bsdf.inputs['IOR'].default_value = 1.52
bsdf.inputs['Specular'].default_value = 0.62
bsdf.inputs['Transmission'].default_value = 0.18  # subtle thin-neck antique olive glow
bsdf.inputs['Coat Weight' if 'Coat Weight' in bsdf.inputs else 'Clearcoat'].default_value = 0.35
bsdf.inputs['Coat Roughness' if 'Coat Roughness' in bsdf.inputs else 'Clearcoat Roughness'].default_value = 0.04
# Subtle real glass surface micro-waviness (tiny hand-blown irregularity so reflections feel organic, not CAD)
noise_g = nt.nodes.new('ShaderNodeTexNoise')
noise_g.inputs['Scale'].default_value = 18.0
noise_g.inputs['Detail'].default_value = 2.0
bump_g = nt.nodes.new('ShaderNodeBump')
bump_g.inputs['Strength'].default_value = 0.015
bump_g.inputs['Distance'].default_value = 0.0004
nt.links.new(noise_g.outputs['Fac'], bump_g.inputs['Height'])
nt.links.new(bump_g.outputs['Normal'], bsdf.inputs['Normal'])
nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
glass_obj.data.materials.append(mat_glass)

# B. Deep Garnet Pinot Noir Liquid inside glass
mat_liq = bpy.data.materials.new('PinotLiquid')
mat_liq.use_nodes = True
bsdf_l = mat_liq.node_tree.nodes['Principled BSDF']
bsdf_l.inputs['Base Color'].default_value = (0.012, 0.001, 0.002, 1.0)
bsdf_l.inputs['Roughness'].default_value = 0.08
liquid_obj.data.materials.append(mat_liq)

# C. Duller Matte-Satin Burgundy Foil Capsule (matching Christian's real-life photo)
mat_cap = bpy.data.materials.new('BurgundyFoil')
mat_cap.use_nodes = True
ntc = mat_cap.node_tree
ntc.nodes.clear()
out_c = ntc.nodes.new('ShaderNodeOutputMaterial')
bsdf_c = ntc.nodes.new('ShaderNodeBsdfPrincipled')
bsdf_c.inputs['Base Color'].default_value = hex_to_linear_rgb(args.capsule_hex)
bsdf_c.inputs['Metallic'].default_value = 0.24
bsdf_c.inputs['Specular'].default_value = 0.42
# Subtle organic foil micro-roughness & micro-bump (satin tin/polylam foil)
tex_coord_c = ntc.nodes.new('ShaderNodeTexCoord')
noise_c = ntc.nodes.new('ShaderNodeTexNoise')
noise_c.inputs['Scale'].default_value = 180.0
noise_c.inputs['Detail'].default_value = 6.0
ramp_c = ntc.nodes.new('ShaderNodeMapRange')
ramp_c.inputs['From Min'].default_value = 0.3
ramp_c.inputs['From Max'].default_value = 0.7
ramp_c.inputs['To Min'].default_value = 0.30
ramp_c.inputs['To Max'].default_value = 0.42
bump_c = ntc.nodes.new('ShaderNodeBump')
bump_c.inputs['Strength'].default_value = 0.004
bump_c.inputs['Distance'].default_value = 0.0001
ntc.links.new(tex_coord_c.outputs['Object'], noise_c.inputs['Vector'])
ntc.links.new(noise_c.outputs['Fac'], ramp_c.inputs['Value'])
ntc.links.new(ramp_c.outputs['Result'], bsdf_c.inputs['Roughness'])
ntc.links.new(noise_c.outputs['Fac'], bump_c.inputs['Height'])
ntc.links.new(bump_c.outputs['Normal'], bsdf_c.inputs['Normal'])
ntc.links.new(bsdf_c.outputs['BSDF'], out_c.inputs['Surface'])
capsule_obj.data.materials.append(mat_cap)

# D. Fine Horizontal-Ribbed Estate Cotton Paper Labels (+ Debossed Metallic Silver Flag on Front!)
def set_linear_cs(img):
    try:
        img.colorspace_settings.name = 'Non-Color'
    except TypeError:
        img.colorspace_settings.name = 'Linear'

def make_label_material(name, color_path, metal_path=None, deboss_path=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    ntl = mat.node_tree
    ntl.nodes.clear()
    out_l = ntl.nodes.new('ShaderNodeOutputMaterial')
    bsdf_l = ntl.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf_l.inputs['Roughness'].default_value = 0.90
    bsdf_l.inputs['Specular'].default_value = 0.16
    if 'Sheen' in bsdf_l.inputs:
        bsdf_l.inputs['Sheen'].default_value = 0.18
    elif 'Sheen Weight' in bsdf_l.inputs:
        bsdf_l.inputs['Sheen Weight'].default_value = 0.18

    tex_col = ntl.nodes.new('ShaderNodeTexImage')
    tex_col.image = bpy.data.images.load(color_path)
    tex_col.extension = 'EXTEND'
    ntl.links.new(tex_col.outputs['Color'], bsdf_l.inputs['Base Color'])

    # Fine horizontal-ribbed cotton paper normal map
    tc = ntl.nodes.new('ShaderNodeTexCoord')
    mp = ntl.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (4.5, 4.5, 1.0)
    tex_nrm = ntl.nodes.new('ShaderNodeTexImage')
    img_nrm = bpy.data.images.load(args.paper_normal)
    set_linear_cs(img_nrm)
    tex_nrm.image = img_nrm
    nrm_node = ntl.nodes.new('ShaderNodeNormalMap')
    nrm_node.inputs['Strength'].default_value = 0.14
    ntl.links.new(tc.outputs['UV'], mp.inputs['Vector'])
    ntl.links.new(mp.outputs['Vector'], tex_nrm.inputs['Vector'])
    ntl.links.new(tex_nrm.outputs['Color'], nrm_node.inputs['Color'])

    if metal_path and os.path.exists(metal_path):
        tex_m = ntl.nodes.new('ShaderNodeTexImage')
        img_m = bpy.data.images.load(metal_path)
        set_linear_cs(img_m)
        tex_m.image = img_m
        tex_m.extension = 'EXTEND'
        # Metallic 0 on matte cotton paper -> 0.72 on pressed silver flag & letter outline
        mr_metal = ntl.nodes.new('ShaderNodeMapRange')
        mr_metal.inputs['To Min'].default_value = 0.0
        mr_metal.inputs['To Max'].default_value = 0.52
        ntl.links.new(tex_m.outputs['Color'], mr_metal.inputs['Value'])
        ntl.links.new(mr_metal.outputs['Result'], bsdf_l.inputs['Metallic'])
        # Roughness 0.90 on matte cotton paper -> 0.36 on metallic silver foil
        mr_rough = ntl.nodes.new('ShaderNodeMapRange')
        mr_rough.inputs['To Min'].default_value = 0.90
        mr_rough.inputs['To Max'].default_value = 0.36
        ntl.links.new(tex_m.outputs['Color'], mr_rough.inputs['Value'])
        ntl.links.new(mr_rough.outputs['Result'], bsdf_l.inputs['Roughness'])

    if deboss_path and os.path.exists(deboss_path):
        tex_d = ntl.nodes.new('ShaderNodeTexImage')
        img_d = bpy.data.images.load(deboss_path)
        set_linear_cs(img_d)
        tex_d.image = img_d
        tex_d.extension = 'EXTEND'
        bump_d = ntl.nodes.new('ShaderNodeBump')
        bump_d.inputs['Strength'].default_value = 0.38
        bump_d.inputs['Distance'].default_value = 0.0006
        ntl.links.new(tex_d.outputs['Color'], bump_d.inputs['Height'])
        ntl.links.new(nrm_node.outputs['Normal'], bump_d.inputs['Normal'])
        ntl.links.new(bump_d.outputs['Normal'], bsdf_l.inputs['Normal'])
    else:
        ntl.links.new(nrm_node.outputs['Normal'], bsdf_l.inputs['Normal'])

    ntl.links.new(bsdf_l.outputs['BSDF'], out_l.inputs['Surface'])
    return mat

front_lbl.data.materials.append(make_label_material('FrontLabelMat', args.front_label, args.front_metallic, args.front_deboss))
back_lbl.data.materials.append(make_label_material('BackLabelMat', args.back_label))

# Subtle embossed silver-gray flag mark on top of the foil capsule (matching IMG_0138!)
bpy.ops.mesh.primitive_plane_add(size=r_cap_top * 0.95, location=(0.0, 0.0, z_cap_top + 0.00018))
cap_mark = bpy.context.active_object
cap_mark.name = 'FoilTopMark'
cap_mark.scale = (1.0, 0.72, 1.0)
cap_mark.parent = bottle_root
mat_mark = bpy.data.materials.new('FoilTopMarkMat')
mat_mark.use_nodes = True
bsdf_mk = mat_mark.node_tree.nodes['Principled BSDF']
bsdf_mk.inputs['Base Color'].default_value = (0.48, 0.44, 0.44, 1.0)
bsdf_mk.inputs['Metallic'].default_value = 0.65
bsdf_mk.inputs['Roughness'].default_value = 0.35
cap_mark.data.materials.append(mat_mark)

# --- 7. Real-Room World Environment & Soft Diffused Window Lighting ---
world = bpy.data.worlds.new('TastingRoom')
scene.world = world
world.use_nodes = True
wn = world.node_tree
wn.nodes.clear()
w_out = wn.nodes.new('ShaderNodeOutputWorld')
w_bg = wn.nodes.new('ShaderNodeBackground')
w_bg.inputs['Strength'].default_value = 0.78
w_env = wn.nodes.new('ShaderNodeTexEnvironment')
w_env.image = bpy.data.images.load(args.room_env)
w_tc = wn.nodes.new('ShaderNodeTexCoord')
w_mp = wn.nodes.new('ShaderNodeMapping')
w_mp.inputs['Rotation'].default_value = (0.0, 0.0, math.radians(-10.0))
wn.links.new(w_tc.outputs['Generated'], w_mp.inputs['Vector'])
wn.links.new(w_mp.outputs['Vector'], w_env.inputs['Vector'])

# True HDR dynamic-range expansion in World shader:
# Keeps dark room walls/furniture rich & dark while boosting daylight window panes to realistic HDR luminance (~3.6x)
w_bw = wn.nodes.new('ShaderNodeRGBToBW')
w_pow = wn.nodes.new('ShaderNodeMath')
w_pow.operation = 'POWER'
w_pow.inputs[1].default_value = 4.5
w_mul_hdr = wn.nodes.new('ShaderNodeMath')
w_mul_hdr.operation = 'MULTIPLY'
w_mul_hdr.inputs[1].default_value = 3.2
w_add_hdr = wn.nodes.new('ShaderNodeMath')
w_add_hdr.operation = 'ADD'
w_add_hdr.inputs[1].default_value = 0.85
w_scale = wn.nodes.new('ShaderNodeVectorMath')
w_scale.operation = 'SCALE'

wn.links.new(w_env.outputs['Color'], w_bw.inputs['Color'])
wn.links.new(w_bw.outputs['Val'], w_pow.inputs[0])
wn.links.new(w_pow.outputs['Value'], w_mul_hdr.inputs[0])
wn.links.new(w_mul_hdr.outputs['Value'], w_add_hdr.inputs[0])
wn.links.new(w_env.outputs['Color'], w_scale.inputs[0])
wn.links.new(w_add_hdr.outputs['Value'], w_scale.inputs['Scale'])
wn.links.new(w_scale.outputs['Vector'], w_bg.inputs['Color'])

# Split World lighting via Light Path: full HDR room for Glossy reflections (glass, metallic flag, foil),
# soft balanced ambient (0.42x) for Diffuse rays so the warm ivory paper & back label text NEVER blow out on the lit edge!
w_lp = wn.nodes.new('ShaderNodeLightPath')
w_bg_diff = wn.nodes.new('ShaderNodeBackground')
w_bg_diff.inputs['Strength'].default_value = 0.42
w_mix = wn.nodes.new('ShaderNodeMixShader')
wn.links.new(w_env.outputs['Color'], w_bg_diff.inputs['Color'])
wn.links.new(w_lp.outputs['Is Glossy Ray'], w_mix.inputs['Fac'])
wn.links.new(w_bg_diff.outputs['Background'], w_mix.inputs[1])
wn.links.new(w_bg.outputs['Background'], w_mix.inputs[2])
wn.links.new(w_mix.outputs['Shader'], w_out.inputs['Surface'])

def add_area_light(name, loc, target, energy, size_x, size_y, color=(1.0, 0.98, 0.95), spread_deg=110, glossy=False):
    ld = bpy.data.lights.new(name, type='AREA')
    ld.shape = 'RECTANGLE'
    ld.size = size_x
    ld.size_y = size_y
    ld.energy = energy
    ld.color = color
    if hasattr(ld, 'spread'):
        ld.spread = math.radians(spread_deg)
    lo = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(lo)
    lo.location = loc
    lo.visible_camera = False
    if hasattr(lo, 'visible_glossy'):
        lo.visible_glossy = glossy
    direction = Vector(target) - Vector(loc)
    lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return lo

# Broad diffused right-front warm daylight window (sculpts light & shadow on curved ivory paper & burgundy foil without clipping)
add_area_light('WindowKey', (1.15, -1.25, 0.35), (0, 0, -0.02), energy=8.5, size_x=1.4, size_y=2.0, color=(1.0, 0.96, 0.89), spread_deg=115, glossy=False)
# Soft left room fill (keeps left side of warm ivory label & foil naturally modeled without flattening)
add_area_light('RoomFill', (-1.45, -1.05, 0.15), (0, 0, -0.02), energy=4.5, size_x=1.8, size_y=2.0, color=(0.98, 0.95, 0.90), spread_deg=135, glossy=False)
# Subtle edge-catching back-left rim bounce
add_area_light('EdgeRim', (-0.95, 1.35, 0.25), (0, 0, 0.0), energy=5.0, size_x=1.1, size_y=1.9, color=(0.99, 0.96, 0.91), spread_deg=105, glossy=False)

# --- 8. Telephoto Product Camera (85mm, zero wide-angle distortion) ---
cam_data = bpy.data.cameras.new('BottleCam')
cam_data.lens = 85.0
cam_data.sensor_width = 36.0
cam_obj = bpy.data.objects.new('BottleCam', cam_data)
bpy.context.collection.objects.link(cam_obj)
cam_obj.location = (0.0, -0.86, 0.004)
direction = Vector((0.0, 0.0, -0.002)) - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam_obj

# --- 9. Render Front Still or Full Turntable ---
if args.mode == 'front':
    bottle_root.rotation_euler = (0.0, 0.0, 0.0)
    scene.render.filepath = os.path.join(args.out, 'front.png')
    bpy.ops.render.render(write_still=True)
    print(f"Rendered front still to {scene.render.filepath}")
else:
    end_f = args.frames if args.end_frame < 0 else min(args.frames, args.end_frame)
    for i in range(args.start_frame, end_f):
        ang = (i / args.frames) * 2.0 * math.pi
        # Rotate bottle around Z so frame 0 = front, frame N/4 = side, frame N/2 = back
        bottle_root.rotation_euler = (0.0, 0.0, -ang)
        scene.render.filepath = os.path.join(args.out, f'frame_{i:03d}.png')
        bpy.ops.render.render(write_still=True)
    print(f"Rendered turntable frames {args.start_frame}..{end_f - 1} to {args.out}")
