"""
Intent Accuracy Metric — Custom DeepEval metric for intent classification.

Checks if the AI correctly identifies the user's intent category and target module.
Zero AI tokens — pure comparison against golden dataset.

Handles three response paths:
  1. System-entry (/v3/chat/system-entry) — no `intent` field, validated via `ai_invoked=false`
  2. V1 handler (/v3/chat) — `intent: {category, target_module, target_command, confidence}`
  3. V2 handler (/v3/chat, HSM_V2) — `intent: {category, target_module} | null`
"""
import json
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


class IntentAccuracyMetric(BaseMetric):
    """Measures whether the detected intent matches the expected intent."""

    def __init__(self, threshold: float = 0.95):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "IntentAccuracy"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        expected = meta.get("expected_intent")
        golden_intent = meta.get("intent", "")  # The intent key from golden data (e.g., "greeting")

        # Parse actual API response
        actual_intent = None
        actual_detected_key = None  # v2: detected_intent key (e.g., "analyze-stock")
        is_system_entry = False
        parsed = {}
        try:
            parsed = json.loads(test_case.actual_output or "{}") if isinstance(test_case.actual_output, str) else (test_case.actual_output or {})
            if isinstance(parsed, dict):
                actual_intent = parsed.get("intent")
                is_system_entry = parsed.get("ai_invoked") is False
                # v2 response includes detected_intent key inside intent object
                if isinstance(actual_intent, dict):
                    actual_detected_key = actual_intent.get("detected_intent")
        except (json.JSONDecodeError, TypeError):
            pass

        # ── Case 1: No expected intent (meta: greeting, thanks, help, education) ──
        if expected is None:
            if actual_intent is None or is_system_entry:
                self.score = 1.0
                self.reason = f"Correctly no intent (meta/{golden_intent})"
            else:
                # AI returned an intent when none was expected — partial credit
                self.score = 0.7
                self.reason = f"Unexpected intent returned for meta/{golden_intent}: {_fmt(actual_intent)}"
            return self.score

        # ── Case 2: System-entry response (no AI, no intent field) ──
        if is_system_entry:
            # System-entry uses preset routing (zero AI tokens). The intent was
            # correctly matched at the API layer (otherwise system-entry would 404).
            # Full score: the intent accuracy for system-entry is the routing accuracy.
            has_response = bool(parsed.get("response_text", "").strip())
            if has_response:
                self.score = 1.0
                self.reason = f"System-entry routed correctly via preset intent"
            else:
                self.score = 0.5
                self.reason = "System-entry but empty response"
            return self.score

        # ── Case 2b: v2 response has detected_intent key — direct match ──
        if actual_detected_key:
            if actual_detected_key == golden_intent:
                self.score = 1.0
                self.reason = f"Detected intent matches: {golden_intent}"
                return self.score
            # Check if it's a close match (same category at least)
            if expected and isinstance(expected, dict) and isinstance(actual_intent, dict):
                cat_match = expected.get("category") == actual_intent.get("category")
                mod_match = expected.get("target_module") == actual_intent.get("target_module") if expected.get("target_module") else True
                if cat_match and mod_match:
                    self.score = 0.8
                    self.reason = f"Category+module match, intent key differs: expected={golden_intent}, got={actual_detected_key}"
                    return self.score
                if cat_match:
                    self.score = 0.6
                    self.reason = f"Category matches, different intent: expected={golden_intent}, got={actual_detected_key}"
                    return self.score

        # ── Case 3: AI response but intent is null/missing ──
        if actual_intent is None:
            # Check if the response text addresses the expected intent topic
            response_text = parsed.get("response_text", "").lower() if isinstance(parsed, dict) else ""
            topic_keywords = _get_topic_keywords(golden_intent)
            topic_hit = any(kw in response_text for kw in topic_keywords) if topic_keywords else False

            if topic_hit:
                self.score = 0.6
                self.reason = f"No intent field but response addresses {golden_intent} topic"
            else:
                self.score = 0.0
                self.reason = f"No intent in response, expected {_fmt(expected)}"
            return self.score

        # ── Case 4: Both expected and actual are dicts — compare fields ──
        if isinstance(expected, dict) and isinstance(actual_intent, dict):
            cat_match = True
            mod_match = True

            if expected.get("category"):
                cat_match = expected["category"] == actual_intent.get("category")
            if expected.get("target_module"):
                mod_match = expected["target_module"] == actual_intent.get("target_module")

            if cat_match and mod_match:
                self.score = 1.0
                self.reason = "Intent fully matches"
            elif cat_match:
                self.score = 0.7
                self.reason = f"Category matches ({expected.get('category')}), module mismatch: expected={expected.get('target_module')}, got={actual_intent.get('target_module')}"
            else:
                self.score = 0.0
                self.reason = f"Category mismatch: expected={expected.get('category')}, got={actual_intent.get('category')}"
            return self.score

        # ── Case 5: Format mismatch (string vs dict, etc.) ──
        # Try loose matching: if actual_intent is a string, compare to expected category
        if isinstance(actual_intent, str) and isinstance(expected, dict):
            if actual_intent == expected.get("category"):
                self.score = 0.8
                self.reason = f"Intent string '{actual_intent}' matches expected category"
            else:
                self.score = 0.0
                self.reason = f"Format mismatch: expected dict, got string '{actual_intent}'"
            return self.score

        self.score = 0.0
        self.reason = f"Unhandled format: expected={type(expected).__name__}, actual={type(actual_intent).__name__}"
        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold


def _fmt(obj) -> str:
    """Format an object for display in reasons."""
    if obj is None:
        return "null"
    if isinstance(obj, dict):
        parts = [f"{k}={v}" for k, v in obj.items() if v is not None]
        return "{" + ", ".join(parts[:3]) + "}"
    return str(obj)[:30]


def _get_topic_keywords(intent: str) -> list[str]:
    """Get topic keywords for an intent to do loose response matching."""
    TOPIC_MAP: dict[str, list[str]] = {
        "analyze-stock": ["stock", "price", "analysis", "technical", "support", "resistance", "股票", "分析"],
        "market-analysis": ["market", "index", "sector", "trend", "economy", "市场", "行情"],
        "analyze-news": ["news", "headline", "sentiment", "新闻", "头条"],
        "earnings-analysis": ["earnings", "revenue", "eps", "quarterly", "财报", "营收"],
        "generate-strategy": ["strategy", "allocation", "plan", "策略", "配置"],
        "strategy-refine": ["refine", "optimize", "improve", "adjust", "优化", "调整"],
        "goal-setting": ["goal", "target", "objective", "目标"],
        "portfolio-review": ["portfolio", "holdings", "position", "投资组合", "持仓"],
        "risk-analysis": ["risk", "var", "drawdown", "volatility", "风险", "波动"],
        "rebalance": ["rebalance", "reallocate", "redistribute", "再平衡", "配置"],
        "generate-tasks": ["task", "action", "todo", "任务", "待办"],
        "generate-report": ["report", "performance", "summary", "报告", "绩效"],
        "compliance-check": ["compliance", "regulation", "rule", "合规"],
    }
    return TOPIC_MAP.get(intent, [])
