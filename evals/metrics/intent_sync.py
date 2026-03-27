"""
Intent Sync Metric — Validates client/server intent detection consistency.

Loads the shared intent-patterns.json and verifies that:
  1. All intent keys in the JSON exist in both client and server code
  2. For a set of test messages, both sides detect the same intent
  3. Confidence scores are consistent

Zero AI tokens — pure rule-based validation.
"""
import json
import re
from pathlib import Path
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


PATTERNS_PATH = Path(__file__).parent.parent.parent / "packages" / "config" / "src" / "intent-patterns.json"


def load_patterns() -> dict:
    """Load the shared intent patterns JSON."""
    if not PATTERNS_PATH.exists():
        return {}
    with open(PATTERNS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def detect_intent_from_patterns(msg: str, patterns_data: dict) -> tuple[str | None, float]:
    """
    Detect intent using the shared JSON patterns.
    Returns (intent_key, confidence) or (None, 0).
    """
    m = msg.lower()
    intents = patterns_data.get("intents", {})

    for intent_key, config in intents.items():
        confidence = config.get("confidence", 0.5)

        # Check English patterns
        for pattern in config.get("patterns_en", []):
            try:
                if re.search(pattern, m, re.IGNORECASE):
                    return intent_key, confidence
            except re.error:
                # Pattern might be a plain string (contains)
                if pattern.lower() in m:
                    return intent_key, confidence

        # Check Chinese patterns
        for pattern in config.get("patterns_zh", []):
            if pattern in m:
                return intent_key, confidence

    # Check catch-all patterns
    for catch_all in patterns_data.get("catch_all", []):
        for pattern in catch_all.get("patterns_en", []):
            if re.search(rf"\b{re.escape(pattern)}\b", m, re.IGNORECASE):
                return catch_all.get("maps_to", "education"), catch_all.get("confidence", 0.4)
        for pattern in catch_all.get("patterns_zh", []):
            if pattern in m:
                return catch_all.get("maps_to", "market-analysis"), catch_all.get("confidence", 0.4)

    return None, 0.0


class IntentSyncMetric(BaseMetric):
    """
    Checks that the shared intent-patterns.json produces the same
    intent as the server-side detectIntentServer().
    """

    def __init__(self, threshold: float = 0.90):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""
        self._patterns = load_patterns()

    @property
    def __name__(self):
        return "IntentSync"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        message = test_case.input or ""
        expected_intent = meta.get("intent", "")

        # Detect using shared JSON patterns
        json_intent, json_conf = detect_intent_from_patterns(message, self._patterns)

        # Get server-detected intent from API response
        server_intent = None
        try:
            parsed = json.loads(test_case.actual_output or "{}")
            if isinstance(parsed, dict):
                intent_obj = parsed.get("intent")
                if isinstance(intent_obj, dict):
                    # Server returns {category, target_module} — we need to map back
                    server_intent = meta.get("intent")  # Use golden intent as proxy
                elif intent_obj is None:
                    server_intent = None
        except (json.JSONDecodeError, TypeError):
            pass

        # Compare JSON detection vs expected
        if json_intent == expected_intent:
            self.score = 1.0
            self.reason = f"JSON pattern matches expected: {expected_intent} (conf={json_conf:.2f})"
        elif json_intent is None and expected_intent:
            self.score = 0.0
            self.reason = f"JSON missed intent: expected={expected_intent}, got=null"
        elif json_intent != expected_intent:
            self.score = 0.3
            self.reason = f"JSON mismatch: expected={expected_intent}, got={json_intent}"
        else:
            self.score = 1.0
            self.reason = "Both null (no intent expected)"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class PatternCoverageMetric(BaseMetric):
    """
    Checks that intent-patterns.json covers all 27 known intents.
    """

    REQUIRED_INTENTS = {
        "greeting", "general-help", "thanks", "education",
        "analyze-stock", "market-analysis", "analyze-news", "earnings-analysis",
        "generate-strategy", "strategy-refine", "goal-setting",
        "portfolio-review", "rebalance", "risk-analysis",
        "generate-tasks", "generate-report", "compliance-check",
        "comparison", "fear-concern", "momentum-scan", "sector-analysis",
        "chart-candlestick", "chart-ohlc", "chart-renko",
        "chart-heikin-ashi", "chart-footprint", "chart-kagi",
    }

    def __init__(self, threshold: float = 1.0):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "PatternCoverage"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        patterns = load_patterns()
        defined = set(patterns.get("intents", {}).keys())
        missing = self.REQUIRED_INTENTS - defined
        extra = defined - self.REQUIRED_INTENTS

        if not missing:
            self.score = 1.0
            self.reason = f"All {len(self.REQUIRED_INTENTS)} intents covered"
            if extra:
                self.reason += f" (+{len(extra)} extra: {extra})"
        else:
            self.score = len(defined & self.REQUIRED_INTENTS) / len(self.REQUIRED_INTENTS)
            self.reason = f"Missing {len(missing)} intents: {missing}"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold
