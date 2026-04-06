/**
 * IntelliInvest i18n — lightweight runtime translation system
 *
 * Usage:
 *   1. Add `data-i18n="key"` to any element whose textContent should be translated.
 *   2. For placeholder text use `data-i18n-placeholder="key"`.
 *   3. For aria-label use `data-i18n-aria="key"`.
 *   4. Call `applyTranslations(lang)` on page load and when language changes.
 *
 * Language is persisted in localStorage under 'intellinvest-settings' → 'pref-language'.
 */

export type Lang = 'en' | 'zh' | 'es';

export const SUPPORTED_LANGS: { code: Lang; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English',  nativeLabel: 'English' },
  { code: 'zh', label: 'Chinese',  nativeLabel: '中文' },
  { code: 'es', label: 'Spanish',  nativeLabel: 'Español' },
];

// ═══════════════════════════════════════════════════════════
//  Translation dictionary
// ═══════════════════════════════════════════════════════════

export const translations: Record<string, Record<Lang, string>> = {

  // ─── Layout: Brand ───
  'brand.name':          { en: 'IntelliInvest',    zh: 'IntelliInvest',    es: 'IntelliInvest' },
  'brand.subtitle':      { en: 'AI Advisor',       zh: 'AI 顾问',          es: 'Asesor IA' },

  // ─── Layout: Tab Switcher ───
  'tab.overview':        { en: 'Overview',     zh: '概览',        es: 'Resumen' },
  'tab.chat':            { en: 'Chat',         zh: '对话',        es: 'Chat' },
  'tab.execution':       { en: 'Execution',    zh: '执行',        es: 'Ejecución' },
  'tab.community':       { en: 'Community',    zh: '社区',        es: 'Comunidad' },

  // ─── Layout: Sidebar Nav (Cabin) ───
  'nav.dashboard':       { en: 'Dashboard',    zh: '仪表盘',      es: 'Panel' },
  'nav.strategy':        { en: 'Strategy',     zh: '策略',        es: 'Estrategia' },
  'nav.tasks':           { en: 'Tasks',        zh: '任务',        es: 'Tareas' },
  'nav.portfolio':       { en: 'Portfolio',    zh: '投资组合',    es: 'Cartera' },
  'nav.reports':         { en: 'Reports',      zh: '报告',        es: 'Informes' },
  'nav.market':          { en: 'Market',       zh: '市场',        es: 'Mercado' },

  // ─── Layout: Sidebar Nav (Conduct) ───
  'nav.execution':       { en: 'Execution',    zh: '执行',        es: 'Ejecución' },
  'nav.activity':        { en: 'Activity',     zh: '活动',        es: 'Actividad' },

  // ─── Layout: Sidebar Nav (Community) ───
  'nav.community':       { en: 'Community',    zh: '社区',        es: 'Comunidad' },

  // ─── Layout: Sidebar Chat ───
  'chat.new_session':    { en: 'New Strategy Session',  zh: '新策略会话',     es: 'Nueva sesión de estrategia' },
  'chat.active':         { en: 'Active Sessions',       zh: '活跃会话',       es: 'Sesiones activas' },
  'chat.more':           { en: 'More Sessions',         zh: '更多会话',       es: 'Más sesiones' },

  // ─── Layout: Header ───
  'header.synced':       { en: 'Synced',           zh: '已同步',       es: 'Sincronizado' },
  'header.pending':      { en: 'pending',          zh: '待处理',       es: 'pendiente' },
  'header.search':       { en: 'Search…',          zh: '搜索…',        es: 'Buscar…' },
  'header.search_aria':  { en: 'Search pages and actions', zh: '搜索页面和操作', es: 'Buscar páginas y acciones' },

  // ─── Layout: Notifications ───
  'notif.title':         { en: 'Notifications',    zh: '通知',         es: 'Notificaciones' },
  'notif.mark_read':     { en: 'Mark all read',    zh: '全部已读',     es: 'Marcar todo leído' },
  'notif.view_all':      { en: 'View all activity', zh: '查看所有活动', es: 'Ver toda la actividad' },

  // ─── Layout: User Menu ───
  'user.settings':       { en: 'Settings',         zh: '设置',         es: 'Configuración' },
  'user.logout':         { en: 'Log Out',           zh: '退出登录',     es: 'Cerrar sesión' },
  'user.pro_plan':       { en: 'Pro Plan',          zh: '专业版',       es: 'Plan Pro' },

  // ─── Page Titles ───
  'page.dashboard':      { en: 'Dashboard',         zh: '仪表盘',       es: 'Panel' },
  'page.strategies':     { en: 'Strategies',        zh: '策略',         es: 'Estrategias' },
  'page.tasks':          { en: 'Tasks',              zh: '任务',         es: 'Tareas' },
  'page.portfolio':      { en: 'Portfolio',          zh: '投资组合',     es: 'Cartera' },
  'page.reports':        { en: 'Reports',            zh: '报告',         es: 'Informes' },
  'page.market':         { en: 'Market',             zh: '市场',         es: 'Mercado' },
  'page.chat':           { en: 'Chat',               zh: '对话',         es: 'Chat' },
  'page.execution':      { en: 'Execution',          zh: '执行',         es: 'Ejecución' },
  'page.activity':       { en: 'Activity',           zh: '活动',         es: 'Actividad' },
  'page.community':      { en: 'Community',          zh: '社区',         es: 'Comunidad' },
  'page.settings':       { en: 'Settings',           zh: '设置',         es: 'Configuración' },

  // ─── Dashboard ───
  'dash.active_strategies':  { en: 'Active Strategies',    zh: '活跃策略',       es: 'Estrategias activas' },
  'dash.todays_tasks':       { en: "Today's Tasks",        zh: '今日任务',       es: 'Tareas de hoy' },
  'dash.portfolio_value':    { en: 'Portfolio Value',       zh: '组合总值',       es: 'Valor de cartera' },
  'dash.view_all':           { en: 'View All',             zh: '查看全部',       es: 'Ver todo' },
  'dash.review':             { en: 'Review',               zh: '审核',           es: 'Revisar' },
  'dash.awaiting_approval':  { en: 'execution intents awaiting approval', zh: '条执行意图等待审批', es: 'intenciones de ejecución pendientes' },
  'dash.active':             { en: 'active',               zh: '活跃',           es: 'activas' },
  'dash.pending':            { en: 'pending',              zh: '待处理',         es: 'pendiente' },
  'dash.ai_insights':        { en: 'AI Insights',          zh: 'AI 洞察',        es: 'Análisis IA' },
  'dash.view_insights':      { en: 'View All Insights',    zh: '查看所有洞察',   es: 'Ver todos los análisis' },
  'dash.score':              { en: 'Score',                zh: '评分',           es: 'Puntuación' },
  'dash.portfolio_health':   { en: 'Portfolio Health',     zh: '组合健康度',     es: 'Salud de cartera' },

  // ─── Strategies ───
  'strat.generate':          { en: 'Generate Strategy',    zh: '生成策略',       es: 'Generar estrategia' },
  'strat.ai_strategies':     { en: 'AI-Generated Strategies', zh: 'AI 生成策略', es: 'Estrategias generadas por IA' },
  'strat.risk':              { en: 'Risk',                 zh: '风险',           es: 'Riesgo' },
  'strat.return':            { en: 'Expected Return',      zh: '预期收益',       es: 'Retorno esperado' },
  'strat.horizon':           { en: 'Horizon',              zh: '期限',           es: 'Horizonte' },
  'strat.confidence':        { en: 'AI Confidence',        zh: 'AI 置信度',      es: 'Confianza IA' },
  'strat.view_detail':       { en: 'View Details',         zh: '查看详情',       es: 'Ver detalles' },
  'strat.page_title':        { en: 'Investment Strategies', zh: '投资策略',      es: 'Estrategias de inversión' },
  'strat.page_subtitle':     { en: 'AI-generated strategies aligned with your goals', zh: 'AI 生成的与您目标一致的策略', es: 'Estrategias generadas por IA alineadas con tus objetivos' },
  'strat.total':             { en: 'Total Strategies',     zh: '策略总数',       es: 'Total de estrategias' },
  'strat.running':           { en: 'running',              zh: '运行中',         es: 'activas' },
  'strat.draft':             { en: 'Draft',                zh: '草稿',           es: 'Borrador' },
  'strat.avg_version':       { en: 'Avg. Version',         zh: '平均版本',       es: 'Versión promedio' },
  'strat.selected':          { en: 'Selected',             zh: '已选中',         es: 'Seleccionada' },
  'strat.sharpe':            { en: 'Sharpe',               zh: '夏普比率',       es: 'Sharpe' },
  'strat.max_dd':            { en: 'Max DD',               zh: '最大回撤',       es: 'Máx. DD' },
  'strat.alpha':             { en: 'Alpha',                zh: 'Alpha',          es: 'Alpha' },
  'strat.goals_heading':     { en: 'Investment Goals',     zh: '投资目标',       es: 'Objetivos de inversión' },

  // ─── Tasks ───
  'task.generate':           { en: 'Generate Tasks',       zh: '生成任务',       es: 'Generar tareas' },
  'task.filter':             { en: 'Filter',               zh: '筛选',           es: 'Filtrar' },
  'task.all':                { en: 'All',                  zh: '全部',           es: 'Todos' },
  'task.pending_tab':        { en: 'Pending',              zh: '待处理',         es: 'Pendiente' },
  'task.done_tab':           { en: 'Done',                 zh: '已完成',         es: 'Completado' },
  'task.done_btn':           { en: 'Done',                 zh: '完成',           es: 'Hecho' },
  'task.skip_btn':           { en: 'Skip',                 zh: '跳过',           es: 'Omitir' },
  'task.no_tasks':           { en: 'No tasks yet',         zh: '暂无任务',       es: 'Sin tareas aún' },
  'task.page_title':         { en: 'Daily Tasks',          zh: '每日任务',       es: 'Tareas diarias' },
  'task.completed':          { en: 'Completed',            zh: '已完成',         es: 'Completado' },
  'task.skipped':            { en: 'Skipped',              zh: '已跳过',         es: 'Omitido' },
  'task.progress':           { en: 'Progress',             zh: '进度',           es: 'Progreso' },
  'task.todays_actions':     { en: "Today's Actions",      zh: '今日操作',       es: 'Acciones de hoy' },
  'task.upcoming':           { en: 'Upcoming',             zh: '即将到来',       es: 'Próximos' },
  'task.next_7_days':        { en: 'Next 7 days',          zh: '未来 7 天',      es: 'Próximos 7 días' },
  'task.daily_summary':      { en: 'Daily Summary',        zh: '每日摘要',       es: 'Resumen diario' },
  'task.categories':         { en: 'Task Categories',      zh: '任务分类',       es: 'Categorías de tareas' },

  // ─── Portfolio ───
  'port.buy_asset':          { en: 'Buy Asset',            zh: '购买资产',       es: 'Comprar activo' },
  'port.export_csv':         { en: 'Export CSV',           zh: '导出 CSV',       es: 'Exportar CSV' },
  'port.holdings':           { en: 'Holdings',             zh: '持仓',           es: 'Posiciones' },
  'port.allocation':         { en: 'Allocation',           zh: '配置',           es: 'Asignación' },
  'port.performance':        { en: 'Performance',          zh: '表现',           es: 'Rendimiento' },
  'port.quick_actions':      { en: 'Quick Actions',        zh: '快捷操作',       es: 'Acciones rápidas' },
  'port.total_value':        { en: 'Total Value',          zh: '总值',           es: 'Valor total' },
  'port.daily_change':       { en: 'Daily Change',         zh: '日涨跌',         es: 'Cambio diario' },
  'port.total_gain':         { en: 'Total Gain',           zh: '总盈亏',         es: 'Ganancia total' },
  'port.unrealized_pnl':     { en: 'Unrealized P&L',      zh: '未实现盈亏',     es: 'P&L no realizado' },
  'port.positions':          { en: 'Positions',            zh: '持仓数',         es: 'Posiciones' },
  'port.asset_allocation':   { en: 'Asset Allocation',     zh: '资产配置',       es: 'Asignación de activos' },
  'port.current_distribution': { en: 'Current distribution', zh: '当前分布',     es: 'Distribución actual' },
  'port.sector_diversification': { en: 'Sector Diversification', zh: '行业分散度', es: 'Diversificación sectorial' },
  'port.by_asset_type':      { en: 'By asset type',        zh: '按资产类型',     es: 'Por tipo de activo' },
  'port.stock':              { en: 'Stock',                zh: '股票',           es: 'Acciones' },
  'port.etf':                { en: 'ETF',                  zh: 'ETF',            es: 'ETF' },
  'port.crypto':             { en: 'Crypto',               zh: '加密货币',       es: 'Cripto' },
  'port.col_ticker':         { en: 'Ticker',               zh: '代码',           es: 'Ticker' },
  'port.col_type':           { en: 'Type',                 zh: '类型',           es: 'Tipo' },
  'port.col_quantity':       { en: 'Quantity',             zh: '数量',           es: 'Cantidad' },
  'port.col_price':          { en: 'Price',                zh: '价格',           es: 'Precio' },
  'port.col_value':          { en: 'Value',                zh: '市值',           es: 'Valor' },
  'port.col_pnl':            { en: 'P&L',                  zh: '盈亏',           es: 'P&L' },
  'port.add_funds':          { en: 'Add Funds',            zh: '入金',           es: 'Añadir fondos' },
  'port.rebalance':          { en: 'Rebalance',            zh: '再平衡',         es: 'Reequilibrar' },
  'port.history':            { en: 'History',              zh: '历史',           es: 'Historial' },
  'port.analyze_ai':         { en: 'Analyze Portfolio with AI', zh: '使用 AI 分析组合', es: 'Analizar cartera con IA' },
  'port.analyze_ai_desc':    { en: 'Review holdings, risks, and get rebalance suggestions', zh: '审查持仓、风险并获取再平衡建议', es: 'Revisar posiciones, riesgos y obtener sugerencias de reequilibrio' },
  'port.allocation_breakdown': { en: 'Allocation Breakdown', zh: '配置明细',     es: 'Desglose de asignación' },

  // ─── Reports ───
  'report.generate':         { en: 'Generate Report',      zh: '生成报告',       es: 'Generar informe' },
  'report.weekly':           { en: 'Weekly Performance',    zh: '周度表现',       es: 'Rendimiento semanal' },
  'report.monthly':          { en: 'Monthly Summary',       zh: '月度汇总',       es: 'Resumen mensual' },
  'report.view_full':        { en: 'View Full Report',      zh: '查看完整报告',   es: 'Ver informe completo' },
  'report.schedule':         { en: 'Schedule New Report',   zh: '计划新报告',     es: 'Programar nuevo informe' },
  'report.export':           { en: 'Export',                zh: '导出',           es: 'Exportar' },
  'report.subtitle':         { en: 'AI-generated insights and analytics', zh: 'AI 生成的洞察与分析', es: 'Análisis e información generados por IA' },
  'report.perf_vs_benchmark': { en: 'Performance vs Benchmark', zh: '表现 vs 基准', es: 'Rendimiento vs Referencia' },
  'report.scheduled':        { en: 'Scheduled Reports',    zh: '计划报告',       es: 'Informes programados' },
  'report.tax':              { en: 'Tax Report',           zh: '税务报告',       es: 'Informe fiscal' },
  'report.quarterly':        { en: 'Quarterly',            zh: '季度',           es: 'Trimestral' },
  'report.export_pdf':       { en: 'PDF',                  zh: 'PDF',            es: 'PDF' },
  'report.export_csv':       { en: 'CSV',                  zh: 'CSV',            es: 'CSV' },
  'report.export_json':      { en: 'JSON',                 zh: 'JSON',           es: 'JSON' },

  // ─── Market ───
  'market.generate_tasks':   { en: 'Generate Tasks',       zh: '生成任务',       es: 'Generar tareas' },
  'market.sentiment':        { en: 'Market Sentiment',     zh: '市场情绪',       es: 'Sentimiento del mercado' },
  'market.indices':          { en: 'Major Indices',        zh: '主要指数',       es: 'Índices principales' },
  'market.news':             { en: 'Latest News',          zh: '最新资讯',       es: 'Últimas noticias' },
  'market.sectors':          { en: 'Sector Performance',   zh: '板块表现',       es: 'Rendimiento sectorial' },
  'market.live_indices':     { en: 'Live Indices',          zh: '实时指数',       es: 'Índices en vivo' },
  'market.featured_insight': { en: 'Featured Insight',      zh: '精选洞察',       es: 'Análisis destacado' },
  'market.just_now':         { en: 'Just now',              zh: '刚刚',           es: 'Ahora mismo' },
  'market.read_full':        { en: 'Read Full Analysis',    zh: '阅读完整分析',   es: 'Leer análisis completo' },
  'market.breaking_news':    { en: 'Breaking News',         zh: '突发新闻',       es: 'Últimas noticias' },
  'market.analyze_link':     { en: 'Analyze →',             zh: '分析 →',         es: 'Analizar →' },
  'market.leaders':          { en: 'Market Leaders',        zh: '市场领先者',     es: 'Líderes del mercado' },
  'market.fear_greed':       { en: 'Fear & Greed Index',    zh: '恐惧与贪婪指数', es: 'Índice de Miedo y Codicia' },
  'market.fear':             { en: 'Fear',                  zh: '恐惧',           es: 'Miedo' },
  'market.greed':            { en: 'Greed',                 zh: '贪婪',           es: 'Codicia' },
  'market.recent_trend':     { en: 'Recent Trend',          zh: '近期趋势',       es: 'Tendencia reciente' },

  // ─── Chat ───
  'chat.send':               { en: 'Send',                 zh: '发送',           es: 'Enviar' },
  'chat.placeholder':        { en: 'Ask IntelliInvest anything about your portfolio…', zh: '向 IntelliInvest 提问有关您投资组合的任何问题…', es: 'Pregunta a IntelliInvest cualquier cosa sobre tu cartera…' },
  'chat.share':              { en: 'Share',                zh: '分享',           es: 'Compartir' },
  'chat.more_btn':           { en: 'More',                 zh: '更多',           es: 'Más' },
  'chat.attach':             { en: 'Attach file',          zh: '附加文件',       es: 'Adjuntar archivo' },
  'chat.market_active':      { en: 'Market Active',        zh: '市场开放',       es: 'Mercado activo' },
  'chat.clear':              { en: 'Clear Chat',           zh: '清除对话',       es: 'Limpiar chat' },
  'chat.rename':             { en: 'Rename Session',       zh: '重命名会话',     es: 'Renombrar sesión' },
  'chat.save_strategy':      { en: 'Save to My Strategies', zh: '保存到我的策略', es: 'Guardar en mis estrategias' },
  'chat.start_trading':      { en: 'Start Trading',        zh: '开始交易',       es: 'Empezar a operar' },
  'chat.disclaimer':         { en: 'AI can make mistakes — review before executing', zh: 'AI 可能会出错 — 执行前请审核', es: 'La IA puede cometer errores — revisa antes de ejecutar' },

  // ─── Execution / Conduct ───
  'exec.approve':            { en: 'Approve',              zh: '批准',           es: 'Aprobar' },
  'exec.reject':             { en: 'Reject',               zh: '拒绝',           es: 'Rechazar' },
  'exec.pending_intents':    { en: 'Pending Intents',      zh: '待处理意图',     es: 'Intenciones pendientes' },
  'exec.execution_history':  { en: 'Execution History',    zh: '执行历史',       es: 'Historial de ejecución' },
  'exec.proposed':           { en: 'Proposed',             zh: '已提议',         es: 'Propuesto' },
  'exec.approved':           { en: 'Approved',             zh: '已批准',         es: 'Aprobado' },
  'exec.rejected':           { en: 'Rejected',             zh: '已拒绝',         es: 'Rechazado' },
  'exec.daily_checklist':    { en: 'Daily Checklist',      zh: '每日清单',       es: 'Lista diaria' },
  'exec.critical_path':      { en: 'Critical Path',        zh: '关键路径',       es: 'Ruta crítica' },
  'exec.completed_history':  { en: 'Completed & History',  zh: '已完成与历史',   es: 'Completado e historial' },
  'exec.in_progress':        { en: 'In Progress',          zh: '进行中',         es: 'En progreso' },
  'exec.from_strategy':      { en: 'From Strategy:',       zh: '来自策略：',     es: 'De estrategia:' },
  'exec.reason':             { en: 'Reason:',              zh: '原因：',         es: 'Razón:' },
  'exec.resubmit':           { en: 'Re-submit',            zh: '重新提交',       es: 'Reenviar' },
  'exec.risk_briefing':      { en: 'Risk Briefing',        zh: '风险简报',       es: 'Informe de riesgos' },
  'exec.risk_warning':       { en: 'Risk Warning',         zh: '风险警告',       es: 'Advertencia de riesgo' },
  'exec.discuss_risk':       { en: 'Discuss Risk with AI', zh: '与 AI 讨论风险', es: 'Discutir riesgo con IA' },
  'exec.execute_selected':   { en: 'Execute Selected',     zh: '执行所选',       es: 'Ejecutar seleccionados' },
  'exec.strategy_impact':    { en: 'Strategy Impact',      zh: '策略影响',       es: 'Impacto de estrategia' },
  'exec.todays_metrics':     { en: "Today's Metrics",      zh: '今日指标',       es: 'Métricas de hoy' },
  'exec.pending_value':      { en: 'Pending Value',        zh: '待处理金额',     es: 'Valor pendiente' },
  'exec.executed_today':     { en: 'Executed Today',       zh: '今日已执行',     es: 'Ejecutado hoy' },
  'exec.win_rate':           { en: 'Win Rate',             zh: '胜率',           es: 'Tasa de éxito' },
  'exec.avg_latency':        { en: 'Avg Latency',          zh: '平均延迟',       es: 'Latencia promedio' },

  // ─── Activity ───
  'activity.filter':         { en: 'Filter',               zh: '筛选',           es: 'Filtrar' },
  'activity.export':         { en: 'Export',               zh: '导出',           es: 'Exportar' },
  'activity.audit_trail':    { en: 'Audit Trail',          zh: '审计追踪',       es: 'Registro de auditoría' },
  'activity.trace_id':       { en: 'Trace ID',             zh: '追踪 ID',        es: 'ID de rastreo' },
  'activity.page_title':     { en: 'Activity Log',         zh: '活动日志',       es: 'Registro de actividad' },
  'activity.subtitle':       { en: 'Complete audit trail of all system actions', zh: '所有系统操作的完整审计追踪', es: 'Registro completo de auditoría de todas las acciones del sistema' },
  'activity.all_events':     { en: 'All Events',           zh: '所有事件',       es: 'Todos los eventos' },
  'activity.user_actions':   { en: 'User Actions',         zh: '用户操作',       es: 'Acciones de usuario' },
  'activity.ai_actions':     { en: 'AI Actions',           zh: 'AI 操作',        es: 'Acciones de IA' },
  'activity.system_actions': { en: 'System Actions',       zh: '系统操作',       es: 'Acciones del sistema' },
  'activity.audit_ai':       { en: 'Audit with AI',        zh: '使用 AI 审计',   es: 'Auditar con IA' },
  'activity.total_events':   { en: 'Total Events',         zh: '事件总数',       es: 'Total de eventos' },

  // ─── Community ───
  'page.community':            { en: 'Community',            zh: '社区',           es: 'Comunidad' },
  'comm.new_post':           { en: 'New Post',             zh: '发帖',           es: 'Nuevo post' },
  'comm.trending':           { en: 'Trending',             zh: '热门',           es: 'Tendencias' },
  'comm.latest':             { en: 'Latest',               zh: '最新',           es: 'Recientes' },
  'comm.following':          { en: 'Following',            zh: '关注',           es: 'Siguiendo' },
  'comm.like':               { en: 'Like',                 zh: '点赞',           es: 'Me gusta' },
  'comm.reply':              { en: 'Reply',                zh: '回复',           es: 'Responder' },
  'comm.bookmark':           { en: 'Bookmark',             zh: '收藏',           es: 'Guardar' },
  'comm.leaderboard':        { en: 'Leaderboard',          zh: '排行榜',         es: 'Clasificación' },
  'comm.subtitle':           { en: 'Share strategies and learn from other investors', zh: '分享策略，向其他投资者学习', es: 'Comparte estrategias y aprende de otros inversores' },
  'comm.strategies_heading': { en: 'Community Strategies', zh: '社区策略',       es: 'Estrategias de la comunidad' },
  'comm.top_rated':          { en: 'Top Rated',            zh: '最高评分',       es: 'Mejor valoradas' },
  'comm.most_followed':      { en: 'Most Followed',        zh: '最多关注',       es: 'Más seguidas' },
  'comm.follow':             { en: 'Follow',               zh: '关注',           es: 'Seguir' },
  'comm.view':               { en: 'View',                 zh: '查看',           es: 'Ver' },
  'comm.discussions':        { en: 'Discussions',           zh: '讨论',           es: 'Discusiones' },
  'comm.top_contributors':   { en: 'Top Contributors',     zh: '顶级贡献者',     es: 'Principales contribuyentes' },
  'comm.your_ranking':       { en: 'Your Ranking',          zh: '您的排名',       es: 'Tu clasificación' },
  'comm.ai_recommendations': { en: 'AI Recommendations',    zh: 'AI 推荐',        es: 'Recomendaciones IA' },

  // ─── Settings ───
  'settings.profile':        { en: 'Profile',              zh: '个人资料',       es: 'Perfil' },
  'settings.change':         { en: 'Change',               zh: '更换',           es: 'Cambiar' },
  'settings.display_name':   { en: 'Display Name',         zh: '显示名称',       es: 'Nombre visible' },
  'settings.email':          { en: 'Email',                zh: '邮箱',           es: 'Correo electrónico' },
  'settings.bio':            { en: 'Bio',                  zh: '简介',           es: 'Biografía' },
  'settings.save_changes':   { en: 'Save Changes',         zh: '保存更改',       es: 'Guardar cambios' },

  'settings.invest_pref':    { en: 'Investment Preferences', zh: '投资偏好',     es: 'Preferencias de inversión' },
  'settings.risk_tolerance': { en: 'Risk Tolerance',       zh: '风险承受力',     es: 'Tolerancia al riesgo' },
  'settings.risk_desc':      { en: 'Default risk level for AI-generated strategies', zh: 'AI 生成策略的默认风险等级', es: 'Nivel de riesgo predeterminado para estrategias de IA' },
  'settings.horizon':        { en: 'Investment Horizon',   zh: '投资期限',       es: 'Horizonte de inversión' },
  'settings.horizon_desc':   { en: 'Time frame for strategy optimization', zh: '策略优化的时间范围', es: 'Plazo para la optimización de estrategia' },
  'settings.currency':       { en: 'Base Currency',        zh: '基础货币',       es: 'Moneda base' },
  'settings.currency_desc':  { en: 'Currency for portfolio valuations', zh: '投资组合估值货币', es: 'Moneda para valoración de cartera' },

  'settings.appearance':     { en: 'Appearance',           zh: '外观',           es: 'Apariencia' },
  'settings.theme':          { en: 'Theme',                zh: '主题',           es: 'Tema' },
  'settings.theme_desc':     { en: 'Choose your preferred color scheme', zh: '选择您偏好的配色方案', es: 'Elige tu esquema de colores preferido' },
  'settings.light':          { en: 'Light',                zh: '浅色',           es: 'Claro' },
  'settings.dark':           { en: 'Dark',                 zh: '深色',           es: 'Oscuro' },
  'settings.compact':        { en: 'Compact Mode',         zh: '紧凑模式',       es: 'Modo compacto' },
  'settings.compact_desc':   { en: 'Reduce spacing for denser information display', zh: '减少间距以更密集地显示信息', es: 'Reducir espaciado para una visualización más densa' },
  'settings.language':       { en: 'Language',             zh: '语言',           es: 'Idioma' },
  'settings.language_desc':  { en: 'Display language for the interface', zh: '界面显示语言', es: 'Idioma de la interfaz' },

  'settings.notifications':  { en: 'Push Notifications',    zh: '推送通知',       es: 'Notificaciones push' },
  'settings.ai_alerts':      { en: 'AI Strategy Alerts',    zh: 'AI 策略提醒',    es: 'Alertas de estrategia IA' },
  'settings.ai_alerts_desc': { en: 'Get notified when AI generates new strategies', zh: '当 AI 生成新策略时收到通知', es: 'Recibe notificaciones cuando la IA genere nuevas estrategias' },
  'settings.task_reminders': { en: 'Task Reminders',        zh: '任务提醒',       es: 'Recordatorios de tareas' },
  'settings.task_rem_desc':  { en: 'Daily reminders for pending investment tasks', zh: '待处理投资任务的每日提醒', es: 'Recordatorios diarios de tareas de inversión pendientes' },
  'settings.price_alerts':   { en: 'Price Alerts',          zh: '价格提醒',       es: 'Alertas de precio' },
  'settings.price_desc':     { en: 'Alerts when positions hit target prices', zh: '持仓达到目标价格时提醒', es: 'Alertas cuando las posiciones alcancen precios objetivo' },
  'settings.exec_updates':   { en: 'Execution Updates',     zh: '执行更新',       es: 'Actualizaciones de ejecución' },
  'settings.exec_desc':      { en: 'Order fills, rejections, and execution status', zh: '订单成交、拒绝和执行状态', es: 'Ejecuciones, rechazos y estado de órdenes' },
  'settings.comm_updates':   { en: 'Community Updates',     zh: '社区更新',       es: 'Actualizaciones de comunidad' },
  'settings.comm_desc':      { en: 'Updates from strategies and investors you follow', zh: '您关注的策略和投资者的更新', es: 'Actualizaciones de estrategias e inversores que sigues' },

  'settings.email_notif':    { en: 'Email Notifications',   zh: '邮件通知',       es: 'Notificaciones por correo' },
  'settings.weekly_email':   { en: 'Weekly Report Email',   zh: '每周报告邮件',   es: 'Correo de informe semanal' },
  'settings.weekly_email_desc': { en: 'Receive weekly performance summary via email', zh: '通过邮件接收每周表现摘要', es: 'Recibe resumen de rendimiento semanal por correo' },
  'settings.monthly_stmt':   { en: 'Monthly Statement',     zh: '月度报表',       es: 'Estado de cuenta mensual' },
  'settings.monthly_stmt_desc': { en: 'Detailed monthly portfolio statement', zh: '详细的月度投资组合报表', es: 'Estado detallado mensual de la cartera' },
  'settings.marketing':      { en: 'Marketing & Tips',      zh: '营销与建议',     es: 'Marketing y consejos' },
  'settings.marketing_desc': { en: 'Investment tips and platform updates', zh: '投资建议和平台更新', es: 'Consejos de inversión y actualizaciones de la plataforma' },

  'settings.brokerage':      { en: 'Brokerage Accounts',    zh: '券商账户',       es: 'Cuentas de corretaje' },
  'settings.connections':    { en: 'Connected Accounts',    zh: '已连接账户',     es: 'Cuentas conectadas' },
  'settings.connect_more':   { en: 'Connect Another Account', zh: '连接其他账户', es: 'Conectar otra cuenta' },
  'settings.add_connection': { en: 'Add Connection',         zh: '添加连接',       es: 'Agregar conexión' },
  'settings.sync':           { en: 'Sync',                  zh: '同步',           es: 'Sincronizar' },
  'settings.disconnect':     { en: 'Disconnect',            zh: '断开连接',       es: 'Desconectar' },
  'settings.connect':        { en: 'Connect',               zh: '连接',           es: 'Conectar' },

  'settings.exec_prefs':     { en: 'Execution Preferences', zh: '执行偏好',       es: 'Preferencias de ejecución' },
  'settings.approval_mode':  { en: 'Approval Mode',         zh: '审批模式',       es: 'Modo de aprobación' },
  'settings.approval_desc':  { en: 'How AI-generated orders are handled', zh: 'AI 生成订单的处理方式', es: 'Cómo se manejan las órdenes generadas por IA' },
  'settings.order_pref':     { en: 'Order Preferences',     zh: '订单偏好',       es: 'Preferencias de órdenes' },
  'settings.confirm_orders': { en: 'Require Confirmation',   zh: '需要确认',       es: 'Requerir confirmación' },
  'settings.confirm_desc':   { en: 'Show confirmation dialog before executing orders', zh: '执行订单前显示确认对话框', es: 'Mostrar diálogo de confirmación antes de ejecutar órdenes' },
  'settings.default_type':   { en: 'Default Order Type',    zh: '默认订单类型',   es: 'Tipo de orden predeterminado' },
  'settings.type_desc':      { en: 'Preferred order type for AI-generated trades', zh: 'AI 生成交易的默认订单类型', es: 'Tipo de orden preferido para operaciones de IA' },
  'settings.max_order':      { en: 'Max Single Order',      zh: '单笔最大订单',   es: 'Orden máxima individual' },
  'settings.max_order_desc': { en: 'Maximum value for a single trade execution', zh: '单笔交易执行的最大金额', es: 'Valor máximo para una ejecución de operación individual' },
  'settings.safety_controls': { en: 'Safety Controls',      zh: '安全控制',       es: 'Controles de seguridad' },
  'settings.daily_loss_limit': { en: 'Daily Loss Limit',    zh: '每日止损限额',   es: 'Límite de pérdida diaria' },
  'settings.daily_loss_desc': { en: 'Pause execution if daily loss exceeds 3%', zh: '如果日内亏损超过 3% 则暂停执行', es: 'Pausar ejecución si la pérdida diaria supera el 3%' },
  'settings.dupe_check':     { en: 'Duplicate Order Check', zh: '重复订单检查',   es: 'Verificación de órdenes duplicadas' },
  'settings.dupe_check_desc': { en: 'Block duplicate orders within 5 minutes', zh: '5 分钟内阻止重复订单', es: 'Bloquear órdenes duplicadas dentro de 5 minutos' },
  'settings.after_hours':    { en: 'After-Hours Trading',   zh: '盘后交易',       es: 'Operaciones fuera de horario' },
  'settings.after_hours_desc': { en: 'Allow order placement outside market hours', zh: '允许在非交易时段下单', es: 'Permitir colocación de órdenes fuera del horario de mercado' },

  'settings.data_controls':  { en: 'Data & Privacy',        zh: '数据与隐私',     es: 'Datos y privacidad' },
  'settings.export_data_heading': { en: 'Export Data',       zh: '导出数据',       es: 'Exportar datos' },
  'settings.export_data':    { en: 'Export My Data',         zh: '导出我的数据',   es: 'Exportar mis datos' },
  'settings.export_desc':    { en: 'Download all your data as JSON',  zh: '以 JSON 格式下载您的所有数据', es: 'Descargar todos tus datos en JSON' },
  'settings.export_btn':     { en: 'Export',                 zh: '导出',           es: 'Exportar' },
  'settings.export_portfolio_csv': { en: 'Portfolio CSV',    zh: '投资组合 CSV',   es: 'CSV de cartera' },
  'settings.export_trade_history': { en: 'Trade History',    zh: '交易历史',       es: 'Historial de operaciones' },
  'settings.export_tax':     { en: 'Tax Report',             zh: '税务报告',       es: 'Informe fiscal' },
  'settings.export_archive': { en: 'Full Archive (ZIP)',     zh: '完整归档 (ZIP)', es: 'Archivo completo (ZIP)' },
  'settings.shortcuts':      { en: 'Keyboard Shortcuts',     zh: '键盘快捷键',     es: 'Atajos de teclado' },
  'settings.reset':          { en: 'Reset',                  zh: '重置',           es: 'Restablecer' },
  'settings.reset_all':      { en: 'Reset All Settings',     zh: '重置所有设置',   es: 'Restablecer toda la configuración' },
  'settings.reset_desc':     { en: 'Restore preferences, toggles, and profile to defaults', zh: '将偏好、开关和个人资料恢复为默认值', es: 'Restaurar preferencias, interruptores y perfil a los valores predeterminados' },

  'settings.security':       { en: 'Security',              zh: '安全',           es: 'Seguridad' },
  'settings.password':       { en: 'Password',              zh: '密码',           es: 'Contraseña' },
  'settings.current_password': { en: 'Current Password',    zh: '当前密码',       es: 'Contraseña actual' },
  'settings.two_factor':     { en: 'Two-Factor Authentication', zh: '双重认证',   es: 'Autenticación de dos factores' },
  'settings.two_factor_desc': { en: 'Add an extra layer of security to your account', zh: '为您的账户添加额外安全层', es: 'Añade una capa extra de seguridad a tu cuenta' },
  'settings.auth_app':       { en: 'Authenticator App',     zh: '身份验证应用',   es: 'App de autenticación' },
  'settings.auth_app_desc':  { en: 'TOTP-based 2FA via Google Authenticator or Authy', zh: '通过 Google Authenticator 或 Authy 的 TOTP 双重认证', es: '2FA basada en TOTP mediante Google Authenticator o Authy' },
  'settings.change_pass':    { en: 'Change Password',       zh: '更改密码',       es: 'Cambiar contraseña' },
  'settings.active_sessions': { en: 'Active Sessions',      zh: '活跃会话',       es: 'Sesiones activas' },
  'settings.revoke':         { en: 'Revoke',                zh: '撤销',           es: 'Revocar' },

  'settings.account':        { en: 'Account',               zh: '账户',           es: 'Cuenta' },
  'settings.manage_plan':    { en: 'Manage Plan',            zh: '管理计划',       es: 'Gestionar plan' },
  'settings.plan_desc':      { en: 'Your subscription and billing', zh: '您的订阅和账单', es: 'Tu suscripción y facturación' },
  'settings.pro_desc':       { en: 'Unlimited AI strategies, real-time alerts, priority support', zh: '无限 AI 策略、实时提醒、优先支持', es: 'Estrategias IA ilimitadas, alertas en tiempo real, soporte prioritario' },
  'settings.usage_this_month': { en: 'Usage This Month',    zh: '本月使用量',     es: 'Uso este mes' },
  'settings.usage_ai':       { en: 'AI Queries',            zh: 'AI 查询',        es: 'Consultas IA' },
  'settings.usage_trades':   { en: 'Trades Executed',       zh: '已执行交易',     es: 'Operaciones ejecutadas' },
  'settings.usage_reports':  { en: 'Reports Generated',     zh: '已生成报告',     es: 'Informes generados' },
  'settings.danger_zone':    { en: 'Danger Zone',           zh: '危险区域',       es: 'Zona de peligro' },
  'settings.deactivate':     { en: 'Deactivate Account',    zh: '停用账户',       es: 'Desactivar cuenta' },
  'settings.deactivate_desc': { en: 'Temporarily disable your account. You can reactivate later.', zh: '临时停用您的账户。之后可以重新激活。', es: 'Desactiva tu cuenta temporalmente. Puedes reactivarla después.' },
  'settings.delete_account': { en: 'Delete Account',         zh: '删除账户',       es: 'Eliminar cuenta' },
  'settings.delete_desc':    { en: 'Permanently delete your account and all data', zh: '永久删除您的账户和所有数据', es: 'Eliminar permanentemente tu cuenta y todos los datos' },

  // ─── Status badges ───
  'status.active':           { en: 'Active',                zh: '活跃',           es: 'Activo' },
  'status.paused':           { en: 'Paused',                zh: '已暂停',         es: 'Pausado' },
  'status.enabled':          { en: 'Enabled',               zh: '已启用',         es: 'Habilitado' },
  'status.current':          { en: 'Current',               zh: '当前',           es: 'Actual' },

  // ─── Settings Nav (sidebar + mobile) ───
  'settings.nav.general':       { en: 'General',        zh: '通用',         es: 'General' },
  'settings.nav.notifications': { en: 'Notifications',  zh: '通知',         es: 'Notificaciones' },
  'settings.nav.connections':   { en: 'Connections',     zh: '连接',         es: 'Conexiones' },
  'settings.nav.orders':        { en: 'Orders',          zh: '订单',         es: 'Órdenes' },
  'settings.nav.data':          { en: 'Data Controls',   zh: '数据控制',     es: 'Control de datos' },
  'settings.nav.security':      { en: 'Security',        zh: '安全',         es: 'Seguridad' },
  'settings.nav.account':       { en: 'Account',         zh: '账户',         es: 'Cuenta' },

  // ─── Risk / Horizon options ───
  'opt.conservative':  { en: 'Conservative',           zh: '保守型',        es: 'Conservador' },
  'opt.moderate':      { en: 'Moderate',               zh: '稳健型',        es: 'Moderado' },
  'opt.aggressive':    { en: 'Aggressive',             zh: '激进型',        es: 'Agresivo' },
  'opt.short':         { en: 'Short (1-3 years)',      zh: '短期 (1-3年)',   es: 'Corto (1-3 años)' },
  'opt.medium':        { en: 'Medium (3-10 years)',    zh: '中期 (3-10年)',  es: 'Medio (3-10 años)' },
  'opt.long':          { en: 'Long (10+ years)',       zh: '长期 (10年+)',   es: 'Largo (10+ años)' },

  // ─── AI Recommendations ───
  'ai.recommendations':     { en: 'AI Recommendations',    zh: 'AI 推荐',        es: 'Recomendaciones IA' },

  // ─── Common / Shared ───
  'common.coming_soon':    { en: 'Coming soon',           zh: '即将推出',       es: 'Próximamente' },
  'common.confirm':        { en: 'Confirm',               zh: '确认',           es: 'Confirmar' },
  'common.cancel':         { en: 'Cancel',                zh: '取消',           es: 'Cancelar' },
  'common.close':          { en: 'Close',                 zh: '关闭',           es: 'Cerrar' },
  'common.save':           { en: 'Save',                  zh: '保存',           es: 'Guardar' },
  'common.delete':         { en: 'Delete',                zh: '删除',           es: 'Eliminar' },
  'common.loading':        { en: 'Loading…',              zh: '加载中…',        es: 'Cargando…' },
  'common.no_data':        { en: 'No data available',     zh: '暂无数据',       es: 'Sin datos disponibles' },
  'common.search_no_results': { en: 'No results found',  zh: '未找到结果',     es: 'No se encontraron resultados' },

  // ─── Dashboard extras ───
  'dash.review_btn':         { en: 'Review',               zh: '审核',           es: 'Revisar' },
  'dash.task_completed':     { en: 'Task completed!',      zh: '任务已完成！',   es: '¡Tarea completada!' },
  'dash.task_skipped':       { en: 'Task skipped',         zh: '任务已跳过',     es: 'Tarea omitida' },
  'dash.tech_rebalance':     { en: 'Tech allocation at 37.5% — consider rebalancing', zh: '科技配置 37.5% — 建议再平衡', es: 'Asignación tech al 37.5% — considere reequilibrar' },
  'dash.health_desc':        { en: 'Performing well, but shows signs of over-concentration.', zh: '表现良好，但显示出过度集中的迹象。', es: 'Buen rendimiento, pero muestra señales de sobreconcentración.' },

  // ─── Strategies extras ───
  'strat.allocation':        { en: 'Allocation',           zh: '配置',           es: 'Asignación' },
  'strat.us_equities':       { en: 'US Equities',          zh: '美股',           es: 'Acciones EE.UU.' },
  'strat.bonds':             { en: 'Bonds',                zh: '债券',           es: 'Bonos' },
  'strat.intl':              { en: 'Intl',                 zh: '国际',           es: 'Internacional' },
  'strat.moderate_risk':     { en: 'Moderate Risk',        zh: '稳健风险',       es: 'Riesgo moderado' },
  'strat.monthly_rebalance': { en: 'Monthly Rebalance',    zh: '月度再平衡',     es: 'Reequilibrio mensual' },
  'strat.growth_outperform': { en: 'Growth & Dividend outperforming', zh: '增长与红利策略跑赢', es: 'Crecimiento y dividendo superando' },
  'strat.draft_ready':       { en: 'Draft strategy ready', zh: '草稿策略就绪',   es: 'Borrador de estrategia listo' },

  // ─── Tasks extras ───
  'task.of_done':            { en: 'done',                 zh: '已完成',         es: 'hecho' },
  'task.remaining_today':    { en: 'tasks remaining today', zh: '个任务今日待完成', es: 'tareas pendientes hoy' },
  'task.all_completed':      { en: 'All tasks completed!', zh: '所有任务已完成！', es: '¡Todas las tareas completadas!' },
  'task.filters_applied':    { en: 'Filters applied',      zh: '已应用筛选',     es: 'Filtros aplicados' },

  // ─── Portfolio extras ───
  'port.assets_count':       { en: 'Assets',               zh: '资产',           es: 'Activos' },
  'port.shares':             { en: 'shares',               zh: '股',             es: 'acciones' },
  'port.funds_added':        { en: 'Funds added to portfolio', zh: '资金已添加到组合', es: 'Fondos añadidos a la cartera' },
  'port.csv_downloaded':     { en: 'CSV downloaded',       zh: 'CSV 已下载',     es: 'CSV descargado' },
  'port.no_holdings':        { en: 'No holdings yet',      zh: '暂无持仓',       es: 'Sin posiciones aún' },
  'port.no_holdings_desc':   { en: 'Start investing to see your portfolio here.', zh: '开始投资即可在此查看您的投资组合。', es: 'Empieza a invertir para ver tu cartera aquí.' },
  'port.go_execution':       { en: 'Go to Execution',      zh: '前往执行',       es: 'Ir a Ejecución' },

  // ─── Reports extras ───
  'report.portfolio_legend': { en: 'Portfolio',            zh: '组合',           es: 'Cartera' },
  'report.benchmark_legend': { en: 'S&P 500',             zh: 'S&P 500',        es: 'S&P 500' },
  'report.share':            { en: 'Share',                zh: '分享',           es: 'Compartir' },
  'report.no_reports':       { en: 'No reports generated', zh: '暂无报告',       es: 'Sin informes generados' },
  'report.no_reports_desc':  { en: 'Use AI to generate your first performance report.', zh: '使用 AI 生成您的第一份表现报告。', es: 'Usa IA para generar tu primer informe de rendimiento.' },
  'report.every_monday':     { en: 'Every Monday, 8:00 AM', zh: '每周一，上午 8:00', es: 'Cada lunes, 8:00 AM' },
  'report.first_of_month':   { en: '1st of month, 9:00 AM', zh: '每月1日，上午 9:00', es: '1° del mes, 9:00 AM' },
  'report.schedule_done':    { en: 'Report schedule configured', zh: '报告计划已配置', es: 'Programa de informes configurado' },
  'report.csv_downloaded':   { en: 'CSV downloaded',       zh: 'CSV 已下载',     es: 'CSV descargado' },
  'report.json_downloaded':  { en: 'JSON downloaded',      zh: 'JSON 已下载',    es: 'JSON descargado' },
  'report.txt_exported':     { en: 'Report exported (TXT format)', zh: '报告已导出 (TXT 格式)', es: 'Informe exportado (formato TXT)' },
  'report.share_copied':     { en: 'Share link copied to clipboard!', zh: '分享链接已复制！', es: '¡Enlace copiado al portapapeles!' },
  'report.generated':        { en: 'Generated',            zh: '生成于',         es: 'Generado' },

  // ─── Market extras ───
  'market.articles':         { en: 'articles',             zh: '篇文章',         es: 'artículos' },
  'market.filter':           { en: 'Filter',               zh: '筛选',           es: 'Filtrar' },
  'market.news_filtered':    { en: 'News filter applied',  zh: '新闻筛选已应用', es: 'Filtro de noticias aplicado' },
  'market.confidence':       { en: 'Confidence',           zh: '置信度',         es: 'Confianza' },
  'market.sources':          { en: 'sources',              zh: '个数据源',       es: 'fuentes' },
  'market.m_ago':            { en: 'm ago',                zh: '分钟前',         es: 'min' },
  'market.h_ago':            { en: 'h ago',                zh: '小时前',         es: 'h' },
  'market.bullish':          { en: 'Bullish',              zh: '看涨',           es: 'Alcista' },
  'market.neutral':          { en: 'Neutral',              zh: '中性',           es: 'Neutral' },
  'market.bearish':          { en: 'Bearish',              zh: '看跌',           es: 'Bajista' },
  'market.extreme_greed':    { en: 'Extreme Greed',        zh: '极度贪婪',       es: 'Codicia extrema' },
  'market.extreme_fear':     { en: 'Extreme Fear',         zh: '极度恐惧',       es: 'Miedo extremo' },
  'market.analyze':          { en: 'Analyze →',            zh: '分析 →',         es: 'Analizar →' },
  'market.hero_title':       { en: 'AI Market Outlook: Tech Earnings Drive Bullish Momentum for Q1', zh: 'AI 市场展望：科技财报推动Q1看涨动能', es: 'Perspectiva IA: Ganancias tech impulsan momentum alcista en Q1' },
  'market.hero_desc':        { en: 'Markets showing strong gains led by tech sector. Low volatility and positive sentiment suggest favorable conditions. Fed\'s dovish signal supports current allocation strategy.', zh: '科技板块领涨，市场强势上扬。低波动率和积极情绪暗示有利条件。美联储鸽派信号支持当前配置策略。', es: 'Mercados con fuertes ganancias liderados por sector tech. Baja volatilidad y sentimiento positivo sugieren condiciones favorables.' },

  // ─── Execution extras ───
  'exec.from_strategy_label': { en: 'From Strategy:',      zh: '来自策略：',     es: 'De estrategia:' },
  'exec.decomposed':         { en: 'Decomposed Executables', zh: '分解可执行项', es: 'Ejecutables descompuestos' },
  'exec.synced':             { en: 'Synced',               zh: '已同步',         es: 'Sincronizado' },
  'exec.history':            { en: 'History',              zh: '历史',           es: 'Historial' },
  'exec.export':             { en: 'Export',               zh: '导出',           es: 'Exportar' },
  'exec.review_desc':        { en: 'Review and execute AI-decomposed task fragments', zh: '审核并执行 AI 分解的任务片段', es: 'Revisa y ejecuta fragmentos de tareas descompuestos por IA' },
  'exec.market_order':       { en: 'Market Order',         zh: '市价单',         es: 'Orden de mercado' },
  'exec.limit_order':        { en: 'Limit Order',          zh: '限价单',         es: 'Orden limitada' },
  'exec.reason_label':       { en: 'Reason',               zh: '原因',           es: 'Razón' },
  'exec.risk_label':         { en: 'Risk',                 zh: '风险',           es: 'Riesgo' },
  'exec.impact_label':       { en: 'Impact',               zh: '影响',           es: 'Impacto' },
  'exec.pending_badge':      { en: 'Pending',              zh: '待处理',         es: 'Pendiente' },
  'exec.market_sentiment':   { en: 'Market Sentiment',     zh: '市场情绪',       es: 'Sentimiento del mercado' },
  'exec.alpha_score':        { en: 'Alpha Score',          zh: 'Alpha 评分',     es: 'Puntuación Alpha' },
  'exec.goal_progress':      { en: 'Goal Progress',        zh: '目标进度',       es: 'Progreso del objetivo' },
  'exec.execution_terms':    { en: 'Execution Terms',      zh: '执行条款',       es: 'Términos de ejecución' },
  'exec.smart_routing':      { en: 'Smart-Routing: Processing', zh: '智能路由：处理中', es: 'Enrutamiento inteligente: Procesando' },
  'exec.fragments':          { en: 'fragments',            zh: '个片段',         es: 'fragmentos' },
  'exec.approved_toast':     { en: 'Intent approved! Routing to execution...', zh: '意图已批准！正在路由到执行…', es: '¡Intención aprobada! Enrutando a ejecución...' },
  'exec.rejected_toast':     { en: 'Intent rejected',      zh: '意图已拒绝',     es: 'Intención rechazada' },
  'exec.no_pending':         { en: 'No pending intents to execute', zh: '没有待执行的意图', es: 'Sin intenciones pendientes para ejecutar' },
  'exec.log_exported':       { en: 'Execution log exported as CSV', zh: '执行日志已导出为 CSV', es: 'Registro de ejecución exportado como CSV' },
  'exec.order_resubmitted':  { en: 'Order re-submitted for execution', zh: '订单已重新提交执行', es: 'Orden reenviada para ejecución' },
  'exec.buy':                { en: 'Buy',                  zh: '买入',           es: 'Comprar' },
  'exec.sell':               { en: 'Sell',                 zh: '卖出',           es: 'Vender' },
  'exec.rebalance_type':     { en: 'Rebalance',            zh: '再平衡',         es: 'Reequilibrar' },
  'exec.filled_at':          { en: 'Filled @',             zh: '成交 @',         es: 'Ejecutado @' },
  'exec.executed_time':      { en: 'Executed',             zh: '已执行',         es: 'Ejecutado' },
  'exec.rejected_time':      { en: 'Rejected',             zh: '已拒绝',         es: 'Rechazado' },
  'exec.low_exposure':       { en: 'Low exposure',         zh: '低敞口',         es: 'Baja exposición' },
  'exec.limit_not_reached':  { en: 'Limit price not reached', zh: '限价未触达',  es: 'Precio límite no alcanzado' },
  'exec.orders':             { en: 'orders',               zh: '笔订单',         es: 'órdenes' },

  // ─── Activity extras ───
  'activity.showing_all':    { en: 'Showing all events',   zh: '显示所有事件',   es: 'Mostrando todos los eventos' },
  'activity.filtered_user':  { en: 'Filtered: User actions', zh: '已筛选：用户操作', es: 'Filtrado: Acciones de usuario' },
  'activity.filtered_ai':    { en: 'Filtered: AI actions', zh: '已筛选：AI 操作', es: 'Filtrado: Acciones de IA' },
  'activity.filtered_system': { en: 'Filtered: System actions', zh: '已筛选：系统操作', es: 'Filtrado: Acciones del sistema' },
  'activity.events':         { en: 'events',               zh: '个事件',         es: 'eventos' },
  'activity.no_activity':    { en: 'No activity recorded', zh: '暂无活动记录',   es: 'Sin actividad registrada' },
  'activity.no_activity_desc': { en: 'System actions and events will appear here as you use the platform.', zh: '使用平台后，系统操作和事件将显示在此处。', es: 'Las acciones y eventos del sistema aparecerán aquí a medida que uses la plataforma.' },
  'activity.trace_copied':   { en: 'Trace ID copied!',    zh: '追踪 ID 已复制！', es: '¡ID de rastreo copiado!' },
  'activity.csv_exported':   { en: 'Activity log exported as CSV', zh: '活动日志已导出为 CSV', es: 'Registro de actividad exportado como CSV' },

  // ─── Community extras ───
  'comm.strategies_count':   { en: 'strategies',           zh: '个策略',         es: 'estrategias' },
  'comm.by_author':          { en: 'by',                   zh: '作者：',         es: 'por' },
  'comm.risk_suffix':        { en: 'risk',                 zh: '风险',           es: 'riesgo' },
  'comm.no_strategies':      { en: 'No strategies shared yet', zh: '暂无分享的策略', es: 'Sin estrategias compartidas aún' },
  'comm.no_discussions':     { en: 'No discussions yet',   zh: '暂无讨论',       es: 'Sin discusiones aún' },
  'comm.write_reply':        { en: 'Write a reply...',     zh: '写回复…',        es: 'Escribe una respuesta...' },
  'comm.cancel':             { en: 'Cancel',               zh: '取消',           es: 'Cancelar' },
  'comm.reply_btn':          { en: 'Reply',                zh: '回复',           es: 'Responder' },
  'comm.liked':              { en: 'Liked!',               zh: '已点赞！',       es: '¡Me gusta!' },
  'comm.like_removed':       { en: 'Like removed',         zh: '取消点赞',       es: 'Me gusta eliminado' },
  'comm.bookmarked':         { en: 'Bookmarked!',          zh: '已收藏！',       es: '¡Guardado!' },
  'comm.bookmark_removed':   { en: 'Bookmark removed',     zh: '已取消收藏',     es: 'Marcador eliminado' },
  'comm.reply_posted':       { en: 'Reply posted!',        zh: '回复已发布！',   es: '¡Respuesta publicada!' },
  'comm.enter_reply':        { en: 'Please enter a reply', zh: '请输入回复',     es: 'Por favor escribe una respuesta' },
  'comm.unfollowed':         { en: 'Unfollowed',           zh: '已取消关注',     es: 'Dejó de seguir' },
  'comm.following_toast':    { en: 'Following!',           zh: '已关注！',       es: '¡Siguiendo!' },
  'comm.just_now':           { en: 'Just now',             zh: '刚刚',           es: 'Ahora mismo' },
  'comm.rank':               { en: 'Rank',                 zh: '排名',           es: 'Posición' },
  'comm.points':             { en: 'points',               zh: '积分',           es: 'puntos' },

  // ─── Task categories ───
  'task.cat_research':       { en: 'Research',              zh: '研究',           es: 'Investigación' },
  'task.cat_rebalance':      { en: 'Rebalance',             zh: '再平衡',         es: 'Reequilibrio' },
  'task.cat_buy':            { en: 'Buy',                   zh: '买入',           es: 'Compra' },
  'task.cat_monitor':        { en: 'Monitor',               zh: '监控',           es: 'Monitoreo' },
  'task.cat_sell':           { en: 'Sell',                  zh: '卖出',           es: 'Venta' },
  'task.cat_review':         { en: 'Review',                zh: '审核',           es: 'Revisión' },

  // ─── Chat session labels ───
  'chat.sess.alpha':         { en: 'Alpha Projections Q4',         zh: 'Q4 Alpha 预测',            es: 'Proyecciones Alpha Q4' },
  'chat.sess.alpha_sub':     { en: 'Strategy & compliance',        zh: '策略与合规',                es: 'Estrategia y cumplimiento' },
  'chat.sess.portfolio':     { en: 'Portfolio Deep Dive',          zh: '投资组合深度分析',          es: 'Análisis profundo de cartera' },
  'chat.sess.portfolio_sub': { en: 'Holdings & attribution',       zh: '持仓与归因',                es: 'Posiciones y atribución' },
  'chat.sess.trade':         { en: 'Trade Execution',              zh: '交易执行',                  es: 'Ejecución de operaciones' },
  'chat.sess.trade_sub':     { en: 'AAPL buy, NVDA sell',          zh: 'AAPL 买入, NVDA 卖出',      es: 'AAPL compra, NVDA venta' },
  'chat.sess.tasks':         { en: 'Tasks & Goals',                zh: '任务与目标',                es: 'Tareas y objetivos' },
  'chat.sess.tasks_sub':     { en: 'Daily plan & revision',        zh: '日计划与修订',              es: 'Plan diario y revisión' },
  'chat.sess.risk':          { en: 'Risk Assessment',              zh: '风险评估',                  es: 'Evaluación de riesgo' },
  'chat.sess.risk_sub':      { en: 'VaR & stress tests',           zh: 'VaR 与压力测试',            es: 'VaR y pruebas de estrés' },
  'chat.sess.market':        { en: 'Market Intelligence',          zh: '市场情报',                  es: 'Inteligencia de mercado' },
  'chat.sess.market_sub':    { en: 'Weekly outlook & earnings',    zh: '周度展望与财报',            es: 'Perspectiva semanal y ganancias' },
  'chat.sess.reports':       { en: 'Report Analysis',              zh: '报告分析',                  es: 'Análisis de informes' },
  'chat.sess.reports_sub':   { en: 'Weekly performance',           zh: '每周表现',                  es: 'Rendimiento semanal' },
  'chat.sess.community':     { en: 'Community',                    zh: '社区',                      es: 'Comunidad' },
  'chat.sess.community_sub': { en: 'Strategy workshop',            zh: '策略工坊',                  es: 'Taller de estrategias' },
  'chat.sess.help':          { en: 'Getting Started',              zh: '快速入门',                  es: 'Comenzar' },
  'chat.sess.help_sub':      { en: 'Platform guide',               zh: '平台指南',                  es: 'Guía de la plataforma' },
  'chat.sess.emotion':       { en: 'Emotion Adaptive',             zh: '情绪自适应',                es: 'Adaptación emocional' },
  'chat.sess.emotion_sub':   { en: 'Market crash scenario',        zh: '市场崩盘情景',              es: 'Escenario de crash del mercado' },

  // ─── Notification messages ───
  'notif.exec_pending':      { en: '2 execution intents pending approval', zh: '2 条执行意图待审批', es: '2 intenciones de ejecución pendientes de aprobación' },
  'notif.exec_pending_desc': { en: 'BND rebalance and AAPL profit-taking require your review.', zh: 'BND 再平衡和 AAPL 止盈需要您审核。', es: 'El reequilibrio de BND y la toma de ganancias de AAPL requieren tu revisión.' },
  'notif.tasks_pending':     { en: '3 tasks pending for today',    zh: '今日 3 项任务待完成',       es: '3 tareas pendientes para hoy' },
  'notif.tasks_pending_desc': { en: 'Review AAPL earnings, rebalance bonds, set NVDA stop-loss.', zh: '审核 AAPL 财报、再平衡债券、设置 NVDA 止损。', es: 'Revisar ganancias AAPL, reequilibrar bonos, establecer stop-loss NVDA.' },
  'notif.market_bullish':    { en: 'Market update: Bullish momentum', zh: '市场更新：看涨动能',    es: 'Actualización del mercado: Momentum alcista' },
  'notif.market_bullish_desc': { en: 'S&P 500 +0.78%, NASDAQ +1.12%. Tech earnings beat expectations.', zh: 'S&P 500 +0.78%，纳斯达克 +1.12%。科技股财报超预期。', es: 'S&P 500 +0.78%, NASDAQ +1.12%. Ganancias tech superan expectativas.' },
  'notif.concentration':     { en: 'Concentration warning: Tech at 37.5%', zh: '集中度警告：科技占比 37.5%', es: 'Advertencia de concentración: Tech al 37.5%' },
  'notif.concentration_desc': { en: 'Combined AAPL+NVDA+MSFT weight exceeds 35% threshold.', zh: 'AAPL+NVDA+MSFT 合计权重超过 35% 阈值。', es: 'El peso combinado de AAPL+NVDA+MSFT supera el umbral del 35%.' },
  'notif.vti_filled':        { en: 'VTI buy order filled',         zh: 'VTI 买入订单已成交',        es: 'Orden de compra VTI ejecutada' },
  'notif.vti_filled_desc':   { en: '2 shares @ $248.15. Monthly DCA complete.', zh: '2 股 @ $248.15。每月定投完成。', es: '2 acciones @ $248.15. DCA mensual completado.' },
  'notif.all_read':          { en: 'All marked as read',           zh: '全部标记为已读',            es: 'Todo marcado como leído' },

  // ─── Search palette ───
  'search.pages':            { en: 'Pages',                zh: '页面',           es: 'Páginas' },
  'search.no_results':       { en: 'No results found',     zh: '未找到结果',     es: 'No se encontraron resultados' },
  'search.desc_dashboard':   { en: 'Overview & daily tasks',          zh: '概览与每日任务',          es: 'Resumen y tareas diarias' },
  'search.desc_strategies':  { en: 'AI-generated investment plans',   zh: 'AI 生成的投资计划',       es: 'Planes de inversión generados por IA' },
  'search.desc_tasks':       { en: 'Daily investment tasks',          zh: '每日投资任务',            es: 'Tareas de inversión diarias' },
  'search.desc_portfolio':   { en: 'Holdings & asset allocation',     zh: '持仓与资产配置',          es: 'Posiciones y asignación de activos' },
  'search.desc_reports':     { en: 'Performance & analytics',         zh: '表现与分析',              es: 'Rendimiento y analítica' },
  'search.desc_market':      { en: 'Market data & sentiment',         zh: '市场数据与情绪',          es: 'Datos de mercado y sentimiento' },
  'search.desc_chat':        { en: 'AI strategy assistant',           zh: 'AI 策略助手',             es: 'Asistente de estrategia IA' },
  'search.desc_execution':   { en: 'Trade approval & conduct',        zh: '交易审批与执行',          es: 'Aprobación y ejecución de operaciones' },
  'search.desc_activity':    { en: 'Audit trail & history',           zh: '审计追踪与历史',          es: 'Registro de auditoría e historial' },
  'search.desc_community':   { en: 'Shared strategies & discussions', zh: '共享策略与讨论',          es: 'Estrategias compartidas y discusiones' },
  'search.desc_settings':    { en: 'Account & preferences',           zh: '账户与偏好设置',          es: 'Cuenta y preferencias' },

  // ─── Community dynamic UI ───
  'comm.rated':              { en: 'Rated',                zh: '评分',           es: 'Puntuación' },
  'comm.stars':              { en: 'stars',                zh: '星',             es: 'estrellas' },
  'comm.star':               { en: 'star',                 zh: '星',             es: 'estrella' },

  // ─── Toast messages ───
  'toast.settings_saved':    { en: 'Settings saved!',       zh: '设置已保存！',     es: '¡Configuración guardada!' },
  'toast.profile_saved':     { en: 'Profile saved!',        zh: '个人资料已保存！',  es: '¡Perfil guardado!' },
  'toast.copied':            { en: 'Copied!',               zh: '已复制！',          es: '¡Copiado!' },
  'toast.lang_changed':      { en: 'Language updated',      zh: '语言已更新',        es: 'Idioma actualizado' },
  'toast.export_started':    { en: 'Export started',         zh: '导出已开始',        es: 'Exportación iniciada' },
  'toast.logged_out':        { en: 'Logged out — redirecting…', zh: '已退出 — 正在跳转…', es: 'Sesión cerrada — redirigiendo…' },
  'toast.coming_soon':       { en: 'Coming soon',           zh: '即将推出',         es: 'Próximamente' },
  'toast.theme_dark':        { en: 'Switched to dark mode',  zh: '已切换为深色模式', es: 'Cambiado a modo oscuro' },
  'toast.theme_light':       { en: 'Switched to light mode', zh: '已切换为浅色模式', es: 'Cambiado a modo claro' },
  'toast.share_link_copied': { en: 'Share link copied to clipboard!', zh: '分享链接已复制到剪贴板！', es: '¡Enlace copiado al portapapeles!' },
  'toast.chat_cleared':      { en: 'Chat cleared',           zh: '聊天已清除',       es: 'Chat borrado' },
  'toast.session_renamed':   { en: 'Session renamed (demo)', zh: '会话已重命名（演示）', es: 'Sesión renombrada (demo)' },
  'toast.strategy_saved':    { en: 'Strategy saved to My Strategies!', zh: '策略已保存到我的策略！', es: '¡Estrategia guardada en Mis Estrategias!' },
  'toast.report_exported_pdf': { en: 'Report exported as PDF', zh: '报告已导出为 PDF', es: 'Informe exportado como PDF' },
  'toast.report_exported_txt': { en: 'Report exported (TXT format)', zh: '报告已导出（TXT 格式）', es: 'Informe exportado (formato TXT)' },
  'toast.filters_applied':   { en: 'Filters applied',        zh: '筛选已应用',       es: 'Filtros aplicados' },
  'toast.contextual_loaded': { en: 'Contextual prompt loaded', zh: '上下文提示已加载', es: 'Prompt contextual cargado' },
  'toast.profile_pic':       { en: 'Profile picture updated (demo)', zh: '头像已更新（演示）', es: 'Foto de perfil actualizada (demo)' },
  'toast.syncing':           { en: 'Syncing account…',       zh: '正在同步账户…',    es: 'Sincronizando cuenta…' },
  'toast.disconnected':      { en: 'Disconnected',           zh: '已断开连接',       es: 'Desconectado' },
  'toast.connected_ib':      { en: 'Connected to Interactive Brokers!', zh: '已连接 Interactive Brokers！', es: '¡Conectado a Interactive Brokers!' },
  'toast.connected_alpaca':  { en: 'Connected to Alpaca!',   zh: '已连接 Alpaca！',  es: '¡Conectado a Alpaca!' },
  'toast.email_configured':  { en: 'Email alerts configured!', zh: '邮件提醒已配置！', es: '¡Alertas por email configuradas!' },
  'toast.telegram_connected': { en: 'Telegram bot connected!', zh: 'Telegram 机器人已连接！', es: '¡Bot de Telegram conectado!' },
  'toast.csv_exported':      { en: 'Portfolio CSV exported',  zh: '投资组合 CSV 已导出', es: 'CSV de cartera exportado' },
  'toast.trade_exported':    { en: 'Trade history exported',  zh: '交易历史已导出',   es: 'Historial de operaciones exportado' },
  'toast.tax_exported':      { en: 'Tax report exported',     zh: '税务报告已导出',   es: 'Informe fiscal exportado' },
  'toast.archive_download':  { en: 'Full archive download started', zh: '完整归档下载已开始', es: 'Descarga del archivo completo iniciada' },
  'toast.pwd_disabled':      { en: 'Password change is disabled in demo mode', zh: '演示模式下无法更改密码', es: 'Cambio de contraseña deshabilitado en modo demo' },
  'toast.session_revoked':   { en: 'Session revoked',        zh: '会话已撤销',       es: 'Sesión revocada' },
  'session.expiring_soon':   { en: 'Session expiring soon — please save your work', zh: '会话即将过期，请保存工作', es: 'Sesión a punto de expirar — guarde su trabajo' },
  'session.expired':         { en: 'Session expired, redirecting to login...', zh: '会话已过期，正在返回登录页...', es: 'Sesión expirada, redirigiendo al inicio de sesión...' },
  'session.restored':        { en: 'Session restored',       zh: '会话已恢复',       es: 'Sesión restaurada' },
  'toast.plan_mgmt':         { en: 'Plan management opened', zh: '计划管理已打开',   es: 'Gestión de plan abierta' },
  'toast.deactivate_disabled': { en: 'Account deactivation is disabled in demo mode', zh: '演示模式下无法停用账户', es: 'Desactivación de cuenta deshabilitada en modo demo' },
  'toast.delete_disabled':   { en: 'Account deletion is disabled in demo mode', zh: '演示模式下无法删除账户', es: 'Eliminación de cuenta deshabilitada en modo demo' },

  // ─── Common / shared ───
  'common.demo_user':        { en: 'Demo User',              zh: '演示用户',         es: 'Usuario Demo' },
  'common.pending':          { en: 'pending',                 zh: '待处理',           es: 'pendientes' },
  'common.active':           { en: 'Active',                  zh: '活跃',             es: 'Activo' },
  'common.enabled':          { en: 'Enabled',                 zh: '已启用',           es: 'Habilitado' },
  'common.current':          { en: 'Current',                 zh: '当前',             es: 'Actual' },
  'common.retry':            { en: 'Retry',                   zh: '重试',             es: 'Reintentar' },
  'common.by':               { en: 'by',                      zh: '作者',             es: 'por' },
  'common.risk':             { en: 'risk',                    zh: '风险',             es: 'riesgo' },
  'common.shares':           { en: 'shares',                  zh: '股',               es: 'acciones' },
  'common.events':           { en: 'events',                  zh: '事件',             es: 'eventos' },
  'common.articles':         { en: 'articles',                zh: '篇',               es: 'artículos' },
  'common.strategies':       { en: 'strategies',              zh: '个策略',            es: 'estrategias' },
  'common.orders':           { en: 'orders',                  zh: '笔订单',           es: 'órdenes' },
  'common.follow':           { en: 'Follow',                  zh: '关注',             es: 'Seguir' },
  'common.following_label':  { en: 'Following',               zh: '已关注',           es: 'Siguiendo' },

  // ─── Dashboard extras ───
  'dash.intents_awaiting':   { en: 'execution intent(s) awaiting approval', zh: '条执行意图等待审批', es: 'intención(es) de ejecución en espera de aprobación' },
  'task.type_buy':           { en: 'buy',                     zh: '买入',             es: 'compra' },
  'task.type_sell':          { en: 'sell',                    zh: '卖出',             es: 'venta' },
  'task.type_research':      { en: 'research',                zh: '研究',             es: 'investigación' },
  'task.type_rebalance':     { en: 'rebalance',               zh: '再平衡',           es: 'reequilibrio' },
  'task.type_monitor':       { en: 'monitor',                 zh: '监控',             es: 'monitoreo' },
  'task.status_completed':   { en: 'completed',               zh: '已完成',           es: 'completado' },
  'task.status_skipped':     { en: 'skipped',                 zh: '已跳过',           es: 'omitido' },
  'task.status_pending':     { en: 'pending',                 zh: '待处理',           es: 'pendiente' },
  'task.n_remaining':        { en: 'tasks remaining today',   zh: '项任务待完成',     es: 'tareas pendientes hoy' },
  'task.all_done':           { en: 'All tasks completed!',    zh: '所有任务已完成！', es: '¡Todas las tareas completadas!' },
  'task.error_load':         { en: 'Failed to load tasks',    zh: '加载任务失败',     es: 'Error al cargar tareas' },
  'task.error_complete':     { en: 'Failed to complete task', zh: '完成任务失败',     es: 'Error al completar tarea' },
  'task.error_skip':         { en: 'Failed to skip task',     zh: '跳过任务失败',     es: 'Error al omitir tarea' },
  'task.no_tasks_today':     { en: 'No tasks for today. Create a strategy to generate tasks.', zh: '今天没有任务。创建策略以生成任务。', es: 'No hay tareas para hoy. Crea una estrategia para generar tareas.' },

  // ─── Strategy page extras ───
  'strat.status_active':     { en: 'active',                  zh: '活跃',             es: 'activo' },
  'strat.status_draft':      { en: 'draft',                   zh: '草稿',             es: 'borrador' },
  'strat.status_paused':     { en: 'paused',                  zh: '已暂停',           es: 'pausado' },
  'strat.updated':           { en: 'Updated',                 zh: '更新于',           es: 'Actualizado' },

  // ─── Market page extras ───
  'market.sentiment_extreme_greed': { en: 'Extreme Greed', zh: '极度贪婪', es: 'Codicia Extrema' },
  'market.sentiment_greed':         { en: 'Greed',         zh: '贪婪',     es: 'Codicia' },
  'market.sentiment_neutral':       { en: 'Neutral',       zh: '中性',     es: 'Neutral' },
  'market.sentiment_fear':          { en: 'Fear',          zh: '恐惧',     es: 'Miedo' },
  'market.sentiment_extreme_fear':  { en: 'Extreme Fear',  zh: '极度恐惧', es: 'Miedo Extremo' },
  'market.bias_bullish':   { en: 'Bullish',                  zh: '看涨',             es: 'Alcista' },
  'market.bias_neutral':   { en: 'Neutral',                  zh: '中性',             es: 'Neutral' },
  'market.bias_bearish':   { en: 'Bearish',                  zh: '看跌',             es: 'Bajista' },
  'market.vol_label':      { en: 'Vol:',                     zh: '波动：',           es: 'Vol:' },
  'market.confidence':     { en: 'Confidence:',              zh: '置信度：',         es: 'Confianza:' },
  'market.sources':        { en: 'sources',                  zh: '来源',             es: 'fuentes' },
  'market.mins_ago':       { en: 'm ago',                    zh: '分钟前',           es: 'm atrás' },
  'market.hours_ago':      { en: 'h ago',                    zh: '小时前',           es: 'h atrás' },

  // ─── Execution / Conduct extras ───
  'exec.create_task':      { en: 'Create Task',              zh: '创建任务',         es: 'Crear Tarea' },
  'exec.market_sentiment_desc': { en: 'Tech sector showing bullish momentum. AI identifies BND rebalance as optimal risk-parity move.', zh: '科技板块呈看涨势头。AI 识别 BND 再平衡为最优风险平价操作。', es: 'Sector tecnológico con impulso alcista. IA identifica reequilibrio BND como movimiento óptimo de paridad de riesgo.' },
  'exec.risk_warning_desc': { en: 'AAPL earnings next week. Selling before may miss upside. Short-term capital gains tax applies.', zh: 'AAPL 下周发布财报。提前卖出可能错过上行空间。短期资本利得税适用。', es: 'Ganancias AAPL próxima semana. Vender antes puede perder alza. Se aplica impuesto a ganancias de capital a corto plazo.' },
  'exec.reason_limit_not_reached': { en: 'Limit price not reached.', zh: '限价未触及。', es: 'Precio límite no alcanzado.' },
  'exec.completes_phase': { en: 'Completes phase of', zh: '完成阶段，所属', es: 'Completa fase de' },
  'exec.for_date':        { en: 'for',                      zh: '日期：',           es: 'para' },
  'exec.subtitle':         { en: 'Review and execute AI-decomposed task fragments', zh: '审核并执行 AI 分解的任务片段', es: 'Revisa y ejecuta fragmentos de tareas descompuestos por IA' },
  'exec.type_buy':         { en: 'Buy',                      zh: '买入',             es: 'Compra' },
  'exec.type_sell':        { en: 'Sell',                     zh: '卖出',             es: 'Venta' },
  'exec.type_rebalance':   { en: 'Rebalance',               zh: '再平衡',           es: 'Reequilibrio' },
  'exec.market_order':     { en: 'Market Order',             zh: '市价单',           es: 'Orden de Mercado' },
  'exec.limit_order':      { en: 'Limit Order',              zh: '限价单',           es: 'Orden Limitada' },
  'exec.est':              { en: 'Est.',                     zh: '预计',             es: 'Est.' },
  'exec.priority_advisory':  { en: 'Advisory',              zh: '建议',             es: 'Asesoría' },
  'exec.priority_important': { en: 'Important',             zh: '重要',             es: 'Importante' },
  'exec.priority_immediate': { en: 'Immediate',             zh: '紧急',             es: 'Inmediato' },
  'exec.filled_at':        { en: 'Filled @',                 zh: '成交 @',           es: 'Ejecutado @' },
  'exec.approved_label':   { en: 'Approved',                 zh: '已批准',           es: 'Aprobado' },
  'exec.rejected_label':   { en: 'Rejected',                 zh: '已拒绝',           es: 'Rechazado' },
  'exec.executed_at':       { en: 'Executed',                zh: '已执行',           es: 'Ejecutado' },
  'exec.rejected_at':       { en: 'Rejected',               zh: '已拒绝',           es: 'Rechazado' },
  'exec.smart_routing':     { en: 'Smart-Routing: Processing', zh: '智能路由：处理中', es: 'Enrutamiento Inteligente: Procesando' },
  'exec.goal_progress':     { en: 'Goal Progress',          zh: '目标进度',         es: 'Progreso del Objetivo' },

  // ─── Chat page extras ───
  'chat.agent_version':     { en: 'AI Agent v4.2',           zh: 'AI 代理 v4.2',    es: 'Agente IA v4.2' },
  'chat.market_active':     { en: 'Market Active',           zh: '市场活跃',         es: 'Mercado Activo' },
  'chat.intel_report':      { en: 'Institutional Intelligence Report', zh: '机构情报报告', es: 'Informe de Inteligencia Institucional' },
  'chat.recommended_strategy': { en: 'Recommended Strategy', zh: '推荐策略',         es: 'Estrategia Recomendada' },
  'chat.moderate_risk':     { en: 'Moderate Risk',            zh: '中等风险',         es: 'Riesgo Moderado' },
  'chat.risk_score':        { en: 'Risk Score',              zh: '风险评分',         es: 'Puntuación de Riesgo' },
  'chat.risk_moderate':     { en: 'Moderate',                zh: '中等',             es: 'Moderado' },
  'chat.max_drawdown':      { en: 'Max Drawdown',            zh: '最大回撤',         es: 'Máxima Caída' },
  'chat.sharpe_ratio':      { en: 'Sharpe Ratio',            zh: '夏普比率',         es: 'Ratio de Sharpe' },
  'chat.key_alloc_changes': { en: 'Key Allocation Changes',  zh: '关键配置变更',     es: 'Cambios Clave de Asignación' },
  'chat.win_rate':          { en: 'Win Rate',                zh: '胜率',             es: 'Tasa de Victoria' },
  'chat.avg_pnl':           { en: 'Avg P&L',                zh: '平均盈亏',         es: 'P&L Promedio' },
  'chat.per_session':       { en: 'per session',             zh: '每会话',           es: 'por sesión' },
  'chat.max_streak':        { en: 'Max Streak',              zh: '最长连胜',         es: 'Racha Máxima' },
  'chat.consecutive_wins':  { en: 'consecutive wins',        zh: '连胜',             es: 'victorias consecutivas' },
  'chat.liquidity_depth':   { en: 'Liquidity Depth by Session Window', zh: '会话窗口流动性深度', es: 'Profundidad de Liquidez por Ventana' },
  'chat.compliance_passed': { en: 'Compliance Verification — Passed', zh: '合规验证 — 通过', es: 'Verificación de Cumplimiento — Aprobada' },
  'chat.save_strategy':     { en: 'Save to My Strategies',   zh: '保存到我的策略',   es: 'Guardar en Mis Estrategias' },
  'chat.export_report':     { en: 'Export Report',           zh: '导出报告',         es: 'Exportar Informe' },
  'chat.disclaimer':        { en: 'AI can make mistakes — review before executing', zh: 'AI 可能出错 — 执行前请审核', es: 'La IA puede cometer errores — revisa antes de ejecutar' },

  // ─── Reports page extras ───
  'report.generated_on':    { en: 'Generated',               zh: '生成于',           es: 'Generado' },
  'report.empty_title':     { en: 'No reports generated',    zh: '尚未生成报告',     es: 'No se generaron informes' },
  'report.empty_desc':      { en: 'Use AI to generate comprehensive investment reports.', zh: '使用 AI 生成全面的投资报告。', es: 'Usa IA para generar informes de inversión completos.' },
  'report.empty_cta':       { en: 'Generate Report',         zh: '生成报告',         es: 'Generar Informe' },

  // ─── Portfolio page extras ───
  'port.empty_title':       { en: 'No holdings yet',         zh: '暂无持仓',         es: 'Sin posiciones aún' },
  'port.empty_desc':        { en: 'Start investing to see your portfolio here.', zh: '开始投资，在此查看你的投资组合。', es: 'Comienza a invertir para ver tu cartera aquí.' },
  'port.empty_cta':         { en: 'Go to Execution',         zh: '前往执行',         es: 'Ir a Ejecución' },

  // ─── Community page extras ───
  'comm.n_strategies':      { en: 'strategies',              zh: '个策略',            es: 'estrategias' },
  'comm.empty_strat_title': { en: 'No strategies shared yet', zh: '尚无共享策略', es: 'Aún no se han compartido estrategias' },
  'comm.empty_strat_desc':  { en: 'Be the first to share your investment strategy with the community.', zh: '成为第一个与社区分享投资策略的人。', es: 'Sé el primero en compartir tu estrategia de inversión con la comunidad.' },
  'comm.empty_disc_title':  { en: 'No discussions yet',      zh: '尚无讨论',         es: 'Aún no hay discusiones' },
  'comm.empty_disc_desc':   { en: 'Start a conversation with the community.', zh: '开始与社区的对话。', es: 'Inicia una conversación con la comunidad.' },
  'comm.top_pct':           { en: 'Top',                     zh: '前',               es: 'Top' },

  // ─── Settings page extras ───
  'settings.placeholder_name': { en: 'Your name',            zh: '你的名字',         es: 'Tu nombre' },
  'settings.placeholder_bio':  { en: 'Tell others about your investment philosophy...', zh: '告诉大家你的投资理念…', es: 'Cuéntales tu filosofía de inversión…' },
  'settings.risk_conservative': { en: 'Conservative',        zh: '保守型',           es: 'Conservador' },
  'settings.risk_moderate':    { en: 'Moderate',             zh: '稳健型',           es: 'Moderado' },
  'settings.risk_aggressive':  { en: 'Aggressive',           zh: '激进型',           es: 'Agresivo' },
  'settings.horizon_short':   { en: 'Short (1-3 years)',     zh: '短期（1-3 年）',   es: 'Corto (1-3 años)' },
  'settings.horizon_medium':  { en: 'Medium (3-10 years)',   zh: '中期（3-10 年）',  es: 'Medio (3-10 años)' },
  'settings.horizon_long':    { en: 'Long (10+ years)',      zh: '长期（10+ 年）',   es: 'Largo (10+ años)' },
  'settings.light':           { en: 'Light',                 zh: '浅色',             es: 'Claro' },
  'settings.dark':            { en: 'Dark',                  zh: '深色',             es: 'Oscuro' },
  'settings.paper_account':   { en: 'Paper Trading Account', zh: '模拟交易账户',     es: 'Cuenta de Trading Simulado' },
  'settings.simulated_broker': { en: 'IntelliInvest Simulated Broker', zh: 'IntelliInvest 模拟券商', es: 'Broker Simulado IntelliInvest' },
  'settings.connected_jan':   { en: 'Connected Jan 15, 2026', zh: '连接于 2026年1月15日', es: 'Conectado Ene 15, 2026' },
  'settings.crypto_exchange': { en: 'Crypto Exchange',       zh: '加密货币交易所',   es: 'Exchange Cripto' },
  'settings.read_only':       { en: 'Read-only access',      zh: '只读访问',         es: 'Acceso de solo lectura' },
  'settings.connected_feb':   { en: 'Connected Feb 10, 2026', zh: '连接于 2026年2月10日', es: 'Conectado Feb 10, 2026' },
  'settings.ib_name':         { en: 'Interactive Brokers',   zh: 'Interactive Brokers', es: 'Interactive Brokers' },
  'settings.ib_desc':         { en: 'Full trading access',   zh: '完整交易权限',     es: 'Acceso completo de trading' },
  'settings.alpaca_name':     { en: 'Alpaca',                zh: 'Alpaca',           es: 'Alpaca' },
  'settings.alpaca_desc':     { en: 'Commission-free trading', zh: '免佣交易',       es: 'Trading sin comisiones' },
  'settings.email_name':      { en: 'Email Alerts',          zh: '邮件提醒',         es: 'Alertas por Email' },
  'settings.email_desc':      { en: 'SMTP integration',      zh: 'SMTP 集成',       es: 'Integración SMTP' },
  'settings.telegram_name':   { en: 'Telegram Bot',          zh: 'Telegram 机器人',  es: 'Bot de Telegram' },
  'settings.telegram_desc':   { en: 'Instant notifications', zh: '即时通知',         es: 'Notificaciones instantáneas' },
  'settings.approval_manual': { en: 'Manual Approval',       zh: '手动审批',         es: 'Aprobación Manual' },
  'settings.approval_auto500': { en: 'Auto < $500',          zh: '自动 < $500',      es: 'Auto < $500' },
  'settings.approval_auto_all': { en: 'Auto Approve All',    zh: '全部自动审批',     es: 'Aprobar Todo Automáticamente' },
  'settings.order_market':    { en: 'Market',                zh: '市价',             es: 'Mercado' },
  'settings.order_limit':     { en: 'Limit',                 zh: '限价',             es: 'Límite' },
  'settings.order_stop':      { en: 'Stop',                  zh: '止损',             es: 'Stop' },
  'settings.export_csv_desc': { en: 'Holdings, transactions, performance', zh: '持仓、交易、表现', es: 'Posiciones, transacciones, rendimiento' },
  'settings.export_trade_desc': { en: 'All executed orders', zh: '所有已执行订单',   es: 'Todas las órdenes ejecutadas' },
  'settings.export_tax_desc': { en: 'Capital gains & losses summary', zh: '资本利得与损失汇总', es: 'Resumen de ganancias y pérdidas de capital' },
  'settings.export_archive_desc': { en: 'All data in a single archive', zh: '所有数据集中归档', es: 'Todos los datos en un solo archivo' },
  'settings.shortcut_search': { en: 'Search',                zh: '搜索',             es: 'Buscar' },
  'settings.shortcut_dashboard': { en: 'Dashboard',          zh: '仪表盘',           es: 'Panel' },
  'settings.shortcut_chat':   { en: 'Chat',                  zh: '聊天',             es: 'Chat' },
  'settings.shortcut_theme':  { en: 'Toggle Theme',          zh: '切换主题',         es: 'Cambiar Tema' },
  'settings.reset':           { en: 'Reset',                 zh: '重置',             es: 'Restablecer' },
  'settings.session_chrome':  { en: 'Chrome on Windows',     zh: 'Windows 上的 Chrome', es: 'Chrome en Windows' },
  'settings.session_current': { en: 'Current session · Last active now', zh: '当前会话 · 最近活跃', es: 'Sesión actual · Activo ahora' },
  'settings.session_safari':  { en: 'Safari on iPhone',      zh: 'iPhone 上的 Safari', es: 'Safari en iPhone' },
  'settings.session_safari_time': { en: 'Last active 2 hours ago', zh: '2 小时前活跃', es: 'Activo hace 2 horas' },
  'settings.delete_confirm':  { en: 'Are you sure you want to delete your account? This action cannot be undone.', zh: '确定要删除账户吗？此操作无法撤销。', es: '¿Estás seguro de que deseas eliminar tu cuenta? Esta acción no se puede deshacer.' },
  'settings.deactivate':      { en: 'Deactivate',            zh: '停用',             es: 'Desactivar' },
  'settings.pro_plan':        { en: 'Pro Plan',              zh: 'Pro 计划',         es: 'Plan Pro' },
  'settings.pro_desc':        { en: 'Unlimited AI strategies, real-time alerts, priority support', zh: '无限 AI 策略、实时提醒、优先支持', es: 'Estrategias IA ilimitadas, alertas en tiempo real, soporte prioritario' },

  // ─── AI Recommendations ───
  // ─── AI Recommendations (per page, 2 items each) ───
  // Dashboard
  'ai.rec.dash_1':       { en: 'High Tech Exposure',       zh: '科技占比过高',     es: 'Alta Exposición Tech' },
  'ai.rec.dash_1_desc':  { en: '40% in Tech. Consider diversifying into Industrials or Real Estate.', zh: '科技占 40%。建议分散至工业或房地产。', es: '40% en Tech. Considera diversificar en Industriales o Bienes Raíces.' },
  'ai.rec.dash_2':       { en: 'Excess Cash Drag',         zh: '现金拖累',         es: 'Lastre de Efectivo' },
  'ai.rec.dash_2_desc':  { en: 'Deploy 5% into short-term bonds for better yield.', zh: '将 5% 配置到短期债券以获得更好收益。', es: 'Asigna 5% a bonos a corto plazo para mejor rendimiento.' },
  // Strategies
  'ai.rec.strat_1':       { en: 'Growth & Dividend outperforming', zh: '成长+分红策略表现优异', es: 'Crecimiento y Dividendos supera' },
  'ai.rec.strat_1_desc':  { en: '+4.8% this month vs +3.2% benchmark. Consider increasing allocation.', zh: '本月 +4.8% vs 基准 +3.2%。考虑增加配置。', es: '+4.8% este mes vs +3.2% referencia. Considera aumentar asignación.' },
  'ai.rec.strat_2':       { en: 'Draft strategy ready',     zh: '草稿策略就绪',     es: 'Borrador de estrategia listo' },
  'ai.rec.strat_2_desc':  { en: 'Tech Innovation Focus has been backtested. Review results to activate.', zh: '科技创新聚焦已完成回测，审核结果以激活。', es: 'Enfoque en Innovación Tech ha sido probado. Revisa resultados para activar.' },
  // Tasks
  'ai.rec.task_1':       { en: 'Rebalance overdue',        zh: '再平衡逾期',       es: 'Reequilibrio atrasado' },
  'ai.rec.task_1_desc':  { en: 'Portfolio drift exceeds 5% threshold. Rebalance recommended within 48h.', zh: '组合偏移超过 5% 阈值，建议 48 小时内再平衡。', es: 'Desviación supera umbral 5%. Reequilibrio recomendado en 48h.' },
  'ai.rec.task_2':       { en: 'Tax-loss opportunity',      zh: '税收亏损机会',     es: 'Oportunidad de pérdida fiscal' },
  'ai.rec.task_2_desc':  { en: 'NVDA position down 3.2%. Harvest losses before quarter end.', zh: 'NVDA 下跌 3.2%，季末前可收割亏损。', es: 'Posición NVDA baja 3.2%. Cosecha pérdidas antes del cierre trimestral.' },
  // Portfolio
  'ai.rec.port_1':       { en: 'Concentration risk',        zh: '集中度风险',       es: 'Riesgo de concentración' },
  'ai.rec.port_1_desc':  { en: 'Top 3 holdings represent 60% of portfolio. Consider diversifying.', zh: '前 3 持仓占组合 60%，建议分散。', es: 'Las 3 mayores posiciones representan 60%. Considera diversificar.' },
  'ai.rec.port_2':       { en: 'Rebalance suggestion',      zh: '再平衡建议',       es: 'Sugerencia de reequilibrio' },
  'ai.rec.port_2_desc':  { en: 'Bonds underweight by 5%. Shift from equities to reach target allocation.', zh: '债券低配 5%，从股票转移以达目标配置。', es: 'Bonos infraponderados 5%. Reasigna desde acciones para alcanzar objetivo.' },
  // Reports
  'ai.rec.rpt_1':        { en: 'Alpha generation improving', zh: 'Alpha 生成改善',    es: 'Generación de Alpha mejorando' },
  'ai.rec.rpt_1_desc':   { en: 'Sharpe ratio increased from 1.8 to 2.1 over past 30 days.', zh: '夏普比率过去 30 天从 1.8 升至 2.1。', es: 'Ratio de Sharpe aumentó de 1.8 a 2.1 en los últimos 30 días.' },
  'ai.rec.rpt_2':        { en: 'Drawdown alert',            zh: '回撤警报',         es: 'Alerta de caída' },
  'ai.rec.rpt_2_desc':   { en: 'Max drawdown approaching -5% threshold. Review risk parameters.', zh: '最大回撤接近 -5% 阈值，检查风险参数。', es: 'Máxima caída acercándose al umbral -5%. Revisa parámetros de riesgo.' },
  // Market
  'ai.rec.mkt_1':        { en: 'Sector rotation detected',  zh: '板块轮动检测到',   es: 'Rotación sectorial detectada' },
  'ai.rec.mkt_1_desc':   { en: 'Institutional flow shifting from Tech to Healthcare. Monitor positions.', zh: '机构资金从科技流向医疗。关注持仓。', es: 'Flujo institucional de Tech a Salud. Monitorea posiciones.' },
  'ai.rec.mkt_2':        { en: 'Volatility rising',         zh: '波动率上升',       es: 'Volatilidad en aumento' },
  'ai.rec.mkt_2_desc':   { en: 'VIX up 15% this week. Consider hedging with put options or BND.', zh: 'VIX 本周上涨 15%，考虑用看跌期权或 BND 对冲。', es: 'VIX sube 15% esta semana. Considera cobertura con puts o BND.' },
  // Execution
  'ai.rec.exec_1':       { en: 'Optimal execution window',  zh: '最佳执行窗口',     es: 'Ventana de ejecución óptima' },
  'ai.rec.exec_1_desc':  { en: 'Liquidity peaks at 10:30 AM EST. Schedule large orders accordingly.', zh: '流动性在 EST 10:30 达到峰值，据此安排大单。', es: 'Liquidez máxima a las 10:30 AM EST. Programa órdenes grandes.' },
  'ai.rec.exec_2':       { en: 'Slippage reduction',        zh: '滑点降低',         es: 'Reducción de deslizamiento' },
  'ai.rec.exec_2_desc':  { en: 'Use TWAP for orders > $50K to reduce market impact by ~0.15%.', zh: '对 > $50K 的订单使用 TWAP，减少约 0.15% 市场影响。', es: 'Usa TWAP para órdenes > $50K para reducir impacto ~0.15%.' },
  // Activity
  'ai.rec.act_1':        { en: 'All actions compliant',     zh: '所有操作合规',     es: 'Todas las acciones conformes' },
  'ai.rec.act_1_desc':   { en: 'No regulatory flags in last 30 days. Compliance score: 98/100.', zh: '近 30 天无违规标记。合规评分：98/100。', es: 'Sin alertas regulatorias en 30 días. Puntuación: 98/100.' },
  'ai.rec.act_2':        { en: 'Unusual activity pattern',  zh: '异常活动模式',     es: 'Patrón de actividad inusual' },
  'ai.rec.act_2_desc':   { en: 'AI trading frequency up 40% this week. Review automation settings.', zh: 'AI 交易频率本周上升 40%，检查自动化设置。', es: 'Frecuencia de trading IA sube 40%. Revisa configuración de automatización.' },
  // Community
  'ai.rec.comm_1':       { en: 'Trending strategy match',   zh: '热门策略匹配',     es: 'Coincidencia de estrategia popular' },
  'ai.rec.comm_1_desc':  { en: '"Dividend Growth ETF" strategy matches your risk profile. 847 followers.', zh: '"红利成长 ETF" 策略与您的风险偏好匹配。847 关注者。', es: 'Estrategia "ETF Crecimiento Dividendos" coincide con tu perfil. 847 seguidores.' },
  'ai.rec.comm_2':       { en: 'Discussion for you',        zh: '为你推荐的讨论',   es: 'Discusión para ti' },
  'ai.rec.comm_2_desc':  { en: '"Q2 Sector Rotation" thread has insights relevant to your portfolio.', zh: '"Q2 板块轮动" 帖子与您的投资组合相关。', es: 'El hilo "Rotación Sectorial Q2" tiene ideas relevantes para tu cartera.' },
  // Settings
  'ai.rec.set_1':        { en: 'Security recommendation',   zh: '安全建议',         es: 'Recomendación de seguridad' },
  'ai.rec.set_1_desc':   { en: 'Enable 2FA for enhanced account protection. Currently using email only.', zh: '启用 2FA 以增强账户保护。目前仅使用邮箱。', es: 'Habilita 2FA para mayor protección. Actualmente solo usas email.' },
  'ai.rec.set_2':        { en: 'Profile optimization',      zh: '档案优化',         es: 'Optimización de perfil' },
  'ai.rec.set_2_desc':   { en: 'Complete your investment profile for better AI strategy recommendations.', zh: '完善投资档案以获得更好的 AI 策略推荐。', es: 'Completa tu perfil de inversión para mejores recomendaciones IA.' },
};

