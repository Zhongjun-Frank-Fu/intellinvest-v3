"""
Base Runner — Common infrastructure for all evaluation runners.

Features:
  - Budget tracking and enforcement
  - Rate limiting
  - Result aggregation
  - Report generation
"""
import os
import json
import time
from pathlib import Path
from typing import Optional
from datetime import datetime

from evals.adapters.orchestrator_client import OrchestratorClient


class BudgetExceeded(Exception):
    """Raised when evaluation token budget is exhausted."""
    pass


class EvalRunner:
    """Base class for evaluation runners."""

    def __init__(
        self,
        mode: str = "ci",
        max_tokens: Optional[int] = None,
        use_ai_metrics: bool = True,
        datasets_dir: Optional[str] = None,
    ):
        self.mode = mode
        self.max_tokens = max_tokens or int(os.getenv(f"EVAL_MAX_TOKENS_{mode.upper()}", "50000"))
        self.use_ai_metrics = use_ai_metrics
        self.datasets_dir = Path(datasets_dir or Path(__file__).parent.parent / "datasets")

        self.client = OrchestratorClient()
        self.results: list[dict] = []
        self.start_time = 0.0
        self.tokens_used = 0

        # Run metadata
        self.run_id = f"eval-{mode}-{datetime.now().strftime('%Y%m%d-%H%M%S')}"

    def load_dataset(self, filename: str) -> list[dict]:
        """Load a JSON dataset file."""
        path = self.datasets_dir / filename
        if not path.exists():
            raise FileNotFoundError(f"Dataset not found: {path}")
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    def check_budget(self, estimated_tokens: int = 500) -> bool:
        """Check if we have budget remaining."""
        if self.tokens_used + estimated_tokens > self.max_tokens:
            return False
        return True

    def record_result(self, result: dict) -> None:
        """Record a single evaluation result."""
        self.results.append({
            **result,
            "run_id": self.run_id,
            "timestamp": datetime.now().isoformat(),
        })

    def aggregate(self) -> dict:
        """Aggregate results into a summary."""
        if not self.results:
            return {"total": 0, "passed": 0, "failed": 0, "dimensions": {}}

        total = len(self.results)
        passed = sum(1 for r in self.results if r.get("overall_passed", False))
        failed = total - passed

        # Per-dimension aggregation
        dimensions: dict = {}
        for r in self.results:
            dim = r.get("dimension", "unknown")
            if dim not in dimensions:
                dimensions[dim] = {"total": 0, "passed": 0, "metrics": {}}
            dimensions[dim]["total"] += 1
            if r.get("overall_passed"):
                dimensions[dim]["passed"] += 1

            # Per-metric aggregation
            for metric_name, metric_data in r.get("metrics", {}).items():
                if metric_name not in dimensions[dim]["metrics"]:
                    dimensions[dim]["metrics"][metric_name] = {"scores": [], "passed": 0, "failed": 0}
                dimensions[dim]["metrics"][metric_name]["scores"].append(metric_data.get("score", 0))
                if metric_data.get("passed"):
                    dimensions[dim]["metrics"][metric_name]["passed"] += 1
                else:
                    dimensions[dim]["metrics"][metric_name]["failed"] += 1

        # Calculate means
        for dim_data in dimensions.values():
            for m_data in dim_data["metrics"].values():
                scores = m_data["scores"]
                m_data["mean"] = sum(scores) / len(scores) if scores else 0
                m_data["min"] = min(scores) if scores else 0
                m_data["max"] = max(scores) if scores else 0
                del m_data["scores"]  # Remove raw scores from summary

        duration_ms = int((time.time() - self.start_time) * 1000) if self.start_time else 0

        return {
            "run_id": self.run_id,
            "mode": self.mode,
            "total": total,
            "passed": passed,
            "failed": failed,
            "pass_rate": passed / total if total else 0,
            "dimensions": dimensions,
            "tokens_used": self.client.stats["total_tokens"],
            "requests": self.client.stats["requests"],
            "duration_ms": duration_ms,
            "timestamp": datetime.now().isoformat(),
        }

    def print_summary(self) -> None:
        """Print a formatted summary to stdout."""
        summary = self.aggregate()
        print(f"\n{'='*60}")
        print(f"Evaluation Run: {summary['run_id']}")
        print(f"Mode: {summary['mode']} | Duration: {summary['duration_ms']}ms")
        print(f"Results: {summary['passed']}/{summary['total']} passed ({summary['pass_rate']:.1%})")
        print(f"Tokens: {summary['tokens_used']} | Requests: {summary['requests']}")
        print(f"{'='*60}")

        for dim_name, dim_data in summary.get("dimensions", {}).items():
            print(f"\n  [{dim_name.upper()}] {dim_data['passed']}/{dim_data['total']} passed")
            for m_name, m_data in dim_data.get("metrics", {}).items():
                status = "PASS" if m_data["failed"] == 0 else "FAIL"
                print(f"    [{status}] {m_name}: mean={m_data['mean']:.3f} (min={m_data['min']:.2f}, max={m_data['max']:.2f})")

        print(f"\n{'='*60}")

    def save_results(self, output_dir: Optional[str] = None) -> str:
        """Save results to a JSON file."""
        out_dir = Path(output_dir or Path(__file__).parent.parent / "reports" / "results")
        out_dir.mkdir(parents=True, exist_ok=True)

        filename = f"{self.run_id}.json"
        path = out_dir / filename

        output = {
            "summary": self.aggregate(),
            "results": self.results,
        }

        with open(path, "w", encoding="utf-8") as f:
            json.dump(output, f, indent=2, ensure_ascii=False)

        return str(path)
