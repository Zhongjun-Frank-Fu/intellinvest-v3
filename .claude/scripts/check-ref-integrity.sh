#!/bin/bash
# check-ref-integrity.sh
# PostToolUse hook: 检查被编辑的 .md 文件中的章节引用完整性
# 仅在 docs/ 目录下的 .md 文件被编辑时运行

FILE_PATH="$1"

# 仅处理 docs/ 下的 .md 文件
if [[ ! "$FILE_PATH" =~ docs/.*\.md$ ]]; then
  exit 0
fi

DOCS_DIR="$(cd "$(dirname "$FILE_PATH")/../.." 2>/dev/null && pwd)/docs"
if [[ ! -d "$DOCS_DIR" ]]; then
  DOCS_DIR="$(cd "$(dirname "$FILE_PATH")/.." 2>/dev/null && pwd)"
  if [[ ! -d "$DOCS_DIR" ]]; then
    exit 0
  fi
fi

ERRORS=()

# 文档 ID → 文件路径 映射
declare -A DOC_MAP
DOC_MAP=(
  ["M-01"]="modules/module-web-experience.md"
  ["M-02"]="modules/module-identity-access.md"
  ["M-03"]="modules/module-strategy.md"
  ["M-04"]="modules/module-tactic-task.md"
  ["M-05"]="modules/module-portfolio-execution.md"
  ["M-06"]="modules/module-market-intelligence.md"
  ["M-07"]="modules/module-reporting.md"
  ["M-08"]="modules/module-ai-orchestration.md"
  ["M-09"]="modules/module-connector-hub.md"
  ["M-10"]="modules/module-community.md"
  ["M-11"]="modules/module-audit-ops.md"
  ["CC-01"]="cc/cc-system-context.md"
  ["CC-02"]="cc/cc-command-taxonomy.md"
  ["CC-03"]="cc/cc-event-taxonomy.md"
  ["CC-04"]="cc/cc-sync-protocols.md"
  ["CC-05"]="cc/cc-ai-orchestration-flow.md"
  ["CC-06"]="cc/cc-strategy-task-flow.md"
  ["CC-07"]="cc/cc-report-generation-flow.md"
  ["CC-08"]="cc/cc-execution-approval-flow.md"
  ["CC-09"]="cc/cc-community-publication-flow.md"
  ["CC-10"]="cc/cc-error-retry-idempotency.md"
)

# 检查 1: 提取文件中的 "DOC-ID §X.X" 格式引用，验证目标章节存在
while IFS= read -r line; do
  # 匹配 "CC-05 §8.1" 或 "M-08 §14.4" 格式
  if [[ "$line" =~ ([MC]C?-[0-9]+)[[:space:]]+(§[0-9]+(\.[0-9]+)*) ]]; then
    DOC_ID="${BASH_REMATCH[1]}"
    SECTION="${BASH_REMATCH[2]}"
    SECTION_NUM="${SECTION#§}"

    TARGET_FILE="${DOC_MAP[$DOC_ID]}"
    if [[ -n "$TARGET_FILE" && -f "$DOCS_DIR/$TARGET_FILE" ]]; then
      # 搜索 ## X.X 或 ### X.X 格式的标题
      if ! grep -qE "^#{1,4} ${SECTION_NUM}[^0-9]" "$DOCS_DIR/$TARGET_FILE" 2>/dev/null; then
        ERRORS+=("⚠ Broken ref: $DOC_ID $SECTION → section not found in $TARGET_FILE")
      fi
    fi
  fi
done < "$FILE_PATH"

# 输出结果
if [[ ${#ERRORS[@]} -gt 0 ]]; then
  echo "📋 Reference Integrity Check: ${#ERRORS[@]} issue(s) found in $(basename "$FILE_PATH")"
  for err in "${ERRORS[@]}"; do
    echo "  $err"
  done
  # 不阻断编辑，仅输出警告
  exit 0
fi

exit 0
