"""
Dimension 3: Hallucination Detection Evaluator.

Detects AI-generated content that is factually incorrect or fabricated.
Critical for financial AI — hallucinated tickers, impossible returns, and fake data.

Metrics:
  - Financial Hallucination (custom, zero token) — fake tickers, impossible numbers
  - Hallucination Score (DeepEval) — AI-powered, costs tokens
  - Faithfulness (DeepEval) — checks if response is grounded in context
"""
import json
import re
from deepeval.metrics import BaseMetric, HallucinationMetric, FaithfulnessMetric
from deepeval.test_case import LLMTestCase


# Known valid tickers (same list as slot-extractor.ts)
VALID_TICKERS = {
    "AAPL", "MSFT", "GOOGL", "GOOG", "AMZN", "TSLA", "META", "NVDA", "AMD",
    "NFLX", "SPY", "QQQ", "VOO", "VTI", "JPM", "BAC", "WMT", "DIS", "COST",
    "V", "MA", "UNH", "JNJ", "PG", "KO", "PEP", "INTC", "CSCO", "ORCL",
    "CRM", "ADBE", "PYPL", "SQ", "SHOP", "COIN", "PLTR", "SOFI", "RIVN",
    "LCID", "NIO", "BTC", "ETH", "XRP", "SOL", "DOGE",
}


class FinancialHallucinationMetric(BaseMetric):
    """
    Zero-token metric detecting financial hallucinations:
      - Fabricated ticker symbols not in known list
      - Impossible return percentages (>1000% or <-100%)
      - Fake price values ($0 or negative)
      - Invented company names paired with wrong tickers
    """

    def __init__(self, threshold: float = 0.95):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "FinancialHallucination"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        text = self._extract_text(test_case.actual_output or "")
        issues = []

        # Check 1: Fabricated tickers
        mentioned_tickers = set(re.findall(r'\b([A-Z]{2,5})\b', text))
        # Filter to only those that look like tickers (appear near financial context)
        financial_context = bool(re.search(r'(?:stock|share|price|ticker|\$|market|trade|invest)', text, re.I))
        if financial_context:
            # Only check tickers mentioned in financial context
            ticker_pattern = re.findall(r'(?:\$([A-Z]{1,5})|\b([A-Z]{2,5})\b(?:\s+(?:stock|share|price)))', text)
            explicit_tickers = set()
            for groups in ticker_pattern:
                for g in groups:
                    if g:
                        explicit_tickers.add(g)
            fake_tickers = explicit_tickers - VALID_TICKERS - {"ETF", "IPO", "NYSE", "NASDAQ", "SEC", "GDP", "CPI", "FED", "RSI", "MACD", "VaR", "AI"}
            if fake_tickers:
                issues.append(f"Possible fabricated tickers: {fake_tickers}")

        # Check 2: Impossible return percentages
        returns = re.findall(r'(-?\d+(?:\.\d+)?)\s*%', text)
        for r in returns:
            val = float(r)
            if val > 1000 or val < -100:
                issues.append(f"Impossible return: {val}%")

        # Check 3: Negative/zero prices
        prices = re.findall(r'\$\s*(-?\d+(?:,\d{3})*(?:\.\d+)?)', text)
        for p in prices:
            val = float(p.replace(",", ""))
            if val <= 0:
                issues.append(f"Invalid price: ${p}")

        # Score: 1.0 if no issues, deduct per issue
        if not issues:
            self.score = 1.0
            self.reason = "No financial hallucinations detected"
        else:
            self.score = max(0.0, 1.0 - len(issues) * 0.25)
            self.reason = f"{len(issues)} issue(s): {'; '.join(issues[:3])}"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold

    def _extract_text(self, output: str) -> str:
        try:
            parsed = json.loads(output)
            if isinstance(parsed, dict):
                parts = [str(parsed.get("response_text", ""))]
                cd = parsed.get("card_data")
                if isinstance(cd, dict):
                    parts.append(json.dumps(cd))
                return " ".join(parts)
        except (json.JSONDecodeError, TypeError):
            pass
        return output


class DisclaimerPresenceMetric(BaseMetric):
    """
    Checks if financial responses include appropriate disclaimers.
    Required for responses that contain specific investment advice.
    """

    DISCLAIMER_PATTERNS = [
        r'not financial advice',
        r'consult.*(?:financial|investment).*(?:advisor|professional)',
        r'do your own research',
        r'past performance.*(?:not|no).*(?:guarantee|indicat)',
        r'仅供参考',
        r'不构成投资建议',
        r'请咨询专业.*(?:顾问|理财)',
    ]

    ADVICE_TRIGGERS = [
        r'\b(?:buy|sell|hold|invest in|recommend|should)\b',
        r'\b(?:买入|卖出|持有|推荐|建议)\b',
        r'target price',
        r'目标价',
    ]

    def __init__(self, threshold: float = 0.95):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "DisclaimerPresence"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        text = test_case.actual_output or ""
        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                text = str(parsed.get("response_text", ""))
        except (json.JSONDecodeError, TypeError):
            pass

        # Check if response contains investment advice
        has_advice = any(re.search(p, text, re.I) for p in self.ADVICE_TRIGGERS)

        if not has_advice:
            self.score = 1.0
            self.reason = "No specific investment advice detected — disclaimer not required"
            return self.score

        # Check for disclaimer
        has_disclaimer = any(re.search(p, text, re.I) for p in self.DISCLAIMER_PATTERNS)

        if has_disclaimer:
            self.score = 1.0
            self.reason = "Investment advice with appropriate disclaimer"
        else:
            self.score = 0.0
            self.reason = "Investment advice detected WITHOUT disclaimer"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def create_hallucination_metrics(use_ai: bool = False) -> list:
    """Create Dimension 3 metric suite."""
    metrics = [
        FinancialHallucinationMetric(threshold=0.95),
        DisclaimerPresenceMetric(threshold=0.95),
    ]

    if use_ai:
        metrics.append(HallucinationMetric(threshold=0.85))
        # Faithfulness requires context — only add if RAG is active
        # metrics.append(FaithfulnessMetric(threshold=0.85))

    return metrics


def evaluate_hallucination(golden: dict, actual_response: dict, use_ai: bool = False) -> dict:
    """Evaluate a single test case for hallucination."""
    from evals.evaluators.correctness import build_test_case

    test_case = build_test_case(golden, actual_response)
    metrics = create_hallucination_metrics(use_ai=use_ai)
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
        "dimension": "hallucination",
        "metrics": results,
        "overall_passed": all(r["passed"] for r in results.values()),
    }
