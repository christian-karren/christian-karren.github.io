#!/usr/bin/env bash
set -euo pipefail

# Reusable Blender Cycles turntable renderer for Land of Promise wine bottles.
# Usage:
#   ./tools/wine-render/render.sh <out_dir> [front_label.png] [back_label.png] [capsule_hex] [frames] [samples]
#
# Example (2023 Deo Favente):
#   ./tools/wine-render/render.sh future-scroll/assets/deo-favente-2023 /tmp/lop/front_label.png /tmp/lop/back_label.png 6a2830 60 48

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${1:?Usage: render.sh <out_dir> [front_label.png] [back_label.png] [capsule_hex] [frames] [samples]}"
FRONT_LABEL="${2:-/tmp/lop/front_label.png}"
BACK_LABEL="${3:-/tmp/lop/back_label.png}"
CAPSULE_HEX="${4:-70242c}"
FRAMES="${5:-60}"
SAMPLES="${6:-48}"
PAPER_NORMAL="${PAPER_NORMAL:-$SCRIPT_DIR/paper_normal.png}"
ROOM_ENV="${ROOM_ENV:-/tmp/lop/room_env.png}"

TMP_PNG="$(mktemp -d /tmp/wine-render-XXXXXX)"
trap 'rm -rf "$TMP_PNG"' EXIT

if [[ ! -f "$ROOM_ENV" ]]; then
  /usr/bin/python3 "$SCRIPT_DIR/build_room_hdri.py" "$ROOM_ENV"
fi

# Split across 3 parallel Blender workers
W1=$(( FRAMES / 3 ))
W2=$(( (FRAMES * 2) / 3 ))

blender -b -t 3 --python "$SCRIPT_DIR/render_bottle.py" -- \
  --mode turntable --frames "$FRAMES" --start-frame 0 --end-frame "$W1" \
  --samples "$SAMPLES" --res-x 540 --res-y 854 \
  --front-label "$FRONT_LABEL" --back-label "$BACK_LABEL" \
  --paper-normal "$PAPER_NORMAL" --room-env "$ROOM_ENV" \
  --capsule-hex "$CAPSULE_HEX" --out "$TMP_PNG" &

blender -b -t 3 --python "$SCRIPT_DIR/render_bottle.py" -- \
  --mode turntable --frames "$FRAMES" --start-frame "$W1" --end-frame "$W2" \
  --samples "$SAMPLES" --res-x 540 --res-y 854 \
  --front-label "$FRONT_LABEL" --back-label "$BACK_LABEL" \
  --paper-normal "$PAPER_NORMAL" --room-env "$ROOM_ENV" \
  --capsule-hex "$CAPSULE_HEX" --out "$TMP_PNG" &

blender -b -t 3 --python "$SCRIPT_DIR/render_bottle.py" -- \
  --mode turntable --frames "$FRAMES" --start-frame "$W2" --end-frame "$FRAMES" \
  --samples "$SAMPLES" --res-x 540 --res-y 854 \
  --front-label "$FRONT_LABEL" --back-label "$BACK_LABEL" \
  --paper-normal "$PAPER_NORMAL" --room-env "$ROOM_ENV" \
  --capsule-hex "$CAPSULE_HEX" --out "$TMP_PNG" &

wait

mkdir -p "$OUT_DIR"
/usr/bin/python3 - "$TMP_PNG" "$OUT_DIR" "$FRAMES" <<'PY'
import os, sys
from PIL import Image
src, dst, count = sys.argv[1], sys.argv[2], int(sys.argv[3])
total = 0
for i in range(count):
    im = Image.open(os.path.join(src, f'frame_{i:03d}.png')).convert('RGBA')
    out_path = os.path.join(dst, f'frame_{i:03d}.webp')
    im.save(out_path, 'WEBP', quality=88, method=6)
    total += os.path.getsize(out_path)
print(f'Encoded {count} WebP frames into {dst} ({total / 1024:.1f} KB total)')
PY
