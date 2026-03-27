"""
Golden Dataset Schema — Type definitions for evaluation test cases.

All datasets are JSON files in the datasets/ directory.
TypedDict definitions here serve as documentation and validation.
"""
from typing import TypedDict, Optional, Literal


class GoldenTestCase(TypedDict):
    """A single evaluation test case for an AI use case."""
    id: str                          # "chat.respond.greeting.001"
    use_case: str                    # "chat.respond"
    intent: str                      # "greeting" | "analyze-stock" | ...
    intent_category: str             # "query" | "command" | "conversation" | "meta"
    language: str                    # "en" | "zh"
    input: dict                      # {"message": "...", "conversation_id": "..."}
    expected_output: dict            # Full expected JSON output shape
    expected_intent: Optional[dict]  # {"category": "query", "target_module": "market"}
    expected_card_type: Optional[str]  # "stock_analysis" | null
    context: str                     # Retrieved context (for RAG eval, empty if N/A)
    tags: list[str]                  # ["greeting", "casual", "no-card"]
    difficulty: str                  # "easy" | "medium" | "hard"


class TurnCase(TypedDict):
    """A single turn in a multi-turn conversation."""
    role: str                        # "user" | "system"
    message: str                     # User message or system entry intent
    expected_core_state: str         # "idle" | "collecting" | "confirming" | ...
    expected_slots_filled: list[str] # ["goal_title", "risk_tolerance"]
    expected_response_contains: list[str]  # Keywords expected in response


class MultiTurnScenario(TypedDict):
    """A multi-turn conversation scenario for HSM state machine evaluation."""
    id: str                          # "multi.strategy-flow.001"
    flow_id: str                     # HSM flow: "strategy-generation"
    description: str                 # Human-readable description
    turns: list[TurnCase]
    expected_final_state: str        # "idle" | "completed"
    expected_state_transitions: list[str]  # ["idle","collecting","confirming","responding","idle"]
    tags: list[str]                  # ["happy-path", "multi-step"]


# ─── Long-Context Verification (4 Layers × 8 Dimensions) ────────────────────

class TickerExpectation(TypedDict, total=False):
    ticker: str
    confidence_min: float

class SectorExpectation(TypedDict, total=False):
    code: str
    confidence_min: float

class EnrichedContextExpectation(TypedDict, total=False):
    """Expected fields from the EnrichedContext output of message-decomposer."""
    tickers: list[TickerExpectation]
    tickers_note: str                    # Free-text note when exact ticker list is uncertain
    sectors: list[SectorExpectation]
    style_hints_contains: str            # e.g. "growth"
    style_hints_note: str
    risk_preference: Optional[str]       # "conservative" | "moderate" | "aggressive" | null
    time_horizon: Optional[str]          # "short" | "medium" | "long" | null
    dialog_act: str                      # "command" | "inquiry" | "exploration" | "comparison" | "statement"
    is_complex: bool
    segments_min_count: int

class AnaphoraExpectation(TypedDict, total=False):
    """Expected anaphora resolution result."""
    detected: bool
    resolved_tickers: list[str]
    resolved_sectors: list[str]

class L1SemanticExpectation(TypedDict, total=False):
    """Layer 1: Semantic evaluator output expectations."""
    events_min_count: int
    primary_intent: Optional[str]
    secondary_intent: Optional[str]
    has_interrupt: bool
    has_confirmation: bool
    enriched_context: EnrichedContextExpectation
    anaphora: AnaphoraExpectation
    notes: str

class L2StateExpectation(TypedDict, total=False):
    """Layer 2: HSM state machine expectations."""
    expected_core_state: str             # "idle" | "listening" | "collecting" | "confirming" | "waiting_tool" | "responding"
    expected_active_flow: Optional[str]  # "strategy-generation" | "goal-management" | "task-management" | "report-generation" | null
    expected_transitions: list[str]      # Ordered state transition sequence
    notes: str

class CardValidation(TypedDict, total=False):
    """Fine-grained card field validation rules."""
    symbol_must_equal: str
    analysis_type_one_of: list[str]
    should_reference_sector: str
    form_should_prefill: list[str]
    period_should_exist: bool
    notes: str

