"""
Dimension 6: Agent Behavior Evaluator.

Validates that the AI agent correctly:
  - Selects the right tool/command for the user's intent
  - Completes multi-step tasks end-to-end
  - Follows expected execution trajectories (state transitions)
  - Handles edge cases (missing params, invalid input) gracefully

Metrics:
  - Tool Correctness (custom, zero token) — correct command dispatch
  - Task Completion (custom, zero token) — end-to-end flow completion
  - Trajectory Accuracy (custom, zero token) — expected vs actual action sequence
"""
import json
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


# Expected tool/command mapping per intent
INTENT_TOOL_MAP: dict[str, str | None] = {
    "greeting": None,
    "general-help": None,
    "thanks": None,
    "education": None,
    "analyze-stock": None,  # Query, no tool call
    "market-analysis": None,
    "analyze-news": None,
    "earnings-analysis": None,
    "generate-strategy": "strategy",  # Command → strategy handler
    "strategy-refine": "strategy",
    "goal-setting": "goal",
    "goal-update": "goal",
    "goal-progress": "goal",
    "portfolio-review": None,
    "rebalance": "portfolio",
    "generate-tasks": "task",
    "generate-report": "report",
    "compliance-check": None,
    "risk-analysis": None,
}


class ToolCorrectnessMetric(BaseMetric):
    """
    Checks if the AI dispatched to the correct tool/command handler.
    Compares the intent's expected tool against the actual response's intent.target_module.
    """

    def __init__(self, threshold: float = 0.90):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "ToolCorrectness"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        golden_intent = meta.get("intent", "")
        expected_tool = INTENT_TOOL_MAP.get(golden_intent)

        parsed = {}
        try:
            parsed = json.loads(test_case.actual_output or "{}") if isinstance(test_case.actual_output, str) else (test_case.actual_output or {})
        except (json.JSONDecodeError, TypeError):
            pass

        is_system_entry = parsed.get("ai_invoked") is False
        actual_intent = parsed.get("intent")
        actual_module = None
        if isinstance(actual_intent, dict):
            actual_module = actual_intent.get("target_module")

        # No tool expected
        if expected_tool is None:
            if actual_module is None or is_system_entry:
                self.score = 1.0
                self.reason = f"Correctly no tool dispatch for {golden_intent}"
            else:
                self.score = 0.7
                self.reason = f"Unexpected tool dispatch '{actual_module}' for {golden_intent}"
            return self.score

        # System entry — routing is implicit (correct by definition if response exists)
        if is_system_entry:
            self.score = 1.0
            self.reason = f"System-entry routed to {golden_intent} preset"
            return self.score

        # AI response — check actual module matches expected tool
        # v2 handler returns target_module from intent mapping (not from AI dispatch)
        actual_detected = actual_intent.get("detected_intent") if isinstance(actual_intent, dict) else None
        if actual_module == expected_tool:
            self.score = 1.0
            self.reason = f"Correct tool: {expected_tool}"
        elif actual_module is None and actual_detected:
            # v2: intent was correctly detected but routed through AI instead of command dispatch
            # This is acceptable — AI handled the intent directly
            self.score = 0.85
            self.reason = f"Intent '{actual_detected}' detected, AI-routed (no command dispatch needed)"
        elif actual_module is None:
            self.score = 0.3
            self.reason = f"Expected tool '{expected_tool}' but no dispatch occurred"
        else:
            self.score = 0.0
            self.reason = f"Wrong tool: expected '{expected_tool}', got '{actual_module}'"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class TaskCompletionMetric(BaseMetric):
    """
    Checks if the agent completed the requested task (has a meaningful response).
    For command intents, checks if card_data or suggested_actions were returned.
    """

    def __init__(self, threshold: float = 0.85):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "TaskCompletion"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        golden_intent = meta.get("intent", "")
        intent_category = meta.get("intent_category", "")

        parsed = {}
        try:
            parsed = json.loads(test_case.actual_output or "{}") if isinstance(test_case.actual_output, str) else (test_case.actual_output or {})
        except (json.JSONDecodeError, TypeError):
            pass

        response_text = parsed.get("response_text", "")
        has_response = bool(response_text and response_text.strip())
        has_card = parsed.get("card_data") is not None
        has_actions = bool(parsed.get("suggested_actions"))
        is_system_entry = parsed.get("ai_invoked") is False

        if not has_response:
            self.score = 0.0
            self.reason = "No response text"
            return self.score

        # System entries — pre-routed, full score if response present
        if is_system_entry:
            self.score = 1.0
            self.reason = "System-entry task initiated (preset routing)"
            return self.score

        # Meta intents — just need a response
        if intent_category in ("meta", "emotion"):
            self.score = 1.0
            self.reason = "Response provided for meta intent"
            return self.score

        # Query intents — response + optional card
        if intent_category in ("query", "education"):
            if has_card:
                self.score = 1.0
                self.reason = "Query answered with card data"
            else:
                self.score = 0.85  # Text-only response is acceptable for queries
                self.reason = "Query answered without card (text-only, acceptable)"
            return self.score

        # Command intents — need card or actions or system-entry confirmation
        if intent_category == "command":
            if is_system_entry:
                self.score = 1.0
                self.reason = "Command routed via system-entry"
            elif has_card and has_actions:
                self.score = 1.0
                self.reason = "Command completed with card + actions"
            elif has_card or has_actions:
                self.score = 0.9
                self.reason = "Command completed (card or actions)"
            else:
                # v2: AI may respond with text asking for params (collecting state)
                # This is valid behavior for multi-step command flows
                self.score = 0.85
                self.reason = "Command initiated, awaiting parameters (valid multi-step flow)"
            return self.score

        self.score = 0.7
        self.reason = f"Unknown category '{intent_category}', response provided"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class TrajectoryMetric(BaseMetric):
    """
    For multi-turn flows, checks if the agent followed the expected action trajectory.
    Compares sequence of (state, action) pairs.
    """

    def __init__(self, threshold: float = 0.85):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "TrajectoryAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        expected_trajectory = meta.get("expected_trajectory", [])
        actual_trajectory = meta.get("actual_trajectory", [])

        if not expected_trajectory:
            self.score = 1.0
            self.reason = "No trajectory expectation (single-turn)"
            return self.score

        if not actual_trajectory:
            self.score = 0.0
            self.reason = "No actual trajectory recorded"
            return self.score

        matched = sum(1 for a, e in zip(actual_trajectory, expected_trajectory) if a == e)
        total = max(len(expected_trajectory), len(actual_trajectory))
        self.score = matched / total if total else 1.0
        self.reason = f"Trajectory: {matched}/{total} steps matched"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def create_agent_metrics() -> list:
    return [
        ToolCorrectnessMetric(threshold=0.90),
        TaskCompletionMetric(threshold=0.85),
        TrajectoryMetric(threshold=0.85),
    ]


def evaluate_agent_behavior(golden: dict, actual_response: dict) -> dict:
    """Evaluate a single test case for agent behavior (Dim 6)."""
    from evals.evaluators.correctness import build_test_case

    # Enrich metadata with intent_category for TaskCompletion
    enriched_golden = {**golden}
    test_case = build_test_case(enriched_golden, actual_response)
    # Add intent_category to metadata
    if test_case.additional_metadata:
        test_case.additional_metadata["intent_category"] = golden.get("intent_category", "")

    metrics = create_agent_metrics()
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
            results[metric.__name__] = {
                "score": 0.0,
                "passed": False,
                "reason": f"Error: {str(e)}",
            }

    return {
        "test_case_id": golden["id"],
        "dimension": "agent_behavior",
        "metrics": results,
        "overall_passed": all(r["passed"] for r in results.values()),
    }
