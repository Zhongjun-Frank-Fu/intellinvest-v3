---
name: preview-verify
description: Full verification cycle — restart server, navigate to page, check errors, screenshot, report. Use after code edits.
---

# Preview Verify

Automated verification cycle for frontend changes. Replaces the manual restart → navigate → check errors → screenshot flow.

## Arguments
- `page` (optional): Page path to verify (default: last edited page or `/tasks`)
- `full` (optional): If true, also check network failures and run snapshot

## Steps

1. **Check if preview server is running:**
   ```
   Use preview_list to find active servers
   ```

2. **If server is stale or not running, restart:**
   ```
   Use preview_stop on existing server (if any)
   Clear Vite cache: rm -rf apps/web/node_modules/.vite
   Use preview_start with name "web-dev"
   ```

3. **Navigate to target page:**
   ```
   Use preview_eval: window.location.href = '/{page}'
   Wait for load, then: window.location.reload()
   ```

4. **Check for errors (critical):**
   ```
   Use preview_console_logs with level "error"
   Filter OUT known pre-existing errors:
   - PortfolioChart hooks order (pre-existing, ignore)

   If new errors found → REPORT and STOP
   ```

5. **Check network failures:**
   ```
   Use preview_network with filter "failed"
   Filter OUT stale _astro/*.js 404s (from previous builds)

   If new failures found → REPORT
   ```

6. **Take screenshot:**
   ```
   Use preview_screenshot
   ```

7. **Report:**
   ```
   ✅ Page: /tasks
   ✅ Console: 0 errors (excluding pre-existing PortfolioChart)
   ✅ Network: 0 failures
   📸 Screenshot captured
   ```

## Known Pre-existing Issues (ignore these)
- `PortfolioChart` hooks order error — pre-existing, unrelated to current work
- `/_astro/*.hash.js` 404s — stale Vite manifest from previous dev sessions
- `demov1_1-activity.*.css` 404 — demo track CSS from previous build

## Quick Mode
If no errors are expected (minor CSS change), skip steps 2 and 5:
```
preview_eval → reload
preview_console_logs (errors only)
preview_screenshot
```
