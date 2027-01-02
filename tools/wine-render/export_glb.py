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

# Smoothly rounded Burgundy heel corner matching Christian's side-on bottom photos (2.50.20 AM):
# rounder than a square corner (r_contact = 0.840 R_body) while giving full room for the resting ring;
# everything above y = 2710 stays identical to the approved bottle silhouette.
z_heel_start = y_px_to_z(2710)
z_bottom = -H_m * 0.5
heel_h = z_heel_start - z_bottom
r_contact = R_body * 0.840
n_heel = 32
for k in range(1, n_heel + 1):
    t = k / n_heel
    ang = t * (math.pi * 0.5)
    r_h = r_contact + (R_body - r_contact) * (max(0.0, math.cos(ang)) ** 0.72)
    z_h = z_heel_start - heel_h * (max(0.0, math.sin(ang)) ** 0.86)
    glass_outer.append((float(r_h), float(z_h)))

bottle_root = bpy.data.objects.new('BottleRoot', None)
bpy.context.collection.objects.link(bottle_root)

glass_obj = create_lathe_object('BottleGlass', glass_outer, segments=128)
glass_obj.parent = bottle_root


# 3-step Saverglass punt profile matching Christian's real bottle photos:
# (1) resting ring (~0.765..0.860 R_body) where 68 fat slanted glass ribs sit flush (zero front bumps),
# (2) wide smooth outer slope (0.765..0.515 R_body),
# (3) distinct stepped inner well (0.515..0.225 R_body) holding bold 3D beveled 75cl/63mm/11,
# (4) circular moat + raised rounded central glass bump (0.225..0.0) holding the bold S stamp.
BASE_PROFILE = [
    (R_body * 0.865, z_bottom + 0.0004),
    (R_body * 0.854, z_bottom),
    # Recessed knurling channel (z_bottom + 0.00080) so the 68 fat slanted ribs stand 0.72 mm proud
    # toward -Z inside the channel while staying strictly >= z_bottom + 0.00008 (zero front bumps!)
    (R_body * 0.848, z_bottom + 0.00080),
    (R_body * 0.768, z_bottom + 0.00080),
    (R_body * 0.758, z_bottom + 0.00050),
    # Step 1: wide smooth outer slope
    (R_body * 0.720, z_bottom + 0.0024),
    (R_body * 0.660, z_bottom + 0.0068),
    (R_body * 0.590, z_bottom + 0.0130),
    (R_body * 0.530, z_bottom + 0.0196),
    # Distinct rounded shoulder stepping down into the inner well (catches soft ring of light)
    (R_body * 0.500, z_bottom + 0.0234),
    (R_body * 0.475, z_bottom + 0.0276),
    (R_body * 0.450, z_bottom + 0.0312),
    # Step 2: inner well wall (where bold 75cl, 63mm, 11 sit close around the well)
    (R_body * 0.410, z_bottom + 0.0338),
    (R_body * 0.360, z_bottom + 0.0362),
    (R_body * 0.305, z_bottom + 0.0380),
    (R_body * 0.255, z_bottom + 0.0394),
    # Circular moat around the raised central bump
    (R_body * 0.225, z_bottom + 0.0403),
    (R_body * 0.195, z_bottom + 0.0405),
    # Step 3: raised rounded central bump protruding back toward -Z
    (R_body * 0.165, z_bottom + 0.0394),
    (R_body * 0.130, z_bottom + 0.0383),
    (R_body * 0.090, z_bottom + 0.0375),
    (R_body * 0.045, z_bottom + 0.0371),
    (0.0,            z_bottom + 0.0369),
]


def punt_z_at_r(r):
    """Exact piecewise-linear Z on the 3-step punt bowl at radius r."""
    if r >= BASE_PROFILE[0][0]:
        return BASE_PROFILE[0][1]
    for idx in range(len(BASE_PROFILE) - 1):
        r0, z0 = BASE_PROFILE[idx]
        r1, z1 = BASE_PROFILE[idx + 1]
        if r0 >= r >= r1:
            t = (r0 - r) / max(1e-9, r0 - r1)
            return z0 + t * (z1 - z0)
    return BASE_PROFILE[-1][1]


