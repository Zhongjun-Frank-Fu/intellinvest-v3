#!/bin/bash
# Check for multiple early returns in React islands (breaks Astro hydration)
FILE="$1"
if [[ ! "$FILE" =~ islands/.*\.tsx$ ]]; then exit 0; fi
RETURNS=$(grep -c 'return (' "$FILE" 2>/dev/null || echo 0)
if [ "$RETURNS" -gt 3 ]; then
  echo "[Hydration Warning] $RETURNS early return() statements found. Astro islands crash when switching root elements. Use conditional rendering inside a single return instead."
fi
