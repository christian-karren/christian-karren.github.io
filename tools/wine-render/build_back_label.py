"""Generate the 2023 Deo Favente back label matching Christian's real bottle photos.

Layout, paper tone, typography, burgundy wordmark/URL, small-caps left-aligned tribute,
and condensed justified Government Warning block match the real Land of Promise back label,
using 2023 Deo Favente's published name, vintage, and tribute wording (alcohol % omitted).
"""

import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
LOGO_PATH = os.path.join(REPO_ROOT, 'wine', 'assets', 'lop-logo-lockup.webp')
if not os.path.exists(LOGO_PATH):
    LOGO_PATH = '/home/ubuntu/attachments/eb51bf22-b444-4332-899b-aa64961c525f/LoP_LOGOlockup_transparent+2.png.webp'
OUT_PATH = os.path.join(os.path.dirname(__file__), 'back_label_2023.png')

# Aspect ratio matches the 144 deg cylindrical BackLabel mesh (99.6 mm x 90.3 mm = 1.103)
BW, BH = 1600, 1450

F_SERIF_REG = '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf'
F_SERIF_BOLD = '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf'
F_SERIF_ITAL = '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf'
F_NARROW_REG = '/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Regular.ttf'
F_NARROW_BOLD = '/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Bold.ttf'


