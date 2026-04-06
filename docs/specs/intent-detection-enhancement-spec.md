# Intent Detection Enhancement Specification (IDES v1.0)

> FEAT-15 Card Pipeline V2 | Authored: 2026-04-05
> Based on: Rasa NLU, Dialogflow, LUIS, Amazon Lex, Snips NLU design patterns

---

## 1. Design Principles

### P1: One Intent = One Response Path
If two intents trigger the same handler/card, **merge them**.
If one intent triggers two different cards based on entity type, **split it**.

### P2: Entities Carry Variability, Not Intents
"Analyze AAPL" and "Analyze TSLA" are the **same intent** (`analyze-stock`) with different entity fills.
Never create intents that differ only by entity value.

### P3: Specificity Wins
When multiple intents match, the **most specific** pattern (more keywords, longer match, more constraints) takes priority.
If two intents tie, the **earlier rule** in the evaluation order wins (positional priority).

### P4: Context Gating
Short/ambiguous tokens ("yes", "more", "details") should **only** match when a relevant conversational state is active.
Outside of active context, they fall through to fallback.

### P5: Entity-First Architecture
Parse entities (tickers, dates, amounts) **before** intent matching.
Use entity type as a disambiguation signal: ticker present → stock-related intent bias.

---

## 2. Three-Tier Pattern Architecture

Each intent MUST have patterns organized into three tiers:

### Tier 1: Explicit (confidence 0.85-0.95)
Direct, unambiguous command keywords.
```
"analyze AAPL" → analyze-stock (0.85)
"create a new strategy" → generate-strategy (0.9)
```

### Tier 2: Implicit / Contextual (confidence 0.75-0.85)
The user's goal is inferable from context but not directly stated.
```
"how is my portfolio doing?" → portfolio-review (0.8)
"what's happening in tech?" → sector-analysis (0.8)
```

### Tier 3: Complaint / Negative (confidence 0.70-0.80)
The user expresses dissatisfaction or a problem that implies an intent.
```
"my strategy is losing money" → strategy-refine (0.8)
"too much risk in my portfolio" → risk-analysis (0.8)
```

---

## 3. Pattern Diversity Rules (PDR)

### PDR-1: Structural Variety Minimum
Each intent must have patterns covering **at least 3 of these 4** structures:

| Structure | Example |
|-----------|---------|
| **Imperative** | "Show my portfolio" |
| **Question** | "What's in my portfolio?" |
| **Declarative** | "I want to see my holdings" |
| **Fragment** | "portfolio" (bare keyword) |

### PDR-2: Bilingual Parity
Every intent must have **both English and Chinese** patterns.
Minimum: each language must cover all 3 tiers (explicit, implicit, complaint).

### PDR-3: Length Variety
Each intent should include:
- **Short** (1-2 words): "portfolio", "回测"
- **Medium** (3-6 words): "show my portfolio holdings"
- **Long** (7+ words): "can you show me what's in my portfolio right now?"

### PDR-4: Pattern Count Balance
No intent should have more than **3x** the pattern count of any other intent in the same category.
Imbalanced pattern counts create detection bias.

Target pattern counts per intent category:
- **Meta intents** (greeting, help, thanks): 5-8 patterns
- **Query intents** (analyze, review, scan): 10-15 patterns
- **Command intents** (generate, create, edit): 10-15 patterns
- **Chart intents**: 5-8 patterns (low ambiguity)

---

## 4. Confidence Assignment Rules (CAR)

### CAR-1: Confidence Scale

| Range | Meaning | Action |
|-------|---------|--------|
| 0.90-0.95 | Unambiguous keyword match | Execute directly |
| 0.80-0.89 | Strong multi-keyword match | Execute directly |
| 0.70-0.79 | Contextual/implicit match | Execute; may confirm |
| 0.60-0.69 | Weak/partial match | Confirm with user or AI fallback |
| < 0.60 | Low confidence / bare token | AI fallback required |

