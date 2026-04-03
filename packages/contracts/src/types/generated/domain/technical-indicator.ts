/* Auto-generated from JSON Schema — DO NOT EDIT */

/**
 * 技术指标数据结构。用于 StockAnalysisCard 和 Chat AI 卡片渲染。注意：API 返回的 value 可能为 string 类型，前端必须使用 safeFixed() 防御性格式化。
 */
export interface TechnicalIndicator {
  /**
   * 指标名称（如 SMA 20, RSI 14, MACD）
   */
  name: string;
  /**
   * 指标数值。可能为 number 或 string（JSON 序列化后精度保留）。消费端必须使用 safeFixed() 格式化，禁止直接调用 .toFixed()
   */
  value: number | string;
  /**
   * 指标信号判断
   */
  signal: "buy" | "sell" | "neutral" | "bullish" | "bearish" | "overbought" | "oversold";
  /**
   * 可选的指标说明文本
   */
  description?: string;
}
/**
 * 技术分析计算结果集合。从 FMP/TwelveData API 获取，存储为 JSON text 字段，无 schema 级类型保证。
 *
 * This interface was referenced by `TechnicalIndicator`'s JSON-Schema
 * via the `definition` "IndicatorData".
 */
export interface IndicatorData {
  /**
   * 20 日简单移动平均线
   */
  sma_20?: number | null;
  /**
   * 50 日简单移动平均线
   */
  sma_50?: number | null;
  /**
   * 200 日简单移动平均线
   */
  sma_200?: number | null;
  /**
   * 14 日相对强弱指标（0-100）
   */
  rsi_14?: number | null;
  /**
   * MACD 指标组合（主线/信号线/柱状图）
   */
  macd?: {
    /**
     * MACD 主线值
     */
    value: number | string;
    /**
     * MACD 信号线值
     */
    signal: number | string;
    /**
     * MACD 柱状图值。判断多空时必须使用 Number() 转换后比较
     */
    histogram: number | string;
  } | null;
  [k: string]: unknown | undefined;
}
/**
 * 实时股票报价结构
 *
 * This interface was referenced by `TechnicalIndicator`'s JSON-Schema
 * via the `definition` "Quote".
 */
export interface Quote {
  symbol: string;
  /**
   * 当前价格（string 保留精度）
   */
  price: string;
  /**
   * 涨跌额
   */
  change: string;
  /**
   * 涨跌幅百分比
   */
  changePct: string;
  /**
   * 成交量
   */
  volume: number;
  /**
   * 市值
   */
  marketCap?: string;
  /**
   * 市盈率
   */
  peRatio?: string;
  /**
   * 日内最高价
   */
  dayHigh?: string;
  /**
   * 日内最低价
   */
  dayLow?: string;
  /**
   * 开盘价
   */
  open?: string;
  /**
   * 前一交易日收盘价
   */
  previousClose?: string;
}
