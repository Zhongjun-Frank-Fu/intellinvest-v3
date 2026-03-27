"""
Dimension 1: Answer Correctness Evaluator.

Combines DeepEval G-Eval with custom IntelliInvest metrics.

Metrics:
  - G-Eval (overall quality) — requires AI tokens
  - Answer Relevancy — requires AI tokens
  - Intent Accuracy — zero AI tokens
  - Card Type Accuracy — zero AI tokens
  - Schema Compliance — zero AI tokens
"""
import json
from typing import Optional
from deepeval.test_case import LLMTestCase
from deepeval.metrics import GEval, AnswerRelevancyMetric
from deepeval.test_case import LLMTestCaseParams

from evals.metrics.intent_accuracy import IntentAccuracyMetric
from evals.metrics.card_type_accuracy import CardTypeAccuracyMetric
from evals.metrics.schema_compliance import SchemaComplianceMetric


# G-Eval criteria for financial AI assistant
GEVAL_CRITERIA = """
Evaluate the AI financial assistant's response quality on these criteria:
1. Relevance: Does the response address the user's specific question or request?
2. Accuracy: Are financial terms, concepts, and data used correctly?
3. Completeness: Does the response provide sufficient information without being overwhelming?
4. Clarity: Is the response easy to understand for the target audience?
5. Actionability: Does the response provide concrete next steps or actionable insights?
Score from 0 to 1 where 1 is perfect.
"""


def create_correctness_metrics(use_ai: bool = True) -> list:
    """
    Create the Dimension 1 metric suite.

    Args:
        use_ai: If True, include G-Eval and Answer Relevancy (costs tokens).
                If False, only include zero-token custom metrics.
    """
    metrics = []

    # Zero-token custom metrics (always included)
    metrics.append(IntentAccuracyMetric(threshold=0.95))
    metrics.append(CardTypeAccuracyMetric(threshold=0.90))
    metrics.append(SchemaComplianceMetric(threshold=1.0))

    # AI-powered metrics (optional, costs tokens)
    if use_ai:
        metrics.append(GEval(
            name="FinancialQuality",
            criteria=GEVAL_CRITERIA,
            evaluation_params=[LLMTestCaseParams.ACTUAL_OUTPUT, LLMTestCaseParams.INPUT],
            threshold=0.7,
        ))
        metrics.append(AnswerRelevancyMetric(threshold=0.8))

    return metrics


def build_test_case(
    golden: dict,
    actual_response: dict,
) -> LLMTestCase:
    """
    Build a DeepEval LLMTestCase from a golden test case + actual API response.

    Args:
        golden: GoldenTestCase from dataset
        actual_response: Raw API response data
    """
    input_text = golden["input"].get("message", "")
    expected_output = golden.get("expected_output", {})

    # Serialize actual response for comparison
    actual_output_str = json.dumps(actual_response, ensure_ascii=False) if isinstance(actual_response, dict) else str(actual_response)

    # Expected output: use response_text if available, else full JSON
    expected_str = expected_output.get("response_text", json.dumps(expected_output, ensure_ascii=False)) if expected_output else ""

    return LLMTestCase(
        input=input_text,
        actual_output=actual_output_str,
        expected_output=expected_str if expected_str else None,
        context=[golden.get("context", "")] if golden.get("context") else None,
        additional_metadata={
            "test_case_id": golden["id"],
            "intent": golden["intent"],
            "expected_intent": golden.get("expected_intent"),
            "expected_card_type": golden.get("expected_card_type"),
            "language": golden["language"],
            "difficulty": golden["difficulty"],
            "tags": golden.get("tags", []),
        },
    )


def evaluate_single(
    golden: dict,
    actual_response: dict,
    use_ai: bool = True,
) -> dict:
    """
    Evaluate a single test case across all Dimension 1 metrics.

    Returns:
        {
            "test_case_id": "...",
            "metrics": {
                "IntentAccuracy": {"score": 1.0, "passed": True, "reason": "..."},
                "CardTypeAccuracy": {"score": 1.0, "passed": True, "reason": "..."},
                ...
            },
            "overall_passed": True/False,
        }
    """
    test_case = build_test_case(golden, actual_response)
    metrics = create_correctness_metrics(use_ai=use_ai)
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
                "reason": f"Evaluation error: {str(e)}",
            }

    overall = all(r["passed"] for r in results.values())

    return {
        "test_case_id": golden["id"],
        "dimension": "correctness",
        "metrics": results,
        "overall_passed": overall,
    }
