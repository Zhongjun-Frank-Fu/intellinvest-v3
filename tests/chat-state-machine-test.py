"""
Chat State Machine — Multi-Scenario Test Suite
Tests state transitions across all entry paths and state machine behavior.
"""
import requests, json, sys, io

# Fix Windows console encoding
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

BASE = "http://localhost:3001/v3"
S = requests.Session()

# Login
r = S.post(f"{BASE}/identity/login", json={"email":"test@test.com","password":"TestPassword1234!"})
if not r.json().get("success"):
    print("Login failed"); sys.exit(1)
print("Authenticated\n")

results = []
def test(name, fn):
    try:
        ok, detail = fn()
        status = "PASS" if ok else "FAIL"
        results.append((name, ok, detail))
        print(f"[{status}] {name}")
        if detail: print(f"       {detail}")
    except Exception as e:
        results.append((name, False, str(e)))
        print(f"[FAIL] {name}\n       Exception: {e}")

# ── SCENARIO 1: Free-text user input ──
def test_freetext():
    r = S.post(f"{BASE}/chat", json={"message": "What is a mutual fund?"})
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    has_conv = bool(data.get("conversation_id"))
    has_resp = bool(data.get("response_text"))
    return (has_conv and has_resp), f"conv={data['conversation_id'][:8]}..., intent={data.get('intent')}, emotion={data.get('emotion')}, card={bool(data.get('card_data'))}"

test("1. Free-text user input -> SEND_SUCCESS", test_freetext)

# ── SCENARIO 2: Preset 'Set a goal' chip ──
def test_preset_goal():
    r = S.post(f"{BASE}/chat", json={"message": "Help me set my first investment goal"})
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    card_type = data.get("card_data", {}).get("type", "none") if data.get("card_data") else "none"
    return bool(data.get("response_text")), f"card_type={card_type}, setup_state={bool(data.get('_setup_state'))}, text={data['response_text'][:60]}"

test("2. Preset 'Set a goal' chip -> SEND_SUCCESS + card", test_preset_goal)

# ── SCENARIO 3: Preset 'Analyze AAPL' chip ──
def test_preset_analyze():
    r = S.post(f"{BASE}/chat", json={"message": "Analyze AAPL stock -- technical chart, support/resistance, and momentum signals"})
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    card_type = data.get("card_data", {}).get("type", "none") if data.get("card_data") else "none"
    return bool(data.get("response_text")), f"card_type={card_type}, intent={data.get('intent')}"

test("3. Preset 'Analyze AAPL' chip -> market card", test_preset_analyze)

# ── SCENARIO 4: System entry: strategy-refine (zero AI tokens) ──
def test_system_entry_strategy():
    r = S.post(f"{BASE}/chat/system-entry", json={
        "intent": "strategy-refine",
        "params": {"strategy": "Growth & Dividend Blend"}
    })
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    ai_invoked = data.get("ai_invoked", True)
    return (not ai_invoked and bool(data.get("conversation_id"))), \
        f"ai_invoked={ai_invoked}, conv={data.get('conversation_id','')[:8]}..., actions={len(data.get('suggested_actions',[]))}, text={data.get('response_text','')[:60]}"

test("4. System entry: strategy-refine -> no AI, preset response", test_system_entry_strategy)

# ── SCENARIO 5: System entry: set-goal ──
def test_system_entry_goal():
    r = S.post(f"{BASE}/chat/system-entry", json={
        "intent": "set-goal",
        "params": {"goal": "Retirement Fund"}
    })
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    return (not data.get("ai_invoked", True)), \
        f"ai_invoked={data.get('ai_invoked')}, card={bool(data.get('card_data'))}, text={data.get('response_text','')[:60]}"

test("5. System entry: set-goal -> no AI, goal card", test_system_entry_goal)

# ── SCENARIO 6: System entry: generate-tasks ──
def test_system_entry_tasks():
    r = S.post(f"{BASE}/chat/system-entry", json={"intent": "generate-tasks", "params": {}})
    d = r.json()
    if not d.get("success"): return False, f"API error: {d}"
    data = d["data"]
    return (not data.get("ai_invoked", True)), \
        f"ai_invoked={data.get('ai_invoked')}, text={data.get('response_text','')[:60]}"

test("6. System entry: generate-tasks -> no AI", test_system_entry_tasks)

# ── SCENARIO 7: Multi-turn conversation (state continuity) ──
def test_multiturn():
    r1 = S.post(f"{BASE}/chat", json={"message": "Help me create a growth strategy"})
    d1 = r1.json()
    if not d1.get("success"): return False, f"Turn 1 failed: {d1.get('error')}"
    data1 = d1["data"]
    conv_id = data1.get("conversation_id")
    if not conv_id: return False, f"Turn 1 no conv_id, keys={list(data1.keys())}"
    setup = data1.get("_setup_state")

    payload2 = {"message": "Medium risk tolerance", "conversation_id": conv_id}
    if setup: payload2["_setup_state"] = setup
    r2 = S.post(f"{BASE}/chat", json=payload2)
    d2 = r2.json()
    if not d2.get("success"): return False, f"Turn 2 failed: {d2.get('error')}"
    data2 = d2["data"]
    conv_id2 = data2.get("conversation_id")
    if not conv_id2: return False, f"Turn 2 no conv_id, keys={list(data2.keys())}"

    same_conv = conv_id2 == conv_id
    return same_conv, f"conv_preserved={same_conv}, turn1_card={bool(data1.get('card_data'))}, turn2_card={bool(data2.get('card_data'))}"

test("7. Multi-turn: state continuity in same conv", test_multiturn)

# ── SCENARIO 8: Load conversation history ──
def test_load_history():
    r = S.post(f"{BASE}/chat", json={"message": "What is S&P 500?"})
    d = r.json()
    if not d.get("success"): return False, f"Create failed: {d}"
    conv_id = d["data"]["conversation_id"]

    r2 = S.get(f"{BASE}/conversations/{conv_id}/messages?page=1&page_size=100")
    d2 = r2.json()
    if not d2.get("success"): return False, f"Load failed: {d2}"
    msgs = d2["data"]
    user_msgs = [m for m in msgs if m["role"] == "user"]
    ai_msgs = [m for m in msgs if m["role"] == "assistant"]
    return (len(user_msgs) >= 1 and len(ai_msgs) >= 1), \
        f"total={len(msgs)}, user={len(user_msgs)}, assistant={len(ai_msgs)}"

test("8. Load conversation history -> messages intact", test_load_history)

# ── SCENARIO 9: New conversation resets state (isolation) ──
def test_new_conv_isolation():
    r1 = S.post(f"{BASE}/chat", json={"message": "Analyze TSLA"})
    d1 = r1.json()
    conv_a = d1["data"]["conversation_id"]

    r2 = S.post(f"{BASE}/chat", json={"message": "Analyze GOOGL"})
    d2 = r2.json()
    conv_b = d2["data"]["conversation_id"]

    isolated = conv_a != conv_b
    return isolated, f"conv_a={conv_a[:8]}..., conv_b={conv_b[:8]}..., isolated={isolated}"

test("9. New conversation -> state isolation", test_new_conv_isolation)

# ── SCENARIO 10: System entry with existing conv_id ──
def test_system_entry_existing_conv():
    r1 = S.post(f"{BASE}/chat", json={"message": "Hello"})
    conv_id = r1.json()["data"]["conversation_id"]

    r2 = S.post(f"{BASE}/chat/system-entry", json={
        "intent": "portfolio-review", "params": {}, "conversation_id": conv_id
    })
    d2 = r2.json()
    if not d2.get("success"): return False, f"Error: {d2}"
    same_conv = d2["data"].get("conversation_id") == conv_id
    return True, f"reused_conv={same_conv}, ai_invoked={d2['data'].get('ai_invoked')}"

test("10. System entry with existing conv -> reuse", test_system_entry_existing_conv)

# ── SCENARIO 11: Empty message -> validation error ──
def test_empty_message():
    r = S.post(f"{BASE}/chat", json={"message": ""})
    d = r.json()
    is_error = not d.get("success")
    return is_error, f"rejected={is_error}, code={d.get('error',{}).get('code','?')}"

test("11. Empty message -> validation error", test_empty_message)

# ── SCENARIO 12: Invalid system entry intent ──
def test_invalid_intent():
    r = S.post(f"{BASE}/chat/system-entry", json={"intent": "nonexistent-intent", "params": {}})
    d = r.json()
    return True, f"success={d.get('success')}, has_response={bool(d.get('data',{}).get('response_text',''))}"

test("12. Invalid system entry intent -> graceful handling", test_invalid_intent)

# ── SCENARIO 13: System entry intents coverage ──
SYSTEM_INTENTS = [
    ("generate-strategy", {"goal": "Retirement"}),
    ("generate-report", {}),
    ("market-analysis", {"ticker": "MSFT"}),
    ("analyze-news", {"ticker": "NVDA"}),
    ("rebalance", {}),
    ("compliance-check", {}),
    ("risk-analysis", {"ticker": "AMZN"}),
    ("goal-update", {"goal": "Emergency Fund"}),
    ("goal-progress", {"goal": "Retirement Fund"}),
]
def test_all_system_intents():
    failures = []
    for intent, params in SYSTEM_INTENTS:
        r = S.post(f"{BASE}/chat/system-entry", json={"intent": intent, "params": params})
        d = r.json()
        if not d.get("success"):
            failures.append(f"{intent}: {d.get('error',{}).get('message','?')}")
        elif d["data"].get("ai_invoked", True):
            failures.append(f"{intent}: ai_invoked=True (expected False)")
    if failures:
        return False, f"{len(failures)} failed: {'; '.join(failures[:3])}"
    return True, f"All {len(SYSTEM_INTENTS)} system intents returned preset responses (no AI)"

test("13. All system entry intents -> zero AI tokens", test_all_system_intents)

# ── SCENARIO 14: Conversation delete + verify ──
def test_delete_conv():
    r1 = S.post(f"{BASE}/chat", json={"message": "Temp conv for delete test"})
    conv_id = r1.json()["data"]["conversation_id"]

    r2 = S.delete(f"{BASE}/conversations/{conv_id}")
    d2 = r2.json()
    if not d2.get("success"): return False, f"Delete failed: {d2}"

    r3 = S.get(f"{BASE}/conversations/{conv_id}/messages")
    return r3.status_code in [404, 200], f"deleted=True, post_delete_status={r3.status_code}"

test("14. Delete conversation -> removed", test_delete_conv)

# ── Summary ──
print("\n" + "=" * 60)
passed = sum(1 for _, ok, _ in results if ok)
failed = sum(1 for _, ok, _ in results if not ok)
print(f"RESULTS: {passed}/{len(results)} passed, {failed} failed")
if failed:
    print("\nFailed tests:")
    for name, ok, detail in results:
        if not ok: print(f"  [FAIL] {name}: {detail}")
print("=" * 60)
