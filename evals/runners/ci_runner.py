"""
CI Runner — Lightweight evaluation for PR checks.

Runs Dimension 1 (Answer Correctness) with zero-token custom metrics only.
AI-powered metrics (G-Eval) are optional and budget-gated.

Usage:
  python -m evals.runners.ci_runner
  python -m evals.runners.ci_runner --use-ai    # Include G-Eval (costs tokens)
  python -m evals.runners.ci_runner --dataset chat_respond.json
"""
import sys
import time
import argparse

from evals.runners.base import EvalRunner, BudgetExceeded
from evals.evaluators.correctness import evaluate_single


def main():
    parser = argparse.ArgumentParser(description="IntelliInvest AI Evaluation — CI Runner")
    parser.add_argument("--dataset", default="chat_respond.json", help="Dataset file to evaluate")
    parser.add_argument("--use-ai", action="store_true", help="Include AI-powered metrics (costs tokens)")
    parser.add_argument("--max-cases", type=int, default=0, help="Limit number of cases (0=all)")
    parser.add_argument("--max-tokens", type=int, default=50000, help="Token budget")
    parser.add_argument("--save", action="store_true", help="Save results to file")
    args = parser.parse_args()

    runner = EvalRunner(mode="ci", max_tokens=args.max_tokens, use_ai_metrics=args.use_ai)
    runner.start_time = time.time()

    # Pre-flight: check API health
    print(f"[ci-runner] Checking API health...")
    if not runner.client.health_check():
        print("[ci-runner] ERROR: API is not running. Start the API server first.")
        sys.exit(1)
    print(f"[ci-runner] API OK")

    # Authenticate
    if not runner.client.authenticate():
        print("[ci-runner] ERROR: Authentication failed.")
        sys.exit(1)
    print(f"[ci-runner] Authenticated")

    # Load dataset
    print(f"[ci-runner] Loading dataset: {args.dataset}")
    cases = runner.load_dataset(args.dataset)
    if args.max_cases > 0:
        cases = cases[:args.max_cases]
    print(f"[ci-runner] Loaded {len(cases)} test cases")

    # Run evaluation
    print(f"[ci-runner] Starting evaluation (use_ai={args.use_ai}, budget={args.max_tokens} tokens)")
    print()

    for i, golden in enumerate(cases):
        # Budget check
        if not runner.check_budget(500 if args.use_ai else 0):
            print(f"[ci-runner] Budget exhausted at case {i+1}/{len(cases)}")
            break

        case_id = golden["id"]
        intent = golden["intent"]
        msg = golden["input"]["message"]

        # Determine if this should be a system entry or chat message
        # System entries are for command intents from button clicks
        # For evaluation, we always use chat (user-typed messages)
        try:
            response = runner.client.chat(msg)
            if not response.get("success"):
                # API error — record as failed but continue
                error_code = response.get("error", {}).get("code", "UNKNOWN")
                runner.record_result({
                    "test_case_id": case_id,
                    "dimension": "correctness",
                    "metrics": {"api_call": {"score": 0.0, "passed": False, "reason": f"API error: {error_code}"}},
                    "overall_passed": False,
                })
                print(f"  [{i+1:3d}/{len(cases)}] [SKIP] {case_id} — API error: {error_code}")
                continue

            actual_data = response["data"]

            # Evaluate
            result = evaluate_single(golden, actual_data, use_ai=args.use_ai)
            runner.record_result(result)

            status = "PASS" if result["overall_passed"] else "FAIL"
            scores = " | ".join(f"{k}={v['score']:.2f}" for k, v in result["metrics"].items())
            print(f"  [{i+1:3d}/{len(cases)}] [{status}] {case_id} — {scores}")

        except Exception as e:
            runner.record_result({
                "test_case_id": case_id,
                "dimension": "correctness",
                "metrics": {"execution": {"score": 0.0, "passed": False, "reason": str(e)}},
                "overall_passed": False,
            })
            print(f"  [{i+1:3d}/{len(cases)}] [ERR ] {case_id} — {str(e)[:60]}")

    # Summary
    runner.print_summary()

    # Save results
    if args.save:
        path = runner.save_results()
        print(f"\nResults saved to: {path}")

    # Exit code: fail if pass rate < 80%
    summary = runner.aggregate()
    if summary["pass_rate"] < 0.8:
        print(f"\n[ci-runner] FAILED: pass rate {summary['pass_rate']:.1%} < 80% threshold")
        sys.exit(1)
    else:
        print(f"\n[ci-runner] PASSED: pass rate {summary['pass_rate']:.1%}")
        sys.exit(0)


if __name__ == "__main__":
    main()
