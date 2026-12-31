import os
import sys
import math
import numpy as np
from PIL import Image, ImageFilter

W, H = 2048, 1024

# Truly organic, soft, uneven tasting/living room panorama (ZERO geometric shapes, ZERO circles, ZERO hard vertical bars):
# Built from smooth continuous spherical harmonics + soft feathered daylight window washes + organic fBm room variation
u = np.linspace(0.0, 1.0, W, endpoint=False)[None, :]  # azimuth 0..1
v = np.linspace(0.0, 1.0, H)[:, None]                  # elevation 0 (zenith) .. 1 (nadir)
az = u * 2.0 * math.pi

# 1. Smooth base room vertical profile (warm ceiling -> plaster wall -> shadowed room horizon -> dark walnut table)
arr = np.zeros((H, W, 3), dtype=np.float32)
stops = [
    (0.00, 138, 132, 122),
    (0.22, 118, 112, 102),
    (0.42,  82,  75,  66),
    (0.54,  32,  25,  20),
    (0.70,  22,  17,  14),
    (0.86,  28,  22,  17),
    (1.00,  14,  11,   9),
]
for i in range(len(stops) - 1):
    y0, r0, g0, b0 = stops[i]
    y1, r1, g1, b1 = stops[i + 1]
    mask = (v >= y0) & (v <= y1)
    t = np.clip((v - y0) / max(1e-6, (y1 - y0)), 0.0, 1.0)
    # Smoothstep interpolation so there are zero hard horizontal bands
    ts = t * t * (3.0 - 2.0 * t)
    arr[:, :, 0] = np.where(mask, r0 + (r1 - r0) * ts, arr[:, :, 0])
    arr[:, :, 1] = np.where(mask, g0 + (g1 - g0) * ts, arr[:, :, 1])
    arr[:, :, 2] = np.where(mask, b0 + (b1 - b0) * ts, arr[:, :, 2])

# 2. Multi-octave smooth organic room modulation (tileable seamlessly across azimuth 0..2pi)
rng = np.random.default_rng(123)
def tileable_fbm(octaves=5):
    acc = np.zeros((H, W), dtype=np.float32)
    amp = 0.5
    for k in range(octaves):
        freq_u = 2 ** (k + 1)
        freq_v = 2 ** (k + 1)
        phase_u = rng.uniform(0, 2 * math.pi, size=3)
        phase_v = rng.uniform(0, 2 * math.pi, size=3)
        layer = (
            np.sin(freq_u * az + phase_u[0]) * np.cos(freq_v * math.pi * v + phase_v[0])
            + 0.6 * np.cos((freq_u + 1) * az + phase_u[1]) * np.sin((freq_v + 1) * math.pi * v + phase_v[1])
            + 0.4 * np.sin((freq_u * 2 - 1) * az + phase_u[2]) * np.cos((freq_v * 2) * math.pi * v + phase_v[2])
        )
        acc += amp * layer
        amp *= 0.52
    return acc / (np.std(acc) + 1e-6)

fbm = tileable_fbm(5)
arr *= np.clip(0.88 + 0.16 * fbm, 0.50, 1.30)[:, :, None]

# 3. Broad, soft, uneven natural daylight washes (Gaussian-feathered in both azimuth & elevation — NO abrupt edges!)
def add_soft_wash(center_u, center_v, sig_u, sig_v, rgb, strength, mod_scale=0.35):
    # Circular azimuth distance
    du = np.abs(u - center_u)
    du = np.minimum(du, 1.0 - du)
    dv = v - center_v
    g = np.exp(-0.5 * ((du / sig_u) ** 2 + (dv / sig_v) ** 2))
    # Modulate with organic fBm so the reflection is naturally uneven like daylight through curtains/trees
    uneven = np.clip(1.0 + mod_scale * fbm, 0.35, 1.45)
    w = g * uneven * strength
    for c in range(3):
        arr[:, :, c] = arr[:, :, c] * (1.0 - np.clip(w * 0.6, 0.0, 0.85)) + rgb[c] * w

# Right-front broad daylight window wash (catches right shoulder & neck edge naturally, feathers softly down past horizon)
add_soft_wash(0.68, 0.36, 0.095, 0.24, (255, 252, 246), strength=0.92, mod_scale=0.32)
add_soft_wash(0.76, 0.44, 0.070, 0.22, (240, 236, 228), strength=0.58, mod_scale=0.38)

# Left-front softer window / wall bounce (catches left outer edge & shoulder cleanly)
add_soft_wash(0.20, 0.38, 0.085, 0.23, (238, 234, 226), strength=0.72, mod_scale=0.34)
add_soft_wash(0.11, 0.48, 0.065, 0.20, (215, 210, 200), strength=0.45, mod_scale=0.30)

# Gentle opposite-room bounce behind camera (soft grazing rim separation for 360° spin)
add_soft_wash(0.45, 0.34, 0.11, 0.20, (195, 188, 178), strength=0.35, mod_scale=0.28)
add_soft_wash(0.91, 0.40, 0.09, 0.22, (210, 204, 194), strength=0.42, mod_scale=0.30)

# Smooth subtle horizontal table-horizon sheen (continuous across azimuth, ZERO ovals/blobs!)
table_band = np.exp(-0.5 * ((v - 0.68) / 0.11) ** 2) * np.clip(0.55 + 0.35 * np.sin(az - 0.8) + 0.18 * fbm, 0.15, 1.0)
arr[:, :, 0] += table_band * 36.0
arr[:, :, 1] += table_band * 30.0
arr[:, :, 2] += table_band * 24.0

out_path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/lop/room_env.png'
os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')
img = img.filter(ImageFilter.GaussianBlur(radius=6.0))
img.save(out_path, optimize=True)
print(f'Saved organic soft room panorama {out_path} (2048x1024)')
