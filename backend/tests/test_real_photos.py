"""Real-photo benchmark runner, exercised on a rendered image in a temp folder (no fake photo is committed)."""
from eval.real_photos import run as rp


def test_runner_scores_a_photo(tmp_path, monkeypatch, sharp_label):
    photos = tmp_path / "photos"
    photos.mkdir()
    (photos / "x.jpg").write_bytes(sharp_label)
    gt = tmp_path / "gt.csv"
    gt.write_text("photo,barcode,language,allergens_contained,allergens_may_contain,labelled_by\n"
                  "x.jpg,,es,Gluten;Milk;Eggs,,test\n"
                  "missing.jpg,,es,Milk,,test\n"
                  "x.jpg,,es,Peanut,,test\n")
    monkeypatch.setattr(rp, "GT", gt)
    monkeypatch.setattr(rp, "PHOTOS", photos)
    monkeypatch.setattr(rp.load, "__defaults__", (gt,))
    res = rp.run()
    assert res["n_photos"] == 1 and len(res["invalid_rows"]) == 2
    assert res["summary"]["final_path"]["recall"] == 1.0


def test_committed_ground_truth_is_valid():
    rows, problems = rp.load()
    assert problems == []
