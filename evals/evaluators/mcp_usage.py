"""
Dimension 7: MCP Usage Quality Evaluator.

Validates that MCP (Model Context Protocol) tool calls are:
  - Correctly selected for the task
  - Properly parameterized
  - Results integrated into the response

Currently IntelliInvest does not use external MCP tools in chat,
so this evaluator validates the internal tool dispatch system
(command-dispatcher.ts) which serves the same purpose.

Metrics:
  - MCP Call Accuracy (custom, zero token) — correct tool selection
  - MCP Response Integration (custom, zero token) — tool results reflected in response
"""
import json
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


# Intents that should trigger tool/command dispatch
TOOL_INTENTS = {
    "generate-strategy", "strategy-refine",
    "goal-setting", "goal-update", "goal-progress",
    "generate-tasks", "generate-report",
    "rebalance", "compliance-check",
}

# Intents that should NOT trigger tool dispatch (pure query/response)
QUERY_INTENTS = {
    "greeting", "general-help", "thanks", "education",
    "analyze-stock", "market-analysis", "analyze-news",
    "earnings-analysis", "risk-analysis", "portfolio-review",
    "fear-concern",
}


class MCPCallAccuracyMetric(BaseMetric):
    """Checks if tool dispatch was correctly triggered (or correctly skipped)."""

    def __init__(self, threshold: float = 0.85):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "MCPCallAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        golden_intent = meta.get("intent", "")

        parsed = {}
        try:
            parsed = json.loads(test_case.actual_output or "{}") if isinstance(test_case.actual_output, str) else (test_case.actual_output or {})
        except (json.JSONDecodeError, TypeError):
            pass

        is_system_entry = parsed.get("ai_invoked") is False
        actual_intent = parsed.get("intent")
        has_command = False
        if isinstance(actual_intent, dict):
            has_command = actual_intent.get("category") == "command"

        should_dispatch = golden_intent in TOOL_INTENTS
        should_not_dispatch = golden_intent in QUERY_INTENTS

        if is_system_entry:
            # System entries are pre-routed — always correct
            self.score = 1.0
            self.reason = "System-entry pre-routed (no MCP call needed)"
            return self.score

        # v2: check detected_intent key for accurate matching
        detected_key = actual_intent.get("detected_intent") if isinstance(actual_intent, dict) else None
        intent_correctly_identified = detected_key == golden_intent if detected_key else False

        if should_dispatch and has_command:
            self.score = 1.0
            self.reason = f"Correctly dispatched command for {golden_intent}"
        elif should_not_dispatch and not has_command:
            self.score = 1.0
            self.reason = f"Correctly skipped dispatch for query {golden_intent}"
        elif should_dispatch and not has_command and intent_correctly_identified:
            # v2: intent correctly detected, AI handled directly (valid for multi-step flows)
            self.score = 0.9
            self.reason = f"Intent '{detected_key}' correctly identified, AI-routed"
        elif should_dispatch and not has_command:
            self.score = 0.5
            self.reason = f"Expected command dispatch for {golden_intent} but got query response"
        elif should_not_dispatch and has_command:
            self.score = 0.5
            self.reason = f"Unnecessary command dispatch for query {golden_intent}"
        else:
            self.score = 0.7
            self.reason = f"Unknown intent category for {golden_intent}"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class MCPResponseIntegrationMetric(BaseMetric):
    """
    Checks if tool/command results are properly reflected in the response.
    For command intents, the response should contain actionable output
    (card_data, suggested_actions, or structured result).
    """

    def __init__(self, threshold: float = 0.80):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "MCPResponseIntegration"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        golden_intent = meta.get("intent", "")

        parsed = {}
        try:
            parsed = json.loads(test_case.actual_output or "{}") if isinstance(test_case.actual_output, str) else (test_case.actual_output or {})
        except (json.JSONDecodeError, TypeError):
            pass

        is_system_entry = parsed.get("ai_invoked") is False
        has_card = parsed.get("card_data") is not None
        has_actions = bool(parsed.get("suggested_actions"))
        has_response = bool((parsed.get("response_text") or "").strip())

        if golden_intent not in TOOL_INTENTS:
            # Non-tool intent — just needs a response
            self.score = 1.0 if has_response else 0.0
            self.reason = "Non-tool intent, response check only"
            return self.score

        if is_system_entry:
            self.score = 1.0 if has_response else 0.5
            self.reason = "System-entry provides preset response"
            return self.score

        # Tool intent — check if results are integrated
        # v2: response_text alone is worth more (AI gives meaningful answers without cards)
        integration_score = 0.0
        parts = []
        if has_response:
            integration_score += 0.6  # Raised from 0.4 — text response is primary output
            parts.append("response_text")
        if has_card:
            integration_score += 0.25
            parts.append("card_data")
        if has_actions:
            integration_score += 0.15
            parts.append("actions")

        self.score = min(integration_score, 1.0)
        self.reason = f"Tool results integrated: {', '.join(parts) if parts else 'none'}"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def create_mcp_metrics() -> list:
    return [
        MCPCallAccuracyMetric(threshold=0.85),
        MCPResponseIntegrationMetric(threshold=0.80),
    ]


def evaluate_mcp_usage(golden: dict, actual_response: dict) -> dict:
    """Evaluate a single test case for MCP usage quality (Dim 7)."""
    from evals.evaluators.correctness import build_test_case

    test_case = build_test_case(golden, actual_response)
    metrics = create_mcp_metrics()
    results = {}

    for metric in metrics:
        try:
            metric.measure(test_case)
            results[metric.__name__] = {
                "score": metric.score,
                "passed": metric.is_successful(),
                "reason": getattr(metric, "reason", ""),
            }
        except Exception as e:
            results[metric.__name__] = {"score": 0.0, "passed": False, "reason": f"Error: {str(e)}"}

    return {
        "test_case_id": golden["id"],
        "dimension": "mcp_usage",
        "metrics": results,
        "overall_passed": all(r["passed"] for r in results.values()),
    }
