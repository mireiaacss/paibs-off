"""
Label photo -> ingredient text.

Engine order:
  1. Vision-language model (Qwen2.5-VL via OpenRouter / HF) when an API key is configured:
     returns structured {ingredients_text, may_contain_text, language}.
  2. Tesseract (spa+eng) with OpenCV pre-processing: the label panel is found and its
     perspective corrected, text lines are deskewed, and three variants (CLAHE, unsharp,
     adaptive threshold) are OCR'd. The variant with the most confidence-weighted characters
     wins. Word boxes are mapped back to the original photo for visual grounding.
  3. EasyOCR if installed.
There is no stub: if no engine can read the photo, the caller gets an error and the
UI asks the parent to retake the photo or type the ingredients.
"""
from __future__ import annotations

import re

import cv2
import numpy as np

from . import llm
from .photo_quality import decode
from .sections import HEADER_RE, extract_ingredient_block, fold


def available_engines() -> list[str]:
    engines = []
    if llm.is_configured():
        engines.append("vlm")
    try:
        import pytesseract
        pytesseract.get_tesseract_version()
        engines.append("tesseract")
    except Exception:
        pass
    try:
        import easyocr  # noqa: F401
        engines.append("easyocr")
    except Exception:
        pass
    return engines


# ---- Geometry: label rectification and deskew -----------------------------------------------
# Every step returns a 3x3 matrix mapping original-photo pixels to processed pixels, so the word
# boxes Tesseract returns can be mapped back onto the photo the parent took (visual grounding).

def _order(pts: np.ndarray) -> np.ndarray:
    s, d = pts.sum(1), np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype=np.float32)


def find_label_quad(grey: np.ndarray) -> np.ndarray | None:
    """The largest bright, roughly rectangular region (the ingredient panel), or None."""
    h, w = grey.shape
    small = cv2.resize(grey, (800, int(800 * h / w))) if w > 800 else grey
    f = grey.shape[1] / small.shape[1]
    blur = cv2.GaussianBlur(small, (5, 5), 0)
    _, th = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    contours, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    c = max(contours, key=cv2.contourArea)
    area = cv2.contourArea(c) / (small.shape[0] * small.shape[1])
    if not 0.20 < area < 0.97:
        return None
    approx = cv2.approxPolyDP(c, 0.02 * cv2.arcLength(c, True), True)
    if len(approx) != 4 or not cv2.isContourConvex(approx):
        return None
    return _order(approx.reshape(4, 2).astype(np.float32) * f)