def make_warm_cotton_paper(w, h):
    """Create warm ivory cotton-laid paper matching the approved FrontLabel texture."""
    rng = np.random.default_rng(202307)
    base = np.zeros((h, w, 3), dtype=np.float32)
    base[:, :, 0] = 253.0
    base[:, :, 1] = 244.0
    base[:, :, 2] = 224.0

    # Gentle horizontal laid-cotton fiber variation + fine isotropic cotton micro-grain
    low = rng.normal(0.0, 1.0, (h // 4, w // 12)).astype(np.float32)
    low_img = Image.fromarray(np.clip(low * 36 + 128, 0, 255).astype(np.uint8), 'L')
    low_up = np.array(
        low_img.resize((w, h), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(radius=1.2)),
        dtype=np.float32,
    )
    low_n = (low_up - 128.0) / 36.0

    fine = rng.normal(0.0, 1.0, (h // 2, w // 2)).astype(np.float32)
    fine_img = Image.fromarray(np.clip(fine * 36 + 128, 0, 255).astype(np.uint8), 'L')
    fine_up = np.array(fine_img.resize((w, h), Image.Resampling.BICUBIC), dtype=np.float32)
    fine_n = (fine_up - 128.0) / 36.0

    # Subtle horizontal deckle/laid cotton ribs matching real uncoated wine label stock
    y_idx = np.arange(h, dtype=np.float32)[:, None]
    laid = 0.55 * np.sin(y_idx * 0.42) + 0.35 * np.sin(y_idx * 0.91 + 1.3)

    grain = low_n * 2.2 + fine_n * 1.45 + laid * 0.75
    base[:, :, 0] += grain * 1.00
    base[:, :, 1] += grain * 0.96
    base[:, :, 2] += grain * 0.88
    return np.clip(base, 0, 255).astype(np.uint8)


def paste_real_wordmark(canvas_img, center_y, target_w):
    """Composite the authentic 'LAND of PROMISE' lockup from the official logo file."""
    logo = Image.open(LOGO_PATH).convert('RGBA')
    arr = np.array(logo, dtype=np.float32)
    # Wordmark band in 950x480 lockup: y=325..402
    band = arr[325:405, :, :]
    alpha = band[:, :, 3]
    ys, xs = np.where(alpha > 20)
    crop = band[ys.min():ys.max() + 1, xs.min():xs.max() + 1, :].copy()

    # Keep the official burgundy letters (LAND / PROMISE) rich deep wine-burgundy
    # and the italic 'of' neutral warm silver-gray, preserving the subtle horizontal line detail.
    r, g, b, a = crop[:, :, 0], crop[:, :, 1], crop[:, :, 2], crop[:, :, 3]
    redness = r - np.maximum(g, b)
    is_red = np.clip((redness - 18.0) / 45.0, 0.0, 1.0)
    lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0

    # Target burgundy: rich wine red (~134, 30, 44) with darker line texture (~92, 20, 30)
    burg_r = 88.0 + 52.0 * np.clip(lum * 1.6, 0.0, 1.0)
    burg_g = 22.0 + 16.0 * np.clip(lum * 1.6, 0.0, 1.0)
    burg_b = 32.0 + 18.0 * np.clip(lum * 1.6, 0.0, 1.0)

    # Target neutral warm gray for italic 'of' and thin letter outlines (~102, 97, 92)
    gray_r = 104.0 + 24.0 * lum
    gray_g = 99.0 + 22.0 * lum
    gray_b = 94.0 + 20.0 * lum

    out_rgba = np.zeros_like(crop)
    out_rgba[:, :, 0] = is_red * burg_r + (1.0 - is_red) * gray_r
    out_rgba[:, :, 1] = is_red * burg_g + (1.0 - is_red) * gray_g
    out_rgba[:, :, 2] = is_red * burg_b + (1.0 - is_red) * gray_b
    out_rgba[:, :, 3] = np.clip(a * 1.08, 0, 255)

    wm_pil = Image.fromarray(out_rgba.astype(np.uint8), 'RGBA')
    th = int(round(target_w * wm_pil.height / wm_pil.width))
    wm_pil = wm_pil.resize((target_w, th), Image.Resampling.LANCZOS)
    x0 = (canvas_img.width - target_w) // 2
    y0 = int(round(center_y - th / 2))
    canvas_img.paste(wm_pil, (x0, y0), wm_pil)


def text_advance(draw, ch, font):
    bbox = draw.textbbox((0, 0), ch, font=font)
    return bbox[2] - bbox[0]


def draw_tracked_centered(draw, y, text, font, fill, tracking=4, width=BW):
    advs = [draw.textlength(ch, font=font) for ch in text]
    total = sum(advs) + tracking * max(0, len(text) - 1)
    x = (width - total) * 0.5
    for ch, adv in zip(text, advs):
        draw.text((x, y), ch, font=font, fill=fill)
        x += adv + tracking


def draw_vintage_subtitle(draw, y, vintage, rest, font_main, font_num, fill, tracking=3.5, width=BW):
    """Draw '2023 SONOMA COAST PINOT NOIR' with subtly smaller vintage digits like the real label."""
    parts = [(ch, font_num if ch.isdigit() else font_main) for ch in (vintage + ' ' + rest)]
    advs = [draw.textlength(ch, font=f) for ch, f in parts]
    total = sum(advs) + tracking * max(0, len(parts) - 1)
    x = (width - total) * 0.5
    main_ascent = font_main.getmetrics()[0]
    num_ascent = font_num.getmetrics()[0]
    num_y_off = (main_ascent - num_ascent) * 0.85
    for (ch, f), adv in zip(parts, advs):
        yy = y + (num_y_off if f is font_num else 0.0)
        draw.text((x, yy), ch, font=f, fill=fill)
        x += adv + tracking


def measure_small_caps(draw, text, font_cap, font_sc, tracking=1.6):
    total = 0.0
    for i, ch in enumerate(text):
        is_lower = ch.islower()
        glyph = ch.upper() if is_lower else ch
        f = font_sc if is_lower else font_cap
        total += draw.textlength(glyph, font=f)
        if i < len(text) - 1:
            total += tracking
    return total


def draw_small_caps(draw, x, y, text, font_cap, font_sc, fill, tracking=1.6):
    cap_ascent = font_cap.getmetrics()[0]
    sc_ascent = font_sc.getmetrics()[0]
    sc_y_off = cap_ascent - sc_ascent
    cx = float(x)
    for i, ch in enumerate(text):
        is_lower = ch.islower()
        glyph = ch.upper() if is_lower else ch
        f = font_sc if is_lower else font_cap
        yy = y + (sc_y_off if is_lower else 0.0)
        draw.text((cx, yy), glyph, font=f, fill=fill)
        cx += draw.textlength(glyph, font=f)
        if i < len(text) - 1:
            cx += tracking


def wrap_small_caps(draw, text, font_cap, font_sc, max_w, tracking=1.6):
    words = text.split()
    lines, cur = [], []
    for w in words:
        cand = ' '.join(cur + [w])
        if measure_small_caps(draw, cand, font_cap, font_sc, tracking) <= max_w or not cur:
            cur.append(w)
        else:
            lines.append(' '.join(cur))
            cur = [w]
    if cur:
        lines.append(' '.join(cur))
    return lines


def draw_justified_warning(draw, x0, y0, max_w, line_h, font_bold, font_reg, fill_bold, fill_reg):
    """Draw the US TTB Government Warning in condensed justified sans-serif matching Image 2."""
    prefix = 'GOVERNMENT WARNING:'
    body = (
        '(1) ACCORDING TO THE SURGEON GENERAL, WOMEN SHOULD NOT DRINK '
        'ALCOHOLIC BEVERAGES DURING PREGNANCY BECAUSE OF THE RISK OF BIRTH DEFECTS. '
        '(2) CONSUMPTION OF ALCOHOLIC BEVERAGES IMPAIRS YOUR ABILITY TO DRIVE A CAR OR '
        'OPERATE MACHINERY, AND MAY CAUSE HEALTH PROBLEMS.'
    )
    tokens = [('GOVERNMENT', True), ('WARNING:', True)] + [(w, False) for w in body.split()]

    # Greedy line wrap
    space_w = draw.textlength(' ', font=font_reg)
    lines = []
    cur = []
    cur_w = 0.0
    for word, is_b in tokens:
        f = font_bold if is_b else font_reg
        ww = draw.textlength(word, font=f)
        add_w = ww if not cur else (space_w + ww)
        if cur and cur_w + add_w > max_w:
            lines.append(cur)
            cur = [(word, is_b, ww)]
            cur_w = ww
        else:
            cur.append((word, is_b, ww))
            cur_w += add_w
    if cur:
        lines.append(cur)

    y = float(y0)
    for idx, line in enumerate(lines):
        is_last = idx == len(lines) - 1
        words_w = sum(item[2] for item in line)
        gaps = max(1, len(line) - 1)
        if is_last or len(line) == 1:
            gap_w = space_w * 1.05
        else:
            gap_w = (max_w - words_w) / gaps
        cx = float(x0)
        for word, is_b, ww in line:
            f = font_bold if is_b else font_reg
            col = fill_bold if is_b else fill_reg
            draw.text((cx, y), word, font=f, fill=col)
            cx += ww + gap_w
        y += line_h
    return y


def main():
    img = Image.fromarray(make_warm_cotton_paper(BW, BH), 'RGB')
    draw = ImageDraw.Draw(img)

    ink_charcoal = (38, 35, 33)
    ink_mid_gray = (56, 52, 48)
    ink_soft_gray = (66, 61, 57)
    ink_burgundy = (118, 22, 36)
    ink_legal_bold = (34, 31, 29)
    ink_legal = (46, 43, 40)

    # 1. Official burgundy 'LAND of PROMISE' wordmark at top
    paste_real_wordmark(img, center_y=142, target_w=980)

    # 2. Vintage, appellation, vineyard (centered warm gray serif)
    font_sub1 = ImageFont.truetype(F_SERIF_REG, 42)
    font_sub1_num = ImageFont.truetype(F_SERIF_REG, 36)
    font_sub2 = ImageFont.truetype(F_SERIF_REG, 32)
    draw_vintage_subtitle(draw, 222, '2023', 'SONOMA COAST PINOT NOIR', font_sub1, font_sub1_num, ink_mid_gray, tracking=3.5)
    draw_tracked_centered(draw, 278, 'TERRA DE PROMISSIO VINEYARD', font_sub2, ink_soft_gray, tracking=4.5)

    # 3. Cuvée name: DEO FAVENTE (wide-tracked serif)
    font_cuvee = ImageFont.truetype(F_SERIF_BOLD, 39)
    draw_tracked_centered(draw, 356, 'DEO FAVENTE', font_cuvee, ink_charcoal, tracking=9.5)

    # 4. Left-aligned small-caps tribute paragraphs (exact published Deo Favente text)
    margin_x = 96
    max_text_w = BW - margin_x * 2
    font_cap = ImageFont.truetype(F_SERIF_REG, 45)
    font_sc = ImageFont.truetype(F_SERIF_REG, 35)

    tribute_paras = [
        'Translated from Latin, Deo Favente means “With God’s Favor” and was originally proposed by the Founding Fathers of our great country for the Seal of the United States of America.',
        'This wine from our vineyard, Terra de Promissio, is our tribute to the Almighty God, His guidance and providence, which our family witnessed on our journey to the Land of Promise.',
    ]

    ty = 442
    line_step = 58
    for p_idx, para in enumerate(tribute_paras):
        lines = wrap_small_caps(draw, para, font_cap, font_sc, max_text_w, tracking=1.6)
        for line in lines:
            draw_small_caps(draw, margin_x, ty, line, font_cap, font_sc, ink_charcoal, tracking=1.6)
            ty += line_step
        if p_idx < len(tribute_paras) - 1:
            ty += 38

    # 5. Burgundy website URL + Sonoma County origin (centered)
    font_url = ImageFont.truetype(F_SERIF_BOLD, 44)
    font_county = ImageFont.truetype(F_SERIF_REG, 35)
    draw_tracked_centered(draw, 956, 'landofpromisewine.com', font_url, ink_burgundy, tracking=3.0)
    draw_tracked_centered(draw, 1018, 'SONOMA COUNTY, USA', font_county, ink_mid_gray, tracking=5.5)

    # 6. Condensed legal / Government Warning block (matches real back label; alcohol % omitted)
    font_vol = ImageFont.truetype(F_NARROW_BOLD, 37)
    font_warn_b = ImageFont.truetype(F_NARROW_BOLD, 36)
    font_warn = ImageFont.truetype(F_NARROW_REG, 36)
    font_foot = ImageFont.truetype(F_NARROW_REG, 33)
    font_foot_b = ImageFont.truetype(F_NARROW_BOLD, 34)

    vol_text = '750ML'
    vol_w = draw.textlength(vol_text, font=font_vol)
    draw.text((BW - margin_x - vol_w, 1104), vol_text, font=font_vol, fill=ink_legal_bold)

    warn_end_y = draw_justified_warning(
        draw,
        margin_x,
        1152,
        max_text_w,
        42,
        font_warn_b,
        font_warn,
        ink_legal_bold,
        ink_legal,
    )

    foot_y = max(1338, int(round(warn_end_y + 10)))
    draw.text((margin_x, foot_y), 'PRODUCED AND BOTTLED BY LAND OF PROMISE, SANTA ROSA, CALIFORNIA', font=font_foot, fill=ink_legal)
    sulf = 'CONTAINS SULFITES'
    sw = draw.textlength(sulf, font=font_foot_b)
    draw.text((BW - margin_x - sw, foot_y), sulf, font=font_foot_b, fill=ink_legal_bold)

    img.save(OUT_PATH, optimize=True)
    print(f'Saved {OUT_PATH}: {img.size} ({os.path.getsize(OUT_PATH)} bytes)')


if __name__ == '__main__':
    main()