### CAR-2: Confidence Modifiers

| Modifier | Effect | Rationale |
|----------|--------|-----------|
| +hasTicker → stock-intent | +0.05 | Entity evidence strengthens match |
| +hasDomain keyword | +0.05 | Domain word confirms topic area |
| +multi-keyword match | +0.05 | Multiple signals reinforce |
| -ambiguous (overlaps 2+ intents) | -0.10 | Reduce certainty when overlap exists |
| -bare keyword (1 word only) | -0.15 | Single word is unreliable |
| -negation present ("not", "don't") | flag | May invert intent meaning |

### CAR-3: No Confidence Below 0.50 for Rule-Based
If a pattern match would score below 0.50, it should not be a rule-based match.
Let it fall through to AI fallback instead.

---

## 5. Overlap Resolution Rules (ORR)

### ORR-1: Family Disambiguation Pattern
Intent families (goal-*, chart-*, report-*, strategy-*) MUST use a **verb-first guard**:

```
goal + (edit|modify|update|delete|cancel) → goal-edit
goal + (progress|track|on track)          → goal-progress
goal + (list|show|all|my goals)           → goal-list
goal + (advice|suggest|feasible|assess)   → goal-advice
goal + (fallback: create/set/save/retire) → goal-setting
```

The **most specific verb** must be checked FIRST; the **catch-all** intent is checked LAST.

### ORR-2: Shadowing Documentation
When Intent A intentionally shadows Intent B, add a comment:
```typescript
// SHADOW: "allocation" keyword routes here instead of allocation-review (intentional)
```

### ORR-3: Mutual Exclusion Guards
When two intents share a keyword, use explicit exclusion:
```typescript
// "reduce risk" without "strategy" → risk-analysis, NOT strategy-refine
if (m.includes('reduce') && m.includes('risk') && !m.includes('strategy'))
```

### ORR-4: Entity-Type Tiebreaker
When utterance structure matches multiple intents equally:
- If `ticker` entity → stock-related intent wins
- If `sector` entity → sector/market intent wins
- If `date` entity → time-related intent wins (task-today, report, etc.)
- If no entity → generic/broader intent wins

---

## 6. Fallback & Out-of-Scope Rules (FOR)

### FOR-1: Mandatory None Intent
An explicit out-of-scope pathway must exist. Current implementation: confidence < 0.6 triggers AI fallback.

### FOR-2: Near-Miss Negative Examples
The system should recognize common off-topic phrases and NOT force-match them:
- "What's the weather?" → out-of-scope (not market-analysis)
- "Tell me a joke" → out-of-scope (not education)
- "File my taxes" → out-of-scope (not compliance-check)

### FOR-3: Degradation Chain
```
Rule-based match (0.7+) → execute directly
Rule-based match (0.5-0.7) → AI confirmation
No rule match → AI intent detection fallback
AI fallback fails → general-help response
```

---

## 7. Intent Category Map & Minimum Pattern Targets

### Meta Intents (allow_no_card: true)

| Intent | Current Paths | Target | Status |
|--------|:---:|:---:|:---:|
| greeting | 1 | 1 | OK |
| general-help | 1 | 2 | +1 contextual |
| thanks | 1 | 1 | OK |
| education | 3 | 4 | +1 ZH implicit |

### Query Intents (card required)

| Intent | Current Paths | Target | Status |
|--------|:---:|:---:|:---:|
| analyze-stock | 3 | 4 | +1 complaint |
| market-analysis | 3 | 4 | +1 ZH implicit |
| analyze-news / market-news | 3 | 4 | +1 implicit |
| earnings-analysis | 1 | 3 | +2 (implicit + ZH) |
| momentum-scan | 1 | 3 | +2 (implicit + ZH) |
| sector-analysis | 1 | 3 | +2 (implicit + ZH) |
| portfolio-review | 2 | 4 | +2 (complaint + ZH) |
| risk-analysis | 2 | 4 | +2 (implicit + complaint) |
| comparison | 3 | 3 | OK |
| fear-concern | 1 | 3 | +2 (ZH implicit + long) |
| dividend-analysis | 1 | 3 | +2 |
| etf-analysis | 2 | 3 | +1 |
| allocation-review | 1 | 2 | SHADOWED — fix needed |
| watchlist | 1 | 2 | +1 ZH |
| macro-overview | 1 | 3 | +2 |