// ═══════════════════════════════════════════════════════════
//  Runtime helpers
// ═══════════════════════════════════════════════════════════

/** Get the current language from localStorage */
export function getLang(): Lang {
  try {
    const settings = JSON.parse(localStorage.getItem('intellinvest-settings') || '{}');
    const lang = settings['pref-language'] || 'en';
    return (['en', 'zh', 'es'].includes(lang) ? lang : 'en') as Lang;
  } catch {
    return 'en';
  }
}

/** Translate a single key */
export function t(key: string, lang?: Lang): string {
  const l = lang || getLang();
  return translations[key]?.[l] ?? translations[key]?.['en'] ?? key;
}

/** Apply translations to all elements with data-i18n attributes */
export function applyTranslations(lang?: Lang): void {
  const l = lang || getLang();

  // data-i18n → textContent
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n!;
    const val = translations[key]?.[l] ?? translations[key]?.['en'];
    if (val) el.textContent = val;
  });

  // data-i18n-placeholder → placeholder
  document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder!;
    const val = translations[key]?.[l] ?? translations[key]?.['en'];
    if (val) (el as HTMLInputElement).placeholder = val;
  });

  // data-i18n-aria → aria-label
  document.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    const key = el.dataset.i18nAria!;
    const val = translations[key]?.[l] ?? translations[key]?.['en'];
    if (val) el.setAttribute('aria-label', val);
  });

  // data-i18n-html → innerHTML (for elements with mixed content)
  document.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
    const key = el.dataset.i18nHtml!;
    const val = translations[key]?.[l] ?? translations[key]?.['en'];
    if (val) el.innerHTML = val;
  });

  // Update <html lang="...">
  document.documentElement.lang = l;
}
