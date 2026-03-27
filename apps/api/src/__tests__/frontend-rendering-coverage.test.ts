/**
 * Phase 4 Tests: Frontend Rendering Coverage
 *
 * Verifies:
 * P4-1: watchlist_card removed from CARD_REGISTRY and renderers
 * P4-2: prompt_guide HTML fallback renderer exists
 * P4-3: Tactic renderers are registered (not orphaned)
 * P4-4: CardData union includes all active card_types
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// Resolve paths relative to this test file
const projectRoot = path.resolve(import.meta.dirname, '../../../../');

describe('Phase 4: Frontend Rendering Coverage', () => {
  describe('P4-1: watchlist_card removed', () => {
    it('chat-cards.ts does not have watchlist_card in active registry entries', () => {
      const source = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/lib/chat-cards.ts'),
        'utf-8',
      );
      // Should not have an active (uncommented) watchlist_card entry
      // Comment lines are OK — they document the removal
      const lines = source.split('\n');
      const activeWatchlistLines = lines.filter(
        (line) =>
          line.includes("'watchlist_card'") &&
          !line.trim().startsWith('//') &&
          !line.trim().startsWith('*'),
      );
      expect(activeWatchlistLines.length).toBe(0);
    });

    it('advanced renderer does not export watchlist_card', () => {
      const source = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/lib/card-renderers/advanced.ts'),
        'utf-8',
      );
      // The export object should not have watchlist_card as an active key
      const exportMatch = source.match(/export const advancedRenderers[\s\S]*?\{([\s\S]*?)\}/);
      expect(exportMatch).not.toBeNull();
      const exportBody = exportMatch![1]!;
      // Active (non-commented) watchlist_card should not appear
      const activeLines = exportBody.split('\n').filter(
        (line) => line.includes('watchlist_card') && !line.trim().startsWith('//'),
      );
      expect(activeLines.length).toBe(0);
    });
  });

  describe('P4-2: prompt_guide HTML fallback', () => {
    it('advanced renderer exports prompt_guide', () => {
      const source = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/lib/card-renderers/advanced.ts'),
        'utf-8',
      );
      expect(source).toContain('prompt_guide');
      expect(source).toContain('renderPromptGuide');
    });

    it('prompt_guide is in React CARD_MAP', () => {
      const source = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/islands/cards/CardRenderer.tsx'),
        'utf-8',
      );
      expect(source).toContain('prompt_guide');
    });
  });

  describe('P4-3: Tactic renderers are registered', () => {
    it('tactic renderers are exported and included in allRenderers', () => {
      const indexSource = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/lib/card-renderers/index.ts'),
        'utf-8',
      );
      expect(indexSource).toContain('tacticRenderers');

      const tacticSource = fs.readFileSync(
        path.join(projectRoot, 'apps/web/src/lib/card-renderers/tactic.ts'),
        'utf-8',
      );
      expect(tacticSource).toContain('tactic_list');
      expect(tacticSource).toContain('tactic_detail');
      expect(tacticSource).toContain('tactic_generated');
    });
  });

  describe('P4-4: CardData union completeness', () => {
    it('CardData type includes all CARD_MAP card_types', () => {
      const cardDataSource = fs.readFileSync(
        path.join(projectRoot, 'packages/contracts/src/types/generated/ai/card-data.ts'),
        'utf-8',
      );

      // All card_types that have React renderers in CARD_MAP
      const requiredTypes = [
        // Core analysis cards
        'portfolio_review', 'sector_analysis', 'earnings_analysis', 'strategy_report',
        'risk_analysis', 'performance_report', 'momentum_scan', 'stock_analysis',
        'news_impact', 'task_plan', 'compliance_check', 'rebalance_analysis',
        'market_analysis', 'strategy_refine',
        // Form cards
        'goal_setup_form', 'goal_edit_form', 'strategy_setup_form', 'strategy_edit_form',
        'task_create_form', 'task_edit_form',
        // Data display cards
        'task_today', 'task_generated', 'task_completed', 'task_summary',
        'goal_progress', 'report_list',
        // Sprint 4 advanced cards
        'dividend_analysis', 'backtest_result', 'macro_dashboard', 'comparison_table',
        // Charts
        'chart_candlestick', 'chart_ohlc', 'chart_renko',
        'chart_heikin_ashi', 'chart_footprint', 'chart_kagi',
        // Prompt guide
        'prompt_guide',
        // Tactic cards (HTML-only renderers)
        'tactic_list', 'tactic_detail', 'tactic_generated',
        // Lifecycle cards
        'report_generated', 'report_comparison',
      ];

      for (const cardType of requiredTypes) {
        expect(
          cardDataSource,
          `Missing card_type "${cardType}" in CardData union`,
        ).toContain(`"${cardType}"`);
      }
    });

    it('CardData schema includes all card_types', () => {
      const schemaSource = fs.readFileSync(
        path.join(projectRoot, 'packages/contracts/schemas/ai/card-data.schema.json'),
        'utf-8',
      );
      const schema = JSON.parse(schemaSource);
      const enumValues = schema.properties.card_type.enum as string[];

      // P4-4: Added 11 missing types (watchlist_card excluded)
      const newlyAdded = [
        'report_list', 'report_generated', 'report_comparison',
        'dividend_analysis', 'backtest_result', 'macro_dashboard',
        'comparison_table', 'prompt_guide',
        'tactic_list', 'tactic_detail', 'tactic_generated',
      ];

      for (const ct of newlyAdded) {
        expect(enumValues, `Schema missing card_type "${ct}"`).toContain(ct);
      }

      // Verify watchlist_card is NOT in schema
      expect(enumValues).not.toContain('watchlist_card');
    });
  });
});
