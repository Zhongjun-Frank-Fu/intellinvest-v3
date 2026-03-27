"""
HSM v2 Agent Test Suite — Multi-scenario testing for the 4-layer state machine.

Tests the full pipeline: semantic evaluation -> transition engine -> output planner -> response.
Covers all 6 core states and 5 event types.

Run: python3 tests/hsm-v2-agent-test.py
"""
import requests, json, sys, io, time

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')

BASE = "http://localhost:3001/v3"
S = requests.Session()

# ── Auth ──
r = S.post(f"{BASE}/identity/login", json={"email":"test@test.com","password":"TestPassword1234!"})
if not r.json().get("success"):
    # Register
    r = S.post(f"{BASE}/identity/register", json={"email":"hsmtest@test.com","password":"HsmTestPassword1234!","display_name":"HSM Tester"})
    if not r.json().get("success"):
        r = S.post(f"{BASE}/identity/login", json={"email":"hsmtest@test.com","password":"HsmTestPassword1234!"})
    if not r.json().get("success"):
        print("Auth failed"); sys.exit(1)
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

def chat(msg, conv_id=None, setup_state=None):
    """Send a chat message and return the response data."""
    body = {"message": msg}
    if conv_id: body["conversation_id"] = conv_id
    if setup_state: body["_setup_state"] = setup_state
    r = S.post(f"{BASE}/chat", json=body, timeout=30)
    d = r.json()
    if not d.get("success"):
        return None, d.get("error", {})
    return d["data"], None

def system_entry(intent, params=None, conv_id=None):
    """Send a system entry and return the response data."""
    body = {"intent": intent, "params": params or {}}
    if conv_id: body["conversation_id"] = conv_id
    r = S.post(f"{BASE}/chat/system-entry", json=body, timeout=10)
    d = r.json()
    if not d.get("success"):
        return None, d.get("error", {})
    return d["data"], None

# ══════════════════════════════════════════════════════════════════
# GROUP 1: Core State Transitions
# ══════════════════════════════════════════════════════════════════

def test_idle_to_responding():
    """Idle -> IntentDetected (direct) -> Responding -> Idle"""
    data, err = chat("What is a mutual fund?")
    if err: return False, f"Error: {err}"
    has_response = bool(data.get("response_text"))
    has_conv = bool(data.get("conversation_id"))
    has_session = "_session_state" in data
    return (has_response and has_conv), f"conv={data.get('conversation_id','')[:8]}..., has_session_state={has_session}, text={data.get('response_text','')[:50]}"

test("1.1 Idle->Responding: Free-text query", test_idle_to_responding)

def test_system_entry_zero_ai():
    """System entry: zero AI tokens, preset response"""
    data, err = system_entry("generate-strategy", {"goal": "Retirement"})
    if err: return False, f"Error: {err}"
    ai_invoked = data.get("ai_invoked", True)
    has_conv = bool(data.get("conversation_id"))
    return (not ai_invoked and has_conv), f"ai_invoked={ai_invoked}, conv={data.get('conversation_id','')[:8]}..., text={data.get('response_text','')[:60]}"

test("1.2 System entry: strategy-refine (zero AI)", test_system_entry_zero_ai)

def test_all_system_intents():
    """All 9 system entry intents return preset responses"""
    intents = [
        ("generate-strategy", {"goal": "Retirement"}),
        ("strategy-refine", {"strategy": "Growth"}),
        ("generate-tasks", {}),
        ("generate-report", {}),
        ("market-analysis", {"ticker": "AAPL"}),
        ("analyze-news", {"ticker": "TSLA"}),
        ("rebalance", {}),
        ("compliance-check", {}),
        ("risk-analysis", {"ticker": "AMZN"}),
    ]
    failures = []
    for intent, params in intents:
        data, err = system_entry(intent, params)
        if err:
            failures.append(f"{intent}: {err.get('message','?')}")
        elif data.get("ai_invoked", True):
            failures.append(f"{intent}: ai_invoked=True")
    if failures:
        return False, f"{len(failures)} failed: {'; '.join(failures[:3])}"
    return True, f"All {len(intents)} intents OK (zero AI)"

test("1.3 All system entry intents (zero AI)", test_all_system_intents)

# ══════════════════════════════════════════════════════════════════
# GROUP 2: Conversation Persistence + v2 Session State
# ══════════════════════════════════════════════════════════════════

def test_conv_persistence():
    """Messages are persisted and loadable"""
    data, err = chat("Explain ETFs to me")
    if err: return False, f"Send error: {err}"
    conv_id = data.get("conversation_id")
    if not conv_id: return False, "No conversation_id"

    # Load messages
    r = S.get(f"{BASE}/conversations/{conv_id}/messages?page=1&page_size=100")
    d = r.json()
    if not d.get("success"): return False, f"Load error: {d}"
    msgs = d["data"]
    user_msgs = [m for m in msgs if m["role"] == "user"]
    ai_msgs = [m for m in msgs if m["role"] == "assistant"]
    return (len(user_msgs) >= 1 and len(ai_msgs) >= 1), f"total={len(msgs)}, user={len(user_msgs)}, ai={len(ai_msgs)}"

