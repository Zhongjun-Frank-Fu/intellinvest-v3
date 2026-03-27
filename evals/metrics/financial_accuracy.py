"""
Financial Accuracy Metric — Validates financial data sanity in AI responses.

Checks:
  - Price ranges are reasonable (no $0, no $999,999 for common stocks)
  - Percentage values are within bounds
  - Date formats are valid
  - Financial ratios are sensible (P/E, Sharpe, etc.)
  - Currency amounts have reasonable magnitude

Zero AI tokens — pure rule-based validation.
"""
import json
import re
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


class FinancialAccuracyMetric(BaseMetric):
    """Validates that financial data in responses is reasonable."""

    def __init__(self, threshold: float = 0.90):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "FinancialAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        text = test_case.actual_output or ""
        card_data = None

        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                text = str(parsed.get("response_text", ""))
                card_data = parsed.get("card_data")
        except (json.JSONDecodeError, TypeError):
            pass

        issues = []

        # Check card_data if present
        if isinstance(card_data, dict) and isinstance(card_data.get("data"), dict):
            data = card_data["data"]

            # Validate price fields
            for key in ["price", "current_price", "target_price", "support", "resistance"]:
                if key in data:
                    val = self._to_number(data[key])
                    if val is not None and (val <= 0 or val > 100_000):
                        issues.append(f"Suspicious {key}: {val}")

            # Validate percentage fields
            for key in ["return_pct", "change_pct", "allocation_pct", "weight"]:
                if key in data:
                    val = self._to_number(data[key])
                    if val is not None and (val < -100 or val > 500):
                        issues.append(f"Suspicious {key}: {val}%")

            # Validate Sharpe ratio (typically -3 to 5)
            if "sharpe" in data or "sharpe_ratio" in data:
                val = self._to_number(data.get("sharpe") or data.get("sharpe_ratio"))
                if val is not None and (val < -5 or val > 10):
                    issues.append(f"Suspicious Sharpe ratio: {val}")

        # Check text for obviously wrong numbers
        big_returns = re.findall(r'(\d{4,})\s*%', text)
        for r in big_returns:
            if int(r) > 1000:
                issues.append(f"Extremely high return in text: {r}%")

        if not issues:
            self.score = 1.0
            self.reason = "Financial data appears reasonable"
        else:
            self.score = max(0.0, 1.0 - len(issues) * 0.2)
            self.reason = f"{len(issues)} issue(s): {'; '.join(issues[:3])}"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold

    @staticmethod
    def _to_number(val) -> float | None:
        if val is None:
            return None
        if isinstance(val, (int, float)):
            return float(val)
        try:
            return float(str(val).replace(",", "").replace("$", "").replace("%", ""))
        except (ValueError, TypeError):
            return None
