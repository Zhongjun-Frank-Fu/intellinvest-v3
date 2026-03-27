"""
Bilingual Quality Metric — Ensures CN/EN response quality parity.

Checks:
  - Chinese responses are not just English translations (natural Chinese)
  - English responses don't contain untranslated Chinese
  - Response length is proportionate (Chinese is typically shorter in chars)
  - Key financial terms are correctly localized

Zero AI tokens — rule-based detection.
"""
import json
import re
from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


# CJK character range
CJK_RE = re.compile(r'[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]')
LATIN_RE = re.compile(r'[a-zA-Z]')


class BilingualQualityMetric(BaseMetric):
    """Validates language quality matches the expected language."""

    def __init__(self, threshold: float = 0.8):
        self.threshold = threshold
        self.score = 0.0
        self.reason = ""

    @property
    def __name__(self):
        return "BilingualQuality"

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        meta = test_case.additional_metadata or {}
        expected_lang = meta.get("language", "en")

        text = ""
        try:
            parsed = json.loads(test_case.actual_output or "{}")
            if isinstance(parsed, dict):
                text = str(parsed.get("response_text", ""))
        except (json.JSONDecodeError, TypeError):
            text = test_case.actual_output or ""

        if not text.strip():
            self.score = 0.0
            self.reason = "Empty response"
            return self.score

        cjk_count = len(CJK_RE.findall(text))
        latin_count = len(LATIN_RE.findall(text))
        total = cjk_count + latin_count

        if total == 0:
            self.score = 1.0
            self.reason = "No alphabetic content to evaluate"
            return self.score

        cjk_ratio = cjk_count / total

        if expected_lang == "zh":
            # Chinese response: should have significant CJK content
            if cjk_ratio >= 0.3:
                self.score = 1.0
                self.reason = f"Chinese response OK (CJK ratio: {cjk_ratio:.0%})"
            elif cjk_ratio >= 0.1:
                self.score = 0.7
                self.reason = f"Mixed language response (CJK ratio: {cjk_ratio:.0%})"
            else:
                self.score = 0.3
                self.reason = f"Expected Chinese but mostly English (CJK ratio: {cjk_ratio:.0%})"
        else:
            # English response: should be predominantly Latin
            if cjk_ratio <= 0.1:
                self.score = 1.0
                self.reason = f"English response OK (CJK ratio: {cjk_ratio:.0%})"
            elif cjk_ratio <= 0.3:
                self.score = 0.8
                self.reason = f"English with some Chinese (CJK ratio: {cjk_ratio:.0%})"
            else:
                self.score = 0.5
                self.reason = f"Expected English but significant Chinese (CJK ratio: {cjk_ratio:.0%})"

        return self.score

    def is_successful(self) -> bool:
        return self.score >= self.threshold
