"""
Rebuild the SSP subscribe house ads with the subscription prices printed on
them.

WHY THIS EXISTS: the house ads are flat PNG artwork. A price baked into a PNG
goes stale silently the moment a plan changes — which is exactly how the
masthead's copyright line sat on 2025 for two years. This script regenerates
the artwork from the original files, so when a price moves you edit PRICES
below and re-run instead of hand-editing an image.

KEEP PRICES IN SYNC with PLAN_DISPLAY in lib/stripe/plans.ts. That module is
the source of truth for the website and the printed masthead; this script
cannot import it (TypeScript), so the values are mirrored here.

Usage:
    python -I scripts/house-ads/build_house_ads.py <src_dir> <out_dir> <font.ttf>

<src_dir> holds the ORIGINAL full.png / half.png / quarter.png downloaded from
the Ad Database. Everything above each ad's blue panel is preserved pixel for
pixel; only the panel is rebuilt, and the QR code is re-used from the original.
"""

import os
import sys

from PIL import Image, ImageDraw, ImageFont

# ── Prices (mirror of PLAN_DISPLAY in lib/stripe/plans.ts) ────────────────
PRICES = {
    "annual": 100,     # print_annual  — Weekly delivery, one year
    "monthly": 10,     # print_monthly — Weekly delivery, monthly
    "all_access": 500, # all_access    — All-Access Pass
}

# ── Palette, sampled from the original artwork ───────────────────────────
PANEL = (198, 222, 242)
NAVY = (22, 48, 110)
INK = (22, 35, 63)
BLUE = (37, 99, 180)
RED = (200, 30, 30)
WHITE = (255, 255, 255)

# Measured geometry of the originals: panel rect and the QR's white tile.
SPECS = {
    "full": {
        "panel": (110, 1752, 1889, 2679),
        "qr": (1252, 1904, 1806, 2458),
        "pad": 74,
        "qr_side": "right",
        "sizes": {"head": 86, "body": 45, "url": 52, "price": 96, "sub": 41, "fine": 34, "cap": 30},
        "show_thanks": True,
    },
    "half": {
        "panel": (84, 872, 1916, 1339),
        "qr": (1506, 910, 1850, 1252),
        "pad": 50,
        "qr_side": "right",
        "sizes": {"head": 52, "body": 30, "url": 34, "price": 58, "sub": 28, "fine": 24, "cap": 22},
        "show_thanks": False,
    },
    "quarter": {
        "panel": (48, 712, 956, 1343),
        "qr": (368, 1002, 630, 1264),
        "pad": 34,
        "qr_side": "below",
        "sizes": {"head": 40, "body": 23, "url": 26, "price": 46, "sub": 22, "fine": 19, "cap": 18},
        "show_thanks": False,
    },
}


def font_for(path, size, weight):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def text_w(draw, s, f):
    b = draw.textbbox((0, 0), s, font=f)
    return b[2] - b[0]


def draw_block(draw, x, y, s, f, fill, max_w=None, leading=1.22, center_in=None):
    """Draw `s`, wrapping to max_w. Returns the y below the block."""
    words = s.split()
    lines, cur = [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if max_w and text_w(draw, t, f) > max_w and cur:
            lines.append(cur)
            cur = w
        else:
            cur = t
    if cur:
        lines.append(cur)
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * leading)
    for ln in lines:
        lx = x
        if center_in:
            lx = center_in[0] + (center_in[1] - center_in[0] - text_w(draw, ln, f)) // 2
        draw.text((lx, y), ln, font=f, fill=fill)
        y += lh
    return y


def dashed_round_rect(draw, box, radius, colour, width=5, dash=26, gap=18):
    x0, y0, x1, y1 = box
    r = radius
    for x in range(x0 + r, x1 - r, dash + gap):
        xe = min(x + dash, x1 - r)
        draw.line([(x, y0), (xe, y0)], fill=colour, width=width)
        draw.line([(x, y1), (xe, y1)], fill=colour, width=width)
    for y in range(y0 + r, y1 - r, dash + gap):
        ye = min(y + dash, y1 - r)
        draw.line([(x0, y), (x0, ye)], fill=colour, width=width)
        draw.line([(x1, y), (x1, ye)], fill=colour, width=width)
    d = 2 * r
    draw.arc([x0, y0, x0 + d, y0 + d], 180, 270, fill=colour, width=width)
    draw.arc([x1 - d, y0, x1, y0 + d], 270, 360, fill=colour, width=width)
    draw.arc([x0, y1 - d, x0 + d, y1], 90, 180, fill=colour, width=width)
    draw.arc([x1 - d, y1 - d, x1, y1], 0, 90, fill=colour, width=width)


