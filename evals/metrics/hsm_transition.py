"""
HSM Transition Accuracy Metric — Validates state machine transitions in multi-turn flows.

Checks:
  - core_state matches expected at each turn
  - State transitions follow valid paths (no illegal jumps)
  - Slots are correctly filled across turns
  - Interrupt handling produces correct state changes

Zero AI tokens — pure comparison against expected transitions.
"""
import json
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


# Valid state transitions (from → set of valid targets)
VALID_TRANSITIONS: dict[str, set[str]] = {
    "idle": {"idle", "listening", "collecting", "responding"},
    "listening": {"idle", "collecting", "responding"},
    "collecting": {"idle", "collecting", "confirming"},
    "confirming": {"idle", "collecting", "waiting_tool", "responding"},
    "waiting_tool": {"idle", "collecting", "waiting_tool", "responding"},
    "responding": {"idle"},
}


class HSMTransitionMetric(BaseMetric):
    """Validates that HSM state transitions are correct across a multi-turn flow."""

    def __init__(self, threshold: float = 0.95):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "HSMTransitionAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        actual_transitions = meta.get("actual_transitions", [])
        expected_transitions = meta.get("expected_transitions", [])

        if not expected_transitions:
            self.score = 1.0
            self.reason = "No expected transitions to validate"
            return self.score

        issues = []

        # Check 1: Transition sequence length matches
        if len(actual_transitions) != len(expected_transitions):
            issues.append(f"Length mismatch: expected {len(expected_transitions)}, got {len(actual_transitions)}")

        # Check 2: Each transition matches expected
        matched = 0
        for i, (actual, expected) in enumerate(zip(actual_transitions, expected_transitions)):
            if actual == expected:
                matched += 1
            else:
                issues.append(f"Turn {i}: expected '{expected}', got '{actual}'")

        # Check 3: All transitions are valid (no illegal jumps)
        for i in range(1, len(actual_transitions)):
            prev = actual_transitions[i - 1]
            curr = actual_transitions[i]
            valid_targets = VALID_TRANSITIONS.get(prev, set())
            if curr not in valid_targets:
                issues.append(f"Illegal transition: {prev} → {curr}")

        total_checks = max(len(expected_transitions), 1)
        self.score = matched / total_checks if not issues else max(0.0, matched / total_checks - len(issues) * 0.1)
        self.reason = f"{matched}/{total_checks} correct" + (f", {len(issues)} issue(s)" if issues else "")

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class SlotFillingMetric(BaseMetric):
    """Validates that slots are correctly filled across turns."""

    def __init__(self, threshold: float = 0.90):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "SlotFillingAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        actual_slots = meta.get("actual_slots_filled", [])
        expected_slots = meta.get("expected_slots_filled", [])

        if not expected_slots:
            self.score = 1.0
            self.reason = "No expected slots to validate"
            return self.score

        expected_set = set(expected_slots)
        actual_set = set(actual_slots)

        matched = expected_set & actual_set
        missing = expected_set - actual_set
        extra = actual_set - expected_set

        self.score = len(matched) / len(expected_set) if expected_set else 1.0
        parts = [f"{len(matched)}/{len(expected_set)} slots filled"]
        if missing:
            parts.append(f"missing: {missing}")
        if extra:
            parts.append(f"extra: {extra}")
        self.reason = ", ".join(parts)

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold
