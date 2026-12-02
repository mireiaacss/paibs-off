import io

import pytest
from PIL import Image, ImageFilter

from backend.app import settings
from eval.render import render_label


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    """Every test gets its own SQLite file and never touches the network unless it mocks it."""
    monkeypatch.setenv("PAIBS_DB_PATH", str(tmp_path / "test.sqlite3"))
    monkeypatch.setattr(settings, "OFFLINE", True)
    yield


@pytest.fixture
def sharp_label() -> bytes:
    return render_label("Harina de trigo, leche entera, huevo, azúcar, levadura", "es", seed=1)


@pytest.fixture
def blurry_label(sharp_label) -> bytes:
    img = Image.open(io.BytesIO(sharp_label)).filter(ImageFilter.GaussianBlur(6))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()
