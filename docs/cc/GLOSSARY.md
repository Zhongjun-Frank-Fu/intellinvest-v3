# GLOSSARY — cc/

## 1. Inheritance

完整术语表见 `docs/GLOSSARY.md`（117 条）。本文件仅列出 CC 规格中高频使用的**本地术语**。

## 2. Local Terms

| 术语 | 定义 |
|------|------|
| **Envelope** | 标准化的请求/响应/错误包装结构，统一 trace_id、actor_id 等元信息 |
| **Contract** | 跨模块接口契约，定义输入输出 Schema 和行为约束 |
| **Command Taxonomy** | CC-02 定义的 7 种命令类型分类（Query/Generate/Update/Approve/Execute/Notify/Sync） |
| **Event Taxonomy** | CC-03 定义的事件命名与消费规则体系 |
| **Sync Protocol** | CC-04 定义的模块间同步通信协议（超时、重试、序列化） |
| **Orchestration Flow** | CC-05 定义的 AI 请求从业务模块到 LLM Provider 的完整编排流程 |
| **Idempotency Key** | CC-10 定义的用于保证操作幂等性的唯一标识（格式：`{use_case}:{entity_id}:{hash}`） |
| **Intent Classification** | CC-11 定义的 Chat 消息意图分类与领域路由机制 |
| **ChatAction** | CC-05/CC-13 定义的 Chat 响应中可执行的操作按钮类型 |

## 3. Naming Convention

| 对象 | 命名规则 | 示例 |
|------|----------|------|
| CC 文件 | `cc-{kebab-name}.md` | `cc-sync-protocols.md` |
| CC 编号 | `CC-{NN}`（两位数字） | `CC-04` |
| 事件名 | `{domain}.{entity}.{past_tense_verb}` | `strategy.version.created` |
| 命令类型 | PascalCase | `GenerateStrategy`、`ApproveExecution` |
