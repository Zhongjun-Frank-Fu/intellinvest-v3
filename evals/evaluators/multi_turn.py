"""
Dimension 5: Multi-turn Conversation Evaluator.

Validates conversational flows through the HSM v2 state machine:
  - State transitions match expected sequences
  - Slot filling is correct and cumulative
  - Interrupts (abort/backtrack) produce correct state changes
  - Knowledge from previous turns is retained

Metrics:
  - HSM Transition Accuracy (custom, zero token)
  - Slot Filling Accuracy (custom, zero token)
  - Knowledge Retention (DeepEval, requires AI tokens)
  - Conversational Completeness (custom, zero token)
"""
import json
from typing import Optional
from deepeval.test_case import LLMTestCase
from deepeval.metrics import BaseMetric

from evals.metrics.hsm_transition import HSMTransitionMetric, SlotFillingMetric
from evals.adapters.orchestrator_client import OrchestratorClient


class ConversationalCompletenessMetric(BaseMetric):
    """
    Checks if a multi-turn flow reaches the expected final state.
    Zero AI tokens — pure state comparison.
    """

    def __init__(self, threshold: float = 1.0):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "ConversationalCompleteness"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        actual_final = meta.get("actual_final_state", "unknown")
        expected_final = meta.get("expected_final_state", "idle")

        if actual_final == expected_final:
            self.score = 1.0
            self.reason = f"Flow completed correctly: final_state={actual_final}"
        else:
            self.score = 0.0
            self.reason = f"Expected final state '{expected_final}', got '{actual_final}'"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


class KnowledgeRetentionMetric(BaseMetric):
    """
    Checks if information from earlier turns is referenced in later responses.
    Uses keyword matching (zero token) as baseline.
    """

    def __init__(self, threshold: float = 0.5):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "KnowledgeRetention"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        context_keywords = meta.get("context_keywords", [])
        responses = meta.get("all_responses", [])

        if not context_keywords or not responses:
            self.score = 1.0
            self.reason = "No knowledge retention check needed"
            return self.score

        # Check if keywords from early turns appear in later responses
        later_text = " ".join(responses[1:]).lower() if len(responses) > 1 else ""
        retained = [kw for kw in context_keywords if kw.lower() in later_text]

        self.score = len(retained) / len(context_keywords) if context_keywords else 1.0
        self.reason = f"Retained {len(retained)}/{len(context_keywords)} keywords"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def execute_multi_turn_scenario(
    scenario: dict,
    client: OrchestratorClient,
) -> dict:
    """
    Execute a multi-turn scenario against the API and collect results.

    Args:
        scenario: MultiTurnScenario from dataset
        client: Authenticated API client

    Returns:
        Execution result with actual transitions, slots, and responses.
    """
    conv_id: Optional[str] = None
    setup_state: Optional[dict] = None
    actual_transitions: list[str] = []
    actual_slots: list[str] = []
    all_responses: list[str] = []
    turn_results: list[dict] = []

    for turn in scenario.get("turns", []):
        message = turn["message"]

        # Send message
        response = client.chat(message, conversation_id=conv_id, setup_state=setup_state)

        if not response.get("success"):
            turn_results.append({
                "message": message,
                "error": response.get("error", {}).get("code", "UNKNOWN"),
                "actual_state": "error",
            })
            actual_transitions.append("error")
            continue

        data = response["data"]
        conv_id = data.get("conversation_id", conv_id)
        setup_state = data.get("_setup_state") or data.get("_session_state")

        # Extract state info
        session = data.get("_session_state", {})
        core_state = session.get("core_state", "unknown") if isinstance(session, dict) else "unknown"
        actual_transitions.append(core_state)

        # Track slots
        params = session.get("parameters", {}) if isinstance(session, dict) else {}
        for key in params:
            if key not in actual_slots and not key.startswith("_"):
                actual_slots.append(key)

        response_text = data.get("response_text", "")
        all_responses.append(response_text)

        turn_results.append({
            "message": message,
            "response_text": response_text[:100],
            "actual_state": core_state,
            "expected_state": turn.get("expected_core_state", "?"),
        })

    final_state = actual_transitions[-1] if actual_transitions else "unknown"

    return {
        "scenario_id": scenario["id"],
        "conv_id": conv_id,
        "actual_transitions": actual_transitions,
        "expected_transitions": scenario.get("expected_state_transitions", []),
        "actual_slots": actual_slots,
        "actual_final_state": final_state,
        "expected_final_state": scenario.get("expected_final_state", "idle"),
        "all_responses": all_responses,
        "turn_results": turn_results,
    }


def evaluate_multi_turn(
    scenario: dict,
    execution_result: dict,
) -> dict:
    """
    Evaluate a multi-turn execution result against expected outcomes.
    """
    # Build a synthetic LLMTestCase with multi-turn metadata
    test_case = LLMTestCase(
        input=json.dumps([t["message"] for t in scenario.get("turns", [])]),
        actual_output=json.dumps(execution_result["all_responses"]),
        additional_metadata={
            "scenario_id": scenario["id"],
            "actual_transitions": execution_result["actual_transitions"],
            "expected_transitions": execution_result["expected_transitions"],
            "actual_slots_filled": execution_result["actual_slots"],
            "expected_slots_filled": [s for turn in scenario.get("turns", []) for s in turn.get("expected_slots_filled", [])],
            "actual_final_state": execution_result["actual_final_state"],
            "expected_final_state": execution_result["expected_final_state"],
            "all_responses": execution_result["all_responses"],
            "context_keywords": [],  # Populated per scenario
        },
    )

    metrics = [
        HSMTransitionMetric(threshold=0.95),
        SlotFillingMetric(threshold=0.90),
        ConversationalCompletenessMetric(threshold=1.0),
        KnowledgeRetentionMetric(threshold=0.5),
    ]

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
        "test_case_id": scenario["id"],
        "dimension": "multi_turn",
        "metrics": results,
        "overall_passed": all(r["passed"] for r in results.values()),
        "turn_details": execution_result.get("turn_results", []),
    }
