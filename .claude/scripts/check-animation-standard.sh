#!/bin/bash
# Flag non-standard animation patterns in Portfolio/Task components
FILE="$1"
if [[ ! "$FILE" =~ islands/(Portfolio|Task).*\.tsx$ ]]; then exit 0; fi
HITS=$(grep -cE 'animate-pulse|hover:shadow-\[' "$FILE" 2>/dev/null || echo 0)
if [ "$HITS" -gt 0 ]; then
  echo "[Animation Warning] $HITS non-standard animation pattern(s). Use Strategy-standard classes: card-hover-glow, magnetic-hover, skeleton, section-enter."
fi
