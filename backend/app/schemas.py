"""Pydantic models shared by the pipeline, the LLM structured-output stage and the API."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Section = Literal["contains", "may_contain"]
Stage = Literal["lexicon", "derivative", "e_number", "fuzzy", "embedding", "llm", "off_tags"]


class Evidence(BaseModel):
    allergen: str
    section: Section
    span: str = Field(description="Exact ingredient text on the label that triggered the detection")
    matched_term: str
    stage: Stage
    confidence: float = Field(ge=0, le=1)
    uncertain: bool = False
    note: Optional[str] = None


class AllergenFinding(BaseModel):
    allergen: str
    label: str
    section: Section
    confidence: float
    uncertain: bool
    evidence: list[Evidence]


class ReviewFlag(BaseModel):
    kind: Literal["ambiguous", "unparsed", "unknown_additive", "fuzzy_candidate", "embedding_candidate",
                  "llm_candidate", "no_text", "language", "ocr_incomplete"]
    span: str
    message: str
    possible_allergens: list[str] = []
    confidence: float = 0.0
    section: Optional[Section] = None


class StageTrace(BaseModel):
    name: str
    status: Literal["ran", "skipped", "error"]
    detail: str = ""


class AllergenReport(BaseModel):
    language: dict
    sections: dict
    findings: list[AllergenFinding]
    contains: list[str]
    may_contain: list[str]
    review_flags: list[ReviewFlag]
    false_friends_ignored: list[str]
    stages: list[StageTrace]
    item_count: int


# ---- LLM structured output -------------------------------------------------------
class LLMDetection(BaseModel):
    allergen: Literal["Gluten", "Crustaceans", "Eggs", "Fish", "Peanuts", "Soy", "Milk", "Nuts",
                      "Celery", "Mustard", "Sesame", "Sulphites", "Lupin", "Molluscs"]
    section: Section
    span: str = Field(description="verbatim substring of the label text")
    confidence: float = Field(ge=0, le=1)
    rationale: str = ""


class LLMOutput(BaseModel):
    detections: list[LLMDetection] = []
    unclear_spans: list[str] = Field(default=[], description="label fragments you could not interpret")


class VLMExtraction(BaseModel):
    ingredients_text: str = ""
    may_contain_text: str = ""
    language: str = ""
    legible: bool = True


# ---- Profiles ----------------------------------------------------------------------
class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    role: Literal["child", "adult"] = "child"
    allergens: list[str] = []
    custom_exclusions: list[str] = []
    notes: str = ""
    color: str = "#14281D"


class Profile(ProfileIn):
    id: str
    created_at: str
    updated_at: str


class TextScanRequest(BaseModel):
    text: str
    profile_ids: list[str] = []
    sensitivity: Literal["maximum", "standard"] = "maximum"
    live_alternatives: bool = True
