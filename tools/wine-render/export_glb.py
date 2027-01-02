import argparse
import json
import math
import os
import site
import sys
for _p in (site.getusersitepackages(), '/usr/lib/python3/dist-packages', '/usr/local/lib/python3.10/dist-packages'):
    if _p and os.path.isdir(_p) and _p not in sys.path:
        sys.path.append(_p)
import bpy
import bmesh

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser(description='Export photorealistic Land of Promise wine bottle to GLB')
parser.add_argument('--out', required=True, help='Output .glb path')
parser.add_argument('--front-label', default='/tmp/lop/front_label.png')
parser.add_argument('--front-mr', default='/tmp/lop/front_mr.png', help='Combined glTF metallic-roughness map (G=roughness, B=metallic)')
parser.add_argument('--back-label', default='/tmp/lop/back_label.png')
parser.add_argument('--paper-normal', default='/tmp/lop/paper_normal.png')
parser.add_argument('--bottom-normal', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bottom_normal.png'))
parser.add_argument('--capsule-hex', default='70242c')
args = parser.parse_args(argv)

os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)

# Load exact measured bottle silhouette from bottle_profile.json
_script_dir = os.path.dirname(os.path.abspath(__file__))
_profile_path = os.path.join(_script_dir, 'bottle_profile.json')
if not os.path.exists(_profile_path):
    _profile_path = '/tmp/lop/bottle_profile.json'
with open(_profile_path) as f:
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


def create_lathe_object(name, profile_rz, segments=128):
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


# 1. Outer Burgundy glass profile (exact silhouette + 32-point smooth heel + recessed punt)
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

# Tightened Burgundy heel corner matching Christian's real bottle bottom (ring sits at ~0.88 R_body;
# everything above y = 2710 stays identical to the approved bottle silhouette)
z_heel_start = y_px_to_z(2710)
z_bottom = -H_m * 0.5
heel_h = z_heel_start - z_bottom
r_contact = R_body * 0.895
n_heel = 28
for k in range(1, n_heel + 1):
    t = k / n_heel
    ang = t * (math.pi * 0.5)
    r_h = r_contact + (R_body - r_contact) * (max(0.0, math.cos(ang)) ** 0.78)
    z_h = z_heel_start - heel_h * (max(0.0, math.sin(ang)) ** 0.90)
    glass_outer.append((float(r_h), float(z_h)))

bottle_root = bpy.data.objects.new('BottleRoot', None)
bpy.context.collection.objects.link(bottle_root)

glass_obj = create_lathe_object('BottleGlass', glass_outer, segments=128)
glass_obj.parent = bottle_root


