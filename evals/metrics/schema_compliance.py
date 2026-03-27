"""
Schema Compliance Metric — Validates AI output against expected JSON structure.

Mirrors the AJV validation in the TypeScript orchestrator.
Zero AI tokens — pure schema check.
"""
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


# Required fields by response type
REQUIRED_CHAT_FIELDS = {"response_text", "conversation_id"}
REQUIRED_SYSTEM_ENTRY_FIELDS = {"response_text", "conversation_id", "ai_invoked"}

# Optional but expected fields
OPTIONAL_CHAT_FIELDS = {
    "intent", "suggested_actions", "requires_confirmation",
    "card_data", "emotion", "ai_run_id", "usage",
    "_setup_state", "_session_state",
    # System-entry additional fields
    "user_message", "session_state",
}


class SchemaComplianceMetric(BaseMetric):
    """Validates that AI response conforms to expected JSON schema."""

    def __init__(self, threshold: float = 1.0):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "SchemaCompliance"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        actual_output = test_case.actual_output or ""

        try:
            import json
            parsed = json.loads(actual_output) if isinstance(actual_output, str) else actual_output
        except (json.JSONDecodeError, TypeError):
            self.score = 0.0
            self.reason = "Output is not valid JSON"
            return self.score

        if not isinstance(parsed, dict):
            self.score = 0.0
            self.reason = f"Expected dict, got {type(parsed).__name__}"
            return self.score

        # Detect response type and check required fields
        is_system_entry = parsed.get("ai_invoked") is False
        required = REQUIRED_SYSTEM_ENTRY_FIELDS if is_system_entry else REQUIRED_CHAT_FIELDS
        missing = required - set(parsed.keys())
        if missing:
            self.score = 0.0
            self.reason = f"Missing required fields: {missing}"
            return self.score

        # Check response_text is non-empty string
        if not isinstance(parsed.get("response_text"), str) or not parsed["response_text"].strip():
            self.score = 0.5
            self.reason = "response_text is empty or not a string"
            return self.score

        # Check card_data structure if present
        card_data = parsed.get("card_data")
        if card_data is not None:
            if not isinstance(card_data, dict):
                self.score = 0.5
                self.reason = f"card_data should be dict, got {type(card_data).__name__}"
                return self.score
            if "card_type" not in card_data:
                self.score = 0.5
                self.reason = "card_data missing 'card_type' field"
                return self.score

        self.score = 1.0
        self.reason = "Schema compliant"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold
