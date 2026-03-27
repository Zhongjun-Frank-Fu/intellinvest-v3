# MCP Tooling Reference (Shared by All Guardians)

本文件定义了所有 Page Guardian Agent 可用的 MCP Server 工具及其用途映射。

## 活跃 MCP Servers

### 1. Docker MCP (`docker`) — 已启用
**用途**: 容器化测试环境、隔离 API 测试、数据库快照
**工具**:
- `list_containers` / `create_container` — 启动隔离测试 API 实例
- `container_logs` — 获取 API 容器运行日志用于 Debug
- `build_image` — 构建测试镜像
- `stop_container` / `remove_container` — 清理测试环境

### 2. Swagger MCP (`swagger`) — 已启用
**用途**: API 合约验证、端点发现、请求/响应 Schema 检查
**工具**:
- 解析 OpenAPI/Swagger 规范文件
- 验证 API 端点定义与实际路由一致
- 检查请求/响应 Schema 与 Zod 定义对齐
- 生成 API 调用示例

---

## 规划中 MCP Servers（需 Token，暂未启用）

以下 MCP Server 已完成配置设计，待提供 Token 后启用。Guardian Agent 在引用这些工具时应注明"需 Token 后启用"。

### 3. GitHub MCP (`github`) — 规划中
**需要**: `GITHUB_PERSONAL_ACCESS_TOKEN`
**配置**:
```json
{
  "github": {
    "command": "docker",
    "args": ["run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server"],
    "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "<TOKEN>" }
  }
}
```
**规划用途**: PR/Issue 管理、代码搜索、Actions 监控、安全审计
**规划工具**:
- `create_issue` / `update_issue` — 自动创建 Guardian 发现的 issue
- `search_code` — 跨仓库搜索代码模式
- `list_pull_requests` / `get_pull_request` — 检查 PR 是否影响守护页面
- `list_commits` — 追踪最近变更对守护页面的影响

### 4. AWS MCP (`aws`) — 规划中
**需要**: `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY`
**配置**:
```json
{
  "aws": {
    "command": "uvx",
    "args": ["awslabs.core-mcp-server"],
    "env": { "AWS_REGION": "us-east-1", "AWS_ACCESS_KEY_ID": "<KEY>", "AWS_SECRET_ACCESS_KEY": "<SECRET>" }
  }
}
```
**规划用途**: 云基础设施管理、部署监控、日志查询
**规划工具**:
- `s3_*` — 静态资产管理、备份
- `lambda_*` — Serverless 函数管理（AI 端点）
- `cloudwatch_*` — 日志查询、监控告警

### 5. Supabase MCP (`supabase`) — 规划中
**需要**: `SUPABASE_PERSONAL_ACCESS_TOKEN`
**配置**:
```json
{
  "supabase": {
    "command": "npx",
    "args": ["-y", "@supabase/mcp-server-supabase@latest", "--access-token", "<TOKEN>"]
  }
}
```
**规划用途**: 数据库操作、Schema 管理、用户管理、Edge Functions
**规划工具**:
- `execute_sql` — 直接执行 SQL 查询验证数据
- `list_tables` / `get_table` — Schema 审查
- `generate_types` — TypeScript 类型生成

---

## Guardian x MCP 用途矩阵

| Guardian | Docker | Swagger | GitHub | AWS | Supabase |
|----------|--------|---------|--------|-----|----------|
| | **已启用** | **已启用** | **规划中** | **规划中** | **规划中** |
| **Dashboard** | — | — | PR impact | CloudWatch | — |
| **Goals** | Test API | Contract verify | Issue tracking | — | Schema check |
| **Strategy** | Test AI generation | Contract verify | PR impact, Issues | Lambda (AI) | Schema check |
| **Tasks** | Test API | Contract verify | Issue tracking | — | Schema check |
| **Portfolio** | Test API | Contract verify | PR impact | S3 (snapshots) | Schema check |
| **Reports** | Test AI | Contract verify | Issue tracking | Lambda (AI), S3 | Schema check |
| **Market** | Test connectors | Contract verify | — | CloudWatch | — |
| **Chat** | Test streaming | Contract verify | PR impact, Issues | Lambda (AI) | Schema check |
| **Execution** | Test execution | Contract verify | Issue tracking | CloudWatch | Schema check |
| **Community** | Test API | Contract verify | PR impact | — | Schema check |
| **Orchestrator** | Full test suite | Full API audit | Consolidated issues | Deployment check | Full schema audit |
