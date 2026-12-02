"""
Embedding back-ends for the semantic resolver.

* CharNgramEmbedder (always on): TF-IDF weighted character 2-4-gram vectors with
  cosine similarity. Robust to OCR noise ("caselnato" ~ "caseinato") and to
  morphological variants across Spanish/English, and fully deterministic.
* DenseEmbedder (optional): a multilingual sentence-transformers model, used to
  relate unresolved ingredient phrases to allergen concept descriptions.
  Enabled when `sentence-transformers` is installed (backend/requirements-ml.txt).
"""
from __future__ import annotations

import math
from collections import Counter
from functools import lru_cache

from . import settings


def _ngrams(s: str, ns=(2, 3, 4)) -> Counter:
    s = f" {s} "
    c: Counter = Counter()
    for n in ns:
        for i in range(len(s) - n + 1):
            c[s[i:i + n]] += 1
    return c


class CharNgramEmbedder:
    name = "char-ngram-tfidf"

    def __init__(self, corpus: list[str]):
        df: Counter = Counter()
        for doc in corpus:
            df.update(set(_ngrams(doc)))
        n = max(len(corpus), 1)
        self.idf = {g: math.log((1 + n) / (1 + c)) + 1 for g, c in df.items()}
        self.default_idf = math.log(1 + n) + 1
        self.index = [(doc, self.embed(doc)) for doc in corpus]

    def embed(self, s: str) -> dict:
        v = {g: tf * self.idf.get(g, self.default_idf) for g, tf in _ngrams(s).items()}
        norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {g: x / norm for g, x in v.items()}

    @staticmethod
    def cosine(a: dict, b: dict) -> float:
        if len(a) > len(b):
            a, b = b, a
        return sum(x * b.get(g, 0.0) for g, x in a.items())

    def similarity(self, a: str, b: str) -> float:
        return self.cosine(self.embed(a), self.embed(b))

    def nearest(self, s: str, k: int = 3) -> list[tuple[str, float]]:
        q = self.embed(s)
        scored = [(doc, self.cosine(q, v)) for doc, v in self.index]
        scored.sort(key=lambda x: -x[1])
        return scored[:k]


class DenseEmbedder:
    name = "sentence-transformers"

    def __init__(self, model_name: str):
        from sentence_transformers import SentenceTransformer  # type: ignore
        self.model = SentenceTransformer(model_name)
        self.model_name = model_name

    def encode(self, texts: list[str]):
        return self.model.encode(texts, normalize_embeddings=True)


@lru_cache(maxsize=1)
def get_dense_embedder() -> DenseEmbedder | None:
    if settings.USE_DENSE_EMBEDDINGS == "0":
        return None
    try:
        return DenseEmbedder(settings.EMBEDDING_MODEL)
    except Exception:
        if settings.USE_DENSE_EMBEDDINGS == "1":
            raise
        return None


def text_similarity_matrix(query: str, docs: list[str]) -> list[float]:
    """Similarity of one text to many, used by the alternatives ranker."""
    dense = get_dense_embedder()
    if dense is not None and docs:
        vecs = dense.encode([query] + docs)
        return [float(vecs[0] @ v) for v in vecs[1:]]
    emb = CharNgramEmbedder([query] + docs)
    q = emb.embed(query)
    return [emb.cosine(q, emb.embed(d)) for d in docs]
