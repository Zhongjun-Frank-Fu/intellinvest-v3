"""Add Sprint 4 test cases to chat_respond.json"""
import json
import os

CASES = [
    # backtest (4)
    {"id":"chat.respond.backtest.001","use_case":"chat.respond","intent":"backtest","intent_category":"query","language":"en","input":{"message":"Backtest my strategy"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"backtest_result","context":"","tags":["backtest"],"difficulty":"easy"},
    {"id":"chat.respond.backtest.002","use_case":"chat.respond","intent":"backtest","intent_category":"query","language":"en","input":{"message":"Run a back test on my portfolio"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"backtest_result","context":"","tags":["backtest"],"difficulty":"easy"},
    {"id":"chat.respond.backtest.003","use_case":"chat.respond","intent":"backtest","intent_category":"query","language":"zh","input":{"message":"回测一下我的策略"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"backtest_result","context":"","tags":["backtest","chinese"],"difficulty":"easy"},
    {"id":"chat.respond.backtest.004","use_case":"chat.respond","intent":"backtest","intent_category":"query","language":"en","input":{"message":"How would my strategy have performed last year?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"backtest_result","context":"","tags":["backtest"],"difficulty":"medium"},
    # watchlist (4)
    {"id":"chat.respond.watchlist.001","use_case":"chat.respond","intent":"watchlist","intent_category":"query","language":"en","input":{"message":"Show my watchlist"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"watchlist_card","context":"","tags":["watchlist"],"difficulty":"easy"},
    {"id":"chat.respond.watchlist.002","use_case":"chat.respond","intent":"watchlist","intent_category":"query","language":"en","input":{"message":"Add AAPL to my watch list"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"watchlist_card","context":"","tags":["watchlist"],"difficulty":"easy"},
    {"id":"chat.respond.watchlist.003","use_case":"chat.respond","intent":"watchlist","intent_category":"query","language":"zh","input":{"message":"查看我的自选股"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"watchlist_card","context":"","tags":["watchlist","chinese"],"difficulty":"easy"},
    {"id":"chat.respond.watchlist.004","use_case":"chat.respond","intent":"watchlist","intent_category":"query","language":"en","input":{"message":"What stocks am I watching?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"watchlist_card","context":"","tags":["watchlist"],"difficulty":"easy"},
    # macro-overview (4)
    {"id":"chat.respond.macro.001","use_case":"chat.respond","intent":"macro-overview","intent_category":"query","language":"en","input":{"message":"What is the current inflation rate?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"macro_dashboard","context":"","tags":["macro"],"difficulty":"easy"},
    {"id":"chat.respond.macro.002","use_case":"chat.respond","intent":"macro-overview","intent_category":"query","language":"en","input":{"message":"Show me macroeconomic data"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"macro_dashboard","context":"","tags":["macro"],"difficulty":"easy"},
    {"id":"chat.respond.macro.003","use_case":"chat.respond","intent":"macro-overview","intent_category":"query","language":"zh","input":{"message":"目前的宏观经济数据"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"macro_dashboard","context":"","tags":["macro","chinese"],"difficulty":"easy"},
    {"id":"chat.respond.macro.004","use_case":"chat.respond","intent":"macro-overview","intent_category":"query","language":"en","input":{"message":"What is the Fed doing with interest rates?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"macro_dashboard","context":"","tags":["macro"],"difficulty":"medium"},
    # edge cases / regression guards (5)
    {"id":"chat.respond.edge.001","use_case":"chat.respond","intent":"analyze-stock","intent_category":"query","language":"en","input":{"message":"How is $MSFT doing today?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"stock_analysis","context":"","tags":["edge","ticker-today"],"difficulty":"medium"},
    {"id":"chat.respond.edge.002","use_case":"chat.respond","intent":"education","intent_category":"education","language":"en","input":{"message":"What are bonds?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":None,"context":"","tags":["edge","education"],"difficulty":"easy"},
    {"id":"chat.respond.edge.003","use_case":"chat.respond","intent":"today-tasks","intent_category":"query","language":"en","input":{"message":"What do I need to do today?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"task_today","context":"","tags":["edge","today-tasks"],"difficulty":"easy"},
    {"id":"chat.respond.edge.004","use_case":"chat.respond","intent":"generate-strategy","intent_category":"command","language":"en","input":{"message":"Create an aggressive growth strategy"},"expected_output":{},"expected_intent":{"category":"command"},"expected_card_type":"strategy_setup_form","context":"","tags":["edge","strategy"],"difficulty":"medium"},
    {"id":"chat.respond.edge.005","use_case":"chat.respond","intent":"comparison","intent_category":"query","language":"en","input":{"message":"Compare Apple to Microsoft stock"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"comparison_table","context":"","tags":["edge","comparison"],"difficulty":"easy"},
]

dataset_path = os.path.join(os.path.dirname(__file__), '..', 'datasets', 'chat_respond.json')
with open(dataset_path, 'r', encoding='utf-8') as f:
    existing = json.load(f)

existing_ids = {c['id'] for c in existing}
new = [c for c in CASES if c['id'] not in existing_ids]
combined = existing + new

with open(dataset_path, 'w', encoding='utf-8') as f:
    json.dump(combined, f, indent=2, ensure_ascii=False)

print(f"Total: {len(combined)} cases (was {len(existing)}, added {len(new)})")
