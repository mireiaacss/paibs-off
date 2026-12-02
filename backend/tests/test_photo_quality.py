"""OpenCV photo quality gate."""
import io

import numpy as np
from PIL import Image

from backend.app import photo_quality


def _jpeg(arr) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype("uint8")).save(buf, format="JPEG")
    return buf.getvalue()


def test_sharp_label_passes(sharp_label):
    q = photo_quality.assess(sharp_label)
    assert q["ok"], q["issues"]
    assert q["metrics"]["sharpness"] > photo_quality.MIN_SHARPNESS


def test_blurry_label_rejected_with_retake_advice(blurry_label):
    q = photo_quality.assess(blurry_label)
    assert not q["ok"]
    assert [i["code"] for i in q["issues"]] == ["blurry"]
    assert q["advice"].startswith("Retake")


def test_low_resolution():
    q = photo_quality.assess(_jpeg(np.random.default_rng(0).integers(0, 255, (200, 300, 3))))
    assert "low_resolution" in [i["code"] for i in q["issues"]]


def test_dark_and_flat_photo():
    q = photo_quality.assess(_jpeg(np.full((900, 1200, 3), 20)))
    codes = {i["code"] for i in q["issues"]}
    assert {"too_dark", "low_contrast", "blurry"} <= codes


def test_glare():
    arr = np.full((900, 1200, 3), 120.0)
    arr[::8, :, :] = 10                       # some text-like texture
    arr[:, :500, :] = 255                     # clipped highlight across 40% of the frame
    assert "glare" in [i["code"] for i in photo_quality.assess(_jpeg(arr))["issues"]]


def test_not_an_image():
    q = photo_quality.assess(b"definitely not a jpeg")
    assert not q["ok"] and q["issues"][0]["code"] == "unreadable"