def create_bottle_base_object(name, segments=128):
    """Saverglass Burgundy bottle base matching Christian's real bottle photos:
    knurled resting ring near the outer edge (~0.88 R_body), wide smooth glossy punt bowl,
    rounded central bump, and planar bottom UVs for the touching rope-like ridges and
    embossed 75cl / 63mm / S stamp."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')

    # Wide Saverglass punt profile joining seamlessly at r = 0.915 * R_body:
    # broad resting ring (~0.79..0.915 R_body) so 100% of the elongated rope ridges sit cleanly
    # on the flat-ish contact ring, followed by the smooth glossy punt bowl and central dome
    base_profile = [
        (R_body * 0.915, z_bottom + 0.0003),
        (R_body * 0.895, z_bottom),
        (R_body * 0.855, z_bottom),
        (R_body * 0.815, z_bottom + 0.0002),
        (R_body * 0.775, z_bottom + 0.0014),
        (R_body * 0.720, z_bottom + 0.0044),
        (R_body * 0.655, z_bottom + 0.0092),
        (R_body * 0.580, z_bottom + 0.0154),
        (R_body * 0.500, z_bottom + 0.0222),
        (R_body * 0.420, z_bottom + 0.0282),
        (R_body * 0.340, z_bottom + 0.0328),
        (R_body * 0.265, z_bottom + 0.0360),
        (R_body * 0.195, z_bottom + 0.0380),
        (R_body * 0.130, z_bottom + 0.0394),
        (R_body * 0.065, z_bottom + 0.0402),
    ]

    rings = []
    for r, z in base_profile:
        ring = []
        for i in range(segments):
            ang = 2.0 * math.pi * i / segments
            x = r * math.cos(ang)
            y = r * math.sin(ang)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    center_v = bm.verts.new((0.0, 0.0, z_bottom + 0.0406))

    def planar_uv(v):
        # Looking at the bottle bottom from -Z (tilted up): +X is right, -Y is up
        u = 0.5 + 0.48 * (v.co.x / R_body)
        vt = 0.5 - 0.48 * (v.co.y / R_body)
        return (u, vt)

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        for i in range(segments):
            j = (i + 1) % segments
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            for loop in f.loops:
                loop[uv_layer].uv = planar_uv(loop.vert)

    inner_ring = rings[-1]
    for i in range(segments):
        j = (i + 1) % segments
        f = bm.faces.new((inner_ring[i], inner_ring[j], center_v))
        for loop in f.loops:
            loop[uv_layer].uv = planar_uv(loop.vert)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z > 0.0:
            f.normal_flip()
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


base_obj = create_bottle_base_object('BottleBase', segments=128)
base_obj.parent = bottle_root

# 2. Straight Matte-Burgundy Foil Capsule with Crisp Raised Lip Band
z_cap_top = y_px_to_z(y_top)
z_cap_bot = y_px_to_z(y_cap_bot)
r_cap_top = 125.0 * scale
r_cap_band = 135.5 * scale
r_cap_skirt_top = 126.0 * scale
r_cap_skirt_bot = max(131.0 * scale, r_glass_seam) + 0.00065

capsule_prof = [
    (0.0,              z_cap_top),
    (r_cap_top * 0.85, z_cap_top),
    (r_cap_top * 0.94, z_cap_top - 0.0003),
    (r_cap_top * 0.99, z_cap_top - 0.0010),
    (r_cap_top,        y_px_to_z(498)),
    (r_cap_top,        y_px_to_z(528)),
    (r_cap_top + 0.0003, y_px_to_z(533)),
    (r_cap_band - 0.0003, y_px_to_z(539)),
    (r_cap_band,          y_px_to_z(543)),
    (r_cap_band,          y_px_to_z(560)),
    (r_cap_band,          y_px_to_z(596)),
    (r_cap_band,          y_px_to_z(613)),
    (r_cap_band - 0.0003, y_px_to_z(617)),
    (r_cap_skirt_top + 0.0003, y_px_to_z(624)),
    (r_cap_skirt_top,          y_px_to_z(630)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.12, y_px_to_z(675)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.35, y_px_to_z(755)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.65, y_px_to_z(860)),
    (r_cap_skirt_top + (r_cap_skirt_bot - r_cap_skirt_top) * 0.90, y_px_to_z(945)),
    (r_cap_skirt_bot,          z_cap_bot + 0.0006),
    (r_cap_skirt_bot - 0.0001, z_cap_bot + 0.00015),
    (r_cap_skirt_bot - 0.0003, z_cap_bot),
    (r_glass_seam - 0.0001,    z_cap_bot),
]
capsule_obj = create_lathe_object('FoilCapsule', capsule_prof, segments=128)
capsule_obj.parent = bottle_root


# 3. Curved Cylindrical Labels (exact 156 deg front, 148 deg back, ~28 deg bare-glass side gaps)
def create_label_object(name, radius, z_top, z_bot, center_deg, span_deg, seg_u=128, seg_v=12):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')

    a0 = math.radians(center_deg - span_deg * 0.5)
    a1 = math.radians(center_deg + span_deg * 0.5)

    grid = []
    for iv in range(seg_v + 1):
        v = iv / seg_v
        z = z_top * (1.0 - v) + z_bot * v
        row = []
        for iu in range(seg_u + 1):
            u = iu / seg_u
            ang = a0 + u * (a1 - a0)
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

# Remove hidden BottleGlass faces strictly behind FrontLabel and BackLabel
# (keeping 4mm top/bottom borders and 3.5deg side borders intact & flush — 8x wider
# than the 0.5mm radial gap even at the maximum -45deg tilt) so dark glass behind
# the opaque paper can never bleed into MSAA subsamples at any angle.
bm_g = bmesh.new()
bm_g.from_mesh(glass_obj.data)
del_faces = []
for f in bm_g.faces:
    c = f.calc_center_median()
    if z_lbl_bot + 0.004 < c.z < z_lbl_top - 0.004:
        r = math.hypot(c.x, c.y)
        if r > R_body - 0.001:
            ang_deg = math.degrees(math.atan2(c.x, -c.y))
            if abs(ang_deg) < 84.5 or abs(abs(ang_deg) - 180.0) < 68.5:
                del_faces.append(f)
bmesh.ops.delete(bm_g, geom=del_faces, context='FACES')
bm_g.to_mesh(glass_obj.data)
bm_g.free()
glass_obj.data.update()

front_lbl = create_label_object('FrontLabel', R_label, z_lbl_top, z_lbl_bot, 0.0, 176.0, seg_u=144, seg_v=12)
front_lbl.parent = bottle_root

back_lbl = create_label_object('BackLabel', R_label, z_lbl_top, z_lbl_bot, 180.0, 144.0, seg_u=120, seg_v=12)
back_lbl.parent = bottle_root


# 4. Materials (glTF 2.0 PBR compatible; glass is further tuned with Clearcoat + Float HDRI in Three.js)
def hex_to_linear_rgb(h):
    h = h.lstrip('#')
    r, g, b = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]

    def s2l(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (s2l(r), s2l(g), s2l(b), 1.0)


def set_linear_cs(img):
    try:
        img.colorspace_settings.name = 'Non-Color'
    except TypeError:
        img.colorspace_settings.name = 'Linear'


mat_glass = bpy.data.materials.new('BurgundyGlass')
mat_glass.use_nodes = True
bsdf_g = mat_glass.node_tree.nodes['Principled BSDF']
bsdf_g.inputs['Base Color'].default_value = (0.0022, 0.0040, 0.0018, 1.0)
bsdf_g.inputs['Metallic'].default_value = 0.0
bsdf_g.inputs['Roughness'].default_value = 0.045
bsdf_g.inputs['IOR'].default_value = 1.52
glass_obj.data.materials.append(mat_glass)

mat_base = bpy.data.materials.new('BurgundyGlassBase')
mat_base.use_nodes = True
nt_b = mat_base.node_tree
nt_b.nodes.clear()
out_b = nt_b.nodes.new('ShaderNodeOutputMaterial')
bsdf_b = nt_b.nodes.new('ShaderNodeBsdfPrincipled')
bsdf_b.inputs['Base Color'].default_value = (0.0022, 0.0040, 0.0018, 1.0)
bsdf_b.inputs['Metallic'].default_value = 0.0
bsdf_b.inputs['Roughness'].default_value = 0.045
bsdf_b.inputs['IOR'].default_value = 1.52
if args.bottom_normal and os.path.exists(args.bottom_normal):
    tex_bn = nt_b.nodes.new('ShaderNodeTexImage')
    img_bn = bpy.data.images.load(args.bottom_normal)
    set_linear_cs(img_bn)
    tex_bn.image = img_bn
    nrm_b = nt_b.nodes.new('ShaderNodeNormalMap')
    nrm_b.inputs['Strength'].default_value = 1.0
    nt_b.links.new(tex_bn.outputs['Color'], nrm_b.inputs['Color'])
    nt_b.links.new(nrm_b.outputs['Normal'], bsdf_b.inputs['Normal'])
nt_b.links.new(bsdf_b.outputs['BSDF'], out_b.inputs['Surface'])
base_obj.data.materials.append(mat_base)

mat_cap = bpy.data.materials.new('BurgundyFoil')
mat_cap.use_nodes = True
bsdf_c = mat_cap.node_tree.nodes['Principled BSDF']
bsdf_c.inputs['Base Color'].default_value = hex_to_linear_rgb(args.capsule_hex)
bsdf_c.inputs['Metallic'].default_value = 0.28
bsdf_c.inputs['Roughness'].default_value = 0.34
capsule_obj.data.materials.append(mat_cap)


def make_label_mat(name, color_path, mr_path=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.88
    bsdf.inputs['Metallic'].default_value = 0.0

    tex_col = nt.nodes.new('ShaderNodeTexImage')
    tex_col.image = bpy.data.images.load(color_path)
    tex_col.extension = 'EXTEND'
    nt.links.new(tex_col.outputs['Color'], bsdf.inputs['Base Color'])

    tex_nrm = nt.nodes.new('ShaderNodeTexImage')
    img_nrm = bpy.data.images.load(args.paper_normal)
    set_linear_cs(img_nrm)
    tex_nrm.image = img_nrm
    nrm_node = nt.nodes.new('ShaderNodeNormalMap')
    nrm_node.inputs['Strength'].default_value = 0.20
    nt.links.new(tex_nrm.outputs['Color'], nrm_node.inputs['Color'])
    nt.links.new(nrm_node.outputs['Normal'], bsdf.inputs['Normal'])

    if mr_path and os.path.exists(mr_path):
        tex_mr = nt.nodes.new('ShaderNodeTexImage')
        img_mr = bpy.data.images.load(mr_path)
        set_linear_cs(img_mr)
        tex_mr.image = img_mr
        tex_mr.extension = 'EXTEND'
        sep = nt.nodes.new('ShaderNodeSeparateRGB')
        nt.links.new(tex_mr.outputs['Color'], sep.inputs['Image'])
        nt.links.new(sep.outputs['G'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['B'], bsdf.inputs['Metallic'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


front_lbl.data.materials.append(make_label_mat('FrontLabelMat', args.front_label, args.front_mr))
back_lbl.data.materials.append(make_label_mat('BackLabelMat', args.back_label))

# Subtle embossed silver-gray flag mark on top of the foil capsule (IMG_0138)
bpy.ops.mesh.primitive_plane_add(size=r_cap_top * 0.92, location=(0.0, 0.0, z_cap_top + 0.00018))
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

# Export glTF Binary (.glb) with +Y up (Blender -Y front -> glTF +Z front)
bpy.ops.export_scene.gltf(
    filepath=args.out,
    export_format='GLB',
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_image_format='AUTO',
)
print('Exported GLB:', args.out, os.path.getsize(args.out), 'bytes')
