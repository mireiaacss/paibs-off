"""Render benchmark ingredient text as a synthetic, slightly degraded label photo for the OCR path."""
from __future__ import annotations

import io
import random
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = ["/System/Library/Fonts/Supplemental/Arial.ttf", "/Library/Fonts/Arial.ttf",
         "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf"]


def _font(size: int):
    for f in FONTS:
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return ImageFont.load_default(size=size)


def _perspective_coeffs(src, dst):
    """Coefficients for PIL's PERSPECTIVE transform mapping output points `src` to input points `dst`."""
    import numpy as np
    a = []
    for (x, y), (u, v) in zip(src, dst):
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    b = [c for pt in dst for c in pt]
    return np.linalg.solve(np.array(a, dtype=float), np.array(b, dtype=float)).tolist()


def render_label(text: str, lang: str, seed: int, degrade: str = "mild") -> bytes:
    rnd = random.Random(seed)
    header = "INGREDIENTES:" if lang == "es" else "INGREDIENTS:"
    body = textwrap.wrap(text, width=44)
    font, hfont = _font(34), _font(38)
    # A label panel on a coloured packet, framed like a phone photo (1400 px wide, >= 900 px tall)
    w, h = 1400, max(900, 360 + 50 * len(body) + 120)
    packet = (rnd.randint(60, 200), rnd.randint(60, 180), rnd.randint(40, 160))
    paper = (rnd.randint(238, 252), rnd.randint(236, 250), rnd.randint(228, 244))
    img = Image.new("RGB", (w, h), packet)
    d = ImageDraw.Draw(img)
    d.rectangle([110, 120, w - 110, h - 120], fill=paper)
    ox, y0 = 160, 170
    d.text((ox, y0), header, fill=(20, 20, 20), font=hfont)
    y = y0 + 70
    for line in body:
        d.text((ox, y), line, fill=(25, 25, 25), font=font)
        y += 50
    d.text((ox, y + 30), "Consumir preferentemente antes de: 12/2027" if lang == "es" else "Best before: 12/2027",
           fill=(90, 90, 90), font=_font(26))
    if degrade == "mild":
        img = img.rotate(rnd.uniform(-1.5, 1.5), resample=Image.BICUBIC, expand=False, fillcolor=packet)
        img = img.filter(ImageFilter.GaussianBlur(rnd.uniform(0.3, 0.9)))
    elif degrade == "hard":
        # Handheld shot from further away: more tilt, downsampled text, soft focus, heavy compression
        img = img.rotate(rnd.uniform(-4, 4), resample=Image.BICUBIC, expand=False, fillcolor=packet)
        small = img.resize((int(w * 0.48), int(h * 0.48)), Image.BILINEAR)
        img = small.resize((w, h), Image.BILINEAR).filter(ImageFilter.GaussianBlur(rnd.uniform(0.9, 1.4)))
    elif degrade == "perspective":
        # Shot at an angle: the label panel becomes a trapezoid and is rotated, otherwise sharp
        j = lambda: rnd.uniform(0.04, 0.10)
        src = [(0, 0), (w, 0), (w, h), (0, h)]
        dst = [(w * j(), h * j()), (w * (1 - j()), h * j() * 0.3), (w * (1 - j() * 0.3), h * (1 - j())), (w * j() * 0.3, h)]
        img = img.transform((w, h), Image.PERSPECTIVE, _perspective_coeffs(dst, src), Image.BICUBIC, fillcolor=packet)
        img = img.rotate(rnd.uniform(-7, 7), resample=Image.BICUBIC, expand=False, fillcolor=packet)
        img = img.filter(ImageFilter.GaussianBlur(rnd.uniform(0.3, 0.7)))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=rnd.randint(70, 88) if degrade != "hard" else rnd.randint(35, 50))
    return buf.getvalue()
