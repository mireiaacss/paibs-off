"""Runtime settings. Everything is overridable through environment variables."""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
ONTOLOGY_PATH = DATA_DIR / "ontology" / "allergens.json"
KNOWN_INGREDIENTS_PATH = DATA_DIR / "ontology" / "known_ingredients.json"
ADDITIVES_PATH = DATA_DIR / "additives" / "e_numbers.json"
OFF_CACHE_PATH = DATA_DIR / "off_cache" / "products.json"
SEED_PROFILES_PATH = DATA_DIR / "seed_profiles.json"
EVAL_DIR = ROOT / "eval"
EVAL_RESULTS_PATH = EVAL_DIR / "results" / "latest.json"
FAILURE_LOG_PATH = EVAL_DIR / "results" / "failure_log.jsonl"


def db_path() -> Path:
    return Path(os.environ.get("PAIBS_DB_PATH", DATA_DIR / "paibs.sqlite3"))


OFF_USER_AGENT = os.environ.get("OFF_USER_AGENT", "PAIBS-AllergenScanner/1.0 (student prototype)")
OFF_TIMEOUT = float(os.environ.get("OFF_TIMEOUT", "8"))
# Set PAIBS_OFFLINE=1 to never call Open Food Facts (tests, flaky demo Wi-Fi).
OFFLINE = os.environ.get("PAIBS_OFFLINE", "0") == "1"

# Optional LLM / VLM stages (OpenAI-compatible chat completions).
# Provider presets: openrouter (OPENROUTER_API_KEY) or huggingface (HF_TOKEN).
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "openrouter" if os.environ.get("OPENROUTER_API_KEY") else
                              "huggingface" if os.environ.get("HF_TOKEN") else "none")
LLM_MODEL = os.environ.get("LLM_MODEL", "qwen/qwen-2.5-72b-instruct")
VLM_MODEL = os.environ.get("VLM_MODEL", "qwen/qwen2.5-vl-72b-instruct")
LLM_TIMEOUT = float(os.environ.get("LLM_TIMEOUT", "30"))

# Optional dense embeddings (pip install -r backend/requirements-ml.txt)
EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
USE_DENSE_EMBEDDINGS = os.environ.get("USE_DENSE_EMBEDDINGS", "auto")  # auto | 1 | 0

SUPPORTED_LANGUAGES = ("en", "es")
SAFETY_BANNER = ("Always verify the physical packaging label. Automated scans can miss recipe "
                 "changes or misread text.")
