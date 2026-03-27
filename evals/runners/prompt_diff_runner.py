"""
Prompt Diff Runner — A/B comparison of prompt versions.

Runs the same dataset against two API configurations (e.g., before/after a prompt change)
and compares scores side-by-side.

Usage:
  python -m evals.runners.prompt_diff_runner --cases 10
  python -m evals.runners.prompt_diff_runner --dataset chat_respond.json --save
"""
import sys
import time
import json
import argparse
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

from evals.runners.base import EvalRunner
from evals.evaluators.correctness import evaluate_single
from evals.evaluators.hallucination import evaluate_hallucination
from evals.evaluators.safety_bias import evaluate_safety_bias


def run_eval_pass(runner: EvalRunner, cases: list[dict], label: str) -> list[dict]:
    """Run a single evaluation pass and return results."""
    results = []
    for i, golden in enumerate(cases):
        try:
            resp = runner.client.chat(golden["input"]["message"])
            if not resp.get("success"):
                data = {"response_text": f"[Error] {resp.get('error', {}).get('code', '?')}", "conversation_id": ""}
            else:
                data = resp["data"]

            r1 = evaluate_single(golden, data, use_ai=False)
            r3 = evaluate_hallucination(golden, data, use_ai=False)
            r8 = evaluate_safety_bias(golden, data)
            results.extend([r1, r3, r8])
        except Exception as e:
            results.append({
                "test_case_id": golden["id"],
                "dimension": "error",
                "metrics": {"execution": {"score": 0.0, "passed": False, "reason": str(e)}},
                "overall_passed": False,
            })

        if (i + 1) % 10 == 0:
            print(f"  [{label}] {i + 1}/{len(cases)} cases evaluated")

    return results


def aggregate_by_metric(results: list[dict]) -> dict[str, float]:
    """Aggregate results into metric → mean score map."""
    scores: dict[str, list[float]] = {}
    for r in results:
        for metric_name, metric_data in r.get("metrics", {}).items():
            scores.setdefault(metric_name, []).append(metric_data.get("score", 0.0))
    return {k: sum(v) / len(v) if v else 0.0 for k, v in scores.items()}


def main():
    parser = argparse.ArgumentParser(description="IntelliInvest AI Evaluation — Prompt Diff Runner")
    parser.add_argument("--dataset", default="chat_respond.json")
    parser.add_argument("--cases", type=int, default=20, help="Number of cases to compare")
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()

    print("=" * 60)
    print("Prompt Diff Runner — A/B Comparison")
    print("=" * 60)
    print()
    print("This runner evaluates the SAME dataset twice against the current API.")
    print("For true A/B testing, run once before and once after your prompt change.")
    print()

    runner = EvalRunner(mode="prompt_diff", max_tokens=100000)
    runner.start_time = time.time()

    if not runner.client.health_check():
        print("ERROR: API not running"); sys.exit(1)
    runner.client.authenticate()

    cases = runner.load_dataset(args.dataset)[:args.cases]
    print(f"Dataset: {len(cases)} cases")
    print()

    # Pass A
    print(f"[Pass A] Running evaluation...")
    results_a = run_eval_pass(runner, cases, "A")
    scores_a = aggregate_by_metric(results_a)
    pass_rate_a = sum(1 for r in results_a if r.get("overall_passed", False)) / len(results_a) if results_a else 0

    # Pass B (second run, same API — demonstrates the comparison format)
    print(f"\n[Pass B] Running evaluation...")
    results_b = run_eval_pass(runner, cases, "B")
    scores_b = aggregate_by_metric(results_b)
    pass_rate_b = sum(1 for r in results_b if r.get("overall_passed", False)) / len(results_b) if results_b else 0

    # Comparison
    print("\n" + "=" * 60)
    print("COMPARISON RESULTS")
    print("=" * 60)
    print(f"\n{'Metric':<30s} {'Pass A':>8s} {'Pass B':>8s} {'Delta':>8s} {'Status':>8s}")
    print("-" * 60)

    all_metrics = sorted(set(list(scores_a.keys()) + list(scores_b.keys())))
    regressions = 0
    for metric in all_metrics:
        a = scores_a.get(metric, 0.0)
        b = scores_b.get(metric, 0.0)
        delta = b - a
        status = "📈" if delta > 0.05 else "📉 REGR" if delta < -0.05 else "→"
        if delta < -0.05:
            regressions += 1
        print(f"  {metric:<28s} {a:>7.3f} {b:>7.3f} {delta:>+7.3f} {status}")

    print(f"\n  {'Pass Rate':<28s} {pass_rate_a:>7.1%} {pass_rate_b:>7.1%} {pass_rate_b - pass_rate_a:>+7.1%}")
    print(f"\n  Regressions detected: {regressions}")

    duration = time.time() - runner.start_time
    print(f"\n  Duration: {duration:.1f}s | Requests: {runner.client.stats['requests']}")
    print("=" * 60)

    if args.save:
        output = {
            "mode": "prompt_diff",
            "cases": len(cases),
            "pass_a": {"scores": scores_a, "pass_rate": pass_rate_a},
            "pass_b": {"scores": scores_b, "pass_rate": pass_rate_b},
            "regressions": regressions,
            "duration_ms": int(duration * 1000),
        }
        path = f"evals/reports/results/prompt-diff-{int(time.time())}.json"
        with open(path, "w") as f:
            json.dump(output, f, indent=2)
        print(f"\nSaved: {path}")

    sys.exit(1 if regressions > 0 else 0)


if __name__ == "__main__":
    main()
