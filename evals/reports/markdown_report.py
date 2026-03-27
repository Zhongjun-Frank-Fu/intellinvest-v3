"""
Markdown Report Generator — Produces PR comment and standalone reports.

Formats evaluation results as GitHub-flavored Markdown with:
  - Summary table (pass/fail per dimension)
  - Metric detail tables
  - Regression detection (vs baseline)
  - Cost breakdown
"""
from datetime import datetime
from typing import Optional


def generate_pr_comment(summary: dict, baseline: Optional[dict] = None) -> str:
    """Generate a Markdown PR comment from evaluation summary."""
    lines = []

    # Header
    mode = summary.get("mode", "unknown")
    passed = summary.get("passed", 0)
    total = summary.get("total", 0)
    rate = summary.get("pass_rate", 0)
    status_emoji = "✅" if rate >= 0.8 else "⚠️" if rate >= 0.6 else "❌"

    lines.append(f"## {status_emoji} AI Evaluation Report — `{mode}`")
    lines.append("")
    lines.append(f"**Results**: {passed}/{total} passed ({rate:.1%}) | "
                 f"**Tokens**: {summary.get('tokens_used', 0):,} | "
                 f"**Duration**: {summary.get('duration_ms', 0) / 1000:.1f}s")
    lines.append("")

    # Dimension summary table
    lines.append("### Dimension Scores")
    lines.append("")
    lines.append("| Dimension | Pass Rate | Metrics | Status |")
    lines.append("|-----------|-----------|---------|--------|")

    dimensions = summary.get("dimensions", {})
    for dim_name, dim_data in sorted(dimensions.items()):
        dim_total = dim_data.get("total", 0)
        dim_passed = dim_data.get("passed", 0)
        dim_rate = dim_passed / dim_total if dim_total else 0
        dim_status = "✅" if dim_rate >= 0.8 else "⚠️" if dim_rate >= 0.6 else "❌"
        metric_count = len(dim_data.get("metrics", {}))
        lines.append(f"| {dim_name} | {dim_passed}/{dim_total} ({dim_rate:.0%}) | {metric_count} | {dim_status} |")

    lines.append("")

    # Metric details
    lines.append("### Metric Details")
    lines.append("")

    for dim_name, dim_data in sorted(dimensions.items()):
        lines.append(f"<details><summary><b>{dim_name}</b></summary>")
        lines.append("")
        lines.append("| Metric | Mean | Min | Max | Passed | Failed |")
        lines.append("|--------|------|-----|-----|--------|--------|")

        for m_name, m_data in sorted(dim_data.get("metrics", {}).items()):
            mean = m_data.get("mean", 0)
            mn = m_data.get("min", 0)
            mx = m_data.get("max", 0)
            mp = m_data.get("passed", 0)
            mf = m_data.get("failed", 0)

            # Regression detection
            regression = ""
            if baseline:
                base_dim = baseline.get("dimensions", {}).get(dim_name, {})
                base_metric = base_dim.get("metrics", {}).get(m_name, {})
                base_mean = base_metric.get("mean", 0)
                if base_mean > 0:
                    delta = mean - base_mean
                    if delta < -0.05:
                        regression = f" 📉 {delta:+.2f}"
                    elif delta > 0.05:
                        regression = f" 📈 {delta:+.2f}"

            lines.append(f"| {m_name} | {mean:.3f}{regression} | {mn:.2f} | {mx:.2f} | {mp} | {mf} |")

        lines.append("")
        lines.append("</details>")
        lines.append("")

    # Footer
    lines.append("---")
    lines.append(f"*Generated at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} by IntelliInvest AI Eval*")

    return "\n".join(lines)


def generate_full_report(summary: dict, results: list[dict]) -> str:
    """Generate a standalone Markdown report with full results."""
    lines = [generate_pr_comment(summary)]

    # Add failed test cases detail
    failed = [r for r in results if not r.get("overall_passed", True)]
    if failed:
        lines.append("")
        lines.append("### Failed Test Cases")
        lines.append("")
        lines.append("| Test Case | Dimension | Failed Metrics | Reason |")
        lines.append("|-----------|-----------|---------------|--------|")

        for r in failed[:20]:  # Limit to 20 for readability
            tc_id = r.get("test_case_id", "?")
            dim = r.get("dimension", "?")
            failed_metrics = [
                m for m, d in r.get("metrics", {}).items() if not d.get("passed")
            ]
            reasons = [
                r.get("metrics", {}).get(m, {}).get("reason", "")[:50]
                for m in failed_metrics[:2]
            ]
            lines.append(f"| `{tc_id}` | {dim} | {', '.join(failed_metrics)} | {'; '.join(reasons)} |")

        if len(failed) > 20:
            lines.append(f"\n*... and {len(failed) - 20} more failed cases*")

    return "\n".join(lines)
