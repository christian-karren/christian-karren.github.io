import os
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 2048, 1024

# Restores #2 (First Blender)'s exact dark glossy room look — near-black glossy Burgundy glass
# with clean natural vertical daylight window reflections on the right & soft edge catch on the left,
# WITHOUT #2's dark round neck blob and WITHOUT the two floating ovals near the base!
u = np.linspace(0.0, 1.0, W, endpoint=False)[None, :]
v = np.linspace(0.0, 1.0, H, endpoint=False)[:, None]

# Very dark interior room base (near-black so glossy glass stays deep dark obsidian like #2!)
arr = np.zeros((H, W, 3), dtype=np.float32)
base = 6.0 + 7.0 * np.exp(-0.5 * ((v - 0.48) / 0.28) ** 2)
arr[:, :, 0] = base * 1.04
arr[:, :, 1] = base * 0.99
arr[:, :, 2] = base * 0.94

# Subtle warm dark wood table band well below horizon (smooth continuous band — ZERO ovals!)
table = np.exp(-0.5 * ((v - 0.80) / 0.09) ** 2)
arr[:, :, 0] += table * 14.0
arr[:, :, 1] += table * 8.5
arr[:, :, 2] += table * 4.5


def add_pane(u0, v0, su, sv, rgb, strength=1.0, p=2.4):
    du = np.minimum(np.abs(u - u0), 1.0 - np.abs(u - u0))
    dv = np.abs(v - v0)
    mask = np.exp(-0.5 * ((du / su) ** p + (dv / sv) ** p)) * strength
    for c in range(3):
        arr[:, :, c] += mask * rgb[c]


# 1. Right-front tall soft-feathered daylight window (gives #2's signature vertical glossy shoulder reflection
# with soft natural taper at top & bottom — NO abrupt cutoff, NO dark neck blob!)
add_pane(0.67, 0.38, 0.036, 0.24, (195, 191, 184), strength=0.82, p=2.2)
add_pane(0.73, 0.42, 0.022, 0.21, (145, 141, 135), strength=0.55, p=2.0)
# Crisp subtle bright window edge highlight on right outer shoulder
add_pane(0.79, 0.40, 0.012, 0.18, (235, 230, 220), strength=0.68, p=2.2)

# 2. Left-front subtle outer-edge room catch (defines left black glass silhouette cleanly like #2!)
add_pane(0.20, 0.42, 0.022, 0.22, (130, 126, 120), strength=0.58, p=2.0)
add_pane(0.13, 0.45, 0.012, 0.18, (185, 180, 172), strength=0.45, p=2.2)

# 3. Gentle opposite-room panes for smooth 360° turntable spin
add_pane(0.45, 0.40, 0.030, 0.22, (115, 111, 106), strength=0.45, p=2.0)
add_pane(0.92, 0.42, 0.024, 0.20, (120, 116, 110), strength=0.45, p=2.0)

out_path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/lop/room_env.png'
os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')
img = img.filter(ImageFilter.GaussianBlur(radius=2.8))
img.save(out_path, optimize=True)
print(f'Saved #2-matched dark glossy room panorama {out_path} (2048x1024)')
