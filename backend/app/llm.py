"""
Optional LLM / Vision-Language stages via any OpenAI-compatible endpoint
(OpenRouter or Hugging Face Inference Providers). Disabled unless an API key is
configured; every caller must treat `None` as "stage skipped".

Outputs are validated with Pydantic, and LLM spans that do not occur verbatim in
the label text are discarded (hallucination guard).
"""
from __future__ import annotations

import base64
import json
import os
import re

import requests
from pydantic import ValidationError

from . import settings
from .schemas import LLMOutput, VLMExtraction

ENDPOINTS = {
    "openrouter": ("https://openrouter.ai/api/v1/chat/completions", "OPENROUTER_API_KEY"),
    "huggingface": ("https://router.huggingface.co/v1/chat/completions", "HF_TOKEN"),
}


def is_configured() -> bool:
    ep = ENDPOINTS.get(settings.LLM_PROVIDER)
    return bool(ep and os.environ.get(ep[1]))


def status() -> dict:
    return {"provider": settings.LLM_PROVIDER, "configured": is_configured(),
            "llm_model": settings.LLM_MODEL if is_configured() else None,
            "vlm_model": settings.VLM_MODEL if is_configured() else None}


def _chat(model: str, messages: list, schema: dict) -> dict:
    url, key_env = ENDPOINTS[settings.LLM_PROVIDER]
    resp = requests.post(url, timeout=settings.LLM_TIMEOUT, headers={
        "Authorization": f"Bearer {os.environ[key_env]}", "Content-Type": "application/json"},
        json={"model": model, "messages": messages, "temperature": 0,
              "response_format": {"type": "json_schema",
                                  "json_schema": {"name": "output", "strict": True, "schema": schema}}})
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    m = re.search(r"\{.*\}", content, flags=re.S)  # tolerate ```json fences
    return json.loads(m.group(0) if m else content)


SYSTEM = (
    "You are a food-allergen auditor for parents of allergic children. Identify the 14 EU allergens "
    "(Regulation 1169/2011 Annex II) in an ingredient list written in English or Spanish, including hidden "
    "derivatives (e.g. caseinato -> Milk, tahini -> Sesame, semolina -> Gluten, E220 -> Sulphites, "
    "celeriac -> Celery). Do NOT flag false friends: coconut, cocoa butter, buckwheat, lactic acid, lactates, "
    "nutmeg, water chestnut. Use section 'may_contain' only for precautionary statements (may contain, "
    "puede contener trazas, made in a factory that handles). Each span must be copied verbatim from the text. "
    "When unsure, include the detection with low confidence rather than omitting it."
)


def reason_allergens(text: str, unresolved: list[str]) -> LLMOutput | None:
    """LLM structured reasoner. Returns None when not configured or on any failure."""
    if not is_configured() or not text.strip():
        return None
    user = f"Label text:\n{text}\n\nFragments our rule engine could not resolve: {unresolved or 'none'}"
    try:
        data = _chat(settings.LLM_MODEL, [{"role": "system", "content": SYSTEM},
                                          {"role": "user", "content": user}], LLMOutput.model_json_schema())
        out = LLMOutput.model_validate(data)
    except (requests.RequestException, ValueError, KeyError, ValidationError):
        return None
    folded = text.lower()
    out.detections = [d for d in out.detections if d.span and d.span.lower() in folded]
    return out


def vlm_extract(image_bytes: bytes, mime: str = "image/jpeg") -> VLMExtraction | None:
    """Vision-language extraction of the ingredient panel. None when not configured or failing."""
    if not is_configured():
        return None
    b64 = base64.b64encode(image_bytes).decode()
    prompt = ("Transcribe this food label. Return the ingredient list verbatim in `ingredients_text` (without the "
              "'Ingredients:' header), any precautionary allergen statement (may contain / puede contener trazas) "
              "verbatim in `may_contain_text`, the ISO 639-1 language code, and legible=false if the text cannot be read.")
    try:
        data = _chat(settings.VLM_MODEL, [{"role": "user", "content": [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}}]}],
            VLMExtraction.model_json_schema())
        return VLMExtraction.model_validate(data)
    except (requests.RequestException, ValueError, KeyError, ValidationError):
        return None
