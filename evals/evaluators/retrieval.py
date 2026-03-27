"""
Dimension 4: Retrieval Quality Evaluator (Stub).

Will be activated when IntelliInvest adds a vector knowledge base for
market research retrieval. Currently returns PASS with a notice.

Future metrics (RAGAS + Arize Phoenix):
  - Context Precision — retrieved chunks relevant to query
  - Context Recall — all relevant chunks retrieved
  - NDCG — ranking quality of retrieved results
  - Embedding Cluster Quality (Arize UMAP)
"""
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


class RetrievalStubMetric(BaseMetric):
    """Placeholder metric — returns PASS until vector search is implemented."""

    def __init__(self, threshold: float = 0.0):
        self.threshold = threshold
        self.score = 1.0
        self.reason = "Retrieval evaluation not yet active (no vector search)"

    @property
    def __name__(self):
        return "RetrievalQuality"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        # Check if context was provided (indicates RAG is active)
        if test_case.context and any(c.strip() for c in test_case.context):
            self.score = 0.5
            self.reason = "Context provided but RAGAS metrics not yet configured"
        else:
            self.score = 1.0
            self.reason = "No retrieval context (vector search not active)"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def create_retrieval_metrics() -> list:
    """Create Dimension 4 metrics. Stub until vector search is available."""
    return [RetrievalStubMetric()]


def evaluate_retrieval(golden: dict, actual_response: dict) -> dict:
    """Evaluate retrieval quality (stub)."""
    from evals.evaluators.correctness import build_test_case

    test_case = build_test_case(golden, actual_response)
    metrics = create_retrieval_metrics()
    results = {}

    for metric in metrics:
        metric.measure(test_case)
        results[metric.__name__] = {
            "score": metric.score,
            "passed": metric.is_successful(),
            "reason": metric.reason,
        }

    return {
        "test_case_id": golden["id"],
        "dimension": "retrieval",
        "metrics": results,
        "overall_passed": True,  # Stub always passes
    }
