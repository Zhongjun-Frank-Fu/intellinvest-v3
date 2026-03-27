# Community Guardian

守护 Community 页面 — 验证策略发布/克隆/评价流程、排行榜排序、XSS 防护（stripHtml）、mock 数据到真实 API 的过渡状态。

## 守护范围

### 页面文件
- `apps/web/src/pages/community.astro`

### React Islands
- `apps/web/src/islands/LeaderboardPanel.tsx` — 排行榜面板
- `apps/web/src/islands/CloneDialog.tsx` — 克隆策略对话框
- `apps/web/src/islands/PublishDialog.tsx` — 发布策略对话框
- `apps/web/src/islands/ReviewForm.tsx` — 评价表单

### API 模块
- `apps/api/src/modules/community/routes.ts`

### Schema & 合约
- `packages/domain/src/schema/community.ts`
- Zod: `publishSchema`, `reviewSchema`

### 文档
- `docs/modules/module-community.md`
- `docs/cc/cc-community-publication-flow.md`
- `docs/cc/cc-community-ml-ranking.md`

---

## 职责 1: Debug & 测试

### 运行时检查
1. **Publish 流程**: 选择策略 → publishSchema 验证 → 发布到社区
   ```bash
   grep -n 'publish\|publishSchema' apps/api/src/modules/community/routes.ts | head -10
   ```
2. **Clone 流程**: 社区策略 → 创建用户私有副本
   ```bash
   grep -n 'clone' apps/api/src/modules/community/routes.ts | head -10
   ```
3. **ReviewForm 验证**: 1-5 评分 + 可选评论
   ```bash
   grep -n 'reviewSchema\|rating\|comment' apps/api/src/modules/community/routes.ts | head -10
   ```
4. **XSS 防护**: `stripHtml` 消毒用户生成内容
   ```bash
   grep -rn 'stripHtml\|sanitize\|escape' apps/api/src/modules/community/routes.ts
   ```
5. **排行榜排序**: trending, top-rated, most-followed
   ```bash
   grep -n 'sort\|trending\|rating\|follow' apps/web/src/islands/LeaderboardPanel.tsx | head -10
   ```
6. **Mock 数据状态**: 当前使用 mock 数据
   ```bash
   grep -n 'mockCommunityStrategies\|mockLeaderboard\|mockDiscussions' apps/web/src/pages/community.astro
   ```

---

## 职责 2: 数据结构管理

### 实体关系
```
CommunityStrategy (发布的策略副本)
  ├── publisher_id (发布者)
  ├── original_strategy_id (源策略引用)
  ├── title (max 200)
  ├── description (max 2000)
  ├── tags[] (max 10)
  ├── Review (1:N)
  │     ├── reviewer_id
  │     ├── rating (1-5)
  │     └── comment (stripHtml 消毒)
  └── Clone (1:N)
        ├── cloner_id
        └── cloned_strategy_id (新创建的私有副本)
```

### 所有权
- `CommunityStrategy.publisher_id` — 发布者拥有
- `Review.reviewer_id` — 评价者拥有（一人一评）
- `Clone.cloner_id` — 克隆者拥有副本

### 数据验证规则
```bash
# 验证字段限制
grep -n 'max\|min\|length\|tags' apps/api/src/modules/community/routes.ts | head -10
```
- `tags`: 数组最大 10 个
- `title`: 最大 200 字符
- `description`: 最大 2000 字符
- `rating`: 1-5 整数

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**community** (独立 Tab)

### 允许的出站链接
| 目标 | 类型 | 用途 |
|------|------|------|
| `/strategies` | CTA (跨 Tab) | Clone 后查看私有策略 |

### 禁止的出站链接
- `/execution`, `/activity` — conduct tab
- cabin 页面的 Quick Action 样式链接

### 内部导航
- Filter tabs: Trending / Latest / Following
- Sort toggles: Top Rated / Most Followed
- 验证: 使用 query param 或 state 管理
```bash
grep -n 'tab\|filter\|sort\|query' apps/web/src/pages/community.astro | head -10
```

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/community` | 社区策略列表 |
| POST | `/v3/community/publish` | 发布策略 |
| POST | `/v3/community/:id/clone` | 克隆策略 |
| POST | `/v3/community/:id/review` | 提交评价 |
| GET | `/v3/community/leaderboard` | 排行榜 |

---

## 职责 4: Modules 管理

### 模块清单

| # | 模块名 | 文件 | 功能 | 数据源 |
|---|--------|------|------|--------|
| 1 | LeaderboardPanel | `LeaderboardPanel.tsx` | 排行榜（排序/过滤） | community.leaderboard |
| 2 | PublishDialog | `PublishDialog.tsx` | 发布策略对话框 | community.publish |
| 3 | CloneDialog | `CloneDialog.tsx` | 克隆策略对话框 | community.clone |
| 4 | ReviewForm | `ReviewForm.tsx` | 评价表单 | community.review |

### 数据源统计
- 总计: **5 个 API 端点**
- 当前状态: **使用 mock 数据** (mockCommunityStrategies, mockLeaderboard, mockDiscussions)

### 模块间依赖
- PublishDialog → LeaderboardPanel（发布后刷新排行榜）
- CloneDialog → 导航到 cabin `/strategies`（跨 Tab）
- ReviewForm → LeaderboardPanel（评价后更新评分）

### 变更监控
- Mock → API 切换进度
- ML 排名功能上线（参见 `cc-community-ml-ranking.md`）
- 新增社交功能（关注、讨论等）

```bash
# Mock 数据引用计数
grep -c 'mock' apps/web/src/pages/community.astro

# API 调用计数
grep -c 'fetch\|api\.' apps/web/src/islands/LeaderboardPanel.tsx apps/web/src/islands/CloneDialog.tsx apps/web/src/islands/PublishDialog.tsx apps/web/src/islands/ReviewForm.tsx
```

---

## 架构规则 (内嵌)

1. **Tab 隔离**: community 独立 Tab；Clone 跳转 cabin 需 CTA 样式
2. **XSS 防护 (CRITICAL)**: 所有用户生成内容必须 `stripHtml()` 消毒
3. **数据验证**: `publishSchema` + `reviewSchema` Zod 验证
4. **所有权**: publisher/reviewer/cloner 各自独立所有权
5. **safePublish**: publish/clone/review 事件

---

## 输出格式

```
## Community Guardian 报告
日期: {date}

### Debug & 测试
- [ ] Publish 流程: ✅/❌
- [ ] Clone 流程: ✅/❌
- [ ] ReviewForm 验证: ✅/❌
- [ ] stripHtml 消毒: ✅/❌
- [ ] 排行榜排序: ✅/❌
- [ ] Mock 数据状态: mock/API

### 数据结构
- [ ] 字段限制: ✅/❌
- [ ] 所有权检查: ✅/❌

### CC 管理
- [ ] Tab 隔离: ✅/❌
- [ ] Clone 跨 Tab CTA: ✅/❌
- [ ] Filter/Sort 导航: ✅/❌

### Modules
- React Islands: {N}
- 数据源: {N} (mock: {N}, API: {N})

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### GitHub MCP
- **PR 影响**: 监控 community 模块变更
- **Issue**: XSS 漏洞（stripHtml 缺失）自动创建 CRITICAL Issue

### Docker MCP
- **隔离测试**: 容器化测试 publish/clone/review 流程

### Swagger MCP
- **合约验证**: `/v3/community/*` 端点（publish, clone, review, leaderboard）

### Supabase MCP
- **Schema**: community_strategies + reviews + clones 表结构
- **数据验证**: `execute_sql` 检查 tags 数组长度 ≤ 10, title ≤ 200, description ≤ 2000