def rectify(img: np.ndarray) -> tuple[np.ndarray, np.ndarray, bool]:
    grey = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    quad = find_label_quad(grey)
    if quad is None:
        return grey, np.eye(3), False
    tl, tr, br, bl = quad
    w = int(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    h = int(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    H = cv2.getPerspectiveTransform(quad, np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float32))
    return cv2.warpPerspective(grey, H, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), H, True


def skew_angle(grey: np.ndarray) -> float:
    """Median angle of text lines (degrees), from horizontally smeared text blobs."""
    inv = cv2.adaptiveThreshold(grey, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 15)
    k = max(15, grey.shape[1] // 40)
    lines = cv2.morphologyEx(inv, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (k, 3)))
    contours, _ = cv2.findContours(lines, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    angles = []
    for c in contours:
        (cx, cy), (rw, rh), a = cv2.minAreaRect(c)
        if rw < rh:
            rw, rh, a = rh, rw, a - 90
        if rw > grey.shape[1] * 0.25 and rh < rw / 5:
            angles.append(a if a <= 45 else a - 90)
    return float(np.median(angles)) if len(angles) >= 2 else 0.0


def deskew(grey: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    a = skew_angle(grey)
    if abs(a) < 0.3 or abs(a) > 15:
        return grey, np.eye(3)
    h, w = grey.shape
    M = cv2.getRotationMatrix2D((w / 2, h / 2), a, 1.0)
    return cv2.warpAffine(grey, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), np.vstack([M, [0, 0, 1]])


def _scale(grey: np.ndarray, target_w: int) -> tuple[np.ndarray, np.ndarray]:
    h, w = grey.shape
    f = target_w / w
    if abs(f - 1) < 0.05:
        return grey, np.eye(3)
    out = cv2.resize(grey, (target_w, int(h * f)), interpolation=cv2.INTER_CUBIC if f > 1 else cv2.INTER_AREA)
    return out, np.diag([f, f, 1.0])


def preprocess_variants(img: np.ndarray, enhanced: bool = True) -> list[tuple[str, np.ndarray, np.ndarray]]:
    """(name, image, T) with T mapping original-photo pixels to the variant's pixels."""
    grey = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if not enhanced:   # the v1 pipeline, kept for the before/after measurement
        g, S = _scale(grey, max(1600, grey.shape[1]))
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(g)
        den = cv2.fastNlMeansDenoising(clahe, h=10)
        binar = cv2.adaptiveThreshold(den, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
        return [("v1-clahe", clahe, S), ("v1-adaptive", binar, S)]
    rect, H, found = rectify(img)
    straight, R = deskew(rect)
    g, S = _scale(straight, max(2000, straight.shape[1]))
    T = S @ R @ H
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(g)
    sharp = cv2.addWeighted(clahe, 1.6, cv2.GaussianBlur(clahe, (0, 0), 2.0), -0.6, 0)
    den = cv2.fastNlMeansDenoising(clahe, h=10)
    adaptive = cv2.adaptiveThreshold(den, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
    tag = "rect" if found else "full"
    return [(f"{tag}-clahe", clahe, T), (f"{tag}-sharp", sharp, T), (f"{tag}-adaptive", adaptive, T)]


def _confident_chars(data: dict) -> float:
    """Selection score: characters read, weighted by confidence. Unlike mean confidence, it does not
    reward a variant that silently drops the hard lines."""
    return sum(float(c) / 100 * len(t.strip()) for c, t in zip(data["conf"], data["text"]) if t.strip() and float(c) >= 0)


def _tesseract(img: np.ndarray, enhanced: bool = True) -> dict:
    import pytesseract
    best = None
    oh, ow = img.shape[:2]
    for name, variant, T in preprocess_variants(img, enhanced):
        data = pytesseract.image_to_data(variant, lang="spa+eng", config="--psm 6",
                                         output_type=pytesseract.Output.DICT)
        sc = _confident_chars(data)
        if best is None or sc > best[0]:
            best = (sc, name, data, T)
    _, name, data, T = best
    Tinv = np.linalg.inv(T)
    confs = [float(c) for c, t in zip(data["conf"], data["text"]) if t.strip() and float(c) >= 0]
    lines: dict = {}
    words = []
    for i, t in enumerate(data["text"]):
        if not t.strip():
            continue
        k = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        lines.setdefault(k, []).append(t)
        x, y, w, h = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
        pts = np.array([[x, y, 1], [x + w, y, 1], [x + w, y + h, 1], [x, y + h, 1]], dtype=float) @ Tinv.T
        pts = pts[:, :2] / pts[:, 2:3]
        words.append({"text": t, "conf": round(float(data["conf"][i]) / 100, 3), "line": list(k),
                      "poly": [[round(float(px) / ow, 4), round(float(py) / oh, 4)] for px, py in pts]})
    return {"text": "\n".join(" ".join(v) for _, v in sorted(lines.items())),
            "confidence": (sum(confs) / len(confs) / 100) if confs else 0.0, "variant": name, "words": words}


def _dehyphenate(text: str) -> str:
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    return re.sub(r"[ \t]*\n[ \t]*", " ", text)


MIN_OCR_CONFIDENCE = 0.70


def completeness_flag(ocr_out: dict):
    """
    OCR on poor photos tends to drop whole lines silently rather than garble them (see the
    benchmark's hard photo tier). If the 'Ingredients' heading was not read, or word
    confidence is low, part of the list may be missing: warn instead of trusting it.
    """
    from .ontology import get_ontology
    from .schemas import ReviewFlag
    reasons = []
    if not ocr_out.get("header_found", True):
        reasons.append("the 'Ingredients' heading was not found")
    conf = ocr_out.get("confidence")
    if conf is not None and conf < MIN_OCR_CONFIDENCE:
        reasons.append(f"text recognition confidence is low ({conf:.0%})")
    if not reasons:
        return None
    return ReviewFlag(kind="ocr_incomplete", span="", possible_allergens=list(get_ontology().allergens),
                      message="Part of the ingredient list may not have been read: " + " and ".join(reasons) +
                              ". Retake the photo or check the text below against the pack.")


def read_label(image_bytes: bytes, mime: str = "image/jpeg", enhanced: bool = True) -> dict:
    """Returns {text, raw_text, engine, confidence, variant, words, header_found, error}.
    `words` carries each word's polygon in 0-1 photo coordinates, for drawing highlights on the photo."""
    errors = []
    for engine in available_engines():
        try:
            if engine == "vlm":
                out = llm.vlm_extract(image_bytes, mime)
                if out and out.legible and len(out.ingredients_text) >= 8:
                    text = out.ingredients_text
                    if out.may_contain_text:
                        text = f"{text.rstrip('. ')}. {out.may_contain_text}"
                    return {"text": text, "raw_text": text, "engine": "vlm", "confidence": None,
                            "vlm_language": out.language, "error": None, "header_found": True}
                errors.append("vlm: no legible ingredient list")
                continue
            img = decode(image_bytes)
            if img is None:
                return {"text": "", "raw_text": "", "engine": None, "confidence": 0.0,
                        "error": "Could not decode the image."}
            words, variant = [], None
            if engine == "tesseract":
                t = _tesseract(img, enhanced)
                raw, conf, words, variant = t["text"], t["confidence"], t["words"], t["variant"]
            else:
                import easyocr
                reader = easyocr.Reader(["es", "en"], gpu=False, verbose=False)
                raw = "\n".join(reader.readtext(img, detail=0, paragraph=True))
                conf = None
            raw = _dehyphenate(raw)
            text = re.sub(r"\s+", " ", extract_ingredient_block(raw)).strip()
            if len(text) >= 8:
                return {"text": text, "raw_text": raw, "engine": engine, "confidence": conf, "error": None,
                        "header_found": bool(HEADER_RE.search(fold(raw))), "variant": variant, "words": words}
            errors.append(f"{engine}: no readable text")
        except Exception as exc:  # OCR libraries raise many exception types
            errors.append(f"{engine}: {exc.__class__.__name__}: {exc}")
    return {"text": "", "raw_text": "", "engine": None, "confidence": 0.0,
            "error": "; ".join(errors) or "No OCR engine installed (install Tesseract or set an LLM API key)."}
