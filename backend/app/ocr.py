"""
Label photo -> ingredient text.

Engine order:
  1. Vision-language model (Qwen2.5-VL via OpenRouter / HF) when an API key is configured:
     returns structured {ingredients_text, may_contain_text, language}.
  2. Tesseract (spa+eng) with OpenCV pre-processing; two variants are OCR'd and the
     one with the higher mean word confidence wins.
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


def _preprocess(img: np.ndarray) -> list[np.ndarray]:
    grey = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = grey.shape
    if w < 1600:
        f = 1600 / w
        grey = cv2.resize(grey, (int(w * f), int(h * f)), interpolation=cv2.INTER_CUBIC)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(grey)
    den = cv2.fastNlMeansDenoising(clahe, h=10)
    binar = cv2.adaptiveThreshold(den, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
    return [clahe, binar]


def _tesseract(img: np.ndarray) -> tuple[str, float]:
    import pytesseract
    best_text, best_conf = "", -1.0
    for variant in _preprocess(img):
        data = pytesseract.image_to_data(variant, lang="spa+eng", config="--psm 6",
                                         output_type=pytesseract.Output.DICT)
        confs = [float(c) for c, t in zip(data["conf"], data["text"]) if t.strip() and float(c) >= 0]
        conf = sum(confs) / len(confs) if confs else 0.0
        if conf > best_conf:
            best_conf = conf
            lines: dict = {}
            for i, t in enumerate(data["text"]):
                if t.strip():
                    k = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
                    lines.setdefault(k, []).append(t)
            best_text = "\n".join(" ".join(v) for _, v in sorted(lines.items()))
    return best_text, best_conf / 100.0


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


def read_label(image_bytes: bytes, mime: str = "image/jpeg") -> dict:
    """Returns {text, raw_text, may_contain_text, engine, confidence, error}."""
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
            if engine == "tesseract":
                raw, conf = _tesseract(img)
            else:
                import easyocr
                reader = easyocr.Reader(["es", "en"], gpu=False, verbose=False)
                raw = "\n".join(reader.readtext(img, detail=0, paragraph=True))
                conf = None
            raw = _dehyphenate(raw)
            text = re.sub(r"\s+", " ", extract_ingredient_block(raw)).strip()
            if len(text) >= 8:
                return {"text": text, "raw_text": raw, "engine": engine, "confidence": conf, "error": None,
                        "header_found": bool(HEADER_RE.search(fold(raw)))}
            errors.append(f"{engine}: no readable text")
        except Exception as exc:  # OCR libraries raise many exception types
            errors.append(f"{engine}: {exc.__class__.__name__}: {exc}")
    return {"text": "", "raw_text": "", "engine": None, "confidence": 0.0,
            "error": "; ".join(errors) or "No OCR engine installed (install Tesseract or set an LLM API key)."}