def create_bottle_base_object(name, segments=128):
    """Real 3D modeled Saverglass bottle bottom: 3-step punt bowl + 80 sculpted
    slanted plump glass rope ridges (zero normal-map zigzag)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    rings = []
    for r, z in BASE_PROFILE[:-1]:
        ring = []
        for i in range(segments):
            ang = 2.0 * math.pi * i / segments
            ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
        rings.append(ring)

    center_v = bm.verts.new((0.0, 0.0, BASE_PROFILE[-1][1]))

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    inner_ring = rings[-1]
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((inner_ring[i], inner_ring[j], center_v))

    # Real 3D sculpted knurling: 68 fat, plump, single slanted black-glass ribs
    # spanning the full resting band (r = 0.768..0.856 * R_body) and recessed flush with z_bottom
    # so zero bumps ever show along the bottom edge from the front view.
    n_ridges = 68
    r_in = R_body * 0.768
    r_out = R_body * 0.856
    ridge_len = r_out - r_in
    r_mid = 0.5 * (r_in + r_out)
    ridge_half_w = (2.0 * math.pi * r_mid / n_ridges) * 0.47
    ridge_depth = 0.00072  # plump rounded glass rib flush with z_bottom
    slant_ang = math.radians(22.0)
    n_len = 6
    n_arc = 7

    for k in range(n_ridges):
        base_theta = 2.0 * math.pi * k / n_ridges
        ct = math.cos(base_theta)
        st = math.sin(base_theta)
        ca = math.cos(slant_ang)
        sa = math.sin(slant_ang)
        ux = ct * ca - st * sa
        uy = st * ca + ct * sa
        vx = -uy
        vy = ux
        cx_r = r_mid * ct
        cy_r = r_mid * st

        grid = []
        for il in range(n_len + 1):
            s = -1.0 + 2.0 * (il / n_len)
            env_l = math.sqrt(max(0.0, 1.0 - s * s))
            row = []
            for ia in range(n_arc + 1):
                u = -1.0 + 2.0 * (ia / n_arc)
                env_w = math.sqrt(max(0.0, 1.0 - u * u))
                px = cx_r + (s * 0.5 * ridge_len) * ux + (u * ridge_half_w) * vx
                py = cy_r + (s * 0.5 * ridge_len) * uy + (u * ridge_half_w) * vy
                pr = math.hypot(px, py)
                # Ribs sit proudly in the recessed channel (z_bottom + 0.00080) protruding toward -Z
                # down to z_bottom + 0.00008 so they catch bold single glints from below while staying
                # strictly above z_bottom (zero bumps ever visible from the front view)
                pz_base = punt_z_at_r(pr) + 0.00004
                pz = max(z_bottom + 0.00008, pz_base - ridge_depth * (env_l ** 0.72) * (env_w ** 0.72))
                row.append(bm.verts.new((px, py, pz)))
            grid.append(row)

        for il in range(n_len):
            for ia in range(n_arc):
                bm.faces.new((
                    grid[il][ia],
                    grid[il + 1][ia],
                    grid[il + 1][ia + 1],
                    grid[il][ia + 1],
                ))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z > 0.0:
            f.normal_flip()
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def create_3d_punt_marks(name, parent_obj):
    """Real 3D beveled raised-glass markings conformed onto the 3-step punt bowl:
    thin rounded-rectangle frame + smooth S on the central bump, and curved 75cl / 63mm / 11
    along the inner well wall."""
    font_sans_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    font_serif_path = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
    font_sans = bpy.data.fonts.load(font_sans_path) if os.path.exists(font_sans_path) else None
    font_serif = bpy.data.fonts.load(font_serif_path) if os.path.exists(font_serif_path) else None

    part_objs = []

    def add_beveled_glyph(ch, x_pos, y_pos, rot_z_rad, size_m, font_obj, extrude_m=0.00032, bevel_m=0.00038):
        fc = bpy.data.curves.new(name=f'Glyph_{ch}', type='FONT')
        fc.body = ch
        if font_obj:
            fc.font = font_obj
        fc.size = size_m
        fc.align_x = 'CENTER'
        fc.align_y = 'CENTER'
        fc.resolution_u = 4
        fc.extrude = extrude_m
        fc.bevel_depth = bevel_m
        fc.bevel_resolution = 1
        fo = bpy.data.objects.new(f'GlyphObj_{ch}', fc)
        bpy.context.collection.objects.link(fo)
        # Rotate 180 deg around X (proper rotation, det=+1, preserves outward face normals!)
        # so text reads un-mirrored when viewed from -Z (looking straight at the bottle bottom)
        fo.rotation_euler = (math.pi, 0.0, rot_z_rad)
        fo.location = (x_pos, y_pos, 0.0)
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action='DESELECT')
        fo.select_set(True)
        bpy.context.view_layer.objects.active = fo
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        part_objs.append(fo)

    def add_arc_text(text, radius_m, start_deg, step_deg, size_m):
        for idx, ch in enumerate(text):
            ang_deg = start_deg + idx * step_deg
            ang = math.radians(ang_deg)
            gx = radius_m * math.cos(ang)
            gy = radius_m * math.sin(ang)
            # Tangent orientation so characters read upright around the punt well from -Z
            rot_z = ang - math.pi * 0.5
            add_beveled_glyph(ch, gx, gy, rot_z, size_m, font_sans, extrude_m=0.00036, bevel_m=0.00042)

    # 1. Bold rounded raised-glass lettering seated close around the inner well (r = 0.370 * R_body)
    # With Rx(pi) + Rz(ang - pi/2), glyph +X points along decreasing ang (+sin, -cos), so negative step_deg
    # lays out '75cl', '63mm', and '11' left-to-right in reading order when viewed from below (-Z).
    r_txt = R_body * 0.370
    add_arc_text('75cl', r_txt,  35.0, -21.0, R_body * 0.155)
    add_arc_text('63mm', r_txt, 197.0, -25.0, R_body * 0.155)
    add_arc_text('11',   r_txt, -102.0, -16.0, R_body * 0.125)

    # 2. One bold S filling most of the thin clean rounded-rectangle frame on the center bump
    add_beveled_glyph('S', 0.0, 0.0, 0.0, R_body * 0.250, font_serif, extrude_m=0.00034, bevel_m=0.00032)

    # Build thin clean rounded rectangle as a closed 3D beveled tube with subdivided straight sides
    # so every segment smoothly hugs the convex central bump without chord-clipping
    bw = R_body * 0.095
    bh = R_body * 0.145
    cr = R_body * 0.025
    corner_arcs = []
    corners = [
        ( bw - cr,  bh - cr, 0.0,             math.pi * 0.5),
        (-bw + cr,  bh - cr, math.pi * 0.5,   math.pi),
        (-bw + cr, -bh + cr, math.pi,         math.pi * 1.5),
        ( bw - cr, -bh + cr, math.pi * 1.5,   math.pi * 2.0),
    ]
    for ccx, ccy, a0, a1 in corners:
        arc = []
        for s in range(5):
            a = a0 + (a1 - a0) * (s / 4.0)
            arc.append((ccx + cr * math.cos(a), ccy + cr * math.sin(a), 0.0))
        corner_arcs.append(arc)

    rect_pts = []
    for ci in range(4):
        arc = corner_arcs[ci]
        next_arc = corner_arcs[(ci + 1) % 4]
        rect_pts.extend(arc)
        p0 = arc[-1]
        p1 = next_arc[0]
        # 7 interior vertices along each straight edge so it conforms smoothly to the dome
        for k in range(1, 8):
            t = k / 8.0
            rect_pts.append((p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]), 0.0))

    rc = bpy.data.curves.new(name='StampFrameCurve', type='CURVE')
    rc.dimensions = '3D'
    rc.bevel_depth = 0.00038  # clean thin unbroken rounded glass bead
    rc.bevel_resolution = 2
    sp = rc.splines.new('POLY')
    sp.use_cyclic_u = True
    sp.points.add(len(rect_pts) - 1)
    for i, (px, py, pz) in enumerate(rect_pts):
        sp.points[i].co = (px, py, pz, 1.0)
    ro = bpy.data.objects.new('StampFrameObj', rc)
    bpy.context.collection.objects.link(ro)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    ro.select_set(True)
    bpy.context.view_layer.objects.active = ro
    bpy.ops.object.convert(target='MESH')
    part_objs.append(ro)

    # Join all 3D mark parts into a single mesh and conform every vertex onto punt_z_at_r(r)
    bpy.ops.object.select_all(action='DESELECT')
    for po in part_objs:
        po.select_set(True)
    bpy.context.view_layer.objects.active = part_objs[0]
    bpy.ops.object.join()
    marks_obj = bpy.context.view_layer.objects.active
    marks_obj.name = name

    # Conform Z onto exact 3-step punt bowl surface (protruding smoothly toward -Z by ~0.60 mm)
    for v in marks_obj.data.vertices:
        vr = math.hypot(v.co.x, v.co.y)
        z_surf = punt_z_at_r(vr)
        v.co.z = z_surf + v.co.z - 0.00046

    bm = bmesh.new()
    bm.from_mesh(marks_obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(marks_obj.data)
    bm.free()

    for poly in marks_obj.data.polygons:
        poly.use_smooth = True

    marks_obj.parent = parent_obj
    return marks_obj


base_obj = create_bottle_base_object('BottleBase', segments=128)
base_obj.parent = bottle_root
marks_obj = create_3d_punt_marks('BottleBaseMarks', bottle_root)

# 2. Straight Matte-Burgundy Foil Capsule with Crisp Raised Lip Band & Soft Rolled Top Rim
z_cap_top = y_px_to_z(y_top)
z_cap_disc = z_cap_top - 0.00022
z_cap_bot = y_px_to_z(y_cap_bot)
r_cap_top = 125.0 * scale
r_cap_band = 135.5 * scale
r_cap_skirt_top = 126.0 * scale
r_cap_skirt_bot = max(131.0 * scale, r_glass_seam) + 0.00065

capsule_prof = [
    (0.0,              z_cap_disc),
    (r_cap_top * 0.75, z_cap_disc),
    (r_cap_top * 0.81, z_cap_top - 0.00004),
    (r_cap_top * 0.86, z_cap_top),
    (r_cap_top * 0.91, z_cap_top - 0.00008),
    (r_cap_top * 0.96, z_cap_top - 0.00038),
    (r_cap_top * 0.99, z_cap_top - 0.00095),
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
bsdf_b = mat_base.node_tree.nodes['Principled BSDF']
bsdf_b.inputs['Base Color'].default_value = (0.0022, 0.0040, 0.0018, 1.0)
bsdf_b.inputs['Metallic'].default_value = 0.0
bsdf_b.inputs['Roughness'].default_value = 0.045
bsdf_b.inputs['IOR'].default_value = 1.52
base_obj.data.materials.append(mat_base)
marks_obj.data.materials.append(mat_base)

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

# Real 3D embossed metallic-silver Land of Promise flag on top of the foil capsule
# Follows the official LoP_LOGOlockup flag proportions (344x232 = 1.483 aspect: canton + 4 upper
# stripes + 3 full-width lower stripes), with pillow-beveled raised foil relief and no breather dots.
def create_3d_foil_top_flag(name, parent_obj):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    flag_w = r_cap_top * 1.38
    flag_h = flag_w / 1.483
    relief_h = 0.00046
    z_embed = z_cap_disc - 0.00008

    def add_embossed_foil_rect(u0, u1, v0, v1, nu, nv, seed=0.0):
        """Build a smoothly pillow-beveled 3D embossed foil plate with subtle stamped organic undulation."""
        grid = []
        for iv in range(nv + 1):
            tv = iv / nv
            v_norm = v0 + tv * (v1 - v0)
            # Distance from top/bottom edge in [0, 1]
            ev = min(tv, 1.0 - tv) * 2.0
            row = []
            for iu in range(nu + 1):
                tu = iu / nu
                u_norm = u0 + tu * (u1 - u0)
                eu = min(tu, 1.0 - tu) * 2.0

                # Subtle organic foil-stamp edge waviness along the horizontal stripes
                wave_v = 0.0045 * math.sin(u_norm * 13.0 + seed) * (1.0 - 0.3 * abs(2.0 * tv - 1.0))
                x = u_norm * flag_w
                y = (v_norm + wave_v) * flag_h

                # Smooth pillow-bevel profile: crisp 45-deg foil shoulder rising to gently crowned top
                bevel_u = min(1.0, eu / 0.20)
                bevel_v = min(1.0, ev / 0.36)
                b_u = bevel_u * bevel_u * (3.0 - 2.0 * bevel_u)
                b_v = bevel_v * bevel_v * (3.0 - 2.0 * bevel_v)
                h_env = b_u * b_v

                # Subtle stamped-foil micro-undulation on the raised metallic top face
                micro = 0.000028 * math.sin(u_norm * 17.0 + seed) * math.cos(v_norm * 19.0 - seed)
                crown = 0.000045 * math.sin(math.pi * tu) * math.sin(math.pi * tv)
                z = z_embed + (relief_h + crown + micro) * (h_env ** 0.72)
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)

        for iv in range(nv):
            for iu in range(nu):
                v00 = grid[iv][iu]
                v10 = grid[iv][iu + 1]
                v11 = grid[iv + 1][iu + 1]
                v01 = grid[iv + 1][iu]
                bm.faces.new((v00, v10, v11, v01))

    # Canton (top-left in Blender +Y/-X so it reads right-side-up when tilted down from the front)
    add_embossed_foil_rect(-0.500, -0.025, 0.004, 0.500, nu=18, nv=16, seed=0.4)

    # 4 upper stripes cleanly spaced right of the canton (matches official logo & Christian's cap)
    upper_stripes = [
        (0.408, 0.500, 1.1),
        (0.274, 0.366, 2.2),
        (0.140, 0.232, 3.3),
        (0.004, 0.098, 4.4),
    ]
    for v0, v1, sd in upper_stripes:
        add_embossed_foil_rect(0.006, 0.500, v0, v1, nu=18, nv=6, seed=sd)

    # 3 full-width lower stripes
    lower_stripes = [
        (-0.162, -0.058, 5.5),
        (-0.326, -0.222, 6.6),
        (-0.500, -0.388, 7.7),
    ]
    for v0, v1, sd in lower_stripes:
        add_embossed_foil_rect(-0.500, 0.500, v0, v1, nu=28, nv=6, seed=sd)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = True

    obj.parent = parent_obj
    return obj


cap_mark = create_3d_foil_top_flag('FoilTopMark', bottle_root)
mat_mark = bpy.data.materials.new('FoilTopMarkMat')
mat_mark.use_nodes = True
bsdf_mk = mat_mark.node_tree.nodes['Principled BSDF']
bsdf_mk.inputs['Base Color'].default_value = (0.78, 0.79, 0.80, 1.0)
bsdf_mk.inputs['Metallic'].default_value = 0.84
bsdf_mk.inputs['Roughness'].default_value = 0.28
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
