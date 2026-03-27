"""
Card Type Accuracy Metric — Checks if the AI returns the correct card_type.

Zero AI tokens — pure comparison against golden dataset.
"""
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


class CardTypeAccuracyMetric(BaseMetric):
    """Measures whether the returned card_type matches expectation."""

    def __init__(self, threshold: float = 0.90):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "CardTypeAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        expected_card = test_case.additional_metadata.get("expected_card_type") if test_case.additional_metadata else None

        actual_output = test_case.actual_output or ""
        actual_card = None
        try:
            import json
            parsed = json.loads(actual_output) if isinstance(actual_output, str) else actual_output
            if isinstance(parsed, dict):
                cd = parsed.get("card_data")
                if isinstance(cd, dict):
                    actual_card = cd.get("card_type")
        except (json.JSONDecodeError, TypeError):
            pass

        if expected_card is None:
            # No card expected
            if actual_card is None:
                self.score = 1.0
                self.reason = "Correctly no card returned"
            else:
                self.score = 0.5  # Card returned when none expected (not terrible)
                self.reason = f"Unexpected card: {actual_card}"
            return self.score

        if actual_card == expected_card:
            self.score = 1.0
            self.reason = f"Card type matches: {expected_card}"
        elif actual_card is None:
            self.score = 0.0
            self.reason = f"Expected card '{expected_card}' but none returned"
        else:
            self.score = 0.0
            self.reason = f"Expected '{expected_card}', got '{actual_card}'"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold
