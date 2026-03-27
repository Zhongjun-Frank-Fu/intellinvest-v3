"""
Feedback → Dataset Generator

Reads intent_misses (with user feedback) from the database and
auto-generates new golden test cases for the eval dataset.

Usage:
  python -m evals.scripts.feedback_to_dataset
  python -m evals.scripts.feedback_to_dataset --db apps/api/dev.db --out evals/datasets/feedback_generated.json
"""
import json
import sqlite3
import sys
import argparse
from pathlib import Path
from datetime import datetime


def main():
    parser = argparse.ArgumentParser(description="Generate eval test cases from user feedback")
    parser.add_argument("--db", default="apps/api/dev.db", help="SQLite database path")
    parser.add_argument("--out", default="evals/datasets/feedback_generated.json", help="Output JSON file")
    parser.add_argument("--min-count", type=int, default=2, help="Min occurrences of a pattern to generate a test case")
    args = parser.parse_args()

    db_path = Path(args.db)
    if not db_path.exists():
        print(f"Database not found: {db_path}")
        sys.exit(1)

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row

    # Query feedback entries with user corrections
    rows = conn.execute("""
        SELECT message, detected_intent, user_correct_intent, user_feedback, language,
               COUNT(*) as count
        FROM intent_misses
        WHERE user_feedback IS NOT NULL
        GROUP BY message
        HAVING count >= ?
        ORDER BY count DESC
    """, (args.min_count,)).fetchall()

    # Also get high-frequency misses without feedback
    miss_rows = conn.execute("""
        SELECT message, detected_intent, language,
               COUNT(*) as count
        FROM intent_misses
        WHERE detected_intent IS NULL AND user_feedback IS NULL
        GROUP BY message
        HAVING count >= ?
        ORDER BY count DESC
        LIMIT 50
    """, (args.min_count,)).fetchall()

    conn.close()

    cases = []
    counter = 0

    # Generate from user feedback
    for row in rows:
        counter += 1
        correct_intent = row["user_correct_intent"] or row["detected_intent"] or "freeform"
        cases.append({
            "id": f"feedback.{correct_intent}.{counter:03d}",
            "use_case": "chat.respond",
            "intent": correct_intent,
            "intent_category": _intent_category(correct_intent),
            "language": row["language"] or "en",
            "input": {"message": row["message"]},
            "expected_output": {},
            "expected_intent": _intent_obj(correct_intent),
            "expected_card_type": None,
            "context": "",
            "tags": ["feedback-generated", f"from-{row['user_feedback']}"],
            "difficulty": "medium",
        })

    # Generate from frequent misses (no feedback yet — mark as needs-review)
    for row in miss_rows:
        counter += 1
        cases.append({
            "id": f"miss.unknown.{counter:03d}",
            "use_case": "chat.respond",
            "intent": "NEEDS_REVIEW",
            "intent_category": "unknown",
            "language": row["language"] or "en",
            "input": {"message": row["message"]},
            "expected_output": {},
            "expected_intent": None,
            "expected_card_type": None,
            "context": "",
            "tags": ["auto-generated", "needs-review", f"count-{row['count']}"],
            "difficulty": "hard",
        })

    # Write output
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(cases, f, indent=2, ensure_ascii=False)

    print(f"Generated {len(cases)} test cases:")
    print(f"  - {len(rows)} from user feedback")
    print(f"  - {len(miss_rows)} from frequent misses (needs review)")
    print(f"Output: {out_path}")


CATEGORY_MAP = {
    "greeting": "meta", "general-help": "meta", "thanks": "meta",
    "education": "query",
    "analyze-stock": "query", "market-analysis": "query", "analyze-news": "query",
    "earnings-analysis": "query", "portfolio-review": "query", "risk-analysis": "query",
    "momentum-scan": "query", "sector-analysis": "query", "comparison": "query",
    "generate-strategy": "command", "strategy-refine": "command",
    "goal-setting": "command", "generate-tasks": "command",
    "generate-report": "command", "rebalance": "command", "compliance-check": "command",
    "fear-concern": "emotion",
}

MODULE_MAP = {
    "analyze-stock": "market", "market-analysis": "market", "analyze-news": "market",
    "earnings-analysis": "market", "momentum-scan": "market", "sector-analysis": "market",
    "generate-strategy": "strategy", "strategy-refine": "strategy",
    "goal-setting": "goal", "portfolio-review": "portfolio", "rebalance": "portfolio",
    "risk-analysis": "risk", "generate-tasks": "task", "generate-report": "report",
}


def _intent_category(intent: str) -> str:
    return CATEGORY_MAP.get(intent, "query")


def _intent_obj(intent: str) -> dict | None:
    cat = CATEGORY_MAP.get(intent)
    if not cat:
        return None
    mod = MODULE_MAP.get(intent)
    result = {"category": cat}
    if mod:
        result["target_module"] = mod
    return result


if __name__ == "__main__":
    main()