def build(name, src_dir, out_dir, font_path):
    spec = SPECS[name]
    im = Image.open(os.path.join(src_dir, name + ".png")).convert("RGB")
    qr = im.crop(spec["qr"])

    px0, py0, px1, py1 = spec["panel"]
    d = ImageDraw.Draw(im)

    # Erase the old panel, redraw it empty.
    d.rectangle([px0 - 14, py0 - 14, px1 + 14, py1 + 14], fill=WHITE)
    radius = 30
    d.rounded_rectangle([px0, py0, px1, py1], radius=radius, fill=PANEL)
    dashed_round_rect(d, (px0, py0, px1, py1), radius, NAVY)

    s = spec["sizes"]
    f_head = font_for(font_path, s["head"], 800)
    f_body = font_for(font_path, s["body"], 500)
    f_url = font_for(font_path, s["url"], 700)
    f_price = font_for(font_path, s["price"], 800)
    f_sub = font_for(font_path, s["sub"], 600)
    f_fine = font_for(font_path, s["fine"], 500)
    f_cap = font_for(font_path, s["cap"], 700)

    pad = spec["pad"]
    yr, mo, aa = PRICES["annual"], PRICES["monthly"], PRICES["all_access"]

    if spec["qr_side"] == "right":
        qx0, qy0, qx1, qy1 = spec["qr"]
        col_x = px0 + pad
        col_w = qx0 - 50 - col_x
        y = py0 + pad
        y = draw_block(d, col_x, y, "DON'T MISS A WEEK", f_head, BLUE, col_w)
        y += int(s["body"] * 0.5)
        y = draw_block(d, col_x, y, "Become a reader today. Scan the QR code or visit:", f_body, INK, col_w)
        y += int(s["body"] * 0.25)
        y = draw_block(d, col_x, y, "southshorepress.com/subscribe", f_url, INK, col_w)
        y += int(s["price"] * 0.55)
        y = draw_block(d, col_x, y, "$%d A YEAR" % yr, f_price, NAVY, col_w)
        y += int(s["sub"] * 0.18)
        y = draw_block(d, col_x, y, "Print, digital & newsletter. Or $%d a month, cancel anytime." % mo,
                       f_sub, INK, col_w)
        y = draw_block(d, col_x, y, "All-Access, adding exclusive digital: $%d a year." % aa,
                       f_fine, INK, col_w)
        if spec["show_thanks"]:
            y += int(s["sub"] * 0.6)
            draw_block(d, col_x, y, "We sincerely appreciate your support!", f_sub, RED, col_w)
        # QR back in place, with its caption
        im.paste(qr, (qx0, qy0))
        cap = "SCAN TO SUBSCRIBE"
        d.text((qx0 + (qx1 - qx0 - text_w(d, cap, f_cap)) // 2, qy1 + 16), cap, font=f_cap, fill=NAVY)
    else:
        qx0, qy0, qx1, qy1 = spec["qr"]
        span = (px0 + pad, px1 - pad)
        inner_w = span[1] - span[0]
        y = py0 + pad
        y = draw_block(d, span[0], y, "DON'T MISS A WEEK", f_head, BLUE, inner_w, center_in=span)
        y += int(s["body"] * 0.3)
        y = draw_block(d, span[0], y, "southshorepress.com/subscribe", f_url, INK, inner_w, center_in=span)
        y += int(s["price"] * 0.35)
        y = draw_block(d, span[0], y, "$%d A YEAR" % yr, f_price, NAVY, inner_w, center_in=span)
        y = draw_block(d, span[0], y, "or $%d a month, cancel anytime" % mo, f_sub, INK, inner_w, center_in=span)
        y = draw_block(d, span[0], y, "All-Access $%d a year" % aa, f_fine, INK, inner_w, center_in=span)
        qy = max(y + 18, qy0)
        qx = px0 + (px1 - px0 - (qx1 - qx0)) // 2
        im.paste(qr, (qx, qy))
        cap = "SCAN TO SUBSCRIBE"
        d.text((px0 + (px1 - px0 - text_w(d, cap, f_cap)) // 2, qy + (qy1 - qy0) + 12),
               cap, font=f_cap, fill=NAVY)

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "SSP %s page.png" % name)
    im.save(out)
    print("wrote %s  %s" % (out, im.size))


if __name__ == "__main__":
    src, out, font = sys.argv[1], sys.argv[2], sys.argv[3]
    for n in ("full", "half", "quarter"):
        build(n, src, out, font)
