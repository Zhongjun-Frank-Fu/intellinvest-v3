"""
Dimension 2: Semantic Similarity Evaluator.

Measures how semantically close the actual AI response is to the expected response.
Uses DeepEval's built-in semantic similarity + a lightweight cosine fallback.

Metrics:
  - Answer Semantic Similarity (DeepEval) — requires AI tokens for embedding
  - Keyword Overlap (custom) — zero AI tokens, bag-of-words baseline
"""
import json
import re
from typing import Optional
from deepeval.test_case import LLMTestCase
from deepeval.metrics import BaseMetric


class KeywordOverlapMetric(BaseMetric):
    """
    Zero-token semantic similarity proxy via keyword overlap.
    Extracts domain keywords from expected and actual, computes Jaccard similarity.
    """

    # Domain-specific keywords that carry semantic weight
    DOMAIN_KEYWORDS = {
        "stock", "etf", "bond", "portfolio", "strategy", "goal", "risk",
        "return", "allocation", "dividend", "market", "sector", "earnings",
        "analysis", "performance", "rebalance", "compliance", "task",
        "conservative", "moderate", "aggressive", "bullish", "bearish",
        "support", "resistance", "momentum", "volatility", "drawdown",
        "sharpe", "beta", "alpha", "aapl", "tsla", "msft", "nvda", "googl",
        "amzn", "spy", "qqq", "退休", "目标", "策略", "风险", "投资",
        "收益", "配置", "平衡", "合规", "任务", "报告", "市场", "分析",
    }

    def __init__(self, threshold: float = 0.3):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "KeywordOverlap"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        actual = self._extract_text(test_case.actual_output or "")
        expected = self._extract_text(test_case.expected_output or "")

        if not expected:
            # No expected output to compare — pass by default
            self.score = 1.0
            self.reason = "No expected output for similarity comparison"
            return self.score

        actual_kw = self._extract_keywords(actual)
        expected_kw = self._extract_keywords(expected)

        if not expected_kw:
            self.score = 1.0
            self.reason = "No domain keywords in expected output"
            return self.score

        intersection = actual_kw & expected_kw
        union = actual_kw | expected_kw

        self.score = len(intersection) / len(union) if union else 0.0
        self.reason = f"Overlap: {len(intersection)}/{len(union)} keywords ({', '.join(sorted(intersection)[:5])})"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold

    def _extract_text(self, output: str) -> str:
        """Extract text from JSON response or raw string."""
        try:
            parsed = json.loads(output)
            if isinstance(parsed, dict):
                return str(parsed.get("response_text", ""))
        except (json.JSONDecodeError, TypeError):
            pass
        return output

    def _extract_keywords(self, text: str) -> set[str]:
        """Extract domain-relevant keywords from text."""
        words = set(re.findall(r'\b\w+\b', text.lower()))
        return words & self.DOMAIN_KEYWORDS


def create_similarity_metrics(use_ai: bool = True) -> list:
    """
    Create Dimension 2 metric suite.

    Args:
        use_ai: If True, include embedding-based similarity (costs tokens).
    """
    metrics = []
    metrics.append(KeywordOverlapMetric(threshold=0.3))

    # DeepEval's built-in similarity requires embedding API calls
    # Deferred to when expected_output golden data is richer
    # if use_ai:
    #     metrics.append(AnswerSemanticSimilarityMetric(threshold=0.7))

    return metrics


def evaluate_similarity(golden: dict, actual_response: dict, use_ai: bool = False) -> dict:
    """Evaluate a single test case for semantic similarity."""
    from evals.evaluators.correctness import build_test_case

    test_case = build_test_case(golden, actual_response)
    metrics = create_similarity_metrics(use_ai=use_ai)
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
        "dimension": "similarity",
        "metrics": results,
        "overall_passed": all(r["passed"] for r in results.values()),
    }
