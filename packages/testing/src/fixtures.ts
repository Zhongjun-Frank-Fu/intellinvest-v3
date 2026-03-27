/**
 * Pre-built test fixtures — common test scenarios with related objects.
 */
import {
  buildUser,
  buildGoal,
  buildStrategy,
  buildStrategyVersion,
  buildPortfolio,
  buildPosition,
  buildExecutionIntent,
  buildMarketSnapshot,
  buildNewsItem,
} from './factories.js';

/** A complete user with goal, strategy, portfolio, and positions. */
export function fixtureFullUser() {
  const user = buildUser({ email: 'demo@intellinvest.dev', displayName: 'Demo User' });
  const goal = buildGoal(user.id, { title: 'Retire by 50', targetAmount: '500000' });
  const strategy = buildStrategy(user.id, goal.id, { name: 'Balanced Growth', status: 'active' });
  const version = buildStrategyVersion(strategy.id);
  const portfolio = buildPortfolio(user.id, { name: 'Main Brokerage' });
  const positions = [
    buildPosition(portfolio.id, { symbol: 'VTI', quantity: '100', costBasis: '22000' }),
    buildPosition(portfolio.id, { symbol: 'BND', quantity: '50', costBasis: '5000' }),
    buildPosition(portfolio.id, { symbol: 'VXUS', quantity: '75', costBasis: '4500' }),
  ];

  return { user, goal, strategy, version, portfolio, positions };
}

/** A proposed execution intent ready for approval. */
export function fixtureProposedTrade() {
  const user = buildUser();
  const portfolio = buildPortfolio(user.id);
  const intent = buildExecutionIntent(user.id, portfolio.id, {
    symbol: 'AAPL',
    quantity: '5',
    rationale: 'AI recommended accumulation',
  });

  return { user, portfolio, intent };
}

/** Market data snapshot for testing market-dependent features. */
export function fixtureMarketData() {
  const snapshot = buildMarketSnapshot();
  const news = [
    buildNewsItem({ title: 'Fed holds rates steady', sentiment: 'neutral' }),
    buildNewsItem({ title: 'Tech earnings beat estimates', sentiment: 'positive', symbols: '["AAPL","MSFT","GOOGL"]' }),
    buildNewsItem({ title: 'Oil prices surge on supply concerns', sentiment: 'negative', symbols: '["XLE","USO"]' }),
  ];

  return { snapshot, news };
}
