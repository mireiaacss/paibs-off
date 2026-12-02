"""
Photo quality gate (OpenCV), run before OCR so unreadable photos are rejected
with a concrete retake instruction instead of producing silent misses.

Checks (computed on a copy resized to 1000 px on the long side, so thresholds
do not depend on the camera resolution):
  * resolution   - the original must be at least 480 px on the short side
  * sharpness    - variance of the Laplacian (blur detector)
  * contrast     - dynamic range between the 1st and 99th grey-level percentiles
                   (RMS contrast is misleading for sparse dark text on light paper)
  * exposure     - mean brightness and share of pixels clipped in all channels (glare)
"""
from __future__ import annotations

import cv2
import numpy as np

MIN_SHORT_SIDE = 480
MIN_SHARPNESS = 90.0
MIN_CONTRAST = 60.0
BRIGHTNESS_RANGE = (45.0, 235.0)
MAX_GLARE = 0.20


def decode(image_bytes: bytes) -> np.ndarray | None:
    if not image_bytes:
        return None
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img


def assess(image_bytes: bytes) -> dict:
    img = decode(image_bytes)
    if img is None:
        return {"ok": False, "metrics": {}, "issues": [{"code": "unreadable",
                "message": "The file is not an image we can open. Take a JPEG or PNG photo."}],
                "advice": "Retake the photo."}
    h, w = img.shape[:2]
    grey = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    scale = 1000.0 / max(h, w)
    small = cv2.resize(grey, (max(1, int(w * scale)), max(1, int(h * scale))),
                       interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    sharpness = float(cv2.Laplacian(small, cv2.CV_64F).var())
    p1, p99 = np.percentile(small, [1, 99])
    contrast = float(p99 - p1)
    rms = float(small.std())
    brightness = float(small.mean())
    # Glare = clipped highlights in every channel (specular reflection), not merely white paper
    colour_small = cv2.resize(img, (small.shape[1], small.shape[0]), interpolation=cv2.INTER_AREA)
    glare = float((colour_small.min(axis=2) >= 254).mean())

    issues = []
    if min(h, w) < MIN_SHORT_SIDE:
        issues.append({"code": "low_resolution",
                       "message": f"Image is {w}x{h}px. Move closer so the ingredient text fills the frame."})
    if sharpness < MIN_SHARPNESS:
        issues.append({"code": "blurry",
                       "message": "The photo is blurry. Hold the phone steady and tap to focus on the text."})
    if contrast < MIN_CONTRAST:
        issues.append({"code": "low_contrast",
                       "message": "Text and background are too similar. Use more light or flatten the packet."})
    if brightness < BRIGHTNESS_RANGE[0]:
        issues.append({"code": "too_dark", "message": "The photo is too dark. Move to better light."})
    elif brightness > BRIGHTNESS_RANGE[1]:
        issues.append({"code": "overexposed", "message": "The photo is washed out. Avoid direct light on the pack."})
    if glare > MAX_GLARE:
        issues.append({"code": "glare", "message": "Glare is hiding part of the label. Tilt the packet away from the light."})

    return {
        "ok": not issues,
        "metrics": {"width": w, "height": h, "sharpness": round(sharpness, 1), "contrast": round(contrast, 1), "rms_contrast": round(rms, 1),
                    "brightness": round(brightness, 1), "glare_ratio": round(glare, 4)},
        "thresholds": {"min_short_side": MIN_SHORT_SIDE, "min_sharpness": MIN_SHARPNESS,
                       "min_contrast": MIN_CONTRAST, "brightness_range": list(BRIGHTNESS_RANGE), "max_glare": MAX_GLARE},
        "issues": issues,
        "advice": "Photo is clear enough to read." if not issues else "Retake the photo: " + issues[0]["message"],
    }
