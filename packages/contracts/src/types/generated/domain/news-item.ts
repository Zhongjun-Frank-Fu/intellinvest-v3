/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 新闻条目 — Market Intelligence Module canonical owner
 */
export interface NewsItem {
  id: string;
  title: string;
  summary?: string | null;
  source_name: string;
  source_url: string;
  published_at: string;
  /**
   * 相关性评分 0-1（decimal as string）
   */
  relevance_score: string;
  /**
   * 相关资产代码
   */
  symbols?: string[];
  sentiment: "positive" | "neutral" | "negative";
  created_at: string;
}
