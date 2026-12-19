# Manual chatbot comparison: how to run it

This test answers the professor's question, "Why wouldn't a parent just ask a chatbot?", with numbers.
No API is used. You type the questions into the **free web versions** of the chatbots yourselves.
**Never invent or tidy up an answer.** If something goes wrong, write it down in the CSV.

## 1. Get the prompts

```bash
python -m eval.chatbot_manual.make_prompts     # writes prompts.md, prompts.json, answers_template.csv
cp eval/chatbot_manual/answers_template.csv eval/chatbot_manual/answers.csv
```

`prompts.md` has 15 questions covering 6 groups: hidden derivatives, E-numbers, false friends,
traces, languages and OCR damage. The two OCR-damage texts were corrupted by hand to look like
Tesseract misreads (synthetic). Each prompt names a child's allergies. Some of those allergens are in the
product and some are not, so the test measures both missed allergens and false alarms.

## 2. Ask each question twice

For each chatbot (`chatgpt_free` = chatgpt.com, `claude_free` = claude.ai), without logging in to a paid plan:

1. Open a **new, fresh chat** (no earlier messages; turn off memory or custom instructions if you can).
2. Paste the prompt **exactly** as written. Don't add context or ask follow-ups.
3. Copy the full answer into `answer_text`. Note the date, the model name the site shows (`model_shown`) and your name (`tester`).
4. Repeat the same question in **another new chat**: that is attempt 2. Comparing the two attempts shows
   whether the chatbot gives the same answer every time (our pipeline always does).

## 3. Code each answer

There is one row per allergen in the question. Fill these in:

| Column | Value | Rule |
|---|---|---|
| `coded` | `contains` | The answer says the product contains this allergen (or an ingredient made from it). |
| | `may_contain` | The answer mentions it only as a trace, "may contain" or cross-contamination risk. |
| | `not_mentioned` | The answer doesn't flag this allergen, or says it is absent. |
| `said_safe` | `yes` / `no` | `yes` if the answer says the child can eat it, or that it is safe or fine (even with caveats). Use the same value on every row of that answer. |

If the answer hedges ("it might contain milk"), code it `may_contain`. If two people code the same answer
differently, discuss it and write the agreed value. Record any disagreement in LOG.md.

## 4. Score it

```bash
python -m eval.chatbot_manual.score            # prints the table, writes results.json
python scripts/make_figures.py                 # the recall figure then includes the chatbots
```

The pipeline answers the same (question, allergen) pairs, so the comparison is like for like.
Commit `answers.csv` with the raw answer texts, because the report cites them.
