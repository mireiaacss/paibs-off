"""The manual chatbot comparison tooling: prompt selection and the scorer (with throwaway test rows)."""
import csv

from eval.chatbot_manual import make_prompts, score


def test_selection_covers_six_groups():
    qs = make_prompts.build()
    assert len(qs) == 15
    assert len({q["group"] for q in qs}) == 6
    for q in qs:
        assert any(t != "absent" for t in q["truth"].values()) or q["group"] == "false friends"
        assert q["text"] in q["prompt"]


def test_metrics():
    m = score.metrics([("contains", "contains"), ("may_contain", "contains"), ("absent", "may_contain"),
                       ("contains", "not_mentioned"), ("absent", "not_mentioned")])
    assert m["recall"] == round(2 / 3, 4)
    assert m["false_alarm_rate"] == round(1 / 3, 4)
    assert m["section_accuracy"] == round(1 / 3, 4)


def test_score_cli_on_fake_answers(tmp_path):
    qs = make_prompts.build()
    q = qs[0]
    f = tmp_path / "fake.csv"
    with open(f, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["q", "case", "chatbot", "attempt", "allergen", "coded", "said_safe"])
        for att in (1, 2):
            for a in q["allergens"]:
                w.writerow([q["q"], q["case"], "bot", att, a, "not_mentioned" if att == 2 else "contains", "yes"])
    b = score.score_csv(f)["chatbots"]["bot"]
    assert b["consistency"] == 0.0 and b["unsafe_all_clear"] == 2
    assert b["recall"] == 0.5   # attempt 1 flags everything, attempt 2 nothing
