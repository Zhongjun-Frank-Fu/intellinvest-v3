"""Add Sprint 2 test cases to chat_respond.json"""
import json
import os

CASES = [
    # comparison (3)
    {"id":"chat.respond.comparison.001","use_case":"chat.respond","intent":"comparison","intent_category":"query","language":"en","input":{"message":"Compare AAPL vs MSFT"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"comparison_table","context":"","tags":["comparison"],"difficulty":"easy"},
    {"id":"chat.respond.comparison.002","use_case":"chat.respond","intent":"comparison","intent_category":"query","language":"en","input":{"message":"Which is better TSLA or NVDA?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"comparison_table","context":"","tags":["comparison"],"difficulty":"easy"},
    {"id":"chat.respond.comparison.003","use_case":"chat.respond","intent":"comparison","intent_category":"query","language":"zh","input":{"message":"对比一下苹果和微软"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"comparison_table","context":"","tags":["comparison"],"difficulty":"easy"},
    # today-tasks (4)
    {"id":"chat.respond.today-tasks.001","use_case":"chat.respond","intent":"today-tasks","intent_category":"query","language":"en","input":{"message":"What are my tasks today?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"task_today","context":"","tags":["tasks"],"difficulty":"easy"},
    {"id":"chat.respond.today-tasks.002","use_case":"chat.respond","intent":"today-tasks","intent_category":"query","language":"en","input":{"message":"What should I do today?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"task_today","context":"","tags":["tasks"],"difficulty":"easy"},
    {"id":"chat.respond.today-tasks.003","use_case":"chat.respond","intent":"today-tasks","intent_category":"query","language":"zh","input":{"message":"今天有什么任务"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"task_today","context":"","tags":["tasks"],"difficulty":"easy"},
    {"id":"chat.respond.today-tasks.004","use_case":"chat.respond","intent":"today-tasks","intent_category":"query","language":"zh","input":{"message":"今天做什么"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"task_today","context":"","tags":["tasks"],"difficulty":"easy"},
    # goal-progress (3)
    {"id":"chat.respond.goal-progress.001","use_case":"chat.respond","intent":"goal-progress","intent_category":"query","language":"en","input":{"message":"How is my retirement goal doing?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"goal_progress","context":"","tags":["goal"],"difficulty":"easy"},
    {"id":"chat.respond.goal-progress.002","use_case":"chat.respond","intent":"goal-progress","intent_category":"query","language":"en","input":{"message":"Check my goal progress"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"goal_progress","context":"","tags":["goal"],"difficulty":"easy"},
    {"id":"chat.respond.goal-progress.003","use_case":"chat.respond","intent":"goal-progress","intent_category":"query","language":"zh","input":{"message":"目标进度怎么样了"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"goal_progress","context":"","tags":["goal"],"difficulty":"easy"},
    # report-list (3)
    {"id":"chat.respond.report-list.001","use_case":"chat.respond","intent":"report-list","intent_category":"query","language":"en","input":{"message":"Show my reports"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"report_list","context":"","tags":["report"],"difficulty":"easy"},
    {"id":"chat.respond.report-list.002","use_case":"chat.respond","intent":"report-list","intent_category":"query","language":"en","input":{"message":"View all my reports"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"report_list","context":"","tags":["report"],"difficulty":"easy"},
    {"id":"chat.respond.report-list.003","use_case":"chat.respond","intent":"report-list","intent_category":"query","language":"zh","input":{"message":"查看我的报告"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"report_list","context":"","tags":["report"],"difficulty":"easy"},
    # dividend (3)
    {"id":"chat.respond.dividend.001","use_case":"chat.respond","intent":"dividend-analysis","intent_category":"query","language":"en","input":{"message":"Show dividend history for AAPL"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"stock_analysis","context":"","tags":["dividend"],"difficulty":"easy"},
    {"id":"chat.respond.dividend.002","use_case":"chat.respond","intent":"dividend-analysis","intent_category":"query","language":"en","input":{"message":"What is the dividend yield of KO?"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"stock_analysis","context":"","tags":["dividend"],"difficulty":"easy"},
    {"id":"chat.respond.dividend.003","use_case":"chat.respond","intent":"dividend-analysis","intent_category":"query","language":"zh","input":{"message":"苹果的股息是多少"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"stock_analysis","context":"","tags":["dividend"],"difficulty":"easy"},
    # etf (3)
    {"id":"chat.respond.etf.001","use_case":"chat.respond","intent":"etf-analysis","intent_category":"query","language":"en","input":{"message":"Break down QQQ ETF holdings"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"sector_analysis","context":"","tags":["etf"],"difficulty":"easy"},
    {"id":"chat.respond.etf.002","use_case":"chat.respond","intent":"etf-analysis","intent_category":"query","language":"en","input":{"message":"Analyze SPY ETF"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"sector_analysis","context":"","tags":["etf"],"difficulty":"easy"},
    {"id":"chat.respond.etf.003","use_case":"chat.respond","intent":"etf-analysis","intent_category":"query","language":"zh","input":{"message":"分析QQQ的ETF持仓"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":"sector_analysis","context":"","tags":["etf"],"difficulty":"easy"},
    # chart (6)
    {"id":"chat.respond.chart-candle.001","use_case":"chat.respond","intent":"chart-candlestick","intent_category":"chart","language":"en","input":{"message":"Show candlestick chart for AAPL"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_candlestick","context":"","tags":["chart"],"difficulty":"easy"},
    {"id":"chat.respond.chart-ohlc.001","use_case":"chat.respond","intent":"chart-ohlc","intent_category":"chart","language":"en","input":{"message":"OHLC chart for TSLA"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_ohlc","context":"","tags":["chart"],"difficulty":"easy"},
    {"id":"chat.respond.chart-renko.001","use_case":"chat.respond","intent":"chart-renko","intent_category":"chart","language":"en","input":{"message":"Show me a Renko chart for NVDA"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_renko","context":"","tags":["chart"],"difficulty":"easy"},
    {"id":"chat.respond.chart-ha.001","use_case":"chat.respond","intent":"chart-heikin-ashi","intent_category":"chart","language":"en","input":{"message":"Heikin Ashi chart MSFT"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_heikin_ashi","context":"","tags":["chart"],"difficulty":"easy"},
    {"id":"chat.respond.chart-fp.001","use_case":"chat.respond","intent":"chart-footprint","intent_category":"chart","language":"en","input":{"message":"Footprint chart for SPY"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_footprint","context":"","tags":["chart"],"difficulty":"easy"},
    {"id":"chat.respond.chart-kagi.001","use_case":"chat.respond","intent":"chart-kagi","intent_category":"chart","language":"en","input":{"message":"Show Kagi chart for AMZN"},"expected_output":{},"expected_intent":{"category":"chart"},"expected_card_type":"chart_kagi","context":"","tags":["chart"],"difficulty":"easy"},
    # allocation (2)
    {"id":"chat.respond.allocation.001","use_case":"chat.respond","intent":"allocation-review","intent_category":"query","language":"en","input":{"message":"Show my asset allocation"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":None,"context":"","tags":["allocation"],"difficulty":"easy"},
    {"id":"chat.respond.allocation.002","use_case":"chat.respond","intent":"allocation-review","intent_category":"query","language":"zh","input":{"message":"查看我的资产配置"},"expected_output":{},"expected_intent":{"category":"query"},"expected_card_type":None,"context":"","tags":["allocation"],"difficulty":"easy"},
]

dataset_path = os.path.join(os.path.dirname(__file__), '..', 'datasets', 'chat_respond.json')
with open(dataset_path, 'r', encoding='utf-8') as f:
    existing = json.load(f)

# Deduplicate by id
existing_ids = {c['id'] for c in existing}
new = [c for c in CASES if c['id'] not in existing_ids]

combined = existing + new
with open(dataset_path, 'w', encoding='utf-8') as f:
    json.dump(combined, f, indent=2, ensure_ascii=False)

print(f"Total: {len(combined)} cases (was {len(existing)}, added {len(new)})")
