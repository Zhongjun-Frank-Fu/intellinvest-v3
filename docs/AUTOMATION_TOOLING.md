# AI Automation Tooling Registry

> Last updated: 2026-03-21

本文档记录项目中安装的所有 AI 自动化工具（MCP Servers、Skills、Agents），
用于团队成员快速了解可用能力和配置方式。

---

## 1. MCP Servers

MCP (Model Context Protocol) 服务器为 Claude Code 提供外部工具能力。

### 1.1 全局配置 (`~/.claude.json` → `mcpServers`)

| Server | Package | 用途 | 需要 Key |
|--------|---------|------|----------|
| **Context7** | `@upstash/context7-mcp` | 查询任意 npm/pip 包的最新文档 | ✅ ctx7 key |

### 1.2 项目级配置 — `intellinvest-v3`

| Server | Package | 用途 | 需要 Key |
|--------|---------|------|----------|
| **Playwright** | `@playwright/mcp@latest` | 浏览器自动化：截图、导航、点击、表单填写 | ❌ |
| **Astro Docs** | `mcp-remote` → `mcp.docs.astro.build` | 查询 Astro 框架官方文档 | ❌ |
| **Anime.js** | `anime-js-mcp-server` | 查询 Anime.js 动画组件、示例和文档 | ❌ |
| **GSAP Master** | `bruzethegreat-gsap-master-mcp-server` | GSAP 动画代码生成（timeline, ScrollTrigger） | ❌ |

### 1.3 项目级配置 — `Intellinvest`（父目录）

| Server | Package | 用途 | 需要 Key |
|--------|---------|------|----------|
| **AgentQL** | `agentql-mcp` | AI 驱动的网页元素定位（自然语言查询 DOM） | ✅ AgentQL key |

### 管理命令

```bash
# 查看所有 MCP 及连接状态
claude mcp list

# 添加 MCP（当前项目作用域）
claude mcp add <name> -- npx -y <package>

# 添加带环境变量的 MCP
claude mcp add <name> -e KEY=value -- npx -y <package>

# 移除 MCP
claude mcp remove <name>

# 指定作用域移除
claude mcp remove <name> -s local   # 项目级
claude mcp remove <name> -s user    # 全局
```

---

## 2. Playwright Test Agents

位于 `.claude/agents/`，由 `npx playwright init-agents --loop=claude` 生成。

| Agent | 文件 | 用途 | 触发方式 |
|-------|------|------|----------|
| **Test Planner** | `playwright-test-planner.md` | 分析需求 → 生成测试计划和覆盖策略 | Claude 自动调度 |
| **Test Generator** | `playwright-test-generator.md` | 从测试计划生成 Playwright 测试代码 | Claude 自动调度 |
| **Test Healer** | `playwright-test-healer.md` | 自动修复失败的选择器和 flaky 测试 | Claude 自动调度 |

### 更新方法

```bash
# 升级 Playwright 后重新生成
npx playwright@latest init-agents --loop=claude
```

---

## 3. Installed Skills

Skills 是 SKILL.md 指令文件，为 Claude Code 提供领域知识。
安装目录：`.agents/skills/` → 自动 symlink 到 `.claude/skills/`

### 3.1 测试 & QA

| Skill | 来源 | 内容 |
|-------|------|------|
| `playwright-skill` | testdino-hq/playwright-skill | 70+ Playwright 测试指南：POM、CI、CLI、迁移 |
| `typescript-testing` | molcajete.ai | TypeScript 测试模式与最佳实践 |
| `react-testing` | molcajete.ai | React 组件测试（RTL, mock, async） |
| `node-testing` | molcajete.ai | Node.js 测试策略 |
| `gherkin` | molcajete.ai | BDD/Gherkin 规格编写 |

### 3.2 动画

| Skill | 来源 | 内容 |
|-------|------|------|
| `gsap-core` | greensock/gsap-skills | GSAP 基础：tweens, easing, 属性动画 |
| `gsap-timeline` | greensock/gsap-skills | Timeline 排序、嵌套、控制方法 |
| `gsap-scrolltrigger` | greensock/gsap-skills | 滚动驱动动画、pin、scrub |
| `gsap-plugins` | greensock/gsap-skills | SplitText, MorphSVG, DrawSVG, MotionPath |
| `gsap-react` | greensock/gsap-skills | `useGSAP` hook、React 集成模式 |
| `gsap-performance` | greensock/gsap-skills | 60fps 优化、GPU 加速、will-change |
| `gsap-frameworks` | greensock/gsap-skills | GSAP + Astro/Next.js/Vue/Svelte 集成 |
| `gsap-utils` | greensock/gsap-skills | 工具方法、响应式动画、matchMedia |

### 3.3 前端

| Skill | 来源 | 内容 |
|-------|------|------|
| `astro` | joabgonzalez/ai-agents-skills | Astro 框架：SSG、组件岛、部分水合、适配器 |
| `react-components` | molcajete.ai | React 组件设计模式 |
| `react-writing-code` | molcajete.ai | React 编码最佳实践 |
| `tailwind-css` | molcajete.ai | Tailwind CSS 模式与工具类 |
| `copywriting` | molcajete.ai | UX 文案、微文案、内容指南 |

### 3.4 后端

| Skill | 来源 | 内容 |
|-------|------|------|
| `backend-fastify` | jarvusinnovations/agent-skills | Fastify 5.x + TS 后端模板（JWT, OpenAPI, MCP） |
| `typescript-writing-code` | molcajete.ai | TypeScript 编码最佳实践 |
| `node-writing-code` | molcajete.ai | Node.js 编码最佳实践 |
| `software-principles` | molcajete.ai | SOLID, DRY, 清洁架构原则 |

### 3.5 DevOps & 工作流

| Skill | 来源 | 内容 |
|-------|------|------|
| `dev-workflow` | molcajete.ai | 开发工作流自动化 |
| `git-committing` | molcajete.ai | Git commit 规范与分支策略 |
| `project-management` | molcajete.ai | 任务规划与项目追踪 |
| `versioning` | molcajete.ai | 语义版本控制与 changelog |
| `prompting` | molcajete.ai | AI prompt 工程模式 |
| `research-methods` | molcajete.ai | 技术调研与决策框架 |
| `code-documentation` | molcajete.ai | 代码文档标准 |

### 3.6 其他

| Skill | 来源 | 内容 |
|-------|------|------|
| `cosmic` | cosmicjs/skills | Cosmic CMS SDK 集成（@cosmicjs/sdk） |
| `clipboard` | molcajete.ai | 剪贴板操作工具 |

### 管理命令

```bash
# 安装 skill（非交互式）
npx skills add <github-user>/<repo> -y

# 安装指定 skill
npx skills add <github-user>/<repo> --skill <name> -y

# 从 URL 安装
npx skills add https://github.com/<user>/<repo> -y
```

---

## 4. Custom Project Skills

项目自定义 skill，位于 `.claude/skills/`（非 symlink，手动编写）。

| Skill | 用途 | 触发方式 |
|-------|------|----------|
| `api-doc` | 从 Fastify routes 生成 OpenAPI 3.1 spec | `/api-doc` |
| `check-impact` | 输入文件路径 → 输出受影响文件清单和等级 | `/check-impact` |
| `sync-refs` | 批量修改后检查引用图谱完整性 | `/sync-refs` |
| `gen-test` | 为 API 端点生成集成测试 | `/gen-test` |
| `db-migrate` | 生成 Drizzle ORM migration 文件 | `/db-migrate` |
| `drizzle-gen` | 从需求生成 Drizzle schema | `/drizzle-gen` |
| `new-module` | 脚手架新 API 模块（routes, handler, repo, tests） | `/new-module` |
| `new-page` | 脚手架新 Astro 页面（layout + empty state） | `/new-page` |
| `cross-quality` | 后 sprint 交叉质量审计（代码/安全/测试） | `/cross-quality` |
| `qar-audit` | 质量属性需求审计 | `/qar-audit` |
| `endpoint-coverage` | 检查 API 端点测试覆盖率 | `/endpoint-coverage` |
| `preview-check` | 验证预览/暂存部署 | `/preview-check` |
| `ai-cost-report` | 分析 AI token 使用量和成本 | `/ai-cost-report` |
| `update-alignment` | 检查模块与架构 spec 的对齐度 | `/update-alignment` |

---

## 5. Custom Agents

项目自定义 agent，位于 `.claude/agents/`（手动编写，非 Playwright 生成）。

| Agent | 用途 |
|-------|------|
| `accessibility-checker` | 无障碍合规检查 |
| `api-contract-verifier` | 验证 API route 实现匹配文档契约 |
| `arch-consistency-checker` | 架构一致性检查 |
| `contract-drift-checker` | 契约漂移检测 |
| `dependency-auditor` | 依赖安全审计 |
| `doc-impact-analyzer` | 代码变更对文档的影响分析 |
| `docs-governance-enforcer` | 文档治理规则执行 |
| `frontend-reviewer` | 前端代码审查 |
| `migration-checker` | SQL migration 与 ORM schema 一致性检查 |
| `perf-baseline` | 性能基线测量 |
| `quality-scenario-analyzer` | 质量场景分析 |
| `security-reviewer` | 安全审查 |
| `sprint-completion-checker` | Sprint 完成度检查 |

---

## 6. 在线平台（非本地安装）

| 平台 | 链接 | 用途 |
|------|------|------|
| **Emergent.sh** | https://app.emergent.sh | AI 全栈应用生成平台 |
| **A2UI** | https://a2ui.org | Google 声明式 AI UI 协议 |
| **Workik GSAP** | https://workik.com/gsap-animation-code-generator | AI GSAP 动画代码生成器 |
| **Motion.dev** | https://motion.dev/docs/ai-kit | Motion+ AI Kit（需付费 token） |