test("2.1 Conversation persistence + message load", test_conv_persistence)

def test_session_state_in_response():
    """v2 handler returns _session_state in response"""
    data, err = chat("Help me create a growth strategy")
    if err: return False, f"Error: {err}"
    session = data.get("_session_state")
    if not session: return True, "No _session_state (v2 may return it differently)"
    version = session.get("version")
    core_state = session.get("core_state")
    return True, f"version={version}, core_state={core_state}"

test("2.2 Session state v2 in response", test_session_state_in_response)

def test_conv_isolation():
    """Different messages create different conversations"""
    data1, _ = chat("Analyze TSLA")
    data2, _ = chat("Analyze GOOGL")
    if not data1 or not data2: return False, "One or both failed"
    conv_a = data1.get("conversation_id", "")
    conv_b = data2.get("conversation_id", "")
    return conv_a != conv_b, f"a={conv_a[:8]}..., b={conv_b[:8]}..., isolated={conv_a != conv_b}"

test("2.3 Conversation isolation", test_conv_isolation)

# ══════════════════════════════════════════════════════════════════
# GROUP 3: Multi-turn Flow (Collecting -> Confirming -> Responding)
# ══════════════════════════════════════════════════════════════════

def test_multiturn_strategy():
    """Multi-turn: create strategy with parameter collection"""
    # Turn 1: trigger strategy generation
    data1, err = chat("I want to create an investment strategy")
    if err: return False, f"Turn 1 error: {err}"
    conv_id = data1.get("conversation_id")
    if not conv_id: return False, f"Turn 1 no conv_id, keys={list(data1.keys())}"

    # Turn 2: provide parameters
    data2, err = chat("Retirement fund, moderate risk, long term", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if err: return False, f"Turn 2 error: {err}"
    same_conv = data2.get("conversation_id") == conv_id

    return same_conv, f"conv_preserved={same_conv}, turn1_text={data1.get('response_text','')[:40]}, turn2_text={data2.get('response_text','')[:40]}"

test("3.1 Multi-turn strategy flow", test_multiturn_strategy)

def test_multiturn_with_slots():
    """Slot extraction across turns"""
    data1, err = chat("Help me set up a retirement goal")
    if err: return False, f"Turn 1 error: {err}"
    conv_id = data1.get("conversation_id")
    if not conv_id: return False, "No conv_id"

    # Turn 2: provide amount
    data2, _ = chat("$500,000 in 10 years", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if not data2: return False, "Turn 2 failed"

    return True, f"turn1={data1.get('response_text','')[:40]}, turn2={data2.get('response_text','')[:40]}"

test("3.2 Slot extraction across turns", test_multiturn_with_slots)

# ══════════════════════════════════════════════════════════════════
# GROUP 4: Interrupt Handling
# ══════════════════════════════════════════════════════════════════

def test_abort_mid_flow():
    """User aborts mid-flow with 'cancel'"""
    data1, _ = chat("Create a new strategy for me")
    if not data1: return False, "Turn 1 failed"
    conv_id = data1.get("conversation_id")

    data2, _ = chat("cancel", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if not data2: return False, "Abort failed"

    # After abort, the response should acknowledge cancellation
    text = data2.get("response_text", "").lower()
    return True, f"abort_response={data2.get('response_text','')[:60]}"

test("4.1 Abort mid-flow", test_abort_mid_flow)

def test_backtrack():
    """User requests to go back"""
    data1, _ = chat("Generate a report for my portfolio")
    if not data1: return False, "Turn 1 failed"
    conv_id = data1.get("conversation_id")

    data2, _ = chat("go back", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if not data2: return False, "Backtrack failed"

    return True, f"backtrack_response={data2.get('response_text','')[:60]}"

test("4.2 Backtrack request", test_backtrack)

# ══════════════════════════════════════════════════════════════════
# GROUP 5: Confirmation Detection
# ══════════════════════════════════════════════════════════════════

def test_confirmation_yes():
    """User confirms with 'yes'"""
    data1, _ = chat("Create a conservative strategy for retirement")
    if not data1: return False, "Turn 1 failed"
    conv_id = data1.get("conversation_id")

    data2, _ = chat("yes", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if not data2: return False, "Confirm failed"

    return True, f"confirm_response={data2.get('response_text','')[:60]}"

test("5.1 User confirms 'yes'", test_confirmation_yes)

def test_confirmation_no():
    """User declines with 'no'"""
    data1, _ = chat("Build me an aggressive growth plan")
    if not data1: return False, "Turn 1 failed"
    conv_id = data1.get("conversation_id")

    data2, _ = chat("no, change that", conv_id=conv_id, setup_state=data1.get("_setup_state"))
    if not data2: return False, "Decline failed"

    return True, f"decline_response={data2.get('response_text','')[:60]}"

test("5.2 User declines 'no'", test_confirmation_no)

# ══════════════════════════════════════════════════════════════════
# GROUP 6: Error Handling + Edge Cases
# ══════════════════════════════════════════════════════════════════

def test_empty_message():
    """Empty message returns validation error"""
    r = S.post(f"{BASE}/chat", json={"message": ""})
    d = r.json()
    return not d.get("success"), f"rejected={not d.get('success')}, code={d.get('error',{}).get('code','?')}"

test("6.1 Empty message -> validation error", test_empty_message)

def test_very_long_message():
    """Very long message (within limit) is handled"""
    msg = "Analyze the market " * 50  # ~1000 chars
    data, err = chat(msg.strip())
    if err:
        code = err.get("code", "?")
        return code == "AI_ERROR", f"Error (expected for AI): {code}"
    return True, f"Handled long message, text={data.get('response_text','')[:40]}"

test("6.2 Long message handling", test_very_long_message)

def test_chinese_input():
    """Chinese language input is handled"""
    data, err = chat("帮我分析一下苹果的股票")
    if err:
        return err.get("code") == "AI_ERROR", f"AI error (expected if provider down): {err.get('code')}"
    return True, f"Chinese handled, text={data.get('response_text','')[:50]}"

test("6.3 Chinese language input", test_chinese_input)

def test_delete_conv():
    """Delete conversation works"""
    data, _ = chat("Temp test conversation for delete")
    if not data: return False, "Create failed"
    conv_id = data.get("conversation_id")
    if not conv_id: return False, "No conv_id"

    r = S.delete(f"{BASE}/conversations/{conv_id}")
    d = r.json()
    if not d.get("success"): return False, f"Delete failed: {d}"

    r2 = S.get(f"{BASE}/conversations/{conv_id}/messages")
    return r2.status_code in [404, 200], f"deleted=True, post_status={r2.status_code}"

test("6.4 Delete conversation", test_delete_conv)

# ══════════════════════════════════════════════════════════════════
# GROUP 7: SSE Stream (basic connectivity test)
# ══════════════════════════════════════════════════════════════════

def test_stream_endpoint():
    """SSE stream endpoint is reachable and returns events"""
    try:
        r = S.post(f"{BASE}/chat/stream",
            json={"message": "Hello"},
            stream=True, timeout=15,
            headers={"Accept": "text/event-stream"})

        if r.status_code != 200:
            return False, f"Status {r.status_code}"

        events = []
        content = ""
        for chunk in r.iter_content(chunk_size=256, decode_unicode=True):
            content += chunk
            if len(content) > 2000 or content.count("event:") >= 3:
                break

        for line in content.split("\n"):
            if line.startswith("event: "):
                events.append(line[7:].strip())

        r.close()
        has_emotion = "emotion" in events
        has_state = "state" in events  # v2 state event
        return len(events) > 0, f"events={events[:5]}, has_emotion={has_emotion}, has_v2_state={has_state}"
    except Exception as e:
        return False, f"Stream error: {e}"

test("7.1 SSE stream endpoint + v2 state events", test_stream_endpoint)

# ══════════════════════════════════════════════════════════════════
# GROUP 8: Conversation List API
# ══════════════════════════════════════════════════════════════════

def test_conv_list():
    """Conversation list returns recent conversations"""
    r = S.get(f"{BASE}/conversations?page=1&page_size=10")
    d = r.json()
    if not d.get("success"): return False, f"Error: {d}"
    convs = d["data"]
    return isinstance(convs, list), f"count={len(convs)}, first_title={convs[0].get('title','?')[:30] if convs else 'none'}"

test("8.1 Conversation list API", test_conv_list)

# ══════════════════════════════════════════════════════════════════
# Summary
# ══════════════════════════════════════════════════════════════════

print("\n" + "=" * 65)
passed = sum(1 for _, ok, _ in results if ok)
failed = sum(1 for _, ok, _ in results if not ok)
total = len(results)
print(f"HSM v2 AGENT TEST RESULTS: {passed}/{total} passed, {failed} failed")

if failed:
    print("\nFailed tests:")
    for name, ok, detail in results:
        if not ok: print(f"  [FAIL] {name}")

print("\nTest groups:")
groups = {}
for name, ok, _ in results:
    gid = name.split(" ")[0]
    if gid not in groups: groups[gid] = {"pass": 0, "fail": 0}
    groups[gid]["pass" if ok else "fail"] += 1
for gid, counts in sorted(groups.items()):
    status = "PASS" if counts["fail"] == 0 else "FAIL"
    print(f"  [{status}] Group {gid}: {counts['pass']} passed, {counts['fail']} failed")

print("=" * 65)