### Command Intents (form/action cards)

| Intent | Current Paths | Target | Status |
|--------|:---:|:---:|:---:|
| generate-strategy | 6 | 6 | OK (well-covered) |
| strategy-refine | 6 | 6 | OK (just enhanced) |
| goal-setting | 2 | 3 | +1 ZH implicit |
| goal-edit | 1 | 3 | +2 |
| goal-list | 1 | 2 | +1 |
| goal-advice | 1 | 3 | +2 |
| goal-progress | 1 | 3 | +2 |
| generate-tasks | 2 | 3 | +1 |
| today-tasks | 2 | 2 | OK |
| generate-report | 2 | 3 | +1 |
| report-list | 1 | 2 | +1 |
| backtest | 1 | 2 | +1 ZH |
| rebalance | 1 | 3 | +2 |
| compliance-check | 1 | 2 | +1 |
| tactic-list | 2 | 2 | OK |
| tactic-detail | 1 | 2 | +1 |

### Chart Intents

| Intent | Current Paths | Target | Status |
|--------|:---:|:---:|:---:|
| chart-candlestick | 4 | 4 | OK |
| chart-ohlc | 2 | 2 | OK |
| chart-renko | 2 | 2 | OK |
| chart-heikin-ashi | 2 | 2 | OK |
| chart-footprint | 2 | 2 | OK |
| chart-kagi | 2 | 2 | OK |

---

## 8. Critical Fixes Required (Pre-Enhancement)

### Fix 1: allocation-review is UNREACHABLE
`portfolio-review` (line 167, 0.85) catches "allocation" before `allocation-review` (line 225, 0.75).

**Decision**: Merge `allocation-review` into `portfolio-review` (both produce similar cards). Keep `allocation_review` as a card_type alternative in portfolio-review expectations (already done).

### Fix 2: 5 intents have 0 test cases
- `tactic-list`, `tactic-detail`
- `report-comparison`, `task-summary`, `news-analysis`

### Fix 3: goal-* family collision cluster
All 5 goal intents share the "goal" keyword. Only verb guards disambiguate.
Order MUST be: advice → progress → list → edit → setting(catch-all).

---

## 9. Enhancement Algorithm

For each intent, apply this checklist:

```
□ Tier 1 (Explicit): EN keywords + ZH keywords → confidence 0.85+
□ Tier 2 (Implicit): contextual patterns without primary keyword → confidence 0.75-0.85
□ Tier 3 (Complaint): negative/dissatisfaction phrasing → confidence 0.70-0.80
□ PDR-1: ≥3 structural varieties (imperative, question, declarative, fragment)
□ PDR-2: EN and ZH parity across all tiers
□ PDR-3: Short + medium + long patterns
□ ORR-1: Family disambiguation (verb-first guard) if in a family
□ ORR-3: Mutual exclusion guard if overlaps with adjacent intent
□ CAR-1: Confidence within proper range for match quality
```

---

## 10. Evaluation Criteria

After enhancement, each intent should pass:

1. **Precision ≥ 0.9**: ≤10% false positives (wrong intent assigned)
2. **Recall ≥ 0.85**: ≤15% false negatives (intent missed)
3. **Test coverage ≥ 2**: At least 2 test cases per intent (EN + ZH)
4. **Bilingual parity**: Both EN and ZH produce same intent for equivalent messages
5. **No unreachable intents**: Every intent has at least one unique triggering path
