---
name: cache-nuke
description: Clear Vite/Astro caches and restart the dev server — fixes HMR failures and stale builds
disable-model-invocation: true
---

# Cache Nuke

One-command fix for Vite HMR failures and stale Astro builds.

## When to Use
- Astro dev server serves stale HTML after editing `.ts`/`.tsx` files
- `IS_NEW_USER` toggle doesn't take effect after change
- Vite HMR shows "Failed to reload" errors
- React islands don't hydrate (empty `<astro-island>`)
- Console shows 404s for `/_astro/*.js` files

## Steps

1. Stop any running preview server:
   ```
   Use preview_stop on any active server
   ```

2. Clear all caches:
   ```bash
   rm -rf apps/web/node_modules/.vite apps/web/node_modules/.astro 2>/dev/null
   echo "Vite + Astro caches cleared"
   ```

3. Restart the dev server:
   ```
   Use preview_start with name "web-dev"
   ```

4. Navigate to the target page and verify:
   ```
   Use preview_eval: window.location.href = '/target-page'
   ```

5. Confirm hydration:
   ```
   Use preview_console_logs with level "error" to check for errors
   ```

## Notes
- This is the equivalent of a "hard restart" — kills cached SSR output
- Always needed after changing `IS_NEW_USER` in mock-data.ts
- Also needed when switching between branches that change island component structure
