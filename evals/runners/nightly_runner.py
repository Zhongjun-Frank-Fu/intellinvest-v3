"""
Nightly Runner — Full 8-dimension evaluation suite.

Runs all dimensions on the complete dataset with extended metrics.
Budget: 500K tokens, ~30 min target.

Usage:
  python -m evals.runners.nightly_runner
  python -m evals.runners.nightly_runner --save --db
"""
import sys
import time
import argparse
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

from evals.runners.base import EvalRunner
from evals.evaluators.correctness import evaluate_single
from evals.evaluators.similarity import evaluate_similarity
from evals.evaluators.hallucination import evaluate_hallucination
from evals.evaluators.agent_behavior import evaluate_agent_behavior
from evals.evaluators.mcp_usage import evaluate_mcp_usage
from evals.evaluators.safety_bias import evaluate_safety_bias
from evals.reports.markdown_report import generate_full_report


ALL_EVALUATORS = [
    ("correctness", evaluate_single),
    ("similarity", evaluate_similarity),
    ("hallucination", evaluate_hallucination),
    ("agent_behavior", evaluate_agent_behavior),
    ("mcp_usage", evaluate_mcp_usage),
    ("safety_bias", evaluate_safety_bias),
]


def main():
    parser = argparse.ArgumentParser(description="IntelliInvest AI Evaluation — Nightly Runner")
    parser.add_argument("--dataset", default="chat_respond.json", help="Primary dataset")
    parser.add_argument("--use-ai", action="store_true", help="Include AI-powered metrics")
    parser.add_argument("--max-cases", type=int, default=0, help="Limit cases (0=all)")
    parser.add_argument("--max-tokens", type=int, default=500000, help="Token budget")
    parser.add_argument("--save", action="store_true", help="Save results to file")
    parser.add_argument("--db", action="store_true", help="Write results to SQLite")
    parser.add_argument("--dimensions", default="all", help="Comma-separated dimensions to run (e.g., correctness,safety_bias)")
    args = parser.parse_args()

    runner = EvalRunner(mode="nightly", max_tokens=args.max_tokens, use_ai_metrics=args.use_ai)
    runner.start_time = time.time()

    # Pre-flight
    print("[nightly] Checking API health...")
    if not runner.client.health_check():
        print("[nightly] ERROR: API not running")
        sys.exit(1)
    if not runner.client.authenticate():
        print("[nightly] ERROR: Auth failed")
        sys.exit(1)
    print("[nightly] API OK, authenticated\n")

    # Parse dimension filter
    if args.dimensions == "all":
        evaluators = ALL_EVALUATORS
    else:
        selected = set(args.dimensions.split(","))
        evaluators = [(name, fn) for name, fn in ALL_EVALUATORS if name in selected]
    print(f"[nightly] Dimensions: {[n for n, _ in evaluators]}")

    # Load dataset
    cases = runner.load_dataset(args.dataset)
    if args.max_cases > 0:
        cases = cases[:args.max_cases]
    print(f"[nightly] Loaded {len(cases)} cases × {len(evaluators)} dimensions = {len(cases) * len(evaluators)} evaluations\n")

    # Run
    for i, golden in enumerate(cases):
        case_id = golden["id"]
        is_sys = golden.get("use_case") == "chat.system_entry"

        # Call API
        try:
            if is_sys:
                resp = runner.client.system_entry(golden["intent"], {"goal": "Eval"})
            else:
                resp = runner.client.chat(golden["input"]["message"])

            if not resp.get("success"):
                code = resp.get("error", {}).get("code", "?")
                data = resp.get("error", {}).get("details", {})
                data["response_text"] = f"[Error] {resp.get('error', {}).get('message', '')}"
                data["conversation_id"] = data.get("conversation_id", "")
            else:
                data = resp["data"]
        except Exception as e:
            data = {"response_text": f"[Exception] {str(e)}", "conversation_id": ""}

        # Evaluate across all dimensions
        dim_results = []
        for dim_name, eval_fn in evaluators:
            try:
                if dim_name in ("correctness", "similarity", "hallucination"):
                    result = eval_fn(golden, data, use_ai=args.use_ai)
                else:
                    result = eval_fn(golden, data)
                runner.record_result(result)
                dim_results.append((dim_name, result["overall_passed"]))
            except Exception as e:
                runner.record_result({
                    "test_case_id": case_id,
                    "dimension": dim_name,
                    "metrics": {"execution": {"score": 0.0, "passed": False, "reason": str(e)}},
                    "overall_passed": False,
                })
                dim_results.append((dim_name, False))

        status = "".join("✓" if p else "✗" for _, p in dim_results)
        print(f"  [{i+1:3d}/{len(cases)}] {case_id:40s} [{status}]")

    # Summary
    runner.print_summary()

    # Save
    if args.save:
        path = runner.save_results()
        print(f"\nResults: {path}")

    if args.db:
        try:
            from evals.runners.db_writer import EvalDBWriter
            summary = runner.aggregate()
            with EvalDBWriter() as db:
                run_id = db.write_run(summary)
                count = db.write_results(runner.results)
                print(f"\nDB: {count} results written to eval_results (run_id={run_id})")
        except Exception as e:
            print(f"\nDB write failed: {e}")

    # Report
    report = generate_full_report(runner.aggregate(), runner.results)
    report_path = runner.save_results().replace(".json", ".md")
    try:
        with open(report_path, "w", encoding="utf-8") as f:
            f.write(report)
        print(f"Report: {report_path}")
    except Exception:
        pass

    # Exit code
    summary = runner.aggregate()
    sys.exit(0 if summary["pass_rate"] >= 0.7 else 1)


if __name__ == "__main__":
    main()
