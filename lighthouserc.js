/**
 * T15-02: Lighthouse CI Configuration
 *
 * Targets: Performance >= 85, Accessibility >= 90 on all production pages.
 *
 * Usage:
 *   1. Build web: cd apps/web && pnpm build
 *   2. Run:       npx @lhci/cli autorun
 *
 * Or add to CI:
 *   npx @lhci/cli autorun --collect.staticDistDir=apps/web/dist
 */
module.exports = {
  ci: {
    collect: {
      staticDistDir: './apps/web/dist',
      url: [
        '/',              // Landing page
        '/login',         // Auth
        '/register',
        '/dashboard',     // Main cabin pages
        '/goals',
        '/strategies',
        '/tasks',
        '/portfolio',
        '/market',
        '/chat',
      ],
      numberOfRuns: 3,    // Median of 3 runs for stability
      settings: {
        preset: 'desktop',
        // Throttle to simulate real-world conditions
        throttling: {
          cpuSlowdownMultiplier: 2,
        },
      },
    },
    assert: {
      assertions: {
        // Performance: >= 85 (warning at 80)
        'categories:performance': ['warn', { minScore: 0.80, aggregationMethod: 'median-run' }],

        // Accessibility: >= 90
        'categories:accessibility': ['error', { minScore: 0.90, aggregationMethod: 'median-run' }],

        // Best Practices: >= 90
        'categories:best-practices': ['warn', { minScore: 0.90, aggregationMethod: 'median-run' }],

        // SEO: >= 80
        'categories:seo': ['warn', { minScore: 0.80, aggregationMethod: 'median-run' }],
      },
    },
    upload: {
      // Store results locally (no external server needed)
      target: 'filesystem',
      outputDir: './.lighthouseci',
    },
  },
};
