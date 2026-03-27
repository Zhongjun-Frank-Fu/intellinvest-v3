---
name: dual-screenshot
description: Toggle IS_NEW_USER between true/false, screenshot both states, and compare — for testing new-user vs returning-user experiences
disable-model-invocation: true
---

# Dual Screenshot — New User vs Returning User

Capture both user states on any page to verify the experience for new and returning users.

## Arguments
- `page` (optional): The page path to test (default: current page or `/tasks`)

## Steps

1. **Record current IS_NEW_USER value:**
   ```bash
   grep 'IS_NEW_USER' apps/web/src/lib/mock-data.ts | head -1
   ```

2. **Set IS_NEW_USER = true** and capture:
   ```bash
   sed -i 's/export const IS_NEW_USER = .*/export const IS_NEW_USER = true;/' apps/web/src/lib/mock-data.ts
   touch apps/web/src/pages/{page}.astro
   ```
   - Run `/cache-nuke` to restart server
   - Navigate to the target page
   - Take screenshot → save as "new-user state"

3. **Set IS_NEW_USER = false** and capture:
   ```bash
   sed -i 's/export const IS_NEW_USER = .*/export const IS_NEW_USER = false;/' apps/web/src/lib/mock-data.ts
   touch apps/web/src/pages/{page}.astro
   ```
   - Run `/cache-nuke` to restart server
   - Navigate to the target page
   - Take screenshot → save as "returning-user state"

4. **Restore original value:**
   ```bash
   # Restore whatever the original value was
   sed -i 's/export const IS_NEW_USER = .*/export const IS_NEW_USER = true;/' apps/web/src/lib/mock-data.ts
   ```

5. **Report comparison:**
   - Show both screenshots side by side
   - Note differences: empty states, banners, data presence, sidebar content

## Checklist
- [ ] New user sees onboarding guidance (banner, CTA, empty states)
- [ ] Returning user sees populated data (demo tasks, portfolios, strategies)
- [ ] Both states render without console errors
- [ ] Navigation works in both states
- [ ] Sidebar content adapts correctly