class L3CardExpectation(TypedDict, total=False):
    """Layer 3: Card generation expectations."""
    expected_card_type: Optional[str]
    required_fields: list[str]
    validation: CardValidation
    notes: str

class L4SSEExpectation(TypedDict, total=False):
    """Layer 4: SSE event stream expectations."""
    expected_sequence: list[str]         # e.g. ["stream.start", "state.update", "stream.text", "stream.card", "stream.done"]
    card_count: int
    card_event_fields: list[str]         # e.g. ["card_type", "card_data"]
    state_update_fields: dict            # e.g. {"core_state": "collecting", "active_flow": "..."}
    notes: str

class LayerExpectation(TypedDict, total=False):
    """Combined 4-layer expectation for a single turn."""
    L1_semantic: L1SemanticExpectation
    L2_state: L2StateExpectation
    L3_card: L3CardExpectation
    L4_sse: L4SSEExpectation

class LongContextTurn(TypedDict):
    """A single turn in a long-context verification scenario."""
    role: str                            # "user"
    message: str                         # The user message
    expected: LayerExpectation           # 4-layer expectations

class LongContextScenario(TypedDict):
    """A long-text context verification scenario (4L × 8D matrix)."""
    id: str                              # "lc.d1.001"
    dimension: str                       # "D1_multi_intent" | "D2_anaphora" | ... | "D8_card_accuracy"
    difficulty: str                      # "medium" | "hard"
    language: str                        # "en" | "zh" | "mixed"
    description: str                     # Human-readable description
    turns: list[LongContextTurn]
    tags: list[str]

LONG_CONTEXT_DIMENSIONS = {
    "D1_multi_intent": "Compound sentences with 2+ intents in one message",
    "D2_anaphora": "Cross-turn pronoun/reference resolution chains",
    "D3_interrupt": "Intent switch mid-flow + resume after interrupt",
    "D4_complex_entity": "3+ tickers, sectors + styles, multi-signal combinations",
    "D5_mixed_lang": "Code-switching, mixed zh/en, transliterated terms",
    "D6_long_narrative": "Long paragraph with buried actionable intent",
    "D7_slot_ambiguity": "Ambiguous natural language requiring slot disambiguation",
    "D8_card_accuracy": "Exact card type + field validation per classified intent",
}


# ─── Intent Categories ────────────────────────────────────────────────────────

INTENT_CATEGORIES = {
    "meta": ["greeting", "general-help", "thanks"],
    "education": ["education"],
    "query": [
        "analyze-stock", "market-analysis", "analyze-news", "earnings-analysis",
        "momentum-scan", "sector-analysis", "risk-analysis", "portfolio-review",
        "comparison",
    ],
    "command": [
        "generate-strategy", "strategy-refine", "goal-setting", "goal-update",
        "goal-progress", "generate-tasks", "generate-report", "rebalance",
        "compliance-check",
    ],
    "chart": [
        "chart-candlestick", "chart-ohlc", "chart-renko",
        "chart-heikin-ashi", "chart-footprint", "chart-kagi",
    ],
    "emotion": ["fear-concern"],
}

ALL_INTENTS = [intent for intents in INTENT_CATEGORIES.values() for intent in intents]

# ─── Expected Card Types per Intent ───────────────────────────────────────────

INTENT_CARD_MAP: dict[str, Optional[str]] = {
    "greeting": None,
    "general-help": None,
    "thanks": None,
    "education": None,
    "analyze-stock": "stock_analysis",
    "market-analysis": "market_analysis",
    "analyze-news": "news_impact",
    "earnings-analysis": "earnings_analysis",
    "momentum-scan": "momentum_scan",
    "sector-analysis": "sector_analysis",
    "risk-analysis": "risk_analysis",
    "portfolio-review": "portfolio_review",
    "generate-strategy": "strategy_setup_form",
    "strategy-refine": "strategy_refine",
    "goal-setting": "goal_setup_form",
    "generate-tasks": "task_plan",
    "generate-report": "performance_report",
    "rebalance": "rebalance_analysis",
    "compliance-check": "compliance_check",
    "comparison": "stock_analysis",
    "chart-candlestick": "chart_candlestick",
    "chart-renko": "chart_renko",
    "chart-heikin-ashi": "chart_heikin_ashi",
    "chart-footprint": "chart_footprint",
    "chart-kagi": "chart_kagi",
}
